// Traduction de l'interface. Le code est écrit en français : le texte français sert de clé,
// l'anglais se lit dans le dictionnaire (i18n/en/). La langue est un réglage de l'espace (prefs.lang).
import { etat } from './etat.js'
import EN from './i18n/en/index.js'

export const LANGUES = [
  ['en', 'English'],
  ['fr', 'Fran\xE7ais'],
]

// Avant qu'un espace soit ouvert (écran d'erreur de démarrage), l'interface parle anglais.
// Des réglages sans langue sont ceux d'un espace d'avant la traduction : ils étaient en français.
export const langue = () => {
  const prefs = etat.prefs
  if (!prefs) return 'en'
  return prefs.lang === 'fr' || prefs.lang === undefined ? 'fr' : 'en'
}

export const localeDates = () => (langue() === 'fr' ? 'fr-FR' : 'en-US')

const remplir = (texte, valeurs) => (valeurs ? texte.replace(/\{(\w+)\}/g, (tout, nom) => valeurs[nom] ?? tout) : texte)

// tr('Texte français')                       → le texte dans la langue courante
// tr('{n} sur {total}', { n: 2, total: 5 })  → avec des valeurs
// tr('Ouvrir', null, 'menu')                 → avec un contexte, quand le même texte se traduit de deux façons
//                                              (clé du dictionnaire : 'menu|Ouvrir')
// Le premier argument est toujours écrit en dur : un test vérifie que chaque texte a sa traduction.
export function tr(texte, valeurs, contexte) {
  if (langue() === 'fr') return remplir(texte, valeurs)
  return remplir((contexte && EN[contexte + '|' + texte]) ?? EN[texte] ?? texte, valeurs)
}

// Comme tr, pour un texte qui vient d'une variable (libellé rangé dans une liste, valeur de réglage affichée…).
// Les textes possibles doivent figurer dans le dictionnaire : le garde-fou ne les voit pas.
export const trv = (texte, valeurs, contexte) =>
  langue() === 'fr' ? remplir(texte, valeurs) : remplir((contexte && EN[contexte + '|' + texte]) ?? EN[texte] ?? texte, valeurs)
