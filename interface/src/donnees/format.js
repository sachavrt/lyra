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

// Le fichier n'est pas un espace Lyra du tout (pas du JSON, pas d'objet, pas de liste de notes) : rien ne peut en
// être lu. L'appelant propose alors de reprendre une sauvegarde (vues/recuperation.js) ; le fichier n'est pas réécrit.
export class EspaceIllisible extends Error {
  constructor(detail = '') {
    super(detail)
    this.name = 'EspaceIllisible'
  }
}

const estObjet = (v) => !!v && typeof v == 'object' && !Array.isArray(v)
// Une valeur qui ne porte rien : la remplacer ne fait rien perdre.
const estRien = (v) => v === undefined || v === null
// Le texte d'un champ : tel quel, un nombre ou un oui/non écrits en toutes lettres, rien pour le reste.
const enTexte = (v) => (estTexte(v) ? v : typeof v == 'number' || typeof v == 'boolean' ? String(v) : '')
const messageValide = (m) => estObjet(m) && estTexte(m.text) && Number.isFinite(m.time)

// Lecture tolérante. Une note ou une collection abîmée ne fait plus refuser tout l'espace :
//   - ce qui se répare sans rien inventer est réparé (une date de modification illisible, un titre qui n'est pas
//     du texte, des étiquettes qui ne sont pas une liste…) ;
//   - ce qui ne se répare pas (pas d'identifiant valide, identifiant en double, note chiffrée abîmée, valeur qui
//     n'est pas un objet) est mis de côté, tel que trouvé, dans `espace.aRevoir` ;
//   - rien n'est jeté : quand une réparation efface ou transforme une valeur qui portait quelque chose, la note
//     d'origine est gardée dans `aRevoir` elle aussi.
// Un champ chiffré (`box`, `boxa`) n'est jamais réparé.
// `aRevoir` : [{ sorte: 'ecartee' | 'reparee', quoi: 'note' | 'collection' | …, raison, quand, trouve }]. Il
// s'écrit avec l'espace et survit aux réécritures ; un espace sain n'en a pas.
// Rend { espace, bilan: { ecartees, reparees, version } } (`version` : celle du fichier, avant mise à niveau).
// Lève EspaceIllisible si le texte n'est pas un espace du tout.
export function lireEspaceAvecBilan(texte, { maintenant = Date.now() } = {}) {
  let espace
  try {
    espace = JSON.parse(texte)
  } catch (erreur) {
    throw new EspaceIllisible(String(erreur?.message || erreur))
  }
  if (!estObjet(espace) || !(espace.version >= 1) || !Array.isArray(espace.notes)) throw new EspaceIllisible()
  const bilan = { ecartees: 0, reparees: 0, version: espace.version }
  const aRevoir = Array.isArray(espace.aRevoir) ? espace.aRevoir : estRien(espace.aRevoir) ? [] : [{ sorte: 'ecartee', quoi: 'aRevoir', raison: 'forme', quand: maintenant, trouve: espace.aRevoir }]
  const copie = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)))
  const ecarter = (quoi, raison, trouve) => (aRevoir.push({ sorte: 'ecartee', quoi, raison, quand: maintenant, trouve }), bilan.ecartees++)
  // À appeler AVANT de réparer : garde l'objet tel que trouvé, s'il porte quelque chose que la réparation ne garde pas.
  const reparer = (quoi, raison, trouve, perte) => (perte && aRevoir.push({ sorte: 'reparee', quoi, raison, quand: maintenant, trouve: copie(trouve) }), bilan.reparees++)

  if (!estObjet(espace.prefs)) {
    reparer('reglages', 'forme', espace.prefs, !estRien(espace.prefs))
    espace.prefs = {}
  }
  if (!Array.isArray(espace.folders)) {
    reparer('collections', 'forme', espace.folders, !estRien(espace.folders))
    espace.folders = []
  }

  const vus = new Set()
  espace.folders = espace.folders.filter((collection) => {
    if (!estObjet(collection)) return (ecarter('collection', 'forme', collection), !1)
    if (!estId(collection.id)) return (ecarter('collection', 'identifiant', collection), !1)
    if (vus.has(collection.id)) return (ecarter('collection', 'identifiant en double', collection), !1)
    vus.add(collection.id)
    const nomFaux = !estTexte(collection.name),
      couleurFausse = !estCouleur(collection.color)
    if (nomFaux || couleurFausse) {
      reparer('collection', 'nom ou couleur', collection, (nomFaux && !estRien(collection.name)) || (couleurFausse && !estRien(collection.color)))
      if (nomFaux) collection.name = enTexte(collection.name)
      if (couleurFausse) collection.color = COULEURS[0]
    }
    return !0
  })

  espace.notes = espace.notes.filter((note) => {
    if (!estObjet(note)) return (ecarter('note', 'forme', note), !1)
    if (!estId(note.id)) return (ecarter('note', 'identifiant', note), !1)
    if (vus.has(note.id)) return (ecarter('note', 'identifiant en double', note), !1)
    // Note « Hors IA » sous sa forme chiffrée (horsia.js) : tout son contenu est dans `boxa`. Rien d'autre n'est
    // exigé d'elle : ce qui traînerait à côté du chiffré ne doit pas empêcher d'ouvrir l'espace, et n'est jamais
    // pris pour son contenu.
    if (note.boxa && ![note.boxa, note.iv].every(estTexte)) return (ecarter('note', 'chiffré', note), !1)
    // Note verrouillée par code : son chiffré complet, et rien en clair à côté.
    if (!note.boxa && note.box && (![note.box, note.iv, note.salt].every(estTexte) || note.tags || note.body || note.title || note.msgs))
      return (ecarter('note', 'chiffré', note), !1)
    vus.add(note.id)

    const chiffree = !!(note.boxa || note.box)
    const dateFausse = !Number.isFinite(note.edited),
      titreFaux = !chiffree && !estTexte(note.title),
      texteFaux = !chiffree && !estTexte(note.body),
      etiquettesFausses = !chiffree && !(Array.isArray(note.tags) && note.tags.every(estTexte)),
      messagesFaux = !chiffree && !!note.chat && !(Array.isArray(note.msgs) && note.msgs.every(messageValide))
    if (!(dateFausse || titreFaux || texteFaux || etiquettesFausses || messagesFaux)) return !0
    reparer(
      'note',
      'champs',
      note,
      (dateFausse && !estRien(note.edited)) ||
        (titreFaux && !estRien(note.title)) ||
        (texteFaux && !estRien(note.body)) ||
        (etiquettesFausses && !estRien(note.tags)) ||
        (messagesFaux && !estRien(note.msgs)),
    )
    // La date de modification est en clair, même sur une note chiffrée : la date de création, sinon maintenant.
    if (dateFausse) note.edited = Number.isFinite(note.created) ? note.created : maintenant
    if (titreFaux) note.title = enTexte(note.title)
    if (texteFaux) note.body = enTexte(note.body)
    if (etiquettesFausses)
      note.tags = (Array.isArray(note.tags) ? note.tags : estTexte(note.tags) ? [note.tags] : []).filter((e) => estTexte(e) || typeof e == 'number').map(String)
    if (messagesFaux) note.msgs = (Array.isArray(note.msgs) ? note.msgs : []).filter(messageValide)
    return !0
  })

  if (aRevoir.length) espace.aRevoir = aRevoir
  // Un espace écrit avant la traduction n'a pas de langue : il était en français, il le reste.
  if (espace.prefs.lang === undefined) espace.prefs.lang = 'fr'
  espace.prefs = lireReglages(espace.prefs)
  return { espace: migrer(espace), bilan }
}

// Lit le texte du fichier d'espace (lecture tolérante, voir lireEspaceAvecBilan). Lève EspaceIllisible si ce
// n'est pas un espace Lyra : l'appelant ne réécrit alors pas le fichier.
export const lireEspace = (texte, options) => lireEspaceAvecBilan(texte, options).espace
