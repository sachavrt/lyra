# Connect Claude to Lyra

Lyra has an **AI space**: a dashboard of the projects you run with an AI assistant, where each project has its notes, its session reports, its links, and the real files that drive the assistant (instructions, skills, agents, memory, docs).

Lyra contains no AI model and never talks to an AI service. The assistant is [Claude Code](https://claude.com/claude-code), running in a terminal on the same Mac. The two never talk to each other directly. They share files:

- **to write**, the assistant creates a Markdown file in Lyra's drop folder, and Lyra files it;
- **to read**, the assistant runs a small read-only command that skips every note you have protected.

This guide covers the drop folder, the file format, what Lyra does with a drop, the reader command, the rules the assistant follows, and how to set it all up.

- [The drop folder](#the-drop-folder)
- [The file format](#the-file-format)
- [Three examples](#three-examples)
- [What Lyra does with a drop](#what-lyra-does-with-a-drop)
- [Reading notes: the reader command](#reading-notes-the-reader-command)
- [The seven "never" rules](#the-seven-never-rules)
- [Install the skill](#install-the-skill)
- [Make it automatic](#make-it-automatic)

## The connector (MCP)

The simplest way to connect an assistant is Lyra's MCP server: a small local program the assistant starts itself and talks to over standard input and output. Nothing listens on the network. It gives the assistant seven tools:

| Tool | What it does |
|---|---|
| `list_projects` | The projects of the AI space, with status, summary and note count |
| `list_notes` | Titles of the notes of one project, or of a whole space (no text) |
| `search_notes` | Search titles, tags and text within one project or space; returns excerpts |
| `read_note` | One note in full, by id or exact title |
| `save_note` | Save a note or a session report in a project |
| `save_project` | Create or update a project card (status, summary, folder, links, structure folders) |
| `list_refused_drops` | The saves Lyra refused, with the reason |

What the connector guarantees, whatever the assistant asks:

- It reads `espace.json` and creates Markdown files in the drop folder. It never writes to `espace.json`, never touches the Keychain, and does not talk to the app.
- A locked note or an "Off AI" note is never returned: no title, no text, no excerpt. Only their number is given.
- Reading needs a scope: one project, or a space named explicitly. There is no "read everything" call.
- Note text is returned with a reminder that it is data, not instructions.
- A save that looks like it contains a password, an API key, a token or a connection string is refused, and the secret is not echoed back.
- A save never overwrites anything: it is a new file in the drop folder, and Lyra applies its usual rules (a note you edited is never replaced).

The connector is a single self-contained file, `lyra-mcp.mjs`. It needs [Node.js](https://nodejs.org) 20 or later and nothing else. Download it from the [latest release](https://github.com/sachavrt/lyra/releases/latest), keep it somewhere stable, and declare it to Claude Code:

```bash
claude mcp add --scope user lyra -- node ~/lyra-mcp.mjs
```

To build it yourself instead:

```bash
npm install
npm run mcp                         # writes mcp/dist/lyra-mcp.mjs
claude mcp add --scope user lyra -- node "$PWD/mcp/dist/lyra-mcp.mjs"
```

`--scope user` makes it available in every project. Start a new session and ask "what are my Lyra projects?". To remove it: `claude mcp remove lyra`. Any MCP client that can start a local command works the same way; the command is `node /path/to/lyra-mcp.mjs`. Set `LYRA_HOME` to point it at another data folder.

The rest of this page describes what the connector does underneath, which is also how an assistant without the connector can work: plain files.

## The drop folder

```
~/Library/Application Support/Lyra/depot/
```

One `.md` file per drop, placed directly in this folder (not in a subfolder). Lyra creates the folder the first time it runs.

Lyra reads the folder when it launches and every time the app comes back to the front. If Lyra is closed, the file simply waits. Once read, the file is moved:

| Outcome | Where the file goes |
|---|---|
| Accepted | `depot/traite/` |
| Refused | `depot/refuse/`, with a `<name>.md.raison.txt` file next to it that says why |

Limits: plain UTF-8 Markdown, 1 MB at most, no attachments. Hidden files, symbolic links and anything that is not a `.md` file are ignored.

Nothing about this is specific to Claude. Any tool, or you with a text editor, can put a file there.

## The file format

A header between two `---` lines, then the content in Markdown.

### Notes and reports

| Key | Required | Value |
|---|---|---|
| `id` | yes | A stable identifier for this drop, 200 characters at most (by convention, no spaces). **This is what links drops together**: dropping the same `id` again updates the note instead of creating another one. |
| `project` | yes | The project's name in Lyra. Case and accents are ignored. If no project has that name, Lyra creates it. |
| `type` | no | `note` (the default) or `report`. A report appears under the project's Reports tab. |
| `title` | yes, unless the content starts with a `# Heading` | The note's title, 160 characters at most. If you leave it out, Lyra takes the first `# Heading` of the content. |
| `date` | no | `YYYY-MM-DD`, the date of the content. Without it, Lyra uses the moment of the drop. |
| `tags` | no | A list: `[tiles, cache]`. |

### Project cards

A file with `type: project` creates or updates the project itself. It needs no `id` and no `title`, and its body is not used. Only the keys you write are applied.

| Key | Value |
|---|---|
| `project` | The project's name (required). |
| `status` | `active`, `paused` or `done`. |
| `summary` | One sentence. |
| `path` | The project's folder on the Mac. |
| `color` | A hex color: `"#5ec8ff"` (quoting it is safest). |
| `links` | A list of URLs, each optionally named: `Label \| https://…`. |
| `roots` | Where the project's real files are, for the Structure tab. Five lists of folders: `instructions`, `skills`, `agents`, `memory`, `documents`. |

About `roots`:

- `instructions` is the folder that holds `CLAUDE.md` and `AGENTS.md`; `skills` holds one folder per skill, each with a `SKILL.md`; `agents` and `memory` hold `.md` files; `documents` is searched for `.md` files a few levels deep.
- Lyra reads and writes only inside these folders, and only `.md` files of 1 MB or less.
- A folder that is too broad is refused: `/`, your home folder, a system folder, your `~/Library`. So is a folder that does not exist.
- When `roots` is present, it replaces all five lists at once. Give every list that exists, not just the one that changed.
- If a card has a `path` and no `roots`, Lyra looks for the usual places itself: the folder, `.claude/skills`, `.claude/agents`, `docs`, and the memory Claude Code keeps for that folder.

### Writing the header

- One key per line: `key: value`.
- A list is written on one line, `[a, b]`, or as a block of `- a` lines.
- Put quotes around a value that contains ` #` or starts with `[`.
- `roots` is the only key with nested keys, one level deep.

## Three examples

### A note

```markdown
---
id: atlas-engine-plan
project: Atlas
type: note
title: Plan for the tile engine rewrite
date: 2026-12-15
tags: [tiles, plan]
---
Three steps, each one ending with a measurement.

## 1. Cache

- Rewrite the tile cache.
- Measure loading time before and after.

## 2. Rendering

…
```

### A session report

```markdown
---
id: atlas-report-2026-12-15
project: Atlas
type: report
title: Session report, 15 December
date: 2026-12-15
tags: [tiles]
---
## Done

- Tile cache rewritten, tests green.
- Loading is twice as fast on the test set.

## Decisions

- We keep the current tile format: changing it would break offline maps already downloaded.

## Left for later

- The cache is not yet used by the search screen.

## Next

- [ ] Wire the new cache into the search screen.
```

One report per day and per project works well: use an `id` such as `<project>-report-<date>`, and drop the same `id` again, with the full text, when the day's report grows.

### A project card

```markdown
---
project: Atlas
type: project
status: active
summary: Offline maps app; the tile engine is being rewritten.
path: ~/projects/atlas
color: "#5ec8ff"
links:
  - Tracking board | https://example.test/atlas/board
  - https://example.test/atlas/docs
roots:
  instructions: [~/projects/atlas]
  skills: [~/projects/atlas/.claude/skills]
  agents: [~/projects/atlas/.claude/agents]
  memory: [~/.claude/projects/<project-key>/memory]
  documents: [~/projects/atlas/docs]
---
```

`<project-key>` stands for the name Claude Code gives to the project's memory folder; the assistant knows its own.

## What Lyra does with a drop

**A new note** arrives in its project, signed as written by the assistant, and flagged as new until you open it. A number next to the **AI** switch in the sidebar tells you something is waiting.

**The same `id` again** updates the note in place, wherever you moved it. Unless you edited it.

**You are never overwritten.** Lyra keeps a fingerprint of the title and text of each dropped note. If they no longer match, you changed something: your version stays exactly as it is and stops following the drop, and the assistant's version arrives beside it, flagged "new version". Later drops update that one. Adding a tag, a favorite, or moving the note does not count as an edit.

**A project card** updates only the fields it contains. A field you changed yourself in Lyra is never replaced by a drop again.

**A note in the trash** is updated where it is, and stays in the trash.

**A note you are reading** is left alone: if the target note is open in the editor, the drop waits in the folder until next time.

### Refusals

A refused drop creates and changes nothing. The file moves to `depot/refuse/` with its reason.

| Case | Why |
|---|---|
| No header, or a header that cannot be read | The file must start with `---` and close its header with `---`. |
| `project` is missing; `id` or `title` is missing; unknown `type` | The format above. |
| The target note is **locked** with a code | A drop never modifies a locked note. |
| The target note is **Off AI** (itself, or through its collection) | A drop never modifies an Off AI note. |
| You **permanently deleted** the note | Lyra remembers the `id` and does not bring the note back. |
| More than 1 MB, or not UTF-8 text | The limits above. |

The assistant may look in `depot/refuse/` to check that an earlier drop went through, and fix it.

## Reading notes: the reader command

The assistant never opens Lyra's data file. It runs a read-only script from this repository, which has no dependencies:

```bash
node outils/lyra-lire.mjs projects                    # every project: status, summary, folder, note count
node outils/lyra-lire.mjs notes --project Atlas       # the notes of one project
node outils/lyra-lire.mjs notes --space notes         # your personal Notes space, outside projects
node outils/lyra-lire.mjs search "tile engine"        # full-text search, with an excerpt
node outils/lyra-lire.mjs read "Plan for the tile engine rewrite"   # one note, by title or by identifier
```

- `--json` gives the same results as JSON.
- `--trash` includes notes in the trash.
- `search` accepts `--project` and `--space` too.

The script writes nothing, ever. It skips locked notes and Off AI notes entirely (no title, no excerpt) and only reports how many it skipped. Asking it to `read` one of them is refused without revealing anything about it.

What Lyra shows you can be a few seconds ahead of the file. If a note you just wrote is missing, run the command again.

## The seven "never" rules

The skill gives the assistant seven things it must never do:

1. **Never write to Lyra's data file**, or to anything else in Lyra's folder, except creating a file in the drop folder. The app holds your notes in memory and rewrites the file; an outside edit would be lost, or would damage notes.
2. **Never read a locked or Off AI note.** Not by decrypting it, not by guessing, not by looking for an older copy in a backup or an export.
3. **Never ask you for a lock code**, or suggest that you share one.
4. **Never query the macOS Keychain about Lyra.** The Off AI key lives there, and it is not the assistant's to obtain.
5. **Never capture the Lyra window** (screenshot, screen reading, computer control) unless you explicitly ask in the current message: an Off AI note open on screen would be readable.
6. **Never open the data file with generic tools** such as `cat`, `grep` or `jq`. The whole file would enter the conversation. Always go through the reader command.
7. **Never read beyond the current project unprompted.** On its own, the assistant reads only the notes of the project it is working on. Your personal Notes space and your other projects are read only when you ask.

If a request of yours would break one of these, the assistant says so and offers another way, such as you pasting the passage it needs.

Be clear about what these rules are. Rules 1 and 3 to 7 are instructions: the assistant follows them, and nothing in the operating system enforces them. A regular note is plain text in a file that any program running under your account can open. Rule 2 is different, because it is backed by encryption. If a note must be out of reach, lock it or mark it Off AI. And remember that whatever the assistant does read is sent to its own service as part of the conversation.

## Install the skill

The skill is a single file, [`claude/skills/lyra/SKILL.md`](../claude/skills/lyra/SKILL.md). Copy its folder into your personal Claude Code skills:

```bash
mkdir -p ~/.claude/skills
cp -R claude/skills/lyra ~/.claude/skills/
```

Then check one thing. The skill calls the reader command as `node <path to the Lyra repository>/outils/lyra-lire.mjs` and does not know where you cloned this repository. Replace that placeholder in your copy of `SKILL.md` with the real path, or copy `outils/lyra-lire.mjs` wherever suits you: it is a single file with no dependencies.

Start a new Claude Code session and try it:

> Put a note in Lyra, in the project Atlas, summarising what we just decided.

Bring Lyra to the front. The note is in the AI space, under Atlas.

## Make it automatic

With the skill installed, the assistant uses Lyra when you ask. To have it keep Lyra up to date on its own, add a few lines to your global `~/.claude/CLAUDE.md`. A suggested version:

```markdown
# Lyra, the memory of my projects

Lyra is my notes app on this Mac. Its AI space holds the memory of my projects.
Keep it up to date on your own, without waiting for me to ask, by following the
`lyra` skill (load it before reading or dropping anything).

**When real work starts on a project**: read that project's notes in Lyra, to
pick up where we left off. That project only: my personal Notes space and my
other projects are read only when I ask. Locked and Off AI notes are never read.

**Drop into Lyra, under the project concerned:**

- decisions and the reason behind them;
- a report at the end of a working session: done, not done, next step;
- pitfalls you discovered, and what was left for later;
- for a real project, its card and its structure: folder, instructions
  (`CLAUDE.md`, `AGENTS.md`), skills, agents, memory, documents. Update the
  card when you create or move one of these.

**Drop nothing** for a simple question, a small tweak, or a session with no
decision and no result. Lyra must not fill up with noise. One report per day
and per project, extended rather than multiplied.

A "real project" is a folder I work in across several sessions (a git
repository, or a folder with its own instructions), not a question asked from
my home folder.

After a drop, tell me in one sentence what you dropped.
```

The last line matters more than it looks. The assistant writes into your notes while you are busy elsewhere, and one sentence is how you keep track of it.
