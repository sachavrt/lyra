// Lecture et validation du fichier d'espace, nettoyage du HTML.
import DOMPurify from 'dompurify'
import { tous } from '../outils.js'
import { COULEURS, REGLAGES_DEFAUT } from './exemples.js'
import { VUES } from '../vues/volet.js'
import { migrer } from './version.js'
import { FORMES, VALEURS_UNIVERS, BORNES_UNIVERS, barreValide, FLUIDITES } from '../univers/reglages.js'

export function nettoyerHtml(t) {
  let e = DOMPurify.sanitize(t, {
      ALLOWED_TAGS: [
        'p',
        'div',
        'span',
        'br',
        'h1',
        'h2',
        'h3',
        'ul',
        'ol',
        'li',
        'input',
        'label',
        'strong',
        'em',
        'u',
        's',
        'code',
        'pre',
        'blockquote',
        'hr',
        'mark',
        'table',
        'tbody',
        'th',
        'td',
        'tr',
        'thead',
        'img',
        'b',
        'i',
      ],
      ALLOWED_ATTR: ['type', 'checked', 'src', 'alt', 'colspan', 'rowspan', 'start', 'data-checked', 'data-type'],
      ALLOW_DATA_ATTR: !1,
    }),
    n = document.createElement('template')
  n.innerHTML = e
  for (let r of tous('img', n.content))
    /^data:image\/(png|gif|webp|jpeg);base64,/i.test(r.getAttribute('src') || '') || r.remove()
  for (let r of tous('input', n.content)) r.type = 'checkbox'
  return n.innerHTML
}

const estId = (v) => typeof v == 'string' && /^[a-f0-9]{24}$/.test(v)
const estTexte = (v) => typeof v == 'string'
const estCouleur = (v) => typeof v == 'string' && /^#[0-9a-f]{6}$/i.test(v)

const VALEURS_PERMISES = {
  palette: ['Collections', '\xC9meraude', 'Argent', 'Aurore'],
  accent: COULEURS,
  start: VUES.map((v) => v[0]),
  shape: FORMES.map((forme, i) => i),
  theme: ['Nuit', 'Graphite', 'Papier'],
  font: ['Inter', 'Helvetica', 'Menlo', 'Georgia'],
  lang: ['en', 'fr'],
  fps: FLUIDITES,
  ...VALEURS_UNIVERS,
}
const BORNES = {
  dust: [0, 100],
  lines: [0, 100],
  size: [13, 26],
  width: [520, 1050],
  leading: [1.2, 2.4],
  delay: [1, 30],
  ...BORNES_UNIVERS,
}

// Les réglages qui ne sont ni un choix dans une liste ni un nombre entre deux bornes ont leur propre vérification.
const VERIFICATIONS = { dock: barreValide }

// Réglages lus : les valeurs connues et valides sont gardées, une valeur inconnue ou hors bornes revient au
// réglage par défaut (un espace écrit par une version plus récente doit s'ouvrir), les clés inconnues sont conservées.
function lireReglages(lus) {
  const prefs = { ...lus }
  for (const cle in REGLAGES_DEFAUT) {
    const valeur = lus[cle]
    const defaut = REGLAGES_DEFAUT[cle]
    const valide = VERIFICATIONS[cle]
      ? VERIFICATIONS[cle](valeur)
      : typeof valeur == typeof defaut &&
        (!VALEURS_PERMISES[cle] || VALEURS_PERMISES[cle].includes(valeur)) &&
        (!BORNES[cle] || (valeur >= BORNES[cle][0] && valeur <= BORNES[cle][1]))
    // Une liste par défaut est recopiée : celle des réglages par défaut ne doit jamais être partagée avec un espace.
    prefs[cle] = valide ? valeur : Array.isArray(defaut) ? [...defaut] : defaut
  }
  return prefs
}

// Lit le texte du fichier d'espace. Lève une erreur si ce n'est pas un espace Lyra : l'appelant
// affiche alors l'erreur et ne réécrit pas le fichier.
export function lireEspace(texte) {
  const espace = JSON.parse(texte)
  if (!(espace.version >= 1) || !Array.isArray(espace.notes) || !Array.isArray(espace.folders) || !espace.prefs)
    throw Error()
  const vus = new Set()
  for (const collection of espace.folders) {
    if (!estId(collection.id) || vus.has(collection.id) || !estTexte(collection.name) || !estCouleur(collection.color))
      throw Error()
    vus.add(collection.id)
  }
  for (const note of espace.notes) {
    if (!estId(note.id) || vus.has(note.id) || !Number.isFinite(note.edited)) throw Error()
    vus.add(note.id)
    // Note « Hors IA » sous sa forme chiffrée (horsia.js) : tout son contenu est dans `boxa`. Rien d'autre n'est
    // exigé d'elle : ce qui traînerait à côté du chiffré ne doit pas empêcher d'ouvrir l'espace, et n'est jamais
    // pris pour son contenu.
    if (note.boxa) {
      if (![note.boxa, note.iv].every(estTexte)) throw Error()
      continue
    }
    if (note.box) {
      if (![note.box, note.iv, note.salt].every(estTexte) || note.tags || note.body || note.title || note.msgs)
        throw Error()
      continue
    }
    if (
      ![note.title, note.body].every(estTexte) ||
      !Array.isArray(note.tags) ||
      !note.tags.every(estTexte) ||
      (note.chat && (!Array.isArray(note.msgs) || !note.msgs.every((m) => estTexte(m.text) && Number.isFinite(m.time))))
    )
      throw Error()
  }
  // Un espace écrit avant la traduction n'a pas de langue : il était en français, il le reste.
  if (espace.prefs.lang === undefined) espace.prefs.lang = 'fr'
  espace.prefs = lireReglages(espace.prefs)
  return migrer(espace)
}
