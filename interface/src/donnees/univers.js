// Ce que montre l'Univers : les notes lisibles des deux espaces. Une note de l'espace Notes est rangée
// par sa collection, une note de l'espace IA par son projet. Fonctions pures, sans état ni écran.

const NEUTRE = '#b8b9cf'
const SANS_COLLECTION = { id: 'none', name: 'Sans collection', color: NEUTRE }
const IA_SANS_PROJET = { id: 'ia', name: 'Espace IA', color: NEUTRE }

const trouver = (liste, id) => (liste || []).find((e) => e.id === id)
// La couleur d'un projet n'est pas vérifiée à la lecture de l'espace (un refus empêcherait de l'ouvrir) : elle l'est
// ici. La galaxie lui ajoute deux positions pour ses dégradés, il lui faut donc exactement « #rrggbb ».
const couleur = (c) => (typeof c == 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : NEUTRE)
const etiquette = ({ id, name, color }) => ({ id, name, color: couleur(color) })

// Le rangement d'une note dans l'Univers : {id, name, color}. `id` est aussi la valeur du filtre.
export function rangementUnivers(note, espace) {
  if (note.space === 'ia') {
    const projet = trouver(espace.projects, note.project)
    return projet ? etiquette(projet) : IA_SANS_PROJET
  }
  const collection = trouver(espace.folders, note.folder)
  return collection ? etiquette(collection) : SANS_COLLECTION
}

// Les groupes dessinés par la galaxie, dans l'ordre : collections, sans collection, projets, IA sans projet.
export function groupesUnivers(espace, notes) {
  const rangs = [...(espace.folders || []).map(etiquette), SANS_COLLECTION, ...(espace.projects || []).map(etiquette), IA_SANS_PROJET]
  const parId = new Map(rangs.map((rang) => [rang.id, { ...rang, notes: [] }]))
  for (const note of notes) parId.get(rangementUnivers(note, espace).id).notes.push(note)
  return [...parId.values()].filter((groupe) => groupe.notes.length)
}

// Un filtre mémorisé peut viser une collection ou un projet supprimé depuis : il ne vaut alors plus rien.
export const filtreUniversValide = (espace, filtre) =>
  !filtre || filtre === 'none' || filtre === 'ia' || !!trouver(espace.folders, filtre) || !!trouver(espace.projects, filtre)

export const filtrerUnivers = (espace, notes, filtre) =>
  filtre ? notes.filter((note) => rangementUnivers(note, espace).id === filtre) : notes
