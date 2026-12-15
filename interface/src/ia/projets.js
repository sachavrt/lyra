// Les projets de l'espace IA, côté données. Fonctions pures : elles ne touchent qu'à ce qu'on leur passe.
//   projet = {id, name, color, status, summary, path?, links[], roots: {instructions[], skills[], agents[], memory[], docs[]}, editedFields[]}
import { COULEURS, nouvelId } from '../donnees/exemples.js'

export const STATUTS_PERMIS = ['en-cours', 'en-pause', 'termine']

export const CATEGORIES = ['instructions', 'skills', 'agents', 'memory', 'docs']

export const racinesVides = () => ({ instructions: [], skills: [], agents: [], memory: [], docs: [] })

const estCouleur = (v) => typeof v == 'string' && /^#[0-9a-f]{6}$/i.test(v)

// Racines lues d'une source quelconque (formulaire, dépôt, fichier) : cinq listes de chemins, rien d'autre.
export function lireRacines(racines) {
  const propres = racinesVides()
  for (const categorie of CATEGORIES)
    if (Array.isArray(racines?.[categorie]))
      propres[categorie] = [...new Set(racines[categorie].filter((c) => typeof c == 'string' && c.trim()).map((c) => c.trim()))]
  return propres
}

export const lireChemins = (texte) => [
  ...new Set(
    String(texte || '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean),
  ),
]

// Liens lus d'une source quelconque : [{label, url}].
export function lireLiens(liens) {
  if (!Array.isArray(liens)) return []
  return liens
    .map((l) => (typeof l == 'string' ? { label: '', url: l.trim() } : { label: String(l?.label || '').trim(), url: String(l?.url || '').trim() }))
    .filter((l) => l.url)
}

// Met une valeur de champ en forme. `undefined` : valeur refusée, le champ garde ce qu'il avait.
function lireChamp(champ, valeur) {
  switch (champ) {
    case 'name':
      return String(valeur ?? '').trim() || undefined
    case 'color':
      return estCouleur(valeur) ? valeur.toLowerCase() : undefined
    case 'status':
      return STATUTS_PERMIS.includes(valeur) ? valeur : undefined
    case 'summary':
    case 'path':
      return String(valeur ?? '').trim()
    case 'links':
      return lireLiens(valeur)
    case 'roots':
      return lireRacines(valeur)
  }
}

const pareil = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// Crée un projet et l'ajoute à l'espace.
export function nouveauProjet(espace, champs = {}, { id = nouvelId() } = {}) {
  if (!Array.isArray(espace.projects)) espace.projects = []
  const projet = {
    id,
    name: 'Sans nom',
    color: COULEURS[espace.projects.length % COULEURS.length],
    status: 'en-cours',
    summary: '',
    links: [],
    roots: racinesVides(),
    editedFields: [],
  }
  modifierProjet(projet, champs, { aLaMain: false })
  espace.projects.push(projet)
  return projet
}

// Applique des champs à un projet et rend la liste de ceux qui ont changé.
// `aLaMain` : la modification vient de l'utilisateur ; chaque champ changé est inscrit dans `editedFields`,
// et un dépôt de Claude ne le remplacera plus jamais.
export function modifierProjet(projet, champs, { aLaMain = true } = {}) {
  const changes = []
  for (const champ of ['name', 'color', 'status', 'summary', 'path', 'links', 'roots']) {
    if (!(champ in champs)) continue
    const valeur = lireChamp(champ, champs[champ])
    if (valeur === undefined) continue
    const avant = champ === 'path' ? projet.path || '' : projet[champ]
    if (pareil(avant, valeur)) continue
    if (champ === 'path' && !valeur) delete projet.path
    else projet[champ] = valeur
    changes.push(champ)
  }
  if (!Array.isArray(projet.editedFields)) projet.editedFields = []
  if (aLaMain) for (const champ of changes) if (!projet.editedFields.includes(champ)) projet.editedFields.push(champ)
  return changes
}

// Fait passer des notes dans l'espace IA, rattachées au projet. Les conversations restent dans l'espace Notes.
// Une note verrouillée se déplace par ses champs en clair. Rend le nombre de notes déplacées.
export function deplacerVersProjet(notes, projet) {
  let deplacees = 0
  for (const note of notes) {
    if (note.chat) continue
    note.space = 'ia'
    note.project = projet.id
    if ('folder' in note) note.folder = ''
    deplacees++
  }
  return deplacees
}

// Renvoie des notes dans l'espace Notes (sans collection). Auteur et origine sont gardés.
export function renvoyerDansNotes(notes) {
  for (const note of notes) {
    note.space = 'notes'
    delete note.project
  }
  return notes.length
}

// Retire un projet : ses notes, corbeille comprise, reviennent dans l'espace Notes. Rien n'est supprimé.
export function retirerProjet(espace, id) {
  renvoyerDansNotes(espace.notes.filter((n) => n.space === 'ia' && n.project === id))
  espace.projects = (espace.projects || []).filter((p) => p.id !== id)
}
