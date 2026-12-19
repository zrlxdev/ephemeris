import Foundation

/// The language of the app, and the French words of the Mac side: menus, panels and messages.
/// English is the source: a sentence is its own key. The page keeps its own words in web/js/fr.js.
enum Words {
    private(set) static var language = "en"

    /// `auto` follows the Mac, or the language picked for this app in System Settings.
    static func choose(_ choice: String) {
        #if !DEV_TOOLS
        // The panels and errors that come from macOS follow this key from the next launch. Test builds leave it alone.
        if choice != "auto" { UserDefaults.standard.set([choice], forKey: "AppleLanguages") } else if choice != last { UserDefaults.standard.removeObject(forKey: "AppleLanguages") }
        #endif
        last = choice
        let wanted = choice == "auto" ? UserDefaults.standard.stringArray(forKey: "AppleLanguages") ?? [] : [choice]
        language = wanted.lazy.map { String($0.prefix(2)) }.first { ["en", "fr"].contains($0) } ?? "en"
    }
    // At launch `auto` removes nothing: the key may come from System Settings.
    private static var last = "auto"

    static let french: [String: String] = [
        // Menus
        "About Ephemeris": "À propos d'Ephemeris", "Setup...": "Réglages...", "Hide Ephemeris": "Masquer Ephemeris", "Hide Others": "Masquer les autres", "Show All": "Tout afficher", "Quit Ephemeris": "Quitter Ephemeris",
        "File": "Fichier", "New Note": "Nouvelle note", "New Project, Person or Other Type...": "Nouveau projet, personne ou autre type...", "Edit Properties": "Modifier les propriétés", "Today's Note": "Note du jour", "New Folder...": "Nouveau dossier...", "New Event...": "Nouvel événement...", "New Board...": "Nouveau tableau...",
        "Open Vault...": "Ouvrir un coffre...", "Create Vault...": "Créer un coffre...", "Show Vault in Finder": "Afficher le coffre dans le Finder", "Rename Note...": "Renommer la note...", "Move Note...": "Déplacer la note...", "Move Note to Trash": "Placer la note dans la corbeille", "Previous Versions...": "Versions précédentes...", "Add to or Remove from Favourites": "Ajouter aux favoris ou en retirer", "Archive Note": "Archiver la note", "Close Window": "Fermer la fenêtre",
        "Edit": "Édition", "Undo": "Annuler", "Redo": "Rétablir", "Cut": "Couper", "Copy": "Copier", "Paste": "Coller", "Select All": "Tout sélectionner",
        "View": "Présentation", "Galaxy": "Galaxie", "Notes": "Notes", "Calendar": "Calendrier", "Boards": "Tableaux", "Library": "Bibliothèque", "Switch Between Read and Write": "Passer de la lecture à l'écriture",
        "Show or Hide Files": "Afficher ou masquer les fichiers", "Show or Hide Details": "Afficher ou masquer les détails", "Zoom In": "Zoom avant", "Zoom Out": "Zoom arrière", "Actual Size": "Taille réelle",
        "Go": "Aller", "Find Notes and Commands...": "Rechercher des notes et des commandes...", "Run a Command...": "Lancer une commande...", "Home": "Accueil", "Back": "Retour", "Forward": "Suivant", "Explore Around This Note": "Explorer autour de cette note",
        "Window": "Fenêtre", "Minimize": "Placer dans le Dock", "Zoom": "Réduire/agrandir", "Enter Full Screen": "Activer le mode plein écran", "Help": "Aide", "Keyboard Shortcuts": "Raccourcis clavier",
        // Panels and the question before quitting
        "Choose a folder of Markdown notes. An Obsidian vault works as it is.": "Choisissez un dossier de notes Markdown. Un coffre Obsidian fonctionne tel quel.", "Open vault": "Ouvrir le coffre", "My vault": "Mon coffre", "Vault name:": "Nom du coffre :",
        "Ephemeris creates this folder and keeps your notes in it.": "Ephemeris crée ce dossier et y garde vos notes.", "Create vault": "Créer le coffre",
        "A note has not been saved": "Une note n'a pas été enregistrée", "Its latest changes could not be written to the vault. If you quit now, they are lost.": "Ses dernières modifications n'ont pas pu être écrites dans le coffre. Si vous quittez maintenant, elles sont perdues.",
        "Keep Ephemeris open": "Garder Ephemeris ouverte", "Quit and lose changes": "Quitter et perdre les modifications", "This Mac": "Ce Mac", "Untitled event": "Événement sans titre",
        // Files
        "{0} already exists. Open it as a vault, or choose another name.": "{0} existe déjà. Ouvrez-le comme coffre, ou choisissez un autre nom.", "No vault is open.": "Aucun coffre n'est ouvert.",
        "The vault folder is missing: {0}": "Le dossier du coffre est introuvable : {0}", "This name cannot be used: {0}": "Ce nom ne peut pas être utilisé : {0}", "This file is outside the vault.": "Ce fichier est en dehors du coffre.", "Notes must end in .md and boards in .canvas": "Les notes doivent finir par .md et les tableaux par .canvas",
        "The vault folder cannot be read. Check its permissions in Finder.": "Le dossier du coffre ne peut pas être lu. Vérifiez ses autorisations dans le Finder.", "{0} already exists here.": "{0} existe déjà ici.", "{0} already exists there.": "{0} existe déjà à cet endroit.", "A folder named {0} already exists here.": "Un dossier nommé {0} existe déjà ici.",
        "This version is no longer there.": "Cette version n'est plus là.",
        "{0} could not be copied into the vault.": "{0} n'a pas pu être copié dans le coffre.", "Pasted picture {0}": "Image collée {0}",
        "Choose pictures, PDF documents or other files. They are copied into the vault, next to the board.": "Choisissez des images, des documents PDF ou d'autres fichiers. Ils sont copiés dans le coffre, à côté du tableau.", "Add to the board": "Ajouter au tableau",
        "{0} is not in the vault any more.": "{0} n'est plus dans le coffre.", "Ephemeris does not open this kind of file from a board. Show it in the Finder instead.": "Ephemeris n'ouvre pas ce genre de fichier depuis un tableau. Affichez-le plutôt dans le Finder.", "This vault is no longer there.": "Ce coffre n'est plus là.",
        // Calendars
        "Ephemeris has no access to your calendars.": "Ephemeris n'a pas accès à vos calendriers.", "This calendar is read only. Pick another one.": "Ce calendrier est en lecture seule. Choisissez-en un autre.", "The event must end after it starts.": "L'événement doit finir après son début.",
        "This is not a calendar address. It should start with https:// or webcal://": "Ce n'est pas une adresse de calendrier. Elle doit commencer par https:// ou webcal://", "Only secure addresses work here (https:// or webcal://).": "Seules les adresses sécurisées fonctionnent ici (https:// ou webcal://).",
        "This Mac is offline.": "Ce Mac est hors ligne.", "No server answers at {0}.": "Aucun serveur ne répond à {0}.", "The calendar server took too long to answer.": "Le serveur du calendrier a mis trop de temps à répondre.", "The calendar could not be downloaded: {0}": "Le calendrier n'a pas pu être téléchargé : {0}",
        "This calendar is private. Copy its secret or published iCal address instead.": "Ce calendrier est privé. Copiez plutôt son adresse iCal secrète ou publiée.", "There is no calendar at this address any more.": "Il n'y a plus de calendrier à cette adresse.", "The calendar server answered with error {0}.": "Le serveur du calendrier a répondu par l'erreur {0}.",
        "This calendar is larger than 20 MB.": "Ce calendrier dépasse 20 Mo.", "This address opens a web page, not a calendar. Look for the iCal or .ics address.": "Cette adresse ouvre une page web, pas un calendrier. Cherchez l'adresse iCal ou .ics.",
        "This calendar is already connected.": "Ce calendrier est déjà connecté.", "This calendar is no longer connected.": "Ce calendrier n'est plus connecté.", "This link cannot be opened.": "Ce lien ne peut pas être ouvert.",
        // Requests the page never makes in normal use
        "Missing value: {0}": "Valeur manquante : {0}", "Unknown action: {0}": "Action inconnue : {0}", "Invalid date range.": "Période non valide.", "Unknown settings pane.": "Panneau de réglages inconnu.", "Unknown language.": "Langue inconnue.",
    ]
}

func say(_ text: String, _ values: String...) -> String { fill(text, values) }

func fill(_ text: String, _ values: [String]) -> String {
    var out = text
    if Words.language == "fr", let french = Words.french[text] {
        // A fixed space before high punctuation, so that it never starts a line.
        out = french.replacingOccurrences(of: " :", with: "\u{a0}:").replacingOccurrences(of: " ?", with: "\u{a0}?")
    }
    for (i, value) in values.enumerated() { out = out.replacingOccurrences(of: "{\(i)}", with: value) }
    return out
}
