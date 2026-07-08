# Setup

## 1. GitHub repo and Pages

If you don't already have a repo for this, create one, then:
Settings > Pages > Source > Deploy from branch > `main` > `/ (root)`.

Commit `data.json` and `index.html` to the repo root as-is for now, you'll
edit the placeholder values in `index.html` in step 7.

## 2. Fine-grained GitHub token

Github.com > Settings > Developer settings > Personal access tokens >
Fine-grained tokens > Generate new token.

- Repository access: "Only select repositories", choose this one repo
- Permissions: Contents, set to Read and write. Nothing else.
- Copy the token now, GitHub only shows it once.

This scoping matters regardless of which AUTH_MODE you pick below: even if
this token leaks, it can only touch this one repo, not your whole account.

## 3. Pick a mode

Open `wrangler.toml`, set `AUTH_MODE` to one of:

- `"passphrase"`, for a small trusted group, family, dorm, club. Simplest
  to set up, skip straight to step 4.
- `"turnstile"`, for a genuinely public site anyone could stumble onto.
  Needs one extra setup step below before continuing.

### If you chose turnstile

dash.cloudflare.com > Turnstile > Add site.

- Domain: `your-github-username.github.io`
- Copy the **Site Key** (public, goes in `index.html` in step 7)
- Copy the **Secret Key** (private, set as a Worker secret in step 5, never in a file)

## 4. Install Wrangler and log in

```
npm install -g wrangler
wrangler login
```

## 5. Edit wrangler.toml and set secrets

Fill in the remaining `[vars]` values (GitHub username, repo name, branch,
your Pages URL as `ALLOWED_ORIGIN`).

Then set secrets, only the ones matching your chosen mode:

```
wrangler secret put GITHUB_TOKEN
```

If `AUTH_MODE` is `"passphrase"`:
```
wrangler secret put SHARED_PASSPHRASE
```
Pick any code, this is what you'll text your group. It's compared as a
plain string, this is meant to filter out casual and automated abuse for a
small trusted group, not to withstand a determined attacker.

If `AUTH_MODE` is `"turnstile"`:
```
wrangler secret put TURNSTILE_SECRET
```

## 6. Deploy the Worker

```
wrangler deploy
```

This prints a URL like `https://site-broker.your-subdomain.workers.dev`.
Copy it.

## 7. Fill in index.html

Near the top of the `<script>` block, replace:
- `WORKER_URL` with the URL from step 6
- `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_BRANCH` with your actual values
- If using turnstile mode, replace `YOUR_TURNSTILE_SITE_KEY` (in the
  `data-sitekey` attribute) with your Turnstile site key. If using
  passphrase mode, leave it alone, it's never rendered in that mode.

Commit and push. Wait roughly 30 to 60 seconds for Pages to rebuild.

## Testing

Visit your Pages URL. The page will briefly check with the Worker to see
which mode is active, then show either the Turnstile checkbox or a shared
code field, whichever matches your `AUTH_MODE`. Submit an entry, check
your repo's commit history for a new commit within a few seconds, then
refresh, the entry should appear.

## If something breaks

**"Verification mode unknown, cannot submit yet":** `AUTH_MODE` in
`wrangler.toml` is missing, misspelled, or you haven't redeployed since
setting it. Check the spelling is exactly `turnstile` or `passphrase`,
then `wrangler deploy` again.

**"Failed to fetch data file" error from the Worker:** `data.json` isn't
at the path or branch you configured. Double check `DATA_FILE_PATH` and
`GITHUB_BRANCH` in `wrangler.toml` match reality, then redeploy.

**CORS error in the browser console:** `ALLOWED_ORIGIN` in `wrangler.toml`
doesn't exactly match your Pages URL, including `https://` and no trailing
slash. Redeploy after fixing it.

**Submission silently does nothing (turnstile mode):** open the browser
console. Most common cause is the Turnstile widget not finishing its check
yet, `turnstileToken` stays null until the callback fires.
