# Ephemeris

Notes and calendar in one sky, for macOS. Your notes are plain Markdown files in a folder you choose, and they turn around your home note as a 3D galaxy.

*[Lire en français](LISEZMOI.md)*

![The galaxy: each note is a star, each folder has its own band of orbits](docs/galaxy.jpg)

## Download

1. Get `Ephemeris-1.6.zip` from the [latest release](https://github.com/zrlxdev/ephemeris/releases/latest) and open it.
2. Move **Ephemeris** to your Applications folder and open it.
3. macOS stops it the first time, because the app is not registered with Apple (that takes a paid developer account). Open **System Settings**, then **Privacy & Security**, scroll down to the message about Ephemeris, and click **Open Anyway**. You do this once.

If you prefer not to open an app that Apple has not checked, build it yourself: see below.

Needs macOS 14 or later. Works on Apple and Intel processors (tested on Apple only).

## What it does

- **Notes**: Markdown with `[[links]]`, tags, tasks, tables and callouts. An Obsidian vault opens as it is, without its plugins. Renaming a note updates the links to it.
- **Types and properties**: make a note a project, a person, a resource, a concept, or a type of your own. Status, dates, people and other names are edited beside the note and written as plain lines at the top of the file.
- **Galaxy**: the whole vault, or only the notes around one note. Brighter stars have more links. Four layouts: orbits, forces, a circle, a tree. Point at a star to read its start, right-click it for its actions, hold ⌥ and drag from one star to another to link two notes. In the forces layout a star you move stays where you leave it. Size, thickness, names and forces are set in the side panel.
- **Boards**: lay out notes, pictures, PDF documents and web links as cards. Drag files in from the Finder or paste them, join cards with arrows, group, align and duplicate them, draw simple shapes, and find your way with a small map. Saved as JSON Canvas, an open format.
- **Home**: today with its events, the tasks that are late or due this week, where you left off, your collections, and the vault in numbers, each one opening what it counts.
- **Find** (⌘K): every note that fits, best match first, with the words marked. Write `"a phrase"`, `-word` to leave one out, `#tag`, `folder:`, `type:`, `status:` or `is:task`. Start with `>` (or press ⇧⌘P) for commands only.
- **Library**: the same notes as a list, as cards, or in columns by status, found with the same words as above. Keep a search as a **collection**, such as `type:project status:doing`, and find it in the side bar with its count.
- **Side bar**: home, today's note, tasks and boards, then favourites, collections, recent files, your own sections and the archive, in the order you like.
- **Tasks**: every open task of the vault on one page, by note or by date. Ticking one there ticks it in its note. A date is written in the line as the Tasks plugin of Obsidian writes it (`📅 2026-12-24`).
- **Previous versions**: before a note or a board is written over, its text is kept. See what changed, and restore it.
- **Calendar**: the calendars of your Mac (iCloud, Google, Outlook, Exchange), or any iCal address. Write a note about an event from the event itself.
- **English and French**. It follows your Mac. To choose: Setup (⌘,), then Language.

![A board: notes as cards, joined with arrows](docs/board.jpg)

## Your data

- Notes and boards stay in your folder. There is no account, no server, no statistics.
- The app goes online in two cases only: to read the calendar addresses you add, and to show an image when a note points to one on the web (`https://`).
- Settings and calendar addresses are in `~/Library/Application Support/Ephemeris`, outside your notes.
- A deleted note goes to the Trash of macOS.
- Earlier versions are kept in the same place: one every 5 minutes at most while you write, then one a day, for 90 days.

They are on the same Mac as your notes, so they do not replace a backup. There is no sync yet. Keep your notes folder in your usual backups.

## Build it yourself

You need the Command Line Tools of Apple (`xcode-select --install`). Nothing else is installed or downloaded.

```sh
sh build.sh
```

`Ephemeris.app` appears in the folder. macOS does not stop an app built on the same Mac.

## Work on the code

| Folder | Content |
| --- | --- |
| `native/` | The Mac side in Swift: window, menus, files, calendars |
| `web/` | The interface in plain JavaScript modules, without libraries |
| `web/js/fr.js`, `native/Words.swift` | The French words. English sentences are the keys |
| `tests/`, `dev/` | Tests and a stand-in for the Mac side |
| `DESIGN.md` | Why it looks and works this way |

```sh
sh tests/run.sh                                           # logic, in three time zones
sh build.sh --dev && sh tests/native.sh "$(mktemp -d)"    # the real app, on throwaway notes
python3 dev/serve.py                                      # the interface in a browser
```

With the last one, open `http://localhost:8766/web/index.html?access=granted` (add `&lang=fr` for French).

## Licence

None chosen yet. You can read the code and use the app; please ask before you reuse the code elsewhere.
