// Espace IA : état de navigation, lectures sur les projets, et les petits morceaux d'interface que les
// écrans communs affichent (sélecteur « Notes | IA », barre latérale, pastilles). Ce module ne dépend pas
// de la navigation : il peut être importé par volet.js, liste.js, note.js et recherche.js.
import { etat } from '../etat.js'
import { echapper, icone, bouton, boutonIcone, option } from '../outils.js'
import { espaceDe, notesActives, positionEspace } from '../donnees/acces.js'
import { COULEURS } from '../donnees/exemples.js'
import { enregistrer } from '../donnees/enregistrement.js'
import { tr, trv, langue } from '../i18n.js'

// Où l'on est dans l'espace IA : projet ouvert, onglet de sa page, fichier de structure ouvert.
export const ia = { projet: '', onglet: 'notes', fichier: null }

export const STATUTS = [
  ['en-cours', 'En cours'],
  ['en-pause', 'En pause'],
  ['termine', 'Terminé'],
]

// Le statut rangé dans l'espace ne change pas avec la langue ; seul son libellé est traduit.
export const libelleStatut = (statut) => trv((STATUTS.find((s) => s[0] === statut) || STATUTS[0])[1])

// L'accord d'une phrase comptée suit la langue : « 0 note déplacée », mais « 0 notes moved ».
export const auPluriel = (nombre) => (langue() === 'fr' ? nombre > 1 : nombre !== 1)

// Une couleur de projet vient du fichier ou d'un dépôt : on ne l'écrit dans la page que si c'en est une.
export const couleurSure = (couleur) => (/^#[0-9a-f]{6}$/i.test(couleur || '') ? couleur : COULEURS[0])

export const projets = () => etat.espace.projects || []

export const notesIA = () => notesActives().filter((n) => espaceDe(n) === 'ia')

export const notesDuProjet = (id) => notesIA().filter((n) => n.project === id)

// Ce que Claude a déposé et que l'utilisateur n'a pas encore ouvert.
export const nouveautes = () =>
  notesIA()
    .filter((n) => n.author === 'claude' && n.seen === false)
    .sort((a, b) => b.edited - a.edited)

// --- Pastilles et mentions ---

export const mentionIA = (note) => (espaceDe(note) === 'ia' ? '<small class="mentionIA">' + tr('IA') + '</small>' : '')

export const pastilleAuteur = (note) =>
  espaceDe(note) !== 'ia'
    ? ''
    : note.author === 'claude'
      ? '<small class="auteur claude">Claude</small>'
      : '<small class="auteur">' + tr('Moi') + '</small>'

export const marqueNouveau = (note) =>
  espaceDe(note) !== 'ia' || note.author !== 'claude'
    ? ''
    : note.seen === false
      ? '<small class="nouveau">' + (note.source?.nouvelleVersion ? tr('nouvelle version') : tr('nouveau')) + '</small>'
      : ''

// Ce qu'une liste affiche à côté d'une note. Là où les deux espaces se mêlent (recherche, corbeille, favoris) :
// la mention « IA ». Dans les listes de l'espace IA : l'auteur, et « nouveau » tant que la note n'a pas été ouverte.
export const mentionsDe = (note) =>
  espaceDe(note) !== 'ia'
    ? ''
    : /^ia/.test(etat.vue) && etat.genreFenetre !== 'search'
      ? pastilleAuteur(note) + marqueNouveau(note)
      : mentionIA(note)

// --- Barre latérale ---

// Le sélecteur à deux positions, en haut de la barre latérale. Un chiffre suit « IA » quand Claude a déposé du nouveau.
export function selecteurEspaces() {
  const position = positionEspace()
  const attente = nouveautes().length
  return (
    '<div class="espaces">' +
    bouton('espace:notes', '', tr('Notes'), position === 'notes' ? 'chosen' : '') +
    bouton('espace:ia', '', tr('IA') + (attente ? '<small>' + attente + '</small>' : ''), position === 'ia' ? 'chosen' : '') +
    '</div>'
  )
}

export const VUES_IA = [
  ['ia', 'LayoutGrid', 'Vue d’ensemble', 'ia'],
  ['iaNotes', 'Files', 'Toutes les notes IA', 'ia-notes'],
  ['iaSkills', 'Sparkles', 'Skills et agents', 'ia-skills'],
]

// Le milieu de la barre latérale en position « IA » : vues, puis projets.
export function navigationIA() {
  const vue = etat.note ? '' : etat.vue
  const projetChoisi = etat.note ? etat.note.project : etat.vue === 'ia-projet' ? ia.projet : ''
  return (
    VUES_IA.map(([action, image, libelle, v]) => bouton(action, image, trv(libelle), 'nav ' + (vue === v ? 'chosen' : ''))).join('') +
    '<h5>' +
    tr('Projets') +
    boutonIcone('iaProjetNouveau', 'Plus', tr('Créer un projet')) +
    '</h5>' +
    projets()
      .map(
        (p) =>
          '<div class="folder">' +
          bouton(
            'iaProjet:' + p.id,
            '',
            '<span style="color:' +
              couleurSure(p.color) +
              '">' +
              icone('CircleDot') +
              '</span><span class="cut">' +
              echapper(p.name) +
              '</span><small>' +
              notesDuProjet(p.id).length +
              '</small>',
            'nav ' + (projetChoisi === p.id ? 'chosen' : ''),
          ) +
          boutonIcone('iaProjetModifier:' + p.id, 'Ellipsis', tr('Modifier le projet')) +
          '</div>',
      )
      .join('')
  )
}

export const optionsProjets = (choisi) => projets().map((p) => option(p.id, p.name, choisi)).join('')

// Ouvrir une note déposée par Claude la marque vue. Pour une note verrouillée, `note` est la copie déchiffrée :
// le champ en clair de l'exemplaire rangé dans l'espace est mis à jour lui aussi.
export function marquerVue(note) {
  if (note.seen !== false) return
  note.seen = true
  const rangee = etat.espace.notes.find((n) => n.id === note.id)
  if (rangee) rangee.seen = true
  enregistrer()
}
