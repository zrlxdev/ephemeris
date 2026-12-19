// Notes written into a vault that Ephemeris has just created, in the language of the app.
const EN = {
  'Welcome.md': `# Welcome

Ephemeris keeps your notes and your calendar in one sky. Everything you write is a plain Markdown file in the folder you chose, so any other editor can open it.

## First steps

- [ ] Press **⌘E** to switch this page between reading and writing
- [ ] Press **⌘D** to open today's note
- [ ] Follow [[Connect a calendar]] to bring your events in
- [ ] Press **⌘1** to see the galaxy and find this note
- [ ] Press **⇧⌘B** to lay notes out on a board

Then read [[Links and the galaxy]], or keep [[Writing guide]] nearby while you write.
`,
  'Guide/Links and the galaxy.md': `# Links and the galaxy

Type two square brackets to link a note: \`[[Welcome]]\`. A list of your notes appears while you type.

- A link to a note that does not exist yet is fine. Click it to create the note. Try [[My first project]].
- \`[[Welcome|start here]]\` shows other words: [[Welcome|start here]].
- \`[[Writing guide#Lists]]\` goes to a heading: [[Writing guide#Lists]].

The panel on the right draws the notes around the one you are reading and lists those that point to it. It also finds notes that name it without a link. When you rename a note, links to it are updated.

In the **galaxy**, every note is a star that turns around your home note: the one called Home, Index or Welcome at the top of the vault. Each folder has its own band of orbits, and belts of dust mark the limits. The more links a note has, the brighter it is. Hollow stars are notes you linked but have not written yet.

Drag to turn the galaxy, scroll to zoom, click a star to fly to it. Press **H** to hide the information and **Space** to stop the orbits. Press **⇧⌘G** in a note to see the galaxy from there: each orbit is one link further away.

Press **L** to change the layout: orbits, forces, a circle or a tree. Point at a star to read the start of its note, and right-click it for what can be done. Hold **⌥** and drag from one star to another to link the two notes. In the forces layout, a star you drag stays where you leave it. The details panel, on the right, holds the size of the stars, the thickness of the links, how many names are shown, and the forces.

## Types and properties

A note can be a project, a person, a resource, a concept, or a type of your own. Press **⌥⌘N** to write one, or choose the type at the top of the panel on the right. The fields below it are the properties of the note: a status, dates, people, anything you add.

They are written as plain lines at the top of the file, so other editors can read and change them. Under **Other names**, give a note the names people really use: links and search find it by each of them.

## Boards and library

A **board** (⌘4) is a free space: add notes as cards, write on it, join cards and group them. A card shows the real note, so moving or removing it never changes the note.

Drop pictures and PDF documents from the Finder, or paste them: they are copied into the vault, next to the board. A right click shows what can be done at that place.

The **library** (⌘5) shows every note as a list, as cards, or in columns by status. The status is a property at the top of the note. Drag a card to another column to change it.

In the library and in ⌘K, write \`#idea\`, \`folder:Work\`, \`type:project\`, \`status:doing\`, \`"a phrase"\` or \`-word\`. Save as collection keeps such a search in the side bar.
`,
  'Guide/Connect a calendar.md': `# Connect a calendar

Press **⌘,** to open **Setup**, or use **Calendars** at the bottom of the file list.

## Calendars on this Mac

Ephemeris reads the accounts you added to macOS: iCloud, Google, Outlook, Exchange and others. New events you create here are saved to them. To add an account, open System Settings, then Internet Accounts.

## Calendars from your browser

Setup opens the right page of Google, Outlook or iCloud in your browser and shows which address to copy. Paste it in Setup and the calendar connects. Any other service that gives an iCal address works too. Linked calendars are read only and refresh every 15 minutes.

## Notes for events

Click an event, then **Write a note**. The note is linked to the day it happens, so it also takes its place in the galaxy. See [[Links and the galaxy]].
`,
  'Guide/Writing guide.md': `# Writing guide

## Text

\`**bold**\` gives **bold**, \`*italic*\` gives *italic*, \`==marked==\` gives ==marked==. Tags start with a hash: #guide

## Lists

- Start a line with a dash
  - Press Tab to nest
- [ ] \`- [ ]\` makes a task
- [x] Click the box to check it

## Blocks

> A line that starts with > is a quote.

> [!note] Callout
> Obsidian callouts are displayed too.

| Key | Action |
| --- | --- |
| ⌘K | Find notes and commands |
| ⇧⌘P | Run a command |
| ⇧⌘H | Home |
| ⌘E | Read or write |
| ⌘D | Today's note |
| ⌘N | New note |
| ⌘[ and ⌘] | Back and forward |

Back to [[Welcome]].
`,
};

const FR = {
  'Bienvenue.md': `# Bienvenue

Ephemeris réunit vos notes et votre calendrier dans un même ciel. Tout ce que vous écrivez est un simple fichier Markdown dans le dossier que vous avez choisi, donc n'importe quel autre éditeur peut l'ouvrir.

## Premiers pas

- [ ] Appuyez sur **⌘E** pour passer cette page de la lecture à l'écriture
- [ ] Appuyez sur **⌘D** pour ouvrir la note du jour
- [ ] Suivez [[Connecter un calendrier]] pour voir vos événements
- [ ] Appuyez sur **⌘1** pour voir la galaxie et y trouver cette note
- [ ] Appuyez sur **⇧⌘B** pour disposer des notes sur un tableau

Lisez ensuite [[Les liens et la galaxie]], ou gardez [[Guide d'écriture]] sous la main pendant que vous écrivez.
`,
  'Guide/Les liens et la galaxie.md': `# Les liens et la galaxie

Tapez deux crochets ouvrants pour lier une note : \`[[Bienvenue]]\`. La liste de vos notes apparaît pendant que vous tapez.

- Un lien vers une note qui n'existe pas encore convient très bien. Cliquez dessus pour créer la note. Essayez avec [[Mon premier projet]].
- \`[[Bienvenue|commencer ici]]\` affiche d'autres mots : [[Bienvenue|commencer ici]].
- \`[[Guide d'écriture#Listes]]\` mène à un titre : [[Guide d'écriture#Listes]].

Le panneau de droite dessine les notes autour de celle que vous lisez et liste celles qui y renvoient. Il trouve aussi les notes qui la citent sans lien. Quand vous renommez une note, les liens vers elle sont mis à jour.

Dans la **galaxie**, chaque note est une étoile qui tourne autour de votre note d'accueil : celle qui s'appelle Accueil, Index ou Bienvenue au premier niveau du coffre. Chaque dossier a sa propre bande d'orbites, et des ceintures de poussière marquent les limites. Plus une note a de liens, plus elle est vive. Les étoiles creuses sont des notes que vous avez liées sans les avoir encore écrites.

Faites glisser pour tourner la galaxie, défiler pour zoomer, cliquez sur une étoile pour voler vers elle. Appuyez sur **H** pour masquer les informations et sur **Espace** pour arrêter les orbites. Appuyez sur **⇧⌘G** dans une note pour voir la galaxie depuis cette note : chaque orbite est un lien plus loin.

Appuyez sur **L** pour changer de disposition : orbites, forces, cercle ou arbre. Pointez une étoile pour lire le début de sa note, et faites un clic droit pour voir ce qu'on peut en faire. Maintenez **⌥** et glissez d'une étoile à une autre pour lier les deux notes. Dans la disposition par forces, une étoile que vous déplacez reste là où vous la laissez. Le panneau des détails, à droite, règle la taille des étoiles, l'épaisseur des liens, le nombre de noms affichés et les forces.

## Types et propriétés

Une note peut être un projet, une personne, une ressource, un concept, ou un type à vous. Appuyez sur **⌥⌘N** pour en écrire une, ou choisissez le type en haut du panneau de droite. Les champs en dessous sont les propriétés de la note : un statut, des dates, des personnes, tout ce que vous ajoutez.

Elles sont écrites en lignes simples en haut du fichier, donc les autres éditeurs peuvent les lire et les changer. Dans **Autres noms**, donnez à une note les noms que l'on emploie vraiment : les liens et la recherche la trouvent par chacun d'eux.

## Tableaux et bibliothèque

Un **tableau** (⌘4) est un espace libre : ajoutez-y des notes sous forme de cartes, écrivez dessus, reliez les cartes et groupez-les. Une carte montre la vraie note, donc la déplacer ou la retirer ne change jamais la note.

Déposez des images et des documents PDF depuis le Finder, ou collez-les : ils sont copiés dans le coffre, à côté du tableau. Un clic droit montre ce qui peut se faire à cet endroit.

La **bibliothèque** (⌘5) montre toutes les notes en liste, en cartes, ou en colonnes par statut. Le statut est une propriété en haut de la note. Faites glisser une carte vers une autre colonne pour le changer.

Dans la bibliothèque et avec ⌘K, écrivez \`#idée\`, \`dossier:Travail\`, \`type:projet\`, \`statut:"en cours"\`, \`"une expression"\` ou \`-mot\`. Garder comme collection met une telle recherche dans la barre latérale.
`,
  'Guide/Connecter un calendrier.md': `# Connecter un calendrier

Appuyez sur **⌘,** pour ouvrir les **Réglages**, ou utilisez **Calendriers** en bas de la liste des fichiers.

## Calendriers de ce Mac

Ephemeris lit les comptes que vous avez ajoutés à macOS : iCloud, Google, Outlook, Exchange et d'autres. Les événements que vous créez ici y sont enregistrés. Pour ajouter un compte, ouvrez Réglages Système, puis Comptes Internet.

## Calendriers depuis votre navigateur

Les Réglages ouvrent la bonne page de Google, Outlook ou iCloud dans votre navigateur et montrent quelle adresse copier. Collez-la dans les Réglages et le calendrier se connecte. Tout autre service qui donne une adresse iCal fonctionne aussi. Les calendriers ajoutés par lien sont en lecture seule et s'actualisent toutes les 15 minutes.

## Des notes pour vos événements

Cliquez sur un événement, puis sur **Écrire une note**. La note est liée au jour de l'événement, donc elle prend aussi sa place dans la galaxie. Voir [[Les liens et la galaxie]].
`,
  "Guide/Guide d'écriture.md": `# Guide d'écriture

## Texte

\`**gras**\` donne **gras**, \`*italique*\` donne *italique*, \`==surligné==\` donne ==surligné==. Les étiquettes commencent par un dièse : #guide

## Listes

- Commencez une ligne par un tiret
  - Appuyez sur Tab pour décaler
- [ ] \`- [ ]\` fait une tâche
- [x] Cliquez sur la case pour la cocher

## Blocs

> Une ligne qui commence par > est une citation.

> [!note] Encadré
> Les encadrés d'Obsidian s'affichent aussi.

| Touche | Action |
| --- | --- |
| ⌘K | Rechercher des notes et des commandes |
| ⇧⌘P | Lancer une commande |
| ⇧⌘H | Accueil |
| ⌘E | Lire ou écrire |
| ⌘D | Note du jour |
| ⌘N | Nouvelle note |
| ⌘[ et ⌘] | Retour et suivant |

Retour à [[Bienvenue]].
`,
};

// The first page of each list is the one that opens.
export const starter = language => (language === 'fr' ? FR : EN);
