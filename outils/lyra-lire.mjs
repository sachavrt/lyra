#!/usr/bin/env node
// Lire l'espace de Lyra depuis une session Claude Code, quand l'utilisateur le demande.
//
//   node outils/lyra-lire.mjs projets
//   node outils/lyra-lire.mjs notes [--projet <nom>] [--espace ia|notes] [--corbeille]
//   node outils/lyra-lire.mjs chercher <texte> [--projet <nom>] [--espace ia|notes]
//   node outils/lyra-lire.mjs lire <identifiant ou titre>
//   options : --fichier <espace.json>   (par défaut : celui de Lyra)      --json
//
// Les commandes et les options se disent aussi en anglais (projects, search, read, --project, --space, --trash,
// --file) : voir l'aide, `--help`. Les messages sont dans la langue de l'espace ; les données de `--json` ne changent pas.
//
// Lecture seule : rien n'est jamais écrit. Les notes verrouillées par code (champ `box`) et les notes
// « Hors IA » (champ `noai`, ou collection marquée `noai`) sont sautées : ni titre, ni texte, ni extrait.
// Leur contenu est de toute façon chiffré ; cet outil ne cherche jamais à obtenir un code ou une clé.
// Aucune dépendance : le fichier peut être copié tel quel à côté du skill `lyra`.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const fichierParDefaut = () =>
  path.join(process.env.LYRA_HOME || path.join(os.homedir(), 'Library/Application Support/Lyra'), 'espace.json')

export function ouvrir(texte) {
  let espace
  try {
    espace = JSON.parse(texte)
  } catch {
    espace = null
  }
  // Tant qu'aucun espace n'est lu, sa langue n'est pas connue : l'erreur est dite dans les deux.
  if (!espace || !Array.isArray(espace.notes) || !Array.isArray(espace.folders)) throw new Error('Ce fichier n’est pas un espace Lyra. / This file is not a Lyra space.')
  if (!Array.isArray(espace.projects)) espace.projects = []
  return espace
}

const normaliser = (t) =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()

// La langue de l'espace règle celle des messages. Sans réglage, l'espace date d'avant la traduction : il est en français.
const enAnglais = (espace) => espace.prefs?.lang !== undefined && espace.prefs.lang !== 'fr'
const dire = (espace, francais, anglais) => (enAnglais(espace) ? anglais : francais)

// Vrai pour une note que Claude ne lit pas : verrouillée par code, « Hors IA », ou rangée dans une collection « Hors IA ».
export function estInterdite(espace, note) {
  // `boxa` : la forme chiffrée d'une note « Hors IA » sur le disque (elle porte aussi `noai`).
  return !!note.box || !!note.boxa || !!note.noai || !!espace.folders.find((c) => c.id === note.folder)?.noai
}

const ENTITES = { lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', hellip: '…', rsquo: '’', eacute: 'é', egrave: 'è', agrave: 'à' }

// Le texte d'une note (HTML de l'éditeur) : titres en « # », listes en « - », tâches en « - [ ] », images réduites à leur légende.
export function texteDuHtml(html) {
  let t = String(html || '')
    .replace(/<img\b[^>]*>/gi, (balise) => {
      const legende = balise.match(/\balt="([^"]*)"/i)
      return '[image' + (legende && legende[1] ? ' : ' + legende[1] : '') + ']'
    })
    .replace(/<li\b[^>]*data-checked="(true|false)"[^>]*>/gi, (b, coche) => '\n- [' + (coche === 'true' ? 'x' : ' ') + '] ')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<h([1-3])\b[^>]*>/gi, (b, niveau) => '\n\n' + '#'.repeat(+niveau) + ' ')
    .replace(/<\/(ul|ol)>/gi, '\n\u0001\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<hr\b[^>]*>/gi, '\n\n---\n\n')
    .replace(/<\/(p|h[1-6]|pre|blockquote|table|div)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (e, code) => String.fromCodePoint(+code))
    .replace(/&#x([0-9a-f]+);/gi, (e, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&([a-z]+);/gi, (e, nom) => ENTITES[nom] ?? e)
    .replace(/&amp;/g, '&')
  t = t
    .split('\n')
    .map((ligne) => ligne.replace(/[ \t ]+/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
  // Les éléments d'une même liste se suivent sans ligne vide ; deux listes restent séparées.
  for (let avant; avant !== t; ) {
    avant = t
    t = t.replace(/(^|\n)(- [^\n]*)\n\n(?=- )/g, '$1$2\n')
  }
  return t
    .replace(/\n*\u0001\n*/g, '\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const texteDe = (note) => (note.chat ? (note.msgs || []).map((m) => m.text).join('\n') : texteDuHtml(note.body))

const projetDe = (espace, note) => espace.projects.find((p) => p.id === note.project)

// Ce qu'on dit d'une note dans une liste. Jamais appelé pour une note interdite.
function fiche(espace, note) {
  const dansIA = note.space === 'ia'
  const f = {
    id: note.id,
    titre: note.title || dire(espace, 'Sans titre', 'Untitled'),
    espace: dansIA ? 'ia' : 'notes',
    auteur: note.author === 'claude' ? 'claude' : 'moi',
    type: note.chat ? 'conversation' : note.kind === 'compte-rendu' ? 'compte-rendu' : 'note',
    etiquettes: note.tags || [],
    modifiee: new Date(note.edited).toISOString().slice(0, 10),
  }
  if (dansIA) f.projet = projetDe(espace, note)?.name || ''
  else f.collection = espace.folders.find((c) => c.id === note.folder)?.name || ''
  if (note.deleted) f.corbeille = true
  return f
}

const lisibles = (espace, { corbeille = false } = {}) => espace.notes.filter((n) => !estInterdite(espace, n) && (corbeille || !n.deleted))

const ignorees = (espace) => espace.notes.filter((n) => !n.deleted && estInterdite(espace, n)).length

export function projets(espace) {
  return espace.projects.map((p) => ({
    id: p.id,
    nom: p.name,
    statut: p.status || 'en-cours',
    resume: p.summary || '',
    dossier: p.path || '',
    liens: p.links || [],
    notes: lisibles(espace).filter((n) => n.space === 'ia' && n.project === p.id).length,
  }))
}

function filtrer(espace, { projet, espace: lequel, corbeille } = {}) {
  let liste = lisibles(espace, { corbeille })
  if (lequel === 'ia' || lequel === 'notes') liste = liste.filter((n) => (n.space === 'ia' ? 'ia' : 'notes') === lequel)
  if (projet) {
    const vise = espace.projects.find((p) => normaliser(p.name) === normaliser(projet))
    liste = vise ? liste.filter((n) => n.space === 'ia' && n.project === vise.id) : []
  }
  return liste.sort((a, b) => b.edited - a.edited)
}

export function notes(espace, options = {}) {
  return { notes: filtrer(espace, options).map((n) => fiche(espace, n)), ignorees: ignorees(espace) }
}

export function chercher(espace, texte, options = {}) {
  const cherche = normaliser(texte)
  const trouvees = []
  for (const note of filtrer(espace, options)) {
    const contenu = texteDe(note)
    const position = normaliser(contenu).indexOf(cherche)
    if (!cherche || (position < 0 && !normaliser([note.title, ...(note.tags || [])].join(' ')).includes(cherche))) continue
    const debut = Math.max(0, position - 60)
    trouvees.push({ ...fiche(espace, note), extrait: contenu.slice(debut, debut + 200).replace(/\s+/g, ' ').trim() })
  }
  return { notes: trouvees, ignorees: ignorees(espace) }
}

const refus = (espace) =>
  dire(espace, 'Cette note est verrouillée ou « Hors IA » : elle ne se lit pas ici.', 'This note is locked or "Off AI": it cannot be read here.')

// Une note entière, par identifiant ou par titre. Une note interdite est refusée sans rien dire d'elle :
// par identifiant, l'outil dit qu'elle ne se lit pas ; par titre, il répond comme si elle n'existait pas.
export function lire(espace, cle) {
  const parId = espace.notes.find((n) => n.id === cle)
  if (parId && estInterdite(espace, parId)) return { erreur: refus(espace) }
  const candidates = espace.notes.filter((n) => normaliser(n.title) === normaliser(cle))
  const note = parId || candidates.find((n) => !estInterdite(espace, n) && !n.deleted) || candidates.find((n) => !estInterdite(espace, n))
  // Par son titre, une note interdite répond comme un titre inconnu : dire « verrouillée » confirmerait qu'elle existe.
  if (!note) return { erreur: dire(espace, 'Note introuvable.', 'Note not found.') }
  return { ...fiche(espace, note), texte: texteDe(note) }
}

// --- Ligne de commande ---

// Les commandes et les options anglaises, ramenées aux françaises.
const COMMANDES = { projects: 'projets', search: 'chercher', read: 'lire' }
const OPTIONS = { '--file': '--fichier', '--project': '--projet', '--space': '--espace', '--trash': '--corbeille', '--aide': '--help', '-h': '--help' }

const AIDE = `lyra-lire.mjs — read the Lyra space, never writing anything.

  projects
  notes [--project <name>] [--space ai|notes] [--trash]
  search <text> [--project <name>] [--space ai|notes]
  read <id or title>
  options: --file <espace.json> (default: Lyra's own)   --json   --help

  Locked notes and "Off AI" notes are always skipped: no title, no text, no excerpt.

lyra-lire.mjs — lire l'espace de Lyra, sans jamais rien écrire.

  projets
  notes [--projet <nom>] [--espace ia|notes] [--corbeille]
  chercher <texte> [--projet <nom>] [--espace ia|notes]
  lire <identifiant ou titre>
  options : --fichier <espace.json> (par défaut : celui de Lyra)   --json   --aide

  Les notes verrouillées ou « Hors IA » sont toujours sautées : ni titre, ni texte, ni extrait.`

// Ce que les listes affichent, dans chaque langue. Les valeurs rangées dans l'espace (et rendues par --json) ne changent pas.
const TEXTES = {
  fr: {
    statuts: { 'en-cours': 'en cours', 'en-pause': 'en pause', termine: 'terminé' },
    types: {},
    compter: (n, mot) => n + ' ' + mot + (n > 1 ? 's' : ''),
    sansProjet: 'sans projet',
    moi: 'Moi',
    corbeille: ' [corbeille]',
    aucunProjet: 'Aucun projet.',
    aucuneNote: 'Aucune note.',
    ignorees: (n) => n + ' note' + (n > 1 ? 's' : '') + ' verrouillée' + (n > 1 ? 's' : '') + ' ou « Hors IA » ignorée' + (n > 1 ? 's' : '') + '.',
  },
  en: {
    statuts: { 'en-cours': 'active', 'en-pause': 'paused', termine: 'done' },
    types: { 'compte-rendu': 'report' },
    compter: (n, mot) => n + ' ' + mot + (n === 1 ? '' : 's'),
    sansProjet: 'no project',
    moi: 'Me',
    corbeille: ' [trash]',
    aucunProjet: 'No projects.',
    aucuneNote: 'No notes.',
    ignorees: (n) => n + ' note' + (n === 1 ? '' : 's') + ' skipped: locked or "Off AI".',
  },
}

function principal(args) {
  const options = { json: false },
    reste = []
  // Object.hasOwn : un mot cherché comme « constructor » ou « toString » ne doit pas être pris pour une option.
  const alias = (table, mot) => (Object.hasOwn(table, mot) ? table[mot] : mot)
  for (let i = 0; i < args.length; i++) {
    const a = alias(OPTIONS, args[i])
    if (a === '--json') options.json = true
    else if (a === '--help') options.aide = true
    else if (a === '--corbeille') options.corbeille = true
    else if (['--fichier', '--projet', '--espace'].includes(a)) {
      // Une option sans valeur est refusée : sinon `--projet --fichier X` lirait l'espace par défaut au lieu de X.
      const valeur = args[++i]
      if (valeur === undefined || valeur.startsWith('--')) {
        console.error(`${args[i - 1]} : valeur manquante / missing value`)
        return 2
      }
      options[a.slice(2)] = valeur
    } else reste.push(args[i])
  }
  if (options.espace !== undefined && !['ia', 'ai', 'notes'].includes(options.espace)) {
    console.error(`--espace / --space : valeur inconnue « ${options.espace} » (ia, ai ou notes) / unknown value (ai or notes)`)
    return 2
  }
  if (options.aide) {
    console.log(AIDE)
    return 0
  }
  const commande = alias(COMMANDES, reste[0]),
    parametres = reste.slice(1)
  if (!['projets', 'notes', 'chercher', 'lire'].includes(commande)) {
    console.error(AIDE)
    return 2
  }
  const espace = ouvrir(fs.readFileSync(options.fichier || fichierParDefaut(), 'utf8'))
  const t = TEXTES[enAnglais(espace) ? 'en' : 'fr']
  const filtres = { projet: options.projet, espace: options.espace === 'ai' ? 'ia' : options.espace, corbeille: options.corbeille }
  const sortir = (resultat, texte) => console.log(options.json ? JSON.stringify(resultat, null, 2) : texte)
  const pied = (n) => (n ? '\n' + t.ignorees(n) : '')
  const ligne = (f) => {
    const ou = f.espace === 'ia' ? f.projet || t.sansProjet : f.collection || 'Notes'
    return [f.id, f.titre, '(' + [ou, f.auteur === 'claude' ? 'Claude' : t.moi, t.types[f.type] || f.type, f.modifiee].join(', ') + ')' + (f.corbeille ? t.corbeille : '')].join('  ')
  }

  if (commande === 'projets') {
    const liste = projets(espace)
    sortir(liste, liste.map((p) => p.nom + ' — ' + (t.statuts[p.statut] || p.statut) + ' — ' + t.compter(p.notes, 'note') + (p.resume ? '\n  ' + p.resume : '') + (p.dossier ? '\n  ' + p.dossier : '')).join('\n') || t.aucunProjet)
    return 0
  }
  if (commande === 'notes' || commande === 'chercher') {
    const r = commande === 'notes' ? notes(espace, filtres) : chercher(espace, parametres.join(' '), filtres)
    sortir(r, (r.notes.map((f) => ligne(f) + (f.extrait ? '\n    ' + f.extrait : '')).join('\n') || t.aucuneNote) + pied(r.ignorees))
    return 0
  }
  const note = lire(espace, parametres.join(' '))
  if (note.erreur) {
    console.error(note.erreur)
    return 1
  }
  sortir(note, '# ' + note.titre + '\n' + ligne(note) + '\n\n' + note.texte)
  return 0
}

// Seulement quand ce fichier est le programme lancé. Le nom est vérifié aussi : assemblé dans le connecteur MCP
// (un seul fichier), ce module ne doit pas se prendre pour la ligne de commande.
if (process.argv[1] && /lyra-lire\.mjs$/.test(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try {
    process.exitCode = principal(process.argv.slice(2))
  } catch (erreur) {
    console.error(erreur.code === 'ENOENT' ? 'Espace introuvable / Space not found: ' + erreur.path : erreur.message)
    process.exitCode = 1
  }
}
