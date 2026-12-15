// L'état partagé de l'interface : espace ouvert, vue courante, note ouverte, filtres.

export const etat = {
  espace: undefined,
  prefs: undefined,
  vue: 'space',
  collectionOuverte: '',
  note: undefined,
  cleNote: undefined,
  galaxie: undefined,
  editeur: undefined,
  immersif: !1,
  vueRetour: 'notes',
  filtreTexte: '',
  derniereActivite: Date.now(),
  essaisCode: {},
  presentation: 'grid',
  filtreEtiquette: '',
  ongletReglages: 'Apparence',
  filtreUnivers: '',
  genreFenetre: '',
  cibleCode: undefined,
  couleurChoisie: undefined,
}
