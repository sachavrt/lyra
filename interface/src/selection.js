// Sélection multiple dans les listes de notes, et annulation des suppressions et des déplacements.
// Module pur : il ne touche ni au DOM ni à l'état partagé. L'espace à modifier lui est passé en argument.

const TAILLE_PILE = 100

export function creerSelection() {
  const ids = new Set()
  let ancre = null // dernière note cliquée : point de départ de ⇧ + clic
  let serie = [] // série posée par le dernier ⇧ + clic ; le suivant la remplace
  let cle = null // vue affichée ; la sélection ne survit pas à un changement de vue
  const pile = [] // actions annulables de la session, la plus récente à la fin (jamais enregistrée)

  const oublier = () => {
    ids.clear()
    ancre = null
    serie = []
  }
  const empiler = (action) => {
    pile.push(action)
    if (pile.length > TAILLE_PILE) pile.shift()
  }

  return {
    get taille() {
      return ids.size
    },
    a: (id) => ids.has(id),
    // Les identifiants sélectionnés, dans l'ordre d'affichage donné.
    liste: (ordre) => ordre.filter((id) => ids.has(id)),

    // ⌘ + clic
    basculer(id) {
      ids.has(id) ? ids.delete(id) : ids.add(id)
      ancre = id
      serie = []
    },
    // ⇧ + clic : la série va de l'ancre à la note cliquée, dans l'ordre affiché.
    etendre(id, ordre) {
      if (!ordre.includes(id)) return
      if (!ordre.includes(ancre)) ancre = id
      const [debut, fin] = [ordre.indexOf(ancre), ordre.indexOf(id)].sort((x, y) => x - y)
      for (const ancien of serie) ids.delete(ancien)
      serie = ordre.slice(debut, fin + 1)
      for (const nouveau of serie) ids.add(nouveau)
    },
    // ⌘ A
    tout(ordre) {
      oublier()
      for (const id of ordre) ids.add(id)
    },
    // Remplace la sélection (après une duplication : les copies).
    remplacer(liste) {
      oublier()
      for (const id of liste) ids.add(id)
    },
    // Échap
    vider: oublier,
    // Ce qui n'est plus affiché (filtre, note partie ailleurs) sort de la sélection.
    garder(ordre) {
      for (const id of [...ids]) if (!ordre.includes(id)) ids.delete(id)
      if (!ordre.includes(ancre)) ancre = null
      serie = serie.filter((id) => ids.has(id))
    },
    // À appeler à chaque affichage d'une liste, avec une clé qui nomme la vue.
    contexte(nouvelle) {
      if (nouvelle !== cle) oublier()
      cle = nouvelle
    },

    // Met des notes à la corbeille. Rend les identifiants réellement déplacés.
    // Une note « Hors IA » restée chiffrée faute de clé (`boxa`) ne se supprime pas : elle est laissée.
    corbeille(espace, liste) {
      const faites = []
      for (const note of espace.notes)
        if (liste.includes(note.id) && !note.deleted && !note.boxa) {
          note.deleted = true
          faites.push(note.id)
          ids.delete(note.id)
        }
      if (faites.length) empiler({ type: 'suppression', ids: faites })
      return faites
    },
    // Une mise à la corbeille faite ailleurs dans l'interface, à rendre annulable elle aussi.
    retenirSuppression(liste) {
      empiler({ type: 'suppression', ids: [...liste] })
    },
    // Change des notes de collection ('' : sans collection). Une note verrouillée garde sa collection
    // (elle est chiffrée avec le reste) et une conversation n'en a pas : elles sont rendues dans `ignorees`.
    deplacer(espace, liste, collection) {
      const avant = [],
        ignorees = []
      for (const note of espace.notes) {
        if (!liste.includes(note.id) || note.deleted) continue
        if (note.box || note.boxa || note.chat) {
          ignorees.push(note.id)
          continue
        }
        if ((note.folder || '') === collection) continue
        avant.push({ id: note.id, folder: note.folder || '', exemple: !!note.demo })
        note.folder = collection
        delete note.demo
      }
      if (avant.length) empiler({ type: 'deplacement', avant })
      return { deplacees: avant.map((a) => a.id), ignorees }
    },

    get annulable() {
      return pile.length > 0
    },
    // ⌘ Z : défait la dernière action qui a encore quelque chose à rendre. Rend { type, ids } ou null.
    annuler(espace) {
      while (pile.length) {
        const action = pile.pop()
        const rendues = []
        if (action.type === 'suppression') {
          for (const note of espace.notes)
            if (action.ids.includes(note.id) && note.deleted) {
              delete note.deleted
              rendues.push(note.id)
            }
        } else
          for (const { id, folder, exemple } of action.avant) {
            const note = espace.notes.find((n) => n.id === id)
            if (!note || note.box || note.boxa) continue
            note.folder = espace.folders.some((c) => c.id === folder) ? folder : ''
            if (exemple) note.demo = true
            rendues.push(id)
          }
        if (rendues.length) return { type: action.type, ids: rendues }
      }
      return null
    },
  }
}

// La sélection de l'app.
export const selection = creerSelection()
