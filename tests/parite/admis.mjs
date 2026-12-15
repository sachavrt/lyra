// Les ajouts de la 2.0 admis dans les écrans qui existaient en 1.0. Chaque entrée est un morceau de HTML
// (chaîne exacte ou expression régulière) retiré avant de comparer au HTML de la 1.0.
// Toute autre différence fait échouer le banc. Une ligne par ajout, avec l'étape qui l'introduit.
import * as langue from './admis/langue.mjs'
import * as formes from './admis/formes.mjs'
import * as exploration from './admis/exploration.mjs'
import * as poids from './admis/poids.mjs'

export const ADMIS = [
  // Étape 1 — onglet « Mises à jour » des Réglages
  '<button type="button" class="" data-a="tab:Mises à jour">Mises à jour</button>',
  // Étape 2 — bouton « Importer un export Notion » de Réglages → Données
  /<button type="button" class="nav" data-a="importNotion"><svg [^>]*>.*?<\/svg>Importer un export Notion<\/button>/g,
  // 2.2.1 — bouton « Sélectionner » dans la barre d'outils des listes (sélection multiple sans raccourci clavier)
  /<button type="button" class="ib soft" data-a="selMode"[^>]*>.*?<\/button>/g,
  // 2.2.3 — bouton « Tout sélectionner » juste après (toute la liste d'un clic, par exemple pour vider la corbeille)
  /<button type="button" class="ib soft" data-a="selTout"[^>]*>.*?<\/button>/g,
  // Étape 4 — sélecteur « Notes | IA » en haut de la barre latérale, sur tous les écrans (ici en position « Notes »)
  '<div class="espaces"><button type="button" class="chosen" data-a="espace:notes">Notes</button><button type="button" class="" data-a="espace:ia">IA</button></div>',  // 2.3 — un fichier par chantier (tests/parite/admis/), pour que les chantiers menés en parallèle ne se gênent pas
  ...langue.ADMIS,
  ...formes.ADMIS,
  ...exploration.ADMIS,
  ...poids.ADMIS,
]

// Écrans de la 1.0 dont l'image change à cause d'un ajout admis ci-dessus et dont l'image de référence
// (tests/parite/reference-2.0) n'est pas encore réenregistrée : elle le sera à la fusion des étapes.
// En attendant, leur HTML reste comparé à celui de la 1.0, mais pas leur image. À vider à la fusion.
export const IMAGES_A_REENREGISTRER = [
  ...langue.IMAGES,
  ...formes.IMAGES,
  ...exploration.IMAGES,
  ...poids.IMAGES,
]
