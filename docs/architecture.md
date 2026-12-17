# Architecture

Lyra is two programs in one window: a small native **shell** that owns the disk, and a web **interface** that owns everything you see. This page explains how they fit together, where your data lives, and how the app updates itself without being reinstalled.

The code is written in French. A [glossary](#glossary) at the end translates the names you will meet.

- [The two halves](#the-two-halves)
- [Files on disk](#files-on-disk)
- [Loading the interface: the `lyra://app/` scheme](#loading-the-interface-the-lyraapp-scheme)
- [The bridge](#the-bridge)
- [The data file](#the-data-file)
- [Encryption: locked notes and Off AI](#encryption-locked-notes-and-off-ai)
- [Updates](#updates)
- [Backups](#backups)
- [The AI space on disk](#the-ai-space-on-disk)
- [Inside the interface](#inside-the-interface)
- [Tests and the parity bench](#tests-and-the-parity-bench)
- [Glossary](#glossary)

## The two halves

```
┌──────────────────────────── Lyra.app ────────────────────────────┐
│                                                                  │
│   shell  (coque/, Swift, AppKit)                                 │
│   window, menus, files, Keychain, updates, backups               │
│        ▲                                                         │
│        │  bridge: one message channel, {act, data, name}         │
│        ▼                                                         │
│   interface  (interface/, HTML + CSS + JavaScript in WKWebView)  │
│   universe, editor, lists, AI space, import, settings            │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

The **shell** is about two thousand lines of Swift. It opens one window holding a `WKWebView`, serves the interface to it, reads and writes files on its behalf, and installs updates. It draws no interface of its own beyond the menu bar and system dialogs.

The **interface** is plain HTML, CSS and JavaScript, bundled into a single `app.js` by esbuild. There is no framework. It cannot touch the disk or the network; everything it needs from the outside world goes through the bridge.

This split is what makes updates cheap. The shell changes rarely. Almost every feature lives in the interface, and the interface is just a folder of files that can be swapped while the app is running.

```
coque/                  the shell
  Sources/Lyra/           the app: window, bridge, menus, scheme handler
  Sources/LyraCore/       pure logic, unit-tested: paths, data file, backups, updater,
                          drop folder, project files, key store
  Tests/LyraCoreTests/
interface/              the interface
  index.html, style.css, styles/
  src/                    principal.js (entry point), vues/, donnees/, ia/, import/, …
outils/                 build scripts, update packaging, the reader command
tests/                  unitaires/ (unit), parite/ (screens), integration/ (real app)
claude/skills/lyra/     the Claude Code skill
archive/interface-1.0/  the original 1.0 interface, kept as the parity reference
```

## Files on disk

Everything Lyra stores is under one folder:

```
~/Library/Application Support/Lyra/
  espace.json             your notes, collections, projects and settings
  session.lock            held while the app runs: one instance at a time
  journal.log             one line per event; never any note content
  interface/
    2.3.0/                one folder per installed interface version (the number is an example)
    actuelle.json         which version is in service, and the previous one
  mises-a-jour/           where update packages are dropped
  sauvegardes/            dated copies of espace.json
    fichiers/             previous versions of project files edited in Lyra
  depot/                  the drop folder (see docs/connect-claude.md)
    traite/  refuse/
```

The folders are created for your user only, and the data file is written with owner-only permissions.

Setting the `LYRA_HOME` environment variable makes the app, and the tools in `outils/`, use another folder instead. Every test does this.

## Loading the interface: the `lyra://app/` scheme

The window never loads a `file://` or `http://` page. The shell registers a private URL scheme and loads `lyra://app/index.html`.

`SchemeHandler.swift` does not read the disk. At launch the shell verifies the interface version in service (signature and SHA-256 of every file, see [Updates](#updates)) and keeps its files in memory; each request is answered from that verified copy, and only for paths the manifest declares. What the window loads is therefore exactly what was verified, even if a file changes on disk afterwards. A version that fails the check is not served: the shell falls back to the interface embedded in the app. Responses are sent with `Cache-Control: no-store`, and the web view uses a non-persistent data store.

Three things keep the page offline:

- `index.html` carries a Content-Security-Policy: `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'`. No fetch, no WebSocket, no remote script, image or font.
- The navigation delegate cancels any navigation that is not `lyra:`, `about:` or `blob:`.
- The shell makes no network request on its own. It has exactly one, in `Reseau.swift`: fetching a public file from GitHub when you ask it to look for an update online (see [Updates](#updates)). No cookie, no cache, no identifier; redirects are followed only within GitHub's hosts.
- The other outward gestures are opening a project link, or the download page, in your default browser, at your click.

Images in notes are embedded in the note itself as `data:` URLs, which is why `img-src` allows only those.

## The bridge

One channel, `window.webkit.messageHandlers.lyra`. The interface posts `{act, data, name}`, three strings, and gets a string back as a promise. `interface/src/pont.js` is the only file that calls it; `coque/Sources/Lyra/Bridge.swift` is the only file that answers. Messages from anything but the main frame are rejected.

| Act | What the shell does |
|---|---|
| `read`, `write` | Read or replace the data file. |
| `ready` | The interface announces that it started, with its version. |
| `quit`, `stay` | The interface's answer when the app asks to close: it saved, or it could not. |
| `export`, `folder` | Save a file through a system panel; reveal the data file in the Finder. |
| `sauvegarder` | Make a named backup now (before an import or a restore). |
| `info`, `majChercher`, `majInstaller`, `majRevenir` | Installed versions; find, install, or roll back an update. |
| `lang` | The interface tells the shell which language to use for its menus. |
| `importChoisir`, `importZip` | Pick a Notion export (folder or ZIP) and return its contents. |
| `depotLister`, `depotLire`, `depotRanger` | List, read and file away the drop folder. |
| `projetFichiers`, `projetFichierLire`, `projetFichierEcrire`, … | The Structure tab: list, read, write, create and version a project's real files. |
| `cleAppareil`, `sauvegardesLister`, `sauvegardeLire`, `sauvegardeReecrire` | Off AI: the device key, and re-encrypting existing backups. |

In the other direction, the shell calls a handful of functions the interface exposes on `window`: `quitLyra()` and `enregistrerLyra()` (save before closing or reloading), `onHideLyra()` (the app lost focus: lock what should be locked), and `onLyraActive()` (the app is back in front: read the drop folder).

Both sides have an extension point so that a feature can add acts without editing shared code: a dictionary of handlers in the shell (`AppDelegate.actes`), and a table of actions in the interface (`ACTIONS` in `vues/navigation.js`).

Outside the app, in a browser or on the test bench, there is no bridge. `pont.js` then falls back to `localStorage` for `read` and `write` and answers `ok` to everything else, so the whole interface can run and be tested without the shell.

## The data file

`espace.json` is a single JSON document:

```
{ version: 2,
  folders:  [{ id, name, color, noai? }],                      collections
  notes:    [{ id, title, tags[], body, folder, edited,        body is HTML
               fav?, deleted?, day?, chat?, msgs?,
               space?, project?, author?, kind?, parent?,
               props?, source?, seen?, noai? }],
  projects: [{ id, name, color, status, summary, path?,
               links[], roots{}, editedFields[] }],
  prefs:    { theme, accent, lang, shape, … } }
```

Links between notes are written `[[Title]]` in the text and resolved by title. A note belongs either to the Notes space (optionally in a collection) or to the AI space (in a project), never both.

The shell treats the content as opaque. It guarantees three things:

- **One writer.** At launch the shell takes an exclusive lock on `session.lock`. A second instance pointed at the same folder refuses to start.
- **Atomic writes.** Each write goes to a temporary file that is then renamed over `espace.json`. The file is never seen half-written.
- **A sanity check.** A payload that is not a JSON object with a `notes` array is refused.

The interface keeps the whole space in memory and writes it back shortly after each change.

### Reading is tolerant

One damaged note does not stop the space from opening. `lireEspaceAvecBilan()` in `donnees/format.js` repairs what can be repaired without inventing anything (an unreadable modification date, a title that is not text, tags that are not a list) and sets aside what cannot (no valid identifier, a duplicate identifier, a damaged encrypted note). Nothing is dropped: whatever is set aside, and the original of any note whose repair changed a value, is kept as found in a top-level `aRevoir` list that is written back with the space. An encrypted field is never repaired. Before the repaired space is written for the first time, the interface asks the shell for a named copy of the original file (`…-avant-reparation.json`). A healthy space has no `aRevoir` key.

Only a file that is not a space at all (not JSON, no list of notes) is refused. In that case, or when `espace.json` is missing while backups exist, nothing is written and `vues/recuperation.js` shows a recovery screen: the backups, most recent first, with their note count, and a button to restore one. Restoring first copies the damaged file into `sauvegardes/` (`…-fichier-abime.json`), then writes the chosen backup.

### The format only grows

This is the rule the rest of the design leans on:

> A new version may add fields. It never removes one, and never changes what one means. Every version of the interface writes back, untouched, the fields it does not know.

So an older interface can open newer data without damaging it. That is what makes rolling back an update safe: going back to the previous interface needs no data migration and restores no backup, and nothing written since the update is lost.

One consequence is visible in the file: stored values keep the words they were born with. Some are French (`author: "moi"`, `kind: "compte-rendu"`, `status: "en-cours"`) and will stay so, whatever language the app displays.

## Encryption: locked notes and Off AI

Both use AES-256-GCM, from the [noble](https://paulmillr.com/noble/) libraries, with the note's `id` as associated data so that an encrypted note cannot be swapped for another.

**A locked note** is encrypted with a key derived from your four-digit code (PBKDF2-SHA-256, 600,000 iterations, a random salt per note). On disk it becomes `{id, edited, chat, salt, iv, box}`, where `box` holds everything else. The code is never stored; the key lives in memory while the note is open and is wiped when it locks again.

**An Off AI note** is encrypted with a **device key**: 32 random bytes that the shell creates on first use and keeps in the macOS login Keychain, never synced. On disk the note becomes `{id, edited, chat, noai: true, iv, boxa}`. In memory it is plain, so it opens, edits and searches like any other note. The interface asks the shell for the key only if the space contains something Off AI, so someone who never uses the feature never sees a Keychain prompt.

- A whole collection can be Off AI; its notes are then encrypted too, present and future. A note that leaves such a collection keeps its protection until you remove it yourself.
- A note can be both: its locked form (`box`) is sealed inside `boxa`.
- When a note becomes Off AI, the interface rewrites the existing backups so that no readable copy of it remains there.
- If the key is unavailable, Off AI notes stay encrypted, in place, and are written back untouched. A missing key never destroys a note. While it is missing, nothing new can enter Off AI: creating, moving, importing or duplicating a note into an Off AI collection is refused and the note stays where it was, so no note is ever written in plain text under an Off AI label. Saving itself is never blocked. There is, however, no backup of the key itself.

In both forms a few fields stay readable beside the ciphertext: `space`, `project`, `author`, `kind`, `parent`, `source`, `seen`. They let a protected note keep its place in its project and its tree, and let the drop folder recognize it and refuse to touch it.

The Keychain item is readable without a prompt only by the app that created it. With an ad-hoc signature (a build from source), a rebuilt shell counts as a different app, and macOS asks for your login password once. The Keychain is used only with Lyra's real data folder: with `LYRA_HOME` set, the key is a file in that folder, so tests never touch the Keychain and nobody can point the real key at a folder they prepared.

## Updates

An update replaces the interface, not the app.

A **package** is a folder, `mises-a-jour/<version>/`, containing the built interface and a `manifeste.json`:

```json
{
  "version": "2.3.0",
  "date": "2026-12-15",
  "nouveautes": ["…what is new, one sentence per item…"],
  "coqueMin": "2.0.0",
  "format": 2,
  "fichiers": { "index.html": "<sha-256>", "app.js": "<sha-256>", "style.css": "<sha-256>" }
}
```

`coqueMin` is the oldest shell able to run this interface, `format` the data format it writes, and `fichiers` the SHA-256 of every file. Packages may also carry the release notes in English (`nouveautesEn`); shell 2.2.0 and later shows them.

A package is **signed**: `manifeste.sig` holds an Ed25519 signature of the exact bytes of `manifeste.json`. Since the manifest lists the hash of every file, signing it signs the whole package. The public key is a constant in `Coque.swift`; the private key stays with whoever publishes Lyra (`outils/cle-signature.mjs` creates one, outside the repository). A shell installs and serves only interfaces signed with that key, plus the one embedded in its own app bundle. If you publish your own variant, put your own public key there.

A package reaches `mises-a-jour/` in one of two ways:

- **Placed by hand**, built from source: `npm run paquet -- 2.4.1 "What is new" --vers <folder>`.
- **Downloaded**, when you ask. *Check for Updates…* looks in the folder first; if nothing is there it offers *Check online*. The shell then fetches `lyra-update.json` from the latest GitHub release (`{"version","coqueMin"}`), and if that version is newer, the package itself, published as a single JSON file (`Lyra-interface-<version>.json`: the manifest text, its signature, and each file in base64). The address of the package is derived from the announced version number alone, so an answer cannot point anywhere else. The file is unpacked into a scratch folder, verified like any package, and only then moved into `mises-a-jour/<version>/`. Nothing checks in the background.

If the announced version needs a newer shell (`coqueMin`), nothing is downloaded: Lyra offers to open the download page, because the app itself must be replaced.

Then:

1. **Find.** The shell picks the highest version in `mises-a-jour/` that is newer than the one in service, whose `coqueMin` it satisfies, whose folder is named after its version, and whose manifest is signed.
2. **Verify.** The manifest must parse and be signed; every path must be relative and stay inside the package; no symbolic links; no file that the manifest does not declare; every hash must match. Any failure refuses the package and changes nothing.
3. **Back up** the data file.
4. **Install.** The files are copied to `interface/<version>.tmp/`, which is then renamed to `interface/<version>/`.
5. **Switch, on trial.** `actuelle.json` names the new version and remembers the previous one, and also keeps, under `essai`, the exact state it replaced. The interface saves, and the window reloads. The app does not restart.
6. **Watch.** The new interface must send `ready` with its own version within eight seconds. If it does, the trial is confirmed. If it does not, even across a relaunch, `actuelle.json` goes back to exactly what it was, the package is set aside as `<version>.echec`, and Lyra tells you. A version set aside on this Mac is not downloaded again.

**Go Back to the Previous Version**, in the same menu, flips `actuelle.json` back, when the previous version is one this shell can verify. Data is not touched; the format rule makes that safe.

The app bundle also contains a **factory** copy of the interface, trusted because it is part of the app. On first launch, and whenever the app has been replaced by one that embeds a newer interface, it takes over as the version in service. It is also what the window gets if the version in service cannot be verified or does not start.

A signed package contains `manifeste.sig`, which shells before 2.4.0 reject as an undeclared file: released packages therefore declare `coqueMin` 2.4.0 or later.

Test builds: with `LYRA_HOME` set to a throwaway data folder, the shell accepts another public key from `LYRA_CLE_PUBLIQUE` and another publication address from `LYRA_PUBLICATION`. With the real data folder, both are ignored, and test mode (`LYRA_ESSAI`) refuses to start. Pointing `LYRA_HOME` at the real folder, directly or through a link, does not make it a test folder.

## Backups

`Backups.swift` keeps dated copies of `espace.json` in `sauvegardes/`:

- one on the first write of each day (the 30 most recent are kept);
- one before each update, each import and each restore, named for the occasion (the 20 most recent are kept, counted apart so that a run of updates never pushes out the daily copies).

Files with other names in that folder are never deleted.

Writes are atomic (a temporary file, flushed to disk, then renamed). A write is never refused for looking odd, since that would keep you from saving; but if the number of notes drops by more than half at once (from ten notes up), or a note has no identifier, the shell first sets aside a copy of the file as it was.

Settings also offers a manual backup of the whole space to a file of your choosing, and a restore. A manual backup keeps protected notes encrypted.

### Backup folder

All of the above lives on the same disk as the notes. The **backup folder** (Settings → Data, off by default) is the one place where Lyra writes outside its own folder: once you choose a folder, `Secours.swift` keeps a copy there, `Lyra Backup/lyra-YYYY-MM-DD.json`, made on the first save of the day and refreshed when you quit; the last 14 days are kept. Copies are made off the main thread. If the folder is synced by a cloud service, the copy leaves your Mac: that is its purpose, and your choice.

The copy is the data file as it is. Off AI notes stay encrypted in it with the device key, which is not in the copy: they can only be reopened on this Mac. Locked notes are protected only by their passcode. A copy that fails (disk unplugged, folder moved) never blocks saving or quitting; the error is shown in Settings.

## The AI space on disk

Two parts of the AI space reach outside the data file. Both are split the same way: the shell does the file work and enforces the guard rails, the interface decides what things mean.

**The drop folder.** `Depot.swift` lists, reads and files away `.md` files in `depot/`. It accepts only regular files directly in the folder, of 1 MB at most, in UTF-8. What a drop *becomes* is decided in `interface/src/ia/depot.js`, a pure module: it parses the header, finds the target note by its drop `id`, compares fingerprints to see whether you edited the note, and returns one of created, updated, unchanged, new version, refused, or wait. The space is saved before the files are moved, so a failed write leaves the drops in place to be read again. The format is documented in [connect-claude.md](connect-claude.md).

**Project files.** The Structure tab edits real files: `CLAUDE.md`, skills, agents, memory, docs. This is the only part of Lyra that writes outside its own folder, and `ProjectFiles.swift` checks every request:

- a path is accepted only if, once symbolic links are resolved, it lies strictly inside a folder the project declared, and that folder exists and is not `/`, your home folder, a system folder, or `~/Library`;
- only regular `.md` files of 1 MB at most;
- a dated copy of the previous version is kept before each write, 30 per file;
- writes are atomic;
- a write is refused if the file changed on disk since Lyra read it; the interface then shows both versions and asks which to keep;
- files under a `plugins/` folder are read-only.

These files are never copied into the data file. Lyra stores only where they are.

## Inside the interface

`principal.js` is the entry point. It reads the space through the bridge, migrates it if needed, draws the first view, starts the drop-folder watch, and sends `ready`. `ready` is sent once: normally after the space is open, so that an update unable to open it is still rolled back by the shell; right after the file is received when it is very large; and as soon as the recovery screen is shown, because the interface is alive even though the file is not.

A few conventions run through the code:

- **State.** One shared, mutable object, `etat` (`etat.js`): the open space, the settings, the current view, the open note.
- **Actions.** Every clickable element carries `data-a="action:argument"`. One click listener on the document dispatches to `executer(action, argument)`.
- **Rendering.** Views build HTML strings and assign them. Text is escaped with `echapper()`; HTML that enters a note from outside (a paste, an import, a drop) goes through DOMPurify first, in `nettoyerHtml()`.
- **The universe.** `galaxie.js` places notes in 3D, projects them, and draws them on a 2D canvas. The rotation follows elapsed time and is drawn on every screen refresh (capped near 60 frames per second, fewer when a frame is expensive). To afford that, the dust is written straight into a pixel buffer (`univers/grains.js`) and each glow is a cached image instead of a gradient computed per frame.
- **Translation.** French is the source language and the key: `tr('Toutes les notes')` returns the English text from the dictionary in `i18n/en/`, or the French itself. A test checks that every key has a translation.

Much of `vues/`, `galaxie.js` and `editeur.js` descends from Lyra 1.0, which existed only as a minified bundle. Version 2.0 recovered that code into readable modules without rewriting its logic. Top-level names were restored; many local variables still have one letter. New code is written legibly.

## Tests and the parity bench

Recovering an app from a minified bundle raises an obvious question: is it still the same app? The **parity bench** answers it.

It loads an interface build in WebKit (through Playwright), with the clock frozen and randomness seeded, and plays a list of scenarios: the universe in each original shape, the list, an open note, the slash menu, typing, locking and reopening a note, the journal, tasks, search, each settings tab. For each screen it records the HTML and a screenshot, and compares both with references captured from the original 1.0 interface, which is kept in `archive/interface-1.0/`.

Screens that existed in 1.0 must stay identical, with two declared exceptions: additions listed one by one in an allow-list (a new button, a new tab), and a small pixel tolerance. A new feature may add to an old screen only by declaring exactly what it adds. Screens born later have their own scenarios and references.

```bash
npm run build && npm run parite -- interface/dist
```

The rest of the suite:

| Where | What | How |
|---|---|---|
| `tests/unitaires/` | Pure logic: format, encryption, Off AI, drop folder, import, selection, translation | Vitest, jsdom where the DOM is needed |
| `tests/parite/` | Screens and click paths, with a simulated shell | Vitest driving Playwright WebKit |
| `tests/integration/` | The real app: update, rollback, broken update, Off AI | Builds the app and launches it without a window, on a throwaway `LYRA_HOME` |
| `coque/Tests/` | The shell's core: data file, backups, updater, drop folder, project files, key store | `swift test --package-path coque` |

`npm test` runs the first three.

## Glossary

French names you will meet in the code, the scripts and on disk.

| French | English | Where you see it |
|---|---|---|
| `coque` | shell | `coque/`, the native Swift app |
| `interface` | interface | `interface/`, the web front end |
| `pont` | bridge | `pont.js`, `Bridge.swift` |
| `acte` | act | one kind of bridge message |
| `espace` | space, workspace | `espace.json`; also the two spaces, Notes and AI |
| `univers`, `galaxie` | universe, galaxy | `vues/univers.js`, `galaxie.js` |
| `vues` | views | `interface/src/vues/` |
| `donnees` | data | `interface/src/donnees/` |
| `outils` | tools | `outils/`, `outils.js` |
| `etat` | state | `etat.js` |
| `reglages` | settings | `reglages.js` |
| `depot` | drop folder | `depot/`, `Depot.swift`, `ia/depot.js` |
| `traite`, `refuse` | processed, refused | subfolders of `depot/` |
| `projet`, `fiche` | project, project card | `ia/projets.js` |
| `compte-rendu` | session report | a stored value of `kind` |
| `racines` | roots | the folders a project declares |
| `Hors IA`, `horsia` | Off AI | `horsia.js`, the `noai` field |
| `verrou`, `verrouiller` | lock, to lock | `vues/verrou.js` |
| `chiffrement`, `cle` | encryption, key | `chiffrement.js` |
| `trousseau` | Keychain | comments in `KeyStore.swift` |
| `sauvegardes` | backups | `sauvegardes/` |
| `mises-a-jour`, `maj` | updates | `mises-a-jour/`, `misesajour.js` |
| `manifeste` | manifest | `manifeste.json` |
| `nouveautes` | what's new | `nouveautes.json` |
| `usine` | factory | the interface bundled in the app |
| `actuelle`, `precedente` | current, previous | `actuelle.json` |
| `empreinte` | fingerprint, hash | drops, manifests, project files |
| `corbeille` | trash | |
| `etiquettes` | tags | |
| `taches` | tasks | `vues/taches.js` |
| `recherche` | search | `vues/recherche.js` |
| `glisser` | to drag | `vues/glisser.js` |
| `lots` | batches | `donnees/lots.js`, bulk actions |
| `sous-page`, `note mère` | sub-page, parent note | `import/souspages.js` |
| `construire`, `paquet` | to build, package | `outils/construire-*.{sh,mjs}`, `outils/paquet.mjs` |
| `lire`, `enregistrer` | to read, to save | function names throughout |
| `essai` | trial run | `LYRA_ESSAI`, `outils/essai-*.sh` |
| `jeux` | fixtures | `tests/jeux/` |
| `parite`, `unitaires` | parity, unit | `tests/` |
