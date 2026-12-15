// Version du format de données et règle de compatibilité.
// Le format ne fait que grandir : une version peut ajouter des champs, jamais en retirer ni en changer le sens,
// et toute interface réécrit tels quels les champs qu'elle ne connaît pas.

export const VERSION_FORMAT = 2

// Champs d'une note qui restent lisibles quand elle est chiffrée, pour qu'elle garde sa place
// (espace, projet, note mère) et qu'un dépôt la reconnaisse sans connaître son code.
export const CHAMPS_CLAIRS = ['space', 'project', 'author', 'kind', 'parent', 'source', 'seen', 'noai']

// Met un espace au format courant. Sans effet sur un espace déjà à jour ; n'abaisse jamais la version.
export function migrer(espace) {
  if (!(espace.version >= VERSION_FORMAT)) espace.version = VERSION_FORMAT
  if (!Array.isArray(espace.projects)) espace.projects = []
  // 2.3 : l'Univers tourne dès l'arrivée. « Rotation à l'ouverture » valait « non » par défaut jusqu'à la 2.2 :
  // il passe à « oui » une seule fois (la marque `rotation23` le retient), puis l'utilisateur en fait ce qu'il veut.
  if (espace.prefs && !espace.prefs.rotation23) {
    espace.prefs.automatic = true
    espace.prefs.rotation23 = true
  }
  return espace
}
