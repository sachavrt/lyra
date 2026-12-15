// Ajouts du chantier « exploration » (2.3) admis dans les écrans qui existaient en 1.0 : même format que ../admis.mjs.
export const ADMIS = [
  // Bouton « Explorer » de l'en-tête de l'Univers, juste avant « Personnaliser » (filtres, liens d'une note, temps).
  // Tant qu'aucun filtre n'est actif, c'est le seul ajout de l'exploration à l'écran.
  /<button type="button" class="glass" data-a="explorer"[^>]*><svg [^>]*>.*?<\/svg>Explorer<\/button>/g,
]

// Identifiants des écrans dont l'image change à cause de ces ajouts (image réenregistrée à la fusion).
// Le bouton décale le sélecteur de collection vers la gauche : seul le bandeau de l'en-tête change.
export const UNIVERS = ['univers-galaxie', 'univers-sphere', 'univers-reseau', 'univers-palette-emeraude']
// La recherche et les réglages s'ouvrent par-dessus l'Univers : son en-tête se devine derrière le voile.
// (« reglages-misesajour », écran propre à la 2.0, a sa référence HTML dans reference-2.0 : elle contient l'en-tête
// de l'Univers tel qu'il était, sans le bouton, et le banc ne lui applique pas ADMIS. Elle est à réenregistrer à la fusion.)
export const DERRIERE_UNE_FENETRE = ['recherche', 'reglages-apparence', 'reglages-ecriture', 'reglages-confidentialite', 'reglages-donnees', 'reglages-misesajour']
// Images de référence réenregistrées à la fusion de la 2.3 (tests/parite/reference-2.0) : plus rien à excuser.
export const IMAGES = []
