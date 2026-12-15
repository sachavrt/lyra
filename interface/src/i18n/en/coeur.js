// Dictionnaire anglais — fragment « coeur » : barre latérale, listes, recherche, tâches, conversations,
// collections, fenêtres et confirmations, Réglages, mises à jour, enregistrement.
export default {
  // --- Mots comptés par pluriel() ---
  conversation: 'conversation',
  tâche: 'task',

  // --- Barre latérale et vues (vues/volet.js) ---
  Univers: 'Universe',
  'Toutes les notes': 'All notes',
  Journal: 'Journal',
  Tâches: 'Tasks',
  Conversations: 'Conversations',
  'Masquer le volet': 'Hide sidebar',
  'Afficher le volet': 'Show sidebar',
  'Nouvelle note': 'New note',
  Rechercher: 'Search',
  Corbeille: 'Trash',
  Réglages: 'Settings',
  Collections: 'Collections',
  'Créer une collection': 'Create a collection',
  'Modifier la collection': 'Edit collection',
  Favoris: 'Favorites',
  'Sans collection': 'No collection',

  // --- Titres de repli (donnees/acces.js) ---
  'Sans titre': 'Untitled',
  'Note privée': 'Private note',
  'Conversation privée': 'Private conversation',
  'Note Hors IA — indisponible': 'Off AI note — unavailable',
  'Conversation Hors IA — indisponible': 'Off AI conversation — unavailable',

  // --- Fenêtres (vues/fenetre.js) ---
  Fermer: 'Close',
  Annuler: 'Cancel',

  // --- Recherche (vues/recherche.js) ---
  'Code requis': 'Passcode required',
  'Clé indisponible': 'Key unavailable',
  // L'aperçu d'une note sans texte (à ne pas confondre avec le modèle de note du même nom).
  'apercu|Page vide': 'Empty page',
  'Note, conversation, mot-clé…': 'Note, conversation, keyword…',
  'Aucun résultat': 'No results',

  // --- Listes (vues/liste.js) ---
  'Nouvelle conversation': 'New conversation',
  'Écrire ce jour': 'Write entry',
  'Filtrer…': 'Filter…',
  'Toutes les étiquettes': 'All tags',
  'Dernière modification': 'Last modified',
  'Titre A–Z': 'Title A–Z',
  'Changer de présentation': 'Change layout',
  Conversation: 'Conversation',
  Privée: 'Private',
  Note: 'Note',
  Restaurer: 'Restore',
  'Supprimer définitivement': 'Delete permanently',
  'Corbeille vide': 'Trash is empty',
  'Rien ici pour le moment': 'Nothing here yet',

  // --- Tâches (vues/taches.js) ---
  Tâche: 'Task',
  'Nouvelle liste': 'New list',
  '{taches} à faire': '{taches} to do',
  'À faire': 'To do',
  Terminées: 'Done',
  'Terminer la tâche': 'Complete task',
  'Aucune tâche': 'No tasks',

  // --- Conversations (vues/conversation.js) ---
  'Conversation du {date}': 'Conversation on {date}',
  'Supprimer le message': 'Delete message',
  'Un fil pour tes pensées': 'A thread for your thoughts',
  'Les messages restent sur cet appareil.': 'Messages stay on this device.',
  'Protéger ce fil': 'Protect this thread',

  // --- Collections (vues/collections.js) ---
  'Nouvelle collection': 'New collection',
  'Nom de la collection': 'Collection name',
  'Retirer la collection': 'Remove collection',
  'Déplacer ses notes vers un projet…': 'Move its notes to a project…',
  Enregistrer: 'Save',

  // --- Actions, confirmations et toasts (vues/navigation.js) ---
  'Choisis un nom': 'Choose a name',
  'Les notes resteront dans Toutes les notes.': 'Its notes will stay in All notes.',
  Retirer: 'Remove',
  'Suppression définitive': 'Delete permanently',
  'Cette action est irréversible.': 'This cannot be undone.',
  Supprimer: 'Delete',
  'Retirer la protection': 'Remove protection',
  'Le contenu sera enregistré en clair et accessible sans code.':
    'The content will be saved unencrypted and readable without a code.',
  'Supprimer ce message': 'Delete this message',
  'Le message sera supprimé de ce fil.': 'The message will be deleted from this thread.',
  '{titre} · copie': '{titre} · copy',
  'Déplacé dans la corbeille': 'Moved to Trash',
  'Ajouter en fin de note': 'Add to the end of the note',
  'Échec de l’export': 'Export failed',
  'Export en clair': 'Unencrypted export',
  'Le fichier Markdown ne sera pas chiffré.': 'The Markdown file won’t be encrypted.',
  Exporter: 'Export',
  'Sauvegarde créée': 'Backup created',
  'Échec de la sauvegarde': 'Backup failed',
  'Remplacer cet espace': 'Replace this space',
  'Les données actuelles seront remplacées par les {n} éléments du fichier. Pense à les sauvegarder avant de continuer.':
    'Your current data will be replaced by the {n} items in the file. Remember to back it up before continuing.',
  Remplacer: 'Replace',
  'Retirer les exemples': 'Remove the samples',
  'Les exemples non modifiés iront dans la corbeille. Tes notes et les exemples que tu as modifiés seront conservés.':
    'Unedited samples will go to the trash. Your notes and the samples you edited will be kept.',

  // --- Réglages (reglages.js) ---
  Apparence: 'Appearance',
  Écriture: 'Writing',
  Confidentialité: 'Privacy',
  Données: 'Data',
  'Mises à jour': 'Updates',
  Langue: 'Language',
  'Nom de l’univers': 'Universe name',
  'Mon univers': 'My universe',
  Thème: 'Theme',
  Nuit: 'Night',
  Graphite: 'Graphite',
  Papier: 'Paper',
  Accent: 'Accent',
  'Au lancement': 'On launch',
  'Barre latérale': 'Sidebar',
  'Réinitialiser les réglages': 'Reset settings',
  Police: 'Font',
  'Taille du texte': 'Text size',
  'Largeur de page': 'Page width',
  Interligne: 'Line spacing',
  'Correction orthographique': 'Spell check',
  'Les meilleures idées commencent souvent par une question.': 'The best ideas often start with a question.',
  'Verrouiller en quittant Lyra': 'Lock when leaving Lyra',
  'Inactivité avant verrouillage': 'Idle time before locking',
  'Le cadenas protège chaque note ou conversation séparément. Quitter la page la verrouille immédiatement. Le contenu privé est exclu des recherches et de la carte. Les références dans les autres notes restent visibles.':
    'The padlock protects each note or conversation separately. Leaving the page locks it right away. Private content is left out of search and the map. References in other notes stay visible.',
  'Un code à quatre chiffres offre une protection limitée contre une attaque sur une copie du fichier. Active FileVault sur ton Mac.':
    'A four-digit code offers limited protection against an attack on a copy of the file. Turn on FileVault on your Mac.',
  '{elements} dans cet espace local, corbeille comprise. La sauvegarde inclut les images et conserve le chiffrement des éléments privés.':
    '{elements} in this local space, including the trash. The backup includes images and keeps private items encrypted.',
  'Sauvegarder tout l’espace': 'Back up the whole space',
  'Restaurer une sauvegarde': 'Restore a backup',
  'Importer des fichiers Markdown ou texte': 'Import Markdown or text files',
  'Importer un export Notion': 'Import a Notion export',
  'Afficher le fichier dans le Finder': 'Show the file in Finder',
  'Retirer les notes d’exemple': 'Remove the sample notes',
  'Impossible de lire les versions installées.': 'Unable to read the installed versions.',

  // --- Mises à jour (misesajour.js) ---
  'maj|Recherche…': 'Checking…',
  'Mises à jour indisponibles hors de l’app.': 'Updates are unavailable outside the app.',
  'Lyra {version} est disponible': 'Lyra {version} is available',
  'Tes notes sont sauvegardées avant l’installation.': 'Your notes are backed up before installing.',
  'Installer la mise à jour': 'Install update',
  'Lyra est à jour.': 'Lyra is up to date.',
  'Rechercher une mise à jour': 'Check for updates',
  'Revenir à la version précédente': 'Go back to the previous version',
  'Revenir à la version précédente ({version})': 'Go back to the previous version ({version})',
  Historique: 'History',
  'Version {version}': 'Version {version}',

  // --- Enregistrement et démarrage (donnees/enregistrement.js, principal.js) ---
  'Enregistrement…': 'Saving…',
  'Enregistré sur ce Mac': 'Saved on this Mac',
  'Échec de l’enregistrement. Exportez une sauvegarde dans les réglages. {erreur}':
    'Saving failed. Export a backup from Settings. {erreur}',
  'Impossible d’ouvrir l’espace Lyra. Le fichier existant est conservé. {erreur}':
    'Unable to open the Lyra space. The existing file is kept. {erreur}',
  'Réparé à l’ouverture : {notes}': 'Repaired on opening: {notes}',

  // --- Récupération (vues/recuperation.js) ---
  'Lyra n’arrive pas à lire tes notes': 'Lyra can’t read your notes',
  'Le fichier de tes notes est introuvable': 'Your notes file is missing',
  'Le fichier de tes notes est abîmé. Rien n’a été modifié. Tu peux reprendre une sauvegarde : le fichier abîmé sera gardé à côté, dans le dossier des sauvegardes.':
    'Your notes file is damaged. Nothing has been changed. You can go back to a backup: the damaged file will be kept next to it, in the backups folder.',
  'Lyra ne trouve plus le fichier de tes notes, mais des sauvegardes sont là. Rien n’a été modifié. Reprends une sauvegarde, ou commence un nouvel espace.':
    'Lyra can’t find your notes file anymore, but backups are there. Nothing has been changed. Go back to a backup, or start a new space.',
  Sauvegardes: 'Backups',
  'Aucune sauvegarde trouvée.': 'No backup found.',
  Illisible: 'Unreadable',
  'Lecture…': 'Reading…',
  Restaurer: 'Restore',
  'Restaurer cette sauvegarde': 'Restore this backup',
  'Afficher le dossier dans le Finder': 'Show the folder in Finder',
  'Commencer un nouvel espace': 'Start a new space',
  'Revenir à la version précédente de Lyra ({version})': 'Go back to the previous version of Lyra ({version})',
  'Si le problème est apparu juste après une mise à jour, reviens d’abord à la version précédente.':
    'If the problem appeared right after an update, go back to the previous version first.',
  '{n} Ko': '{n} KB',
  '{n} Mo': '{n} MB',
  'Cette sauvegarde n’a pas pu être lue. {erreur}': 'This backup could not be read. {erreur}',
  'La sauvegarde n’a pas pu être restaurée. Rien n’a été modifié. {erreur}': 'The backup could not be restored. Nothing has been changed. {erreur}',
  'Sauvegarde restaurée': 'Backup restored',
  'Le fichier abîmé n’a pas pu être copié': 'The damaged file could not be copied',
  'Si tu continues, il sera remplacé par la sauvegarde et ne pourra peut-être plus être récupéré. {erreur}':
    'If you continue, it will be replaced by the backup and may not be recoverable. {erreur}',
  'Restaurer quand même': 'Restore anyway',
  'Notes mises de côté': 'Notes set aside',
  'Notes mises de côté ({n})': 'Notes set aside ({n})',
  'Mis de côté à l’ouverture, car illisibles : {elements}. Rien n’est perdu : ils restent dans le fichier de tes notes, mais Lyra ne peut pas les afficher. Exporte-les pour les garder ou les faire réparer.':
    'Set aside on opening because unreadable: {elements}. Nothing is lost: they stay in your notes file, but Lyra can’t display them. Export them to keep them or have them repaired.',
  'Réparé à l’ouverture (une date, un titre ou des étiquettes illisibles) : {notes}. La version d’origine est gardée ici aussi.':
    'Repaired on opening (an unreadable date, title or tags): {notes}. The original version is kept here too.',
  'Le fichier d’origine a été copié dans le dossier des sauvegardes avant toute modification.':
    'The original file was copied to the backups folder before any change.',
  'Le fichier d’origine n’a pas pu être copié dans les sauvegardes : exporte ces éléments maintenant.':
    'The original file could not be copied to the backups: export these items now.',
  Exporter: 'Export',
  'Export créé': 'Export created',
  'Échec de l’export': 'Export failed',
}
