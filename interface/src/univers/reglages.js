// Formes et réglages de l'Univers. Ce fichier ne dépend de rien : il est lu par les réglages par défaut
// (donnees/exemples.js) et par la validation de l'espace (donnees/format.js).

// Les formes de la galaxie, dans l'ordre de `prefs.shape` : [icône, nom français, identifiant anglais].
// Les trois premières viennent de la 1.0. L'identifiant sert aux noms de fichiers (captures) et ne s'affiche pas.
// Les cinq suivantes sont placées par univers/formes.js (une fonction par identifiant).
export const FORMES = [
  ['Orbit', 'Galaxie', 'galaxy'],
  ['Earth', 'Sph\xE8re', 'sphere'],
  ['Network', 'R\xE9seau', 'network'],
  ['Brain', 'Cerveau', 'brain'],
  ['TreeDeciduous', 'Arbre', 'tree'],
  ['Archipelago', 'Archipel', 'archipelago'],
  ['Dna', 'Double h\xE9lice', 'helix'],
  ['Constellation', 'Constellations', 'constellations'],
]

// La barre du bas de l'Univers : les formes qui y ont leur bouton (leur rang dans FORMES), toujours rangées dans
// l'ordre de FORMES. Par défaut, les trois formes de la 1.0 ; elle se compose dans le panneau « Formes » (+ et −).
// Une barre n'est jamais modifiée sur place : celle des réglages par défaut est partagée.
export const BARRE_DEFAUT = [0, 1, 2]
export const barreValide = (barre) =>
  Array.isArray(barre) && barre.every((rang, k) => Number.isInteger(rang) && rang >= 0 && rang < FORMES.length && barre.indexOf(rang) === k)
export const barreDe = (prefs) => [...(barreValide(prefs?.dock) ? prefs.dock : BARRE_DEFAUT)].sort((a, b) => a - b)
export const basculerBarre = (barre, rang) => (barre.includes(rang) ? barre.filter((autre) => autre !== rang) : [...barre, rang].sort((a, b) => a - b))

// La fluidité de la rotation, au choix de l'utilisateur : 60 images par seconde (fluide) ou 30 (légère, environ
// moitié moins de charge). Ce n'est ni un curseur ni une affaire de goût : elle ne fait pas partie des ambiances.
export const FLUIDITES = [60, 30]

// Réglages ajoutés par la 2.3 : valeur par défaut, valeurs permises (listes) et bornes (curseurs).
// Une valeur par défaut doit redonner exactement le rendu de la 1.0.
//   glow          éclat des étoiles (halo), en pourcentage du halo de la 1.0
//   starSize      taille des étoiles, en pourcentage
//   spread        écartement des notes autour du centre de leur groupe, en pourcentage
//   linkWidth     épaisseur des liens, en pourcentage
//   depth         profondeur 3D (perspective), en pourcentage ; 0 : vue à plat
//   speed         vitesse de la rotation automatique : ×1 est celle de la 1.0, jamais plus lent
//   liveBackdrop  fond animé (les étoiles lointaines dérivent et scintillent) ou fixe
//   eco           mode économie d'énergie : moins d'images par seconde, pas de poussière
export const DEFAUTS_UNIVERS = {
  glow: 100,
  starSize: 100,
  spread: 100,
  linkWidth: 100,
  depth: 100,
  speed: 1,
  liveBackdrop: false,
  eco: false,
}
// Les deux réglages par oui ou non n'ont ni liste ni bornes : la validation de l'espace vérifie leur type.
export const VALEURS_UNIVERS = {}
export const BORNES_UNIVERS = {
  glow: [0, 200],
  starSize: [50, 200],
  spread: [60, 160],
  linkWidth: [50, 300],
  depth: [0, 200],
  speed: [1, 8],
}
// Le pas de chaque curseur du panneau « Personnaliser ».
export const PAS_UNIVERS = { glow: 5, starSize: 5, spread: 5, linkWidth: 10, depth: 5, speed: 0.1 }

// Les ambiances : des préréglages qui posent d'un coup les réglages d'apparence du panneau « Personnaliser ».
// Une ambiance ne touche ni à « Rotation à l'ouverture » ni au mode économie d'énergie, qui ne sont pas affaire de goût.
// Chaque ambiance ne dit que ce qui la distingue des réglages par défaut ; « Par défaut » ne s'en distingue en rien.
export const REGLAGES_AMBIANCE = ['palette', 'dust', 'lines', 'labels', 'stars', 'glow', 'starSize', 'spread', 'linkWidth', 'depth', 'speed', 'liveBackdrop']
export const AMBIANCES = [
  ['Par d\xE9faut', {}],
  ['Nuit calme', { palette: 'Argent', dust: 40, lines: 35, glow: 70, starSize: 90, linkWidth: 70, liveBackdrop: true }],
  ['Grand \xE9clat', { palette: 'Aurore', dust: 100, lines: 85, glow: 160, starSize: 125, linkWidth: 160, depth: 140, speed: 2, liveBackdrop: true }],
  ['\xC9pure', { dust: 0, lines: 45, glow: 45, starSize: 90, linkWidth: 60, depth: 60, stars: false }],
]

// Les valeurs que pose une ambiance, à partir des réglages par défaut de l'espace.
export const valeursAmbiance = (nom, defauts) => {
  const ambiance = AMBIANCES.find((a) => a[0] === nom)
  return ambiance ? { ...Object.fromEntries(REGLAGES_AMBIANCE.map((cle) => [cle, defauts[cle]])), ...ambiance[1] } : null
}

// L'ambiance que forment les réglages courants, ou '' s'ils ne correspondent à aucune.
export const ambianceCourante = (prefs, defauts) =>
  AMBIANCES.find(([nom]) => Object.entries(valeursAmbiance(nom, defauts)).every(([cle, valeur]) => prefs[cle] === valeur))?.[0] ?? ''
