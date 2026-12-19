# Ephemeris design direction

An ephemeris is a table that gives the position of celestial bodies at given dates.
Here the bodies are notes and the dates come from your calendars.

Direction chosen by the owner: spaceship cockpit, dark and precise, matte surfaces, one vivid
colour; then, from a reference picture, a 3D galaxy of notes with a more minimal interface;
then, from a reference video (2026-12-15), notes on concentric orbits around a central sphere, belts of
dust, dark smoke, crossing lights, and an information column that can be hidden;
then, from a written brief (2026-12-15), a connected workspace: boards, other views of the same notes,
a galaxy that starts from one note, and a way back everywhere.
Interface in English and French: it follows the Mac, and Setup can choose another one.

Reading this as: a desktop notes app for one person, in a quiet observatory style.
Dial: ENERGY 2 / RHYTHM 2 / MOTION 3 (the reference moves all the time; Pause and Space stop it)

| Decision | Reason |
| --- | --- |
| The galaxy is the home view and fills the window | It is what the owner asked for, and it shows the whole vault at once |
| Panels closed by default over the galaxy, no borders between them | The sky is the interface; files and details are one click or one shortcut away. Beside a note they are open, because links are what makes the note more than a page |
| One information column, hidden with H | Today, recent edits, open tasks, folders: what one needs before choosing a note. Every line opens what it names |
| Teal and amber nebula, thinned to smoke | Colours confirmed by the owner on 2026-12-15; the reference video is almost without colour, so half of the colour is taken away. A Silver sky is offered in the details panel |
| Nebula brightness has a ceiling | Words over it must keep 4.5:1 contrast at every angle |
| Silver stars with a breath of folder colour | As in the reference. Full colour appears when a folder is shown alone |
| Orbits: one band per folder, small folders inside | The place of a note says what it belongs to; a large folder needs long orbits |
| Dust belts | They mark the limit between two folders, five at most |
| Sphere in the middle | The home note (Home, Index, Welcome or Readme), or the vault itself. Orange rim when it is the open note |
| Star halo is the number of links | Bright stars are the notes that hold the vault together; in a band they are on the inner orbits |
| Crossing lights | Each one travels along a real link, so movement shows how notes are connected |
| Links hidden until a star is pointed at | Hundreds of lines would hide the orbits; a box shows them all |
| Orbits wait while a star is pointed at or selected | A target must not slip away |
| About 12 names from afar, more when closer | A crowded sky must stay readable; names fade, they do not blink |
| Dark halo around words over the sky | Hides the background stars that pass behind a letter |
| One Setup screen (⌘,) | Calendars, holidays and notes are set in one place, with the real state of each. It opens by itself once, only while no calendar is connected |
| Steps beside the button that opens the browser | The address is on another site; the reader must know what to copy before leaving. Pasting it connects, so nothing is left to confirm |
| A bar on top for a file that could not be saved | It stays until the file is written, whatever the view, because a lost change is the worst thing a notes app can do |
| Shortcuts shown with the sign printed on the key | On a French keyboard, Back is ⌘^ and not ⌘[. The key stays at the same place under the fingers |
| Dark theme only | The product is a night sky; light paper would remove its subject |
| International orange, one accent | Colour of flight suits; reserved for now, the open note and the main action |
| Pale aqua for links in text | Links are the core of the product and must be readable without spending the accent |
| DIN Alternate for titles and numerals | Lettering of instruments and technical plates; ships with macOS |
| Avenir Next for text | Geometric but comfortable for long reading; ships with macOS, so nothing is downloaded |
| 24-hour dial, noon at the top | The day reads like the sun's path, with events as arcs. Same data in a list below it |
| Graduation ticks | Repeated motif: dial, hour axis, current-view marker |
| Event tint | The colour of the user's own calendar, so it is information |
| Radius 3 px, circles for the dial and stars | Machined panels, no pills |
| No shadow except menus and dialogs | Shadow marks what floats above the deck |
| The same galaxy around one note: one orbit per link away | Distance answers "how is this related" without reading a line; the spacing of words needs no second chart style |
| Solid bar for the scope of the galaxy | It says what is shown and how to go back, so it must stay readable over any sky |
| Four layouts, chosen from the scope bar, the side panel, a right click or L | Orbits group by folder, forces by links, the circle shows links across the vault, the tree shows how far each note is from home. The layout is named in the bar, so nobody wonders why the sky moved |
| In the tree, links that hold a note are drawn, the others faint | A tree is read along its branches; every link at full strength would be a net |
| A moved star stays where it is left, with a broken ring | Placing by hand is a decision, so the forces must not undo it. The ring says why that star no longer moves; one item lets it go |
| A new link is a line of its own at the end of the note | The text the person wrote is not cut into; the link is easy to find and to remove by hand |
| A removed link leaves its words | Taking a link away must not take a sentence with it. Undo puts the brackets back |
| A preview after a short pause on a star, never on the way past | The pointer often crosses stars; a card at every crossing would flicker |
| Display settings change the view while the slider moves, and are kept when it is let go | One sees the effect before choosing it; a launch later, the sky looks the same |
| Filters only from what is stored | Name, folder, tag, written or not, dated, linked or not, number of links. A filter that cannot be true is left out |
| Small map beside a note, with the same list under it | Two links away at a glance; the list gives the words and works without a mouse |
| Named but not linked | Finds links the writer forgot; one button adds each, nothing is added alone |
| Boards are JSON Canvas files in the vault | An open format that Obsidian reads too. Cards point at notes, so nothing is copied; what another app wrote in the file is kept |
| Cards drawn flat, with the border of the app | A board is a table to work on, so it has no sky. Six colours come from the format and only tint the border |
| Selection bar always at the top of the board | What can be done is named in words, in one place, instead of hidden behind a right click |
| Only names when a board is seen from afar | Small text would be grey noise; names keep a readable size |
| Shapes stored as Advanced Canvas stores them | JSON Canvas has no shapes. Using the field of that Obsidian plugin (`styleAttributes.shape`) keeps them shapes there, and plain text cards everywhere else |
| Four shapes only: pill, circle, diamond, parallelogram | The ones a flow chart needs: start and end, a point, a choice, what comes in or goes out |
| Files brought to a board are copied next to it, in the vault | A card points at a file of the vault, so the board still works when the original is moved or deleted. A file that is already there and the same is reused |
| ⌘V on a board reads, in order: cards, files, a picture, then text | What was copied last in Ephemeris wins, a screenshot does not become its file name, and an address on its own becomes a link card |
| Only safe kinds of files open from a board | A board can come from someone else. Documents, pictures, sound, video and office files open; scripts, apps and web pages are shown in the Finder instead |
| A map in the corner, hidden on small windows | Clicking it moves the view. It is not read aloud, since the keyboard already pans and zooms. A button and the menu of a place hide it |
| ⌘D duplicates only on a board with cards chosen | Elsewhere ⌘D stays Today's note, so the shortcut people know does not change |
| The right click repeats the selection bar | The bar keeps every action in words; the menu brings them to the pointer, and ⇧F10 to the keyboard |
| Library: list, cards, status | Three questions: which one, what does it say, where does it stand. All read the same files; a status is a line in the note |
| Side bar: pages, then sections | What one opens every day comes before the tree of folders. The order belongs to the user: drag, or ⌥↑ and ⌥↓ |
| Favourites and own sections point at files | A note can be in several lists and stays in one folder. Removing it from a list never touches the file |
| The side bar stays open on the page it leads to | The way back must not disappear with the click |
| Icons for the four pages only: a house, a clock, a ticked box, two joined cards | They stand for a page and help the eye at the top of the list. Files have a name, so they need no icon |
| Badges only for a count or a kind | Open tasks, number of boards, archived notes, "board" beside a board. Nothing is marked as new |
| Properties at the top of the details, changed in place | What a note is comes before what it is linked to. Beside the page they are not shown a second time in the text |
| A type is one line, `type: project` | Any editor can read and change it. A type of the user lasts as long as a note carries it, so there is no list of types to look after |
| A type offers its fields empty and writes none | The file holds what was filled in, not a form |
| People are written as links | The project and the person then know each other, in the panel and in the galaxy |
| What the panel does not understand is shown as it stands | Rewriting the work of another app would break it. The button leads to its lines |
| A field writes when it is left, Escape gives back | No half-typed word in the file; leaving by a shortcut or quitting counts as leaving |
| Archive is a folder of the vault | It stays readable in any app. Its notes leave the lists and the galaxy, but links, search and one box bring them back |
| Tasks are read from the notes, never copied | One text, one truth. A task ticked by mistake stays in sight, struck through, until the page is left |
| Previous versions kept without asking | Nobody makes a copy before a mistake. They live in the settings of the Mac, not in the vault, so they are neither synced nor counted as notes |
| A version is shown by what would change | One chooses a moment for the sentence that was lost, not for its date. A board is compared by its cards, because its file says little to a reader |
| The text set aside in a conflict is kept first, then the choice is made | If the copy fails, nothing is chosen, so nothing is lost |
| Eight text sizes and eleven spaces, colours named by role | One change reaches the whole app. `tests/style.py` refuses a value outside the scales |
| Own labels on controls, with the shortcut beside the name | The label of the system comes late, cannot show a shortcut and looks foreign here. A name that is cut off gets one too |
| Panels as wide as the user wants, within limits | The page keeps at least 380 px. The edge also works with the arrow keys; a double click gives the usual width |
| Lists draw only the rows on screen | Ten thousand notes must cost no more than fifty |
| Home counts, it never says how you are doing | Each number is the vault as it is now and opens the notes it counts. No streaks or scores: a number with no question behind it is decoration |
| One search language everywhere | The search box, the library and collections read the same words, in English or French, so what is learnt once works in three places |
| Every note that fits is counted, twenty are shown | The rest is one click away in the library. A short list that hides the right note is worse than a long one |
| A collection is a kept search, not a folder | Notes stay where they are and can be in many collections. Nothing is written in the vault |
| Task dates as the Tasks plugin of Obsidian writes them | The line stays readable in any editor and in Obsidian itself. The app reads `[due:: ...]` too, and keeps the form it finds |
| The Collections section starts closed | Three empty hints one under the other push the files out of sight. It opens by itself with the first collection |
| No assistant, no sync, no shared editing | The app has no service behind it. A button for one would be a promise it cannot keep |
| Motion | Orbits turn slowly, like planets, inner ones faster. They rest when paused, when another app is in front, and under reduced motion |

Provisional, to be confirmed by the owner: the name "Ephemeris" and the icon (the dial).
