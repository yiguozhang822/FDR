// Broker between the public site and GitHub. Holds the GitHub token and
// whichever auth secret is relevant as Worker secrets, never exposed to
// the browser. Validates each submission, then commits it to the repo's
// data.json via the GitHub Contents API.
//
// AUTH_MODE (set in wrangler.toml, not a secret, just a mode name) picks
// the verification layer for this deployment:
//
//   "turnstile"  - Cloudflare Turnstile widget. Use this when the site is
//                  genuinely public, anyone on the internet could land on
//                  the page, so bot filtering matters.
//
//   "passphrase" - a single shared code known to a small trusted group,
//                  family, dorm, club. No Cloudflare Turnstile account
//                  needed. This does not stop a determined human, it
//                  stops automated scanners and casual drive-by abuse,
//                  which is the actual risk for a small-group tool.
//
// If AUTH_MODE is missing or misspelled, every submission is rejected.
// That is deliberate, a typo in config should fail loudly, not silently
// accept everything.

const MAX_ENTRIES = 500; // oldest entries drop off past this count
const MAX_NAME_LENGTH = 50;
const MAX_MESSAGE_LENGTH = 300;

export default {
  async fetch(request, env) {
    const corsHeaders = {
      "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    // Lets the client discover which mode this deployment is running,
    // so index.html never needs its own hardcoded copy of AUTH_MODE.
    if (request.method === "GET") {
      return jsonResponse({ authMode: env.AUTH_MODE || null }, 200, corsHeaders);
    }

    if (request.method !== "POST") {
      return jsonResponse({ error: "Method not allowed" }, 405, corsHeaders);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON body" }, 400, corsHeaders);
    }

    const authOk = await verifyAuth(env, body, request);
    if (!authOk) {
      return jsonResponse({ error: "Verification failed" }, 403, corsHeaders);
    }

    const entry = validateEntry(body);
    if (!entry) {
      return jsonResponse({ error: "Invalid submission, name and message are required" }, 400, corsHeaders);
    }

    try {
      await appendEntryWithRetry(env, entry);
    } catch (err) {
      return jsonResponse({ error: "Could not save entry", detail: String(err) }, 502, corsHeaders);
    }

    return jsonResponse({ success: true }, 200, corsHeaders);
  },
};

function jsonResponse(obj, status, corsHeaders) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function verifyAuth(env, body, request) {
  if (env.AUTH_MODE === "turnstile") {
    return verifyTurnstile(env, body.turnstileToken, request.headers.get("CF-Connecting-IP"));
  }
  if (env.AUTH_MODE === "passphrase") {
    return verifyPassphrase(env, body.passphrase);
  }
  return false;
}

async function verifyPassphrase(env, passphrase) {
  if (!passphrase || !env.SHARED_PASSPHRASE) return false;
  return passphrase === env.SHARED_PASSPHRASE;
}

async function verifyTurnstile(env, token, ip) {
  if (!token) return false;
  const form = new FormData();
  form.append("secret", env.TURNSTILE_SECRET);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form,
  });
  const outcome = await res.json();
  return outcome.success === true;
}

function validateEntry(input) {
  if (typeof input !== "object" || input === null) return null;
  const name = String(input.name ?? "").trim().slice(0, MAX_NAME_LENGTH);
  const message = String(input.message ?? "").trim().slice(0, MAX_MESSAGE_LENGTH);
  if (!name || !message) return null;
  return { name, message, timestamp: new Date().toISOString() };
}

// UTF-8 safe base64 helpers. Plain btoa/atob break on names or messages
// with non-Latin1 characters, so route through TextEncoder/TextDecoder.
function toBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary);
}

function fromBase64(b64) {
  const binary = atob(b64.replace(/\n/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

async function fetchDataFile(env) {
  const url = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/${env.DATA_FILE_PATH}?ref=${env.GITHUB_BRANCH}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "site-broker-worker",
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch data file (${res.status}). Does ${env.DATA_FILE_PATH} exist in the repo yet?`);
  }
  const json = await res.json();
  const decoded = fromBase64(json.content);
  return { data: JSON.parse(decoded), sha: json.sha };
}

async function putDataFile(env, data, sha) {
  const url = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/${env.DATA_FILE_PATH}`;
  const body = {
    message: "New entry via web submission",
    content: toBase64(JSON.stringify(data, null, 2)),
    sha,
    branch: env.GITHUB_BRANCH,
    committer: { name: "Site Bot", email: "bot@users.noreply.github.com" },
  };
  return fetch(url, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "site-broker-worker",
    },
    body: JSON.stringify(body),
  });
}

// Re-fetches the file fresh on every attempt so a concurrent write from
// another visitor never gets silently overwritten, only retries on a real
// 409 conflict (someone else committed between our GET and PUT).
async function appendEntryWithRetry(env, newEntry, maxAttempts = 3) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const { data, sha } = await fetchDataFile(env);

    if (!Array.isArray(data.entries)) data.entries = [];
    data.entries.push(newEntry);
    if (data.entries.length > MAX_ENTRIES) {
      data.entries = data.entries.slice(data.entries.length - MAX_ENTRIES);
    }

    const putRes = await putDataFile(env, data, sha);
    if (putRes.ok) return true;

    if (putRes.status === 409 && attempt < maxAttempts) continue;

    const errText = await putRes.text();
    throw new Error(`GitHub commit failed (${putRes.status}): ${errText}`);
  }
  return false;
}
