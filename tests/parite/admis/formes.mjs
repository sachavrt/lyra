// Ajouts du chantier « formes » (2.3) admis dans les écrans qui existaient en 1.0 : même format que ../admis.mjs.
export const ADMIS = [
  // Barre du bas de l'Univers : le bouton « Formes », à la suite de Galaxie, Sphère et Réseau.
  /<button type="button" class="(on)?" data-a="formes">.*?<\/button>/g,
  // Panneau « Personnaliser » : le choix de l'ambiance, à la suite des réglages de la 1.0…
  /<label class="pref">[^<]*<select id="ambiance">.*?<\/select><\/label>/g,
  // … puis les réglages de la 2.3 : éclat, taille, écartement, épaisseur, profondeur, vitesse, fond animé, économie d'énergie.
  /<label class="pref">[^<]*(<output>[^<]*<\/output>)?<input type="(range|checkbox)"[^>]*data-pref="(glow|starSize|spread|linkWidth|depth|speed|liveBackdrop|eco)"><\/label>/g,
  // … et la fluidité de la rotation, au choix (2.3.4).
  /<label class="pref">[^<]*<select data-pref="fps">.*?<\/select><\/label>/g,
]

// Identifiants des écrans de la 1.0 dont l'image change à cause de ces ajouts (image réenregistrée à la fusion) :
// la barre du bas s'élargit d'un bouton (elle est centrée, ses trois boutons glissent donc vers la gauche),
// et le panneau « Personnaliser » s'allonge. Le canvas, lui, ne change pas : tests/parite/formes.test.mjs
// compare la zone du canvas hors barre du bas à l'image de référence.
// Images de référence réenregistrées à la fusion de la 2.3 (tests/parite/reference-2.0) : plus rien à excuser.
export const IMAGES = []
