# Ephemeris

Vos notes et votre calendrier dans un même ciel, sur macOS. Vos notes sont de simples fichiers Markdown dans un dossier que vous choisissez, et elles tournent autour de votre note d'accueil comme une galaxie en 3D.

*[Read in English](README.md)*

![La galaxie : chaque note est une étoile, chaque dossier a sa bande d'orbites](docs/galaxy-fr.jpg)

## Télécharger

1. Prenez `Ephemeris-1.6.zip` dans la [dernière version](https://github.com/zrlxdev/ephemeris/releases/latest) et ouvrez-le.
2. Placez **Ephemeris** dans votre dossier Applications et ouvrez-la.
3. macOS la bloque la première fois, car l'app n'est pas enregistrée auprès d'Apple (il faut pour cela un compte développeur payant). Ouvrez **Réglages Système**, puis **Confidentialité et sécurité**, descendez jusqu'au message sur Ephemeris et cliquez sur **Ouvrir quand même**. C'est à faire une seule fois.

Si vous préférez ne pas ouvrir une app qu'Apple n'a pas contrôlée, vous pouvez la compiler vous-même : voir plus bas.

Il faut macOS 14 ou plus récent. Fonctionne sur les processeurs Apple et Intel (testée sur Apple seulement).

## Ce qu'elle fait

- **Notes** : Markdown avec `[[liens]]`, étiquettes, tâches, tableaux et encadrés. Un coffre Obsidian s'ouvre tel quel, sans ses extensions. Renommer une note met à jour les liens vers elle.
- **Types et propriétés** : une note peut être un projet, une personne, une ressource, un concept, ou un type à vous. Le statut, les dates, les personnes et les autres noms se modifient à côté de la note et sont écrits en lignes simples en haut du fichier.
- **Galaxie** : tout le coffre, ou seulement les notes autour d'une note. Les étoiles les plus vives ont le plus de liens. Quatre dispositions : orbites, forces, cercle, arbre. Pointez une étoile pour lire son début, faites un clic droit pour ses actions, maintenez ⌥ et glissez d'une étoile à une autre pour lier deux notes. Dans la disposition par forces, une étoile déplacée reste là où vous la laissez. Taille, épaisseur, noms et forces se règlent dans le panneau latéral.
- **Tableaux** : disposez notes, images, documents PDF et liens web en cartes. Glissez des fichiers depuis le Finder ou collez-les, reliez les cartes par des flèches, groupez, alignez et dupliquez-les, dessinez des formes simples, et repérez-vous avec une mini-carte. Enregistrés en JSON Canvas, un format ouvert.
- **Accueil** : la journée et ses événements, les tâches en retard ou de la semaine, là où vous en étiez, vos collections, et le coffre en chiffres, chacun ouvrant ce qu'il compte.
- **Rechercher** (⌘K) : toutes les notes qui correspondent, la plus pertinente en premier, avec les mots surlignés. Écrivez `"une expression"`, `-mot` pour en exclure un, `#étiquette`, `dossier:`, `type:`, `statut:` ou `est:tâche`. Commencez par `>` (ou appuyez sur ⇧⌘P) pour les commandes seules.
- **Bibliothèque** : les mêmes notes en liste, en cartes, ou en colonnes par statut, trouvées avec les mêmes mots. Gardez une recherche comme **collection**, par exemple `type:projet statut:"en cours"`, et retrouvez-la dans la barre latérale avec son nombre.
- **Barre latérale** : accueil, note du jour, tâches et tableaux, puis favoris, collections, fichiers récents, vos propres sections et les archives, dans l'ordre que vous voulez.
- **Tâches** : toutes les tâches ouvertes du coffre sur une page, par note ou par date. En cocher une la coche dans sa note. Une date s'écrit dans la ligne comme le module Tasks d'Obsidian l'écrit (`📅 2026-12-24`).
- **Versions précédentes** : avant d'écrire par-dessus une note ou un tableau, son texte est gardé. Vous voyez ce qui a changé et vous pouvez le restaurer.
- **Calendrier** : les calendriers de votre Mac (iCloud, Google, Outlook, Exchange) ou n'importe quelle adresse iCal. Écrivez une note sur un événement depuis l'événement lui-même.
- **Français et anglais**. L'app suit la langue du Mac. Pour choisir : Réglages (⌘,), puis Langue. Si l'app est en anglais : Setup, puis Language.

![La bibliothèque : les notes en colonnes par statut](docs/library-fr.jpg)

## Vos données

- Les notes et les tableaux restent dans votre dossier. Aucun compte, aucun serveur, aucune statistique.
- L'app va sur internet dans deux cas seulement : pour lire les adresses de calendrier que vous ajoutez, et pour afficher une image quand une note en cite une sur le web (`https://`).
- Les réglages et les adresses de calendrier sont dans `~/Library/Application Support/Ephemeris`, hors de vos notes.
- Une note supprimée va dans la corbeille de macOS.
- Les versions précédentes sont au même endroit : une toutes les 5 minutes au plus pendant que vous écrivez, puis une par jour, pendant 90 jours.

Elles sont sur le même Mac que vos notes, donc elles ne remplacent pas une sauvegarde. Il n'y a pas encore de synchronisation. Gardez votre dossier de notes dans vos sauvegardes habituelles.

## La compiler vous-même

Il faut les outils en ligne de commande d'Apple (`xcode-select --install`). Rien d'autre n'est installé ni téléchargé.

```sh
sh build.sh
```

`Ephemeris.app` apparaît dans le dossier. macOS ne bloque pas une app compilée sur le même Mac.

Les dossiers du code et les tests sont décrits dans la [page en anglais](README.md#work-on-the-code).

## Licence

Aucune pour l'instant. Vous pouvez lire le code et utiliser l'app ; demandez avant de réutiliser le code ailleurs.
