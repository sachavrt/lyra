<h1 align="center">Lyra</h1>

<p align="center">
  <strong>Connect your notes and your second brain to AI.</strong><br>
  Everything lives on your Mac, as a galaxy you can explore.
</p>

<p align="center">
  <img src="docs/screenshots/hero.jpg" alt="Lyra's Universe view: every note is a star, every link a line between two stars" width="920">
</p>

<p align="center">
  <a href="https://github.com/sachavrt/lyra/releases"><strong>Download the preview for macOS</strong></a> · <a href="#install">How to install</a> · <a href="#build-and-run-from-source">Build from source</a>
</p>

Lyra is a local-first notes app for macOS. Your notes are stars in a 3D universe: collections form clusters, links draw lines, and you can turn the whole thing, zoom in, and open any star.

It is also a place where an AI assistant leaves its work. Most assistants live in a chat box that forgets everything when you close it. With Lyra, [Claude Code](https://claude.com/claude-code) reads the notes you allow and writes back what matters (decisions, session reports, the structure of each project) into an **AI space** organized by project. It does so through a plain folder on your disk, so the app itself never needs the network, and never uses it.

## A look around

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/screenshots/universe-galaxy.jpg" alt="Universe, Galaxy shape"><br><sub>Galaxy</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/universe-sphere.jpg" alt="Universe, Sphere shape"><br><sub>Sphere</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/universe-network.jpg" alt="Universe, Network shape"><br><sub>Network</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/universe-brain.jpg" alt="Universe, Brain shape"><br><sub>Brain</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/universe-tree.jpg" alt="Universe, Tree shape"><br><sub>Tree</sub></td>
    <td align="center"><img src="docs/screenshots/universe-archipelago.jpg" alt="Universe, Archipelago shape"><br><sub>Archipelago</sub></td>
    <td align="center"><img src="docs/screenshots/universe-helix.jpg" alt="Universe, Double helix shape"><br><sub>Double helix</sub></td>
    <td align="center"><img src="docs/screenshots/universe-constellations.jpg" alt="Universe, Constellations shape"><br><sub>Constellations</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/universe-note.jpg" alt="A note previewed from its star in the Universe"><br><sub>A note, opened from its star</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/notes.jpg" alt="The list of all notes"><br><sub>All notes</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/note.jpg" alt="The note editor"><br><sub>The editor</sub></td>
    <td align="center"><img src="docs/screenshots/search.jpg" alt="Search across notes"><br><sub>Search</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/ai-dashboard.jpg" alt="The AI space overview, with one card per project"><br><sub>AI space: your projects</sub></td>
    <td align="center"><img src="docs/screenshots/ai-project.jpg" alt="A project page in the AI space"><br><sub>A project</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/ai-note.jpg" alt="A session report dropped by the assistant"><br><sub>A report written by the assistant</sub></td>
    <td align="center"><img src="docs/screenshots/settings.jpg" alt="The Settings window"><br><sub>Settings</sub></td>
  </tr>
</table>

## Features

Lyra speaks English by default; French is in Settings.

### Universe

- Every note is a star. A `[[Title]]` link between two notes is a line between two stars; collections and projects give stars their color and their cluster.
- Eight shapes: Galaxy, Sphere, Network, Brain, Tree, Archipelago, Double helix, Constellations.
- The Universe starts turning as soon as you open it; a pause button is always there.
- A **Customize** panel: star glow, star size, note spacing, link thickness, 3D depth, rotation speed (faster only), an animated background, moods (presets), and a low power mode.
- **Explore**: filter by period, tag, favorites or unlinked notes; show only one note's links; go back in time and replay the growth of your universe.
- Drawn on a plain 2D canvas, with no WebGL and no graphics library.

### Notes

- A rich editor built on TipTap, with a slash menu: headings, lists, task lists, quotes, code blocks, tables, local images, links to other notes.
- `[[Title]]` links between notes, with incoming links listed under each note.
- A Tasks view that gathers every checkbox from every note, a daily journal, and private threads for quick thoughts.
- Collections, tags, favorites, search (<kbd>⌘K</kbd>), a trash.
- Finder-style multi-select (<kbd>⌘</kbd>-click, <kbd>⇧</kbd>-click, <kbd>⌘A</kbd>) with a bar of bulk actions, and <kbd>⌘Z</kbd> to undo a deletion or a move.
- Drag and drop: notes onto a collection, collections to reorder them, files from the Finder, an image into a note.
- A lock on any note, with a four-digit passcode. Export to Markdown.

### AI space

- A switch at the top of the sidebar: **Notes** on one side, **AI** on the other.
- One page per project, with its notes, the session reports written by the assistant, its links, and a status.
- What the assistant drops is signed, and flagged as new until you open it. It never overwrites something you edited.
- A **Structure** tab shows the real files that drive the assistant on that project (`CLAUDE.md`, skills, agents, memory, docs) and lets you edit them in place. Each save keeps a dated copy of the previous version.
- Lyra contains no AI model and calls no API. The AI is your own assistant, running next to the app.

### Privacy

- The app makes no network connection on its own. The only one it can make is the update check you start yourself, which asks github.com for the latest version.
- Your notes are one JSON file on your Mac.
- **Off AI**: a switch on a note or a whole collection that encrypts it on disk, out of reach of AI tools (see the limits below).
- Details, and limits, in [Privacy model](#privacy-model).

### Import

- Notion exports, as a ZIP or a folder: pages, sub-pages, and databases (each becomes a collection, with one note per row and an index note holding the full table). You get a preview before anything is written; importing the same export twice creates no duplicates.
- Markdown and plain-text files, from Settings or dropped from the Finder.

### Updates

- The interface updates from the app menu, without reinstalling. An update is a folder on your disk; nothing is downloaded.
- Your notes are backed up before each update, and once a day. The last 30 backups are kept.
- You can go back to the previous version from the same menu, and an update that fails to start rolls itself back.

## Connect your second brain to AI

Lyra and the assistant never talk to each other directly. They share files.

1. **To write**, the assistant creates a Markdown file in Lyra's drop folder, `~/Library/Application Support/Lyra/depot/`.
2. Lyra reads the folder at launch and each time its window comes back to the front, then files each note under its project in the AI space.
3. Dropping the same `id` again updates the note, unless you edited it: then your version is kept, and the new one arrives beside it.
4. **To read**, the assistant uses a small read-only command, `outils/lyra-lire.mjs`, which skips every locked or Off AI note.
5. A Claude Code skill, in [`claude/skills/lyra/`](claude/skills/lyra/), teaches the assistant all of this, and what it must never do.

A drop file looks like this:

```markdown
---
id: atlas-report-2026-12-15
project: Atlas
type: report
title: Session report, 15 December
date: 2026-12-15
tags: [tiles, cache]
---
## Done

- Tile cache rewritten; loading is twice as fast on the test set.

## Decisions

- We keep the current tile format.

## Next

- [ ] Wire the new cache into the search screen.
```

The quickest way in is the **MCP connector** in [`mcp/`](mcp/): a local program that gives the assistant seven tools (list projects, list, search and read notes, save a note, save a project card, check refusals) and enforces the rules itself. A locked or Off AI note is never returned, and a save that looks like it contains a password or an API key is refused.

Download `lyra-mcp.mjs` from the [latest release](https://github.com/sachavrt/lyra/releases/latest) (it needs [Node.js](https://nodejs.org) 20 or later, nothing else), keep it somewhere stable, and declare it:

```bash
claude mcp add --scope user lyra -- node ~/lyra-mcp.mjs
```

Or build it from this repository with `npm install && npm run mcp`, which writes `mcp/dist/lyra-mcp.mjs`.

The connector, the full file format, the reader command, and how to install the skill are in [docs/connect-claude.md](docs/connect-claude.md).

## Privacy model

What the app does:

- **No network.** The interface is a local page loaded under a private `lyra://` address, with a Content-Security-Policy of `default-src 'none'` and `connect-src 'none'`. The window refuses to navigate anywhere else. The native shell makes one kind of request, and only when you ask: the online update check described below. A link you click in a project page is handed to your default browser.
- **One local file.** Your notes, settings and projects live in `~/Library/Application Support/Lyra/espace.json`, written with owner-only permissions. Backups sit next to it.
- **Updates happen when you ask.** *Check for Updates…* looks in a local folder; if you then choose *Check online*, Lyra asks github.com for the latest version and downloads it if there is one. Nothing about you or your notes is sent, nothing checks in the background, and an update is installed only if it is signed with Lyra's key.
- **Backup folder, off by default.** Settings → Data can keep a daily copy of your notes in a folder you choose. If that folder is synced by a cloud service, the copy leaves your Mac: that is its purpose, and your choice.

What the two protections guarantee:

- **Locked notes** are encrypted with AES-256-GCM, using a key derived from your passcode (PBKDF2-SHA-256, 600,000 iterations). The passcode is never stored. Without it, Lyra itself cannot read the note's title or content.
- **Off AI notes** are encrypted on disk with AES-256-GCM, using a random device key that Lyra keeps in the macOS Keychain. You open them in Lyra as usual, without a code. Any other program that asks for the key makes macOS show you an authorization prompt. When a note becomes Off AI, Lyra also encrypts it inside its own existing backups.
- The drop folder never modifies a locked or Off AI note, and the reader command never shows one.

What they do not guarantee:

- **A regular note is plain text in a plain file.** Any program running under your account can read it, AI tools included. The skill tells the assistant to read only the project it is working on, through the reader command. That is an instruction the assistant follows. Only a lock or Off AI puts a note out of reach.
- **Whatever an assistant reads leaves Lyra's hands.** It passes through that assistant's own service, under that service's terms.
- **The Off AI key has no backup.** It is not synced. If you lose your Keychain, the Off AI notes are lost. And if you approve a Keychain prompt raised by another program, that program gets the key.
- **The passcode is four digits.** It keeps a note closed to someone at your keyboard and unreadable in the file, but ten thousand possible codes is limited protection against a deliberate attack on a copy of that file. After three wrong passcodes, Lyra's unlock window refuses any new try for thirty minutes; that slows a person at your keyboard, not a program reading the file. Turn on FileVault. Locking a note does not yet encrypt it inside older backups.
- A locked or Off AI note keeps a few fields readable, so that it stays in place: which space and project it belongs to, its parent note, its author, whether it is a note, a report or a conversation, whether you have opened it, when it last changed, and, for a note the assistant dropped, the drop's `id` and a fingerprint of the dropped title and text. Never its title, tags or text.
- **A note the assistant dropped also exists as the original Markdown file** in `depot/traite/`. Protecting the note in Lyra does not remove that file.
- A screenshot shows whatever is on screen, and exports or backups you saved elsewhere are outside Lyra's reach.

## Install

Download **Lyra-2.3.5.zip** from the [releases page](https://github.com/sachavrt/lyra/releases), unzip it, and drag **Lyra** into your Applications folder. It needs macOS 13 or later and runs on Apple silicon and Intel.

This is a preview build. It is not yet signed with an Apple developer certificate or notarized, so macOS blocks the first launch:

1. Open Lyra once. macOS says it cannot verify the app. Click **Done**.
2. Open **System Settings → Privacy & Security**, scroll down to **Security**, and click **Open Anyway** next to Lyra.
3. Confirm with your password or Touch ID. Lyra opens, and macOS does not ask again.

From a terminal, `xattr -dr com.apple.quarantine /Applications/Lyra.app` does the same. Each release lists the SHA-256 of its archive, so you can check what you downloaded.

A notarized build, which opens with a plain double-click, is planned. To move to a newer version, download it and replace the app: your notes live in `~/Library/Application Support/Lyra/` and are not touched.

## Build and run from source

Requirements: macOS 13 or later, Xcode (for Swift and the macOS SDK), and a recent Node.js (Lyra is developed with Node 22).

```bash
npm install
bash outils/construire-coque.sh     # bundles the interface, builds the app
open coque/.build/Lyra.app
```

The script produces `coque/.build/Lyra.app`, a universal binary (Apple silicon and Intel) with an ad-hoc signature. Copy it to `/Applications` if you want to keep it.

To try it without touching the data of a Lyra you already use, point it at another folder:

```bash
LYRA_HOME="$(mktemp -d)" coque/.build/Lyra.app/Contents/MacOS/Lyra
```

Working on the interface alone:

```bash
npm run build                       # writes interface/dist
```

Tests:

```bash
npx playwright install webkit       # once: the screen tests run in WebKit
npm test                            # everything: unit, screen and app tests
npx vitest run tests/unitaires      # the unit tests only, a few seconds
swift test --package-path coque     # the native shell
```

`npm test` also builds the app and launches it, without a window, on throwaway data folders. It never touches your notes or your Keychain.

One thing to know when you change the interface: a source build labels its interface 2.0.0, and after the first launch Lyra serves the interface installed in its data folder, not the one inside the app. To see later interface changes, package them as an update (`npm run paquet -- <higher version> "What changed" --vers ~/Library/Application\ Support/Lyra/mises-a-jour`, then **Check for Updates…** in the app), or start from a fresh `LYRA_HOME`.

How the pieces fit together is described in [docs/architecture.md](docs/architecture.md).

## Status

Lyra is a personal project, shared as it is.

- **macOS only.**
- **Preview download.** The app is ad-hoc signed, not notarized: see [Install](#install) for the first launch, or build it yourself. Because of that signature, macOS asks once for your login password after each new version of the app, if you use Off AI.
- **The code is written in French.** Identifiers and comments are in French; the app itself speaks English and French. A [glossary](docs/architecture.md#glossary) helps you find your way.
- **No license yet.** The code is published for reading and personal builds. The bundled libraries, font and icons keep their own licenses (see [`interface/Licences.txt`](interface/Licences.txt)).
- **Claude Code first.** The drop folder is just Markdown files, so any tool can write to it, but the skill and the Structure tab are designed around Claude Code.

### Roadmap

- More editor blocks
- A dashboard home page
- Databases and kanban views
- A canvas
- Themes

## Credits

Lyra stands on open-source work, bundled with the app:

- [TipTap](https://tiptap.dev) and [ProseMirror](https://prosemirror.net), the editor
- [Marked](https://marked.js.org), Markdown parsing
- [DOMPurify](https://github.com/cure53/DOMPurify), HTML sanitising
- [noble-ciphers](https://github.com/paulmillr/noble-ciphers) and [noble-hashes](https://github.com/paulmillr/noble-hashes), encryption
- [Inter](https://rsms.me/inter/), the typeface
- [Lucide](https://lucide.dev), the icon set

Their licenses are reproduced in [`interface/Licences.txt`](interface/Licences.txt).
