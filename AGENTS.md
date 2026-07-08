# What this is

A reusable pattern for a dynamic site with no traditional database. Data
lives as a JSON file committed to this GitHub repo. A Cloudflare Worker
sits between the public page and GitHub, holding the write credential
server-side, validating submissions, and committing them via GitHub's
Contents API. The static page reads the current data straight from
`raw.githubusercontent.com`, no rebuild wait.

Read `SETUP.md` for the actual account setup, that's for a human, not you,
it involves clicking through GitHub and Cloudflare dashboards you don't
have access to.

# The files

- `worker.js`, the broker. Holds secrets, validates input, commits to
  GitHub. This is the part that should change the least between projects.
- `wrangler.toml`, deploy config. This is where a new project's identity
  lives, repo, owner, branch, allowed origin, and the `AUTH_MODE` switch.
- `data.json`, the actual data store. Its own `_schema` field documents
  its current shape, read that field before touching the file.
- `index.html`, the public page. Usually the file that changes most
  between projects.
- `SETUP.md`, human deployment steps. Point the person here for anything
  requiring an actual account, don't try to do it for them.
- `README.md`, plain-language overview for someone with little technical
  background. Already written for them, don't re-explain the concept from
  scratch when they ask what this is.
- `PROMPT-TEMPLATE.md`, filled in by the person to describe the app they
  want. If they've handed you this project along with a completed copy of
  this file, that's your actual spec. Read it before changing anything,
  it tells you the data shape, the AUTH_MODE fit, and any limits, so you
  don't have to ask questions this document already answers.

# What varies per project, this is your actual job when adapting this

- The data shape in `data.json` and its `_schema` field
- The validation logic in `worker.js`'s `validateEntry` function
- The fields and rendering in `index.html`
- Whether the data is an append-only log or mutable current-state, see
  below
- `AUTH_MODE` in `wrangler.toml`, see below

When you change the data shape, `data.json`'s `_schema`, `worker.js`'s
`validateEntry`, and `index.html`'s form fields and rendering all need to
move together. Changing one without the other two is the most likely way
to break a new project built from this template.

# Two data shapes, pick the one that matches the request

**Append-only log.** New entries get added, old ones are never edited,
oldest ones drop off past `MAX_ENTRIES`. This is what the current
`worker.js` implements. Fits: guestbooks, comment sections, leaderboards,
submission logs.

**Mutable current-state.** A fixed set of records get overwritten in
place, nothing grows unbounded. Example: a laundry tracker with 4 machine
records, each one updated when someone starts or clears a machine, not
appended to. If the request is closer to this shape, `appendEntryWithRetry`
needs to become an "update the matching record" function instead of a
push, but keep the same underlying pattern, refetch the current file and
sha on every attempt, never reuse stale state across a retry.

# Deciding AUTH_MODE

**"turnstile"**: the page could plausibly be found or accessed by anyone
on the open internet, an unknown audience. Needs a Cloudflare Turnstile
account, see `SETUP.md`.

**"passphrase"**: a small named group who will get a link directly, family,
dorm, club, class. No CAPTCHA account needed, a single shared code is
compared server-side. This does not stop a determined human, it stops
automated scanners and casual drive-by abuse, which is the actual risk at
this scale.

If genuinely unsure which fits, ask, don't guess. It changes which secret
gets configured and is annoying to silently get wrong.

# Do not casually change these, they are load-bearing

- **The retry loop in `appendEntryWithRetry`**: it re-fetches the file and
  its sha on every attempt, not just once. Simplifying this to a single
  fetch reintroduces the exact race condition it exists to prevent, two
  people writing at once silently overwriting each other.
- **`toBase64`/`fromBase64`**: UTF-8 safe by design. Swapping back to
  plain `btoa`/`atob` breaks on any name or message with non-Latin1
  characters, it will not throw during testing with an English name and
  then silently fail later.
- **`verifyAuth`'s fail-closed default**: an unrecognized or missing
  `AUTH_MODE` returns `false`, rejecting everything. Don't change this to
  default-allow, a config typo should break loudly, not open the endpoint.
- **`textContent`, never `innerHTML`**, for any field that came from a
  user submission, in `index.html`'s rendering code. This is the line
  between "safe" and "stored XSS against every visitor."
- **GitHub token scoping** described in `SETUP.md`, fine-grained, one
  repo, Contents permission only. Don't suggest a classic token or
  broader scope for convenience.
