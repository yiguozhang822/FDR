# What this is

A way to build a website that saves and shares information between
different visitors, like a guestbook, a tracker, or a small shared board,
without needing a real database or a server you have to pay for and keep
running. If you've never set one of those up before, that's exactly who
this is for.

# The problem this solves

Normally, if you want a website where visitors can add something (like a
comment) and other visitors can see it, you need a database, a program
built specifically to store information and answer questions about it. A
database usually needs its own server running somewhere, and getting one
working is a real project on top of building the website itself.

# The trick

GitHub, the tool programmers use to save and share code, is also just a
place to store files, and it's free. It has a feature normally used for
tracking code changes that turns out to work just as well for regular
data: every time a file changes, GitHub keeps that as a new saved version.

So instead of a database, this uses one plain file, `data.json`, sitting
in a GitHub repository (repository just means a project's folder on
GitHub) as the actual place information lives. When someone visits the
website, the page reads straight from that file. When someone submits
something new, a small helper program checks it looks reasonable, then
updates the file for them.

That helper matters because normally only you can edit your own GitHub
files, a stranger visiting your website has no permission to do that on
their own. The helper holds that permission instead. It's a small program
that only runs when someone actually submits something, not something
running constantly in the background, so visitors never touch your GitHub
account directly, they just talk to the helper, and it makes the edit.

# The pieces, in plain terms

- **`data.json`**, the notebook. All the actual information lives here.
- **`worker.js`**, the helper. Checks each submission looks reasonable,
  then safely writes it into the notebook.
- **`index.html`**, the webpage itself, what visitors actually see and
  use.
- **`wrangler.toml`**, settings for where this specific project's helper
  lives and how strict it should be about who's allowed to submit.
- **`SETUP.md`**, step by step instructions for the actual account setup.
  This part still needs a real person clicking through a couple of
  dashboards once, nothing here can do that for you.
- **`CLAUDE.md` / `AGENTS.md`**, notes written for an AI, not for you, so
  it can build a new version of this correctly without breaking the parts
  that make it actually work.
- **`PROMPT-TEMPLATE.md`**, a form for you to fill out describing your
  own app idea in plain language.

# Where to start

1. Fill in `PROMPT-TEMPLATE.md` with your idea.
2. Hand it, along with this whole project folder, to an AI to build your
   specific version.
3. Follow `SETUP.md` to actually put it online. This is the one part that
   needs you personally, it involves creating accounts only you can
   authorize.
