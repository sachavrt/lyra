// Actions sur plusieurs notes à la fois, ordre des collections, tri des fichiers déposés.
// Fonctions pures : l'espace (ou la liste à modifier) est passé en argument, rien n'est enregistré ni dessiné ici.
// Aucune de ces actions ne change la date de modification : le contenu des notes ne bouge pas.
// Les textes que ces fonctions posent dans une note ou un fichier (« Sans titre », « · copie ») sont en français
// par défaut ; l'appelant les donne dans la langue de l'espace.

const SANS_TITRE = 'Sans titre'

// Les notes visées qu'on peut modifier (ni à la corbeille, ni verrouillées) et celles qu'on laisse.
// `boxa` : note « Hors IA » restée chiffrée faute de clé d'appareil (horsia.js) ; elle ne se modifie pas non plus.
const scellee = (n) => !!(n.box || n.boxa)

function repartir(espace, ids) {
  const visees = espace.notes.filter((n) => ids.includes(n.id) && !n.deleted)
  return { modifiables: visees.filter((n) => !scellee(n)), ignorees: visees.filter(scellee).map((n) => n.id) }
}

// ⌘ D : comme « Dupliquer » d'une note en 1.0. Les copies arrivent en tête, dans l'ordre des originaux.
// Une copie n'est pas la page importée ou déposée d'origine : elle ne garde pas `source`.
// `sansTitre` : le nom d'une note sans titre ; `titreCopie(titre)` : le titre du double.
export function dupliquer(
  espace,
  ids,
  { nouvelId, maintenant = Date.now(), sansTitre = SANS_TITRE, titreCopie = (titre) => titre + ' · copie' },
) {
  const copies = repartir(espace, ids).modifiables.map((note) => {
    const copie = JSON.parse(JSON.stringify(note))
    // Le double d'une note déposée par Claude est une note de l'utilisateur : ni lien avec le dépôt, ni « nouveau »,
    // ni pastille « Claude » (comme « Dupliquer » sur une note ouverte, ia/pages.js).
    delete copie.source
    delete copie.seen
    copie.author && (copie.author = 'moi')
    return Object.assign(copie, {
      id: nouvelId(),
      title: titreCopie(note.title || sansTitre),
      day: '',
      demo: false,
      edited: maintenant,
      created: maintenant, // une copie naît maintenant
    })
  })
  espace.notes.unshift(...copies)
  return copies.map((c) => c.id)
}

// « #idée, projet » → ['idée', 'projet'] : la même lecture que le champ d'étiquettes d'une note.
export const lireEtiquettes = (saisie) => [
  ...new Set(
    saisie
      .split(',')
      .map((e) => e.trim().replace(/^#/, ''))
      .filter(Boolean),
  ),
]

export function etiqueter(espace, ids, etiquettes) {
  const { modifiables, ignorees } = repartir(espace, ids)
  for (const note of modifiables) {
    note.tags = [...new Set([...(note.tags || []), ...etiquettes])]
    delete note.demo
  }
  return { modifiees: modifiables.map((n) => n.id), ignorees }
}

// Comme dans le Finder : tout passe en favori, sauf si tout l'est déjà (alors tout est retiré).
export function basculerFavori(espace, ids) {
  const { modifiables, ignorees } = repartir(espace, ids)
  const favori = !modifiables.every((n) => n.fav)
  for (const note of modifiables) {
    note.fav = favori
    delete note.demo
  }
  return { favori, modifiees: modifiables.map((n) => n.id), ignorees }
}

export function restaurer(espace, ids) {
  const rendues = espace.notes.filter((n) => ids.includes(n.id) && n.deleted)
  for (const note of rendues) delete note.deleted
  return rendues.map((n) => n.id)
}

export function purger(espace, ids) {
  const parties = espace.notes.filter((n) => ids.includes(n.id) && n.deleted).map((n) => n.id)
  espace.notes = espace.notes.filter((n) => !parties.includes(n.id))
  return parties
}

// Déplace une collection juste avant ou juste après une autre. Rend vrai si l'ordre a changé.
export function reordonner(collections, idDeplacee, idCible, apres) {
  const depart = collections.findIndex((c) => c.id === idDeplacee)
  if (depart < 0 || idDeplacee === idCible || !collections.some((c) => c.id === idCible)) return false
  const [deplacee] = collections.splice(depart, 1)
  const arrivee = collections.findIndex((c) => c.id === idCible) + (apres ? 1 : 0)
  collections.splice(arrivee, 0, deplacee)
  return arrivee !== depart
}

// Parmi des fichiers déposés : ceux que l'import de la 1.0 sait lire, et les autres (fichiers cachés à part).
export function trierFichiers(fichiers) {
  const visibles = fichiers.filter((f) => !f.name.startsWith('.'))
  const importable = (f) => /\.(md|txt)$/i.test(f.name)
  return { importables: visibles.filter(importable), ignores: visibles.filter((f) => !importable(f)) }
}

// Tous les fichiers d'une liste d'entrées déposées (FileSystemEntry), dossiers parcourus en profondeur.
// On s'arrête à `limite` fichiers : un dossier énorme lâché par erreur ne doit pas figer l'app.
export async function fichiersDesEntrees(entrees, limite = 2000, fichiers = []) {
  for (const entree of entrees) {
    if (fichiers.length >= limite) break
    if (entree.isDirectory) {
      const lecteur = entree.createReader()
      // readEntries rend les entrées par paquets ; un paquet vide marque la fin.
      while (fichiers.length < limite) {
        const paquet = await new Promise((ok, echec) => lecteur.readEntries(ok, echec)).catch(() => [])
        if (!paquet.length) break
        await fichiersDesEntrees(paquet, limite, fichiers)
      }
    } else {
      const fichier = await new Promise((ok, echec) => entree.file(ok, echec)).catch(() => null)
      if (fichier) fichiers.push(fichier)
    }
  }
  return fichiers
}

// Export Markdown. Une note : le même fichier que l'export d'une note en 1.0. Plusieurs : un seul fichier
// qui les enchaîne, séparées par un trait (un panneau d'enregistrement ne reçoit qu'un fichier).
export function enMarkdown(notes, versMarkdown, jour, sansTitre = SANS_TITRE) {
  const titreDe = (note) => note.title || sansTitre
  const textes = notes.map((n) => '# ' + titreDe(n) + '\n\n' + versMarkdown(n.body))
  if (notes.length === 1) return { nom: titreDe(notes[0]).replace(/[^\p{L}\d _-]/gu, '_') + '.md', contenu: textes[0] }
  return { nom: 'Lyra-' + notes.length + '-notes-' + jour + '.md', contenu: textes.join('\n\n---\n\n') + '\n' }
}
