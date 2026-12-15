// Lectures dans l'espace : notes actives, note par identifiant, titre, texte, liens.
import { etat } from '../etat.js'
import { normaliser, texteDuHtml } from '../outils.js'
import { tr } from '../i18n.js'

export const notesActives = () => etat.espace.notes.filter((t) => !t.deleted)

// `boxa` : note « Hors IA » restée chiffrée faute de clé d'appareil (horsia.js). Rien n'y est lisible.
export const notesLisibles = () => notesActives().filter((t) => !t.chat && !t.box && !t.boxa)

export const noteParId = (t) => etat.espace.notes.find((e) => e.id === t)

export const collectionParId = (t) => etat.espace.folders.find((e) => e.id === t)

export const titreDe = (t) =>
  t.boxa
    ? t.chat
      ? tr('Conversation Hors IA — indisponible')
      : tr('Note Hors IA — indisponible')
    : t.box
      ? t.chat
        ? tr('Conversation privée')
        : tr('Note privée')
      : t.title || tr('Sans titre')

export const iconeDe = (t) =>
  t.boxa ? 'ShieldCheck' : t.box ? 'LockKeyhole' : t.chat ? 'MessagesSquare' : t.day ? 'CalendarDays' : 'FileText'

export const noteParTitre = (t) => notesLisibles().find((e) => normaliser(e.title) === normaliser(t))

export const texteDe = (t) =>
  t.box || t.boxa ? '' : t.chat ? t.msgs.map((e) => e.text).join(' ') : texteDuHtml(t.body)

export const liensDe = (t) => Array.from(texteDe(t).matchAll(/\[\[([^\[\]\n]+)\]\]/g), (e) => e[1])

// --- Les deux espaces (2.0) : « Notes » et « IA » ---

// L'espace d'une note. Une note sans champ `space` est dans l'espace Notes.
export const espaceDe = (note) => (note.space === 'ia' ? 'ia' : 'notes')

export const projetParId = (id) => (etat.espace.projects || []).find((p) => p.id === id)

// Ce qui range une note : son projet dans l'espace IA, sa collection dans l'espace Notes.
export const rangementDe = (note) => (espaceDe(note) === 'ia' ? projetParId(note.project) : collectionParId(note.folder))

// Les notes lisibles de l'espace Notes : ce que montrent l'Univers, les Tâches et les collections.
// (`notesLisibles` reste commune aux deux espaces : liens entre notes, recherche de titres.)
export const notesDeNotes = () => notesLisibles().filter((n) => espaceDe(n) === 'notes')

// Position du sélecteur « Notes | IA » : l'espace de la note ouverte, sinon celui de la vue.
// La corbeille est commune : elle garde la dernière position (réglage d'interface `espaceActif`).
export const positionEspace = () =>
  etat.note
    ? espaceDe(etat.note)
    : /^ia/.test(etat.vue)
      ? 'ia'
      : etat.vue === 'trash' && etat.prefs.espaceActif === 'ia'
        ? 'ia'
        : 'notes'

// Pour « Lier une note » : la note qui porte le titre saisi d'abord, puis celles dont le titre commence par la
// saisie, puis celles dont le titre la contient, puis le reste (trouvé par son texte), chaque groupe dans son ordre.
export function classerParTitre(notes, saisie) {
  const voulu = normaliser(saisie || '').trim()
  if (!voulu) return [...notes]
  const rang = (note) => {
    const titre = normaliser(note.title || '').trim()
    return titre === voulu ? 0 : titre.startsWith(voulu) ? 1 : titre.includes(voulu) ? 2 : 3
  }
  return notes
    .map((note, place) => [rang(note), place, note])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map((trio) => trio[2])
}
