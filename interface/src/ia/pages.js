// Espace IA : les écrans (vue d'ensemble, toutes les notes IA, page d'un projet) et leurs actions.
// Les notes d'un projet sont de vraies notes Lyra : elles s'ouvrent dans l'éditeur habituel.
import { etat } from '../etat.js'
import {
  un,
  tous,
  echapper,
  icone,
  bouton,
  boutonIcone,
  champ,
  option,
  pluriel,
  zonePrincipale,
  zoneFenetre,
  toast,
  dateCourte,
} from '../outils.js'
import { ACTIONS, REDIRECTIONS, allerA, executer, rouvrirNote } from '../vues/navigation.js'
import { FILTRES_DE_VUE, PAGES, dessinerCartes } from '../vues/liste.js'
import { enTete, dessinerVolet, VUES } from '../vues/volet.js'
import { ouvrirFenetre, fermerFenetre, confirmer } from '../vues/fenetre.js'
import { ouvrirNote } from '../vues/note.js'
import { pastilles } from '../reglages.js'
import { collectionEditee } from '../vues/collections.js'
import { enregistrer, noteModifiee } from '../donnees/enregistrement.js'
import { espaceDe, projetParId, collectionParId, notesActives, positionEspace, titreDe, texteDe } from '../donnees/acces.js'
import { COULEURS, nouvelId } from '../donnees/exemples.js'
import { appeler } from '../pont.js'
import { tr, trv } from '../i18n.js'
import { ia, STATUTS, libelleStatut, auPluriel, couleurSure, projets, notesIA, notesDuProjet, nouveautes, marqueNouveau } from './base.js'
import { entreeRefusee, direRefus } from '../donnees/horsia.js'
import { nouveauProjet, modifierProjet, deplacerVersProjet, renvoyerDansNotes, retirerProjet } from './projets.js'
import { contenuStructure, brancherStructure, listerFichiers, dessinerSkillsEtAgents, rouvrirFichier } from './structure.js'
import { lireLaBoite } from './ingestion.js'
import { ACTIONS_DE_LA_BARRE, notesSelectionnees, rafraichir } from '../vues/gestion.js'

// --- Petits outils ---

// Remplace une action existante. `suite()` appelle l'action d'origine (celle du répartiteur de la 1.0).
function surcharger(nom, fonction) {
  const avant = ACTIONS[nom]
  const nouvelle = (argument) =>
    fonction(argument, () => {
      if (avant) return avant(argument)
      delete ACTIONS[nom]
      try {
        return executer(nom, argument)
      } finally {
        ACTIONS[nom] = nouvelle
      }
    })
  ACTIONS[nom] = nouvelle
}

export function dateRelative(moment, maintenant = Date.now()) {
  const minuit = (d) => new Date(d).setHours(0, 0, 0, 0)
  const jours = Math.round((minuit(maintenant) - minuit(moment)) / 864e5)
  return jours <= 0 ? tr('aujourd’hui') : jours === 1 ? tr('hier') : jours < 7 ? tr('il y a {n} j', { n: jours }) : dateCourte(moment)
}

const pastilleProjet = (projet, taille = 17) =>
  '<span style="color:' + couleurSure(projet.color) + '">' + icone('CircleDot', taille) + '</span>'

const projetOuvert = () => projetParId(ia.projet)

// --- Listes de notes (mêmes cartes que « Toutes les notes ») ---

FILTRES_DE_VUE['ia-notes'] = (note) => espaceDe(note) === 'ia'
FILTRES_DE_VUE['ia-projet'] = (note) =>
  espaceDe(note) === 'ia' && note.project === ia.projet && (ia.onglet === 'comptes-rendus') === (note.kind === 'compte-rendu')

function outilsDeListe(notes) {
  const etiquettes = [...new Set(notes.flatMap((n) => n.tags || []))]
  return (
    '<div class="tools"><div class="search">' +
    icone('Search') +
    champ('find', tr('Filtrer…'), etat.filtreTexte) +
    '</div>' +
    (etiquettes.length
      ? '<select id="tag">' +
        option('', tr('Toutes les étiquettes'), etat.filtreEtiquette) +
        etiquettes.map((e) => option(e, '#' + e, etat.filtreEtiquette)).join('') +
        '</select>'
      : '') +
    '<select data-pref="sort">' +
    option('date', tr('Dernière modification'), etat.prefs.sort) +
    option('name', tr('Titre A–Z'), etat.prefs.sort) +
    '</select>' +
    boutonIcone('view', etat.presentation === 'grid' ? 'Rows3' : 'LayoutGrid', tr('Changer de présentation'), 'soft') +
    '</div><section id="items"></section>'
  )
}

function brancherListe() {
  un('#find').oninput = (e) => {
    etat.filtreTexte = e.target.value
    dessinerCartes()
  }
  if (un('#tag'))
    un('#tag').onchange = (e) => {
      etat.filtreEtiquette = e.target.value
      dessinerCartes()
    }
  dessinerCartes()
}

// --- Vue d'ensemble ---

const skillsParProjet = {}

function carteProjet(projet) {
  const notes = notesDuProjet(projet.id)
  const activite = notes.length ? dateRelative(Math.max(...notes.map((n) => n.edited))) : ''
  return (
    '<article tabindex="0" role="button" data-a="iaProjet:' +
    echapper(projet.id) +
    '"><header>' +
    pastilleProjet(projet, 19) +
    '<small class="cut">' +
    echapper(libelleStatut(projet.status)) +
    '</small></header><h3>' +
    echapper(projet.name) +
    '</h3><p>' +
    echapper(projet.summary || tr('Pas encore de résumé')) +
    '</p><footer>' +
    pluriel(notes.length, 'note') +
    '<span data-skills="' +
    echapper(projet.id) +
    '">' +
    (projet.id in skillsParProjet ? ' \xB7 ' + pluriel(skillsParProjet[projet.id], 'skill') : '') +
    '</span><span class="cut push">' +
    echapper(activite) +
    '</span></footer></article>'
  )
}

function ligneNouveaute(note) {
  const projet = projetParId(note.project)
  return bouton(
    'open:' + note.id,
    note.kind === 'compte-rendu' ? 'ClipboardList' : 'FileText',
    '<div class="grow"><b class="cut">' +
      echapper((projet ? projet.name + ' — ' : '') + titreDe(note)) +
      '</b><small class="cut">' +
      echapper(note.box ? tr('Code requis') : note.boxa ? tr('Clé indisponible') : texteDe(note).slice(0, 100) || tr('Page vide')) +
      '</small></div>' +
      marqueNouveau(note) +
      icone('ChevronRight'),
    'row',
  )
}

function dessinerVueEnsemble() {
  const liste = projets(),
    nouvelles = nouveautes()
  zonePrincipale.innerHTML =
    enTete(
      tr('Espace IA'),
      bouton('iaProjetNouveau', 'Plus', tr('Projet'), 'primary'),
      pluriel(liste.length, 'projet') + '   \xB7   ' + pluriel(notesIA().length, 'note'),
    ) +
    (nouvelles.length
      ? '<section class="iaBloc" id="nouveautes"><h5>' +
        tr('Nouveautés de Claude · {n}', { n: nouvelles.length }) +
        '</h5>' +
        nouvelles.map(ligneNouveaute).join('') +
        '</section>'
      : '') +
    '<section id="projets" class="grid">' +
    (liste.map(carteProjet).join('') ||
      '<div class="empty">' +
        icone('LayoutGrid', 32) +
        '<h2>' +
        tr('Aucun projet pour le moment') +
        '</h2><p>' +
        tr('Crée un projet, ou demande à Claude d’en déposer un.') +
        '</p></div>') +
    '</section>'
  compterLesSkills()
}

// Le nombre de skills vient du disque : il est demandé à la coque après l'affichage.
async function compterLesSkills() {
  for (const projet of projets()) {
    if (!projet.roots?.skills?.length) continue
    const fichiers = (await listerFichiers(projet.roots)).fichiers
    skillsParProjet[projet.id] = fichiers.filter((f) => f.categorie === 'skills').length
    const cible = un('[data-skills="' + CSS.escape(projet.id) + '"]')
    if (cible) cible.textContent = ' \xB7 ' + pluriel(skillsParProjet[projet.id], 'skill')
  }
}

function dessinerToutesLesNotesIA() {
  const notes = notesIA()
  zonePrincipale.innerHTML =
    enTete(tr('Toutes les notes IA'), bouton('iaNote', 'Plus', tr('Nouvelle note'), 'primary'), pluriel(notes.length, 'note')) +
    outilsDeListe(notes)
  brancherListe()
}

// --- Page d'un projet ---

const ONGLETS = [
  ['notes', 'Notes'],
  ['comptes-rendus', 'Comptes-rendus'],
  ['structure', 'Structure'],
  ['liens', 'Liens'],
]

function contenuLiens(projet) {
  return (
    '<section class="iaBloc">' +
    ((projet.links || [])
      .map(
        (lien, i) =>
          '<div class="iaLigne"><div class="grow"><b class="cut">' +
          echapper(lien.label || lien.url) +
          '</b><small class="cut">' +
          echapper(lien.url) +
          '</small></div>' +
          boutonIcone('iaLienOuvrir:' + i, 'ArrowRight', tr('Ouvrir dans le navigateur')) +
          boutonIcone('iaLienRetirer:' + i, 'Trash2', tr('Retirer le lien')) +
          '</div>',
      )
      .join('') || '<p class="iaVide">' + tr('Aucun lien pour ce projet.') + '</p>') +
    bouton('iaLienAjouter', 'Plus', tr('Ajouter un lien'), 'soft') +
    '</section>'
  )
}

function dessinerProjet() {
  const projet = projetOuvert()
  if (!projet) return allerA('ia')
  if (ia.fichier) return rouvrirFichier()
  if (!ONGLETS.some((o) => o[0] === ia.onglet)) ia.onglet = 'notes'
  const notes = notesDuProjet(projet.id).filter((n) => (ia.onglet === 'comptes-rendus') === (n.kind === 'compte-rendu'))
  zonePrincipale.className = 'iaProjet'
  zonePrincipale.innerHTML =
    enTete(
      projet.name,
      '<select id="iaStatut" aria-label="' +
        tr('Statut du projet') +
        '">' +
        STATUTS.map(([valeur, libelle]) => option(valeur, trv(libelle), projet.status)).join('') +
        '</select>' +
        (projet.path ? bouton('iaDossier', 'Folder', tr('Ouvrir le dossier'), 'soft') : '') +
        boutonIcone('iaProjetModifier:' + echapper(projet.id), 'Ellipsis', tr('Modifier le projet'), 'soft'),
      projet.summary,
    ) +
    '<div class="tabs onglets">' +
    ONGLETS.map(([valeur, libelle]) => bouton('iaOnglet:' + valeur, '', trv(libelle), valeur === ia.onglet ? 'chosen' : '')).join('') +
    bouton('iaNote', 'Plus', tr('Note'), 'primary push') +
    '</div>' +
    (ia.onglet === 'structure' ? contenuStructure(projet) : ia.onglet === 'liens' ? contenuLiens(projet) : outilsDeListe(notes))
  un('#iaStatut').onchange = (e) => {
    modifierProjet(projet, { status: e.target.value })
    enregistrer()
  }
  if (ia.onglet === 'structure') brancherStructure(projet)
  else if (ia.onglet !== 'liens') brancherListe()
}

PAGES['ia'] = dessinerVueEnsemble
PAGES['ia-notes'] = dessinerToutesLesNotesIA
PAGES['ia-projet'] = dessinerProjet
PAGES['ia-skills'] = dessinerSkillsEtAgents

// --- Navigation entre les deux espaces ---

let premierAffichage = true
// Vrai pendant un passage voulu vers l'espace Notes (clic sur le sélecteur) : pas de retour au projet.
let passageVoulu = false
// Où l'on était dans chaque espace, pour y revenir par le sélecteur.
const derniere = { notes: null, ia: null }

REDIRECTIONS.push((vue) => {
  // Au lancement, Lyra reprend la position du sélecteur mémorisée.
  if (premierAffichage) {
    premierAffichage = false
    if (etat.prefs.espaceActif === 'ia') return 'ia'
  }
  // Quitter une note de l'espace IA (corbeille, verrouillage) ramène à son projet, pas à « Toutes les notes ».
  if (vue === 'notes' && !passageVoulu && etat.note && espaceDe(etat.note) === 'ia') {
    if (!projetParId(etat.note.project)) return 'ia-notes'
    ia.projet = etat.note.project
    if (!['notes', 'comptes-rendus'].includes(ia.onglet)) ia.onglet = 'notes'
    return 'ia-projet'
  }
  // Changer d'écran referme le fichier de structure ouvert.
  if (vue !== etat.vue) ia.fichier = null
})

ACTIONS['espace'] = (position) => {
  if (position === positionEspace()) return
  if (etat.note) {
    // On quitte une note ouverte pour l'autre espace : sa vue d'origine sert de point de retour.
    derniere[espaceDe(etat.note)] = null
  } else {
    derniere[position === 'ia' ? 'notes' : 'ia'] = { vue: etat.vue, collection: etat.collectionOuverte }
  }
  const retour = derniere[position]
  if (position === 'ia') {
    ia.fichier = null
    allerA(retour && /^ia/.test(retour.vue) && (retour.vue !== 'ia-projet' || projetOuvert()) ? retour.vue : 'ia')
  } else {
    const connue = retour && VUES.some((v) => v[0] === retour.vue)
    passageVoulu = true
    try {
      allerA(connue ? retour.vue : etat.prefs.start, connue && collectionParId(retour.collection) ? retour.collection : '')
    } finally {
      passageVoulu = false
    }
  }
  enregistrer()
}

ACTIONS['ia'] = () => allerA('ia')
ACTIONS['iaNotes'] = () => allerA('ia-notes')
ACTIONS['iaSkills'] = () => {
  ia.fichier = null
  allerA('ia-skills')
}
ACTIONS['iaProjet'] = (id) => {
  ia.projet = id
  ia.fichier = null
  if (ia.onglet === 'structure' || ia.onglet === 'liens') ia.onglet = 'notes'
  allerA('ia-projet')
}
ACTIONS['iaOnglet'] = (onglet) => {
  ia.onglet = onglet
  ia.fichier = null
  allerA('ia-projet')
}

// --- Créer et modifier un projet ---

let projetEdite = ''

function ouvrirFicheProjet(projet) {
  projetEdite = projet?.id || ''
  etat.couleurChoisie = projet ? couleurSure(projet.color) : COULEURS[projets().length % COULEURS.length]
  ouvrirFenetre(
    projet ? tr('Modifier le projet') : tr('Nouveau projet'),
    champ('pname', tr('Nom du projet'), projet?.name, 'maxlength="60"') +
      pastilles(etat.couleurChoisie) +
      '<label class="pref">' +
      tr('Statut') +
      '<select id="pstatus">' +
      STATUTS.map(([valeur, libelle]) => option(valeur, trv(libelle), projet?.status || 'en-cours')).join('') +
      '</select></label>' +
      champ('psummary', tr('Résumé en une phrase'), projet?.summary, 'maxlength="200"') +
      champ('ppath', tr('Dossier sur le Mac, par exemple ~/repos/MonProjet'), projet?.path, 'spellcheck="false"') +
      '<div class="actions">' +
      (projet ? boutonIcone('iaProjetRetirer', 'Trash2', tr('Retirer le projet')) : '') +
      bouton('iaProjetEnregistrer', '', tr('Enregistrer'), 'primary push') +
      '</div>',
    'projet',
    'projet',
  )
  for (const saisie of tous('input', zoneFenetre))
    saisie.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault()
        executer('iaProjetEnregistrer')
      }
    }
}

ACTIONS['iaProjetNouveau'] = () => {
  // Un déplacement n'attend la création du projet que si l'on vient de la fenêtre « Déplacer vers un projet ».
  if (etat.genreFenetre !== 'choixProjet') enAttente = null
  ouvrirFicheProjet()
}
ACTIONS['iaProjetModifier'] = (id) => {
  enAttente = null
  ouvrirFicheProjet(projetParId(id) || projetOuvert())
}

ACTIONS['iaProjetEnregistrer'] = async () => {
  const champs = {
    name: un('#pname').value.trim(),
    color: etat.couleurChoisie,
    status: un('#pstatus').value,
    summary: un('#psummary').value,
    path: un('#ppath').value,
  }
  if (!champs.name) return toast(tr('Choisis un nom'))
  let projet = projetParId(projetEdite)
  const nouveau = !projet
  const changes = projet ? modifierProjet(projet, champs) : []
  if (nouveau) projet = nouveauProjet(etat.espace, champs)
  // Un dossier vient d'être indiqué et aucun emplacement n'est déclaré : la coque propose ceux qui existent.
  // (Si l'utilisateur a vidé les emplacements lui-même, on ne les remplit pas à sa place.)
  const dossierIndique = projet.path && (nouveau || changes.includes('path'))
  if (dossierIndique && !projet.editedFields.includes('roots') && !Object.values(projet.roots || {}).some((r) => r.length)) {
    const proposees = await emplacementsHabituels(projet.path)
    if (proposees) modifierProjet(projet, { roots: proposees }, { aLaMain: false })
  }
  enregistrer()
  fermerFenetre()
  if (enAttente) return deplacerVers(projet)
  if (nouveau) {
    ia.projet = projet.id
    ia.onglet = 'notes'
    return allerA('ia-projet')
  }
  etat.note ? rouvrirNote() : allerA(etat.vue, etat.collectionOuverte)
}

// Les emplacements habituels d'un dossier de projet (instructions, skills, agents, mémoire, documents), s'ils existent.
export async function emplacementsHabituels(dossier) {
  try {
    return JSON.parse(await appeler('projetEmplacements', dossier))
  } catch {
    return null // hors de l'app, ou dossier refusé
  }
}

ACTIONS['iaProjetRetirer'] = () => {
  const projet = projetParId(projetEdite)
  if (!projet) return
  confirmer(
    tr('Retirer le projet'),
    tr('Ses notes reviendront dans l’espace Notes. Rien n’est supprimé, ni dans Lyra ni dans le dossier du projet.'),
    tr('Retirer'),
    () => {
      retirerProjet(etat.espace, projet.id)
      if (ia.projet === projet.id) ia.projet = ''
      enregistrer(!0)
      allerA('ia')
    },
    !0,
  )
}

ACTIONS['iaDossier'] = () => {
  appeler('projetOuvrirDossier', projetOuvert()?.path || '')
    .then((reponse) => reponse !== 'ok' && toast(reponse))
    .catch((erreur) => toast(String(erreur?.message || erreur)))
}

// --- Liens d'un projet ---

ACTIONS['iaLienAjouter'] = () => {
  ouvrirFenetre(
    tr('Ajouter un lien'),
    champ('llabel', tr('Nom du lien'), '', 'maxlength="80"') +
      champ('lurl', 'https://…', '', 'spellcheck="false"') +
      '<div class="actions">' +
      bouton('iaLienEnregistrer', '', tr('Ajouter'), 'primary push') +
      '</div>',
    'projet',
    'lien',
  )
}

ACTIONS['iaLienEnregistrer'] = () => {
  const projet = projetOuvert(),
    url = un('#lurl').value.trim()
  if (!/^https?:\/\/\S+$/i.test(url)) return toast(tr('L’adresse doit commencer par https://'))
  modifierProjet(projet, { links: [...(projet.links || []), { label: un('#llabel').value.trim(), url }] })
  enregistrer()
  fermerFenetre()
  allerA('ia-projet')
}

ACTIONS['iaLienRetirer'] = (index) => {
  const projet = projetOuvert()
  modifierProjet(projet, { links: (projet.links || []).filter((l, i) => i !== +index) })
  enregistrer()
  allerA('ia-projet')
}

// Lyra ne se connecte à rien : le lien est confié au navigateur par défaut du Mac.
ACTIONS['iaLienOuvrir'] = (index) => {
  const lien = projetOuvert()?.links?.[+index]
  if (lien)
    appeler('ouvrirLien', lien.url)
      .then((reponse) => reponse !== 'ok' && toast(reponse))
      .catch((erreur) => toast(String(erreur?.message || erreur)))
}

// --- Notes d'un projet ---

function creerNoteIA(projet) {
  const note = {
    id: nouvelId(),
    title: '',
    body: '',
    tags: [],
    folder: '',
    edited: Date.now(),
    space: 'ia',
    project: projet.id,
    author: 'moi',
    kind: 'note',
  }
  etat.espace.notes.unshift(note)
  enregistrer()
  if (ia.onglet !== 'notes') ia.onglet = 'notes'
  ouvrirNote(note)
  un('#title').focus()
}

function choisirProjet(titre, action) {
  ouvrirFenetre(
    titre,
    (projets()
      .map((p) => bouton(action + ':' + p.id, '', pastilleProjet(p) + '<span class="cut">' + echapper(p.name) + '</span>', 'nav'))
      .join('') || '<p>' + tr('Aucun projet pour le moment.') + '</p>') + bouton('iaProjetNouveau', 'Plus', tr('Nouveau projet'), 'nav'),
    '',
    'choixProjet',
  )
}

// « + Note » : dans le projet affiché (ou celui de la note ouverte) ; ailleurs, on demande lequel.
ACTIONS['iaNote'] = (id) => {
  const projet =
    projetParId(id) || (etat.note ? projetParId(etat.note.project) : etat.vue === 'ia-projet' ? projetOuvert() : null)
  fermerFenetre()
  enAttente = null
  if (projet) return creerNoteIA(projet)
  if (!projets().length) {
    toast(tr('Crée d’abord un projet'))
    return ouvrirFicheProjet()
  }
  choisirProjet(tr('Nouvelle note dans…'), 'iaNote')
}

// « Nouvelle note » et ⌘N créent, en position « IA », une note de projet.
surcharger('new', (argument, suite) => (positionEspace() === 'ia' ? ACTIONS['iaNote']() : suite()))

// Le double d'une note déposée par Claude est une note de l'utilisateur : il ne garde pas le lien avec le dépôt.
surcharger('duplicate', (argument, suite) => {
  const origine = etat.note
  suite()
  if (etat.note !== origine && etat.note.source?.type === 'depot') {
    delete etat.note.source
    delete etat.note.seen
    etat.note.author = 'moi'
    enregistrer()
    rouvrirNote()
  }
})

// --- Passer d'un espace à l'autre ---

// Ce que la fenêtre « Déplacer vers un projet » déplacera : la note ouverte, ou les notes d'une collection.
let enAttente = null

const sousPagesDe = (note) => notesActives().filter((n) => n.parent === note.id && espaceDe(n) === espaceDe(note))

ACTIONS['iaDeplacer'] = () => {
  enAttente = { notes: [etat.note], ouverte: true }
  choisirProjet(tr('Déplacer vers un projet'), 'iaDeplacerVers')
}

ACTIONS['iaCollectionVersProjet'] = () => {
  const collection = collectionParId(collectionEditee)
  if (!collection) return
  const notes = notesActives().filter((n) => n.folder === collection.id && !n.chat && espaceDe(n) === 'notes')
  if (!notes.length) return toast(tr('Cette collection n’a aucune note à déplacer'))
  enAttente = { notes, collection }
  choisirProjet(tr('Déplacer {notes} vers un projet', { notes: pluriel(notes.length, 'note') }), 'iaDeplacerVers')
}

ACTIONS['iaDeplacerVers'] = (id) => deplacerVers(projetParId(id))

// Sur une sélection (barre flottante des listes) : vers un projet depuis l'espace Notes ;
// dans l'espace IA, vers un autre projet ou retour dans l'espace Notes.
ACTIONS_DE_LA_BARRE.notes.splice(1, 0, ['iaSelProjet', 'MoveRight', 'Projet'])
ACTIONS_DE_LA_BARRE['ia-notes'] = ACTIONS_DE_LA_BARRE['ia-projet'] = [
  ['iaSelProjet', 'MoveRight', 'Projet'],
  ['iaSelRenvoyer', 'CornerDownLeft', 'Notes'],
  ...ACTIONS_DE_LA_BARRE.notes.filter(([action]) => !['selCollection', 'iaSelProjet'].includes(action)),
]

ACTIONS['iaSelProjet'] = () => {
  const notes = notesSelectionnees().filter((n) => n && !n.chat)
  if (!notes.length) return
  enAttente = { notes, selection: true }
  choisirProjet(tr('Déplacer {notes} vers un projet', { notes: pluriel(notes.length, 'note') }), 'iaDeplacerVers')
}

// Des notes glissées sur un projet de la barre latérale (vues/glisser.js) : même chemin que la barre flottante.
// Celles qui y sont déjà ne bougent pas.
ACTIONS['iaGlisserVersProjet'] = ({ ids, projet: id }) => {
  const projet = projetParId(id)
  const notes = ids.map((n) => etat.espace.notes.find((note) => note.id === n)).filter((n) => n && !n.chat && !(espaceDe(n) === 'ia' && n.project === id))
  if (!projet || !notes.length) return
  enAttente = { notes, selection: true }
  deplacerVers(projet)
}

ACTIONS['iaSelRenvoyer'] = () => {
  const notes = notesSelectionnees().filter(Boolean)
  if (!notes.length) return
  enAttente = { notes, selection: true }
  deplacerVers(null)
}

// Déplace ce qui est en attente vers `projet`, ou vers l'espace Notes si `projet` est absent.
function deplacerVers(projet, avecSousPages) {
  const attente = enAttente
  if (!attente) return
  const note = attente.ouverte ? attente.notes[0] : null
  const sousPages = note ? sousPagesDe(note) : []
  if (sousPages.length && avecSousPages === undefined) {
    // La note a des sous-pages : on demande s'il faut les emmener.
    cibleEnAttente = projet || null
    return ouvrirFenetre(
      tr('Déplacer aussi ses {pages} ?', { pages: pluriel(sousPages.length, 'sous-page') }),
      bouton('iaDeplacerAvec:1', 'Files', tr('Oui, avec ses sous-pages'), 'nav') +
        bouton('iaDeplacerAvec:0', 'FileText', tr('Non, seulement cette note'), 'nav'),
      '',
      'choixProjet',
    )
  }
  enAttente = null
  fermerFenetre()
  const notes = [...attente.notes, ...(avecSousPages ? sousPages : [])]
  const nombre = projet ? deplacerVersProjet(notes, projet) : renvoyerDansNotes(notes)
  // Renvoyée depuis la liste de la note : elle arrive dans la collection choisie (ses sous-pages, hors de toute collection).
  if (!projet && note && attente.versCollection) note.folder = attente.versCollection
  if (note) {
    // Note ouverte : si elle est déverrouillée, la réécrire la rechiffre avec sa nouvelle place.
    etat.cleNote ? noteModifiee() : enregistrer()
    rouvrirNote()
    return toast(projet ? tr('Déplacée vers {projet}', { projet: projet.name }) : tr('Renvoyée dans Notes'))
  }
  enregistrer(!0)
  const bilan = projet
    ? auPluriel(nombre)
      ? tr('{n} notes déplacées vers {projet}', { n: nombre, projet: projet.name })
      : tr('{n} note déplacée vers {projet}', { n: nombre, projet: projet.name })
    : auPluriel(nombre)
      ? tr('{n} notes renvoyées dans Notes', { n: nombre })
      : tr('{n} note renvoyée dans Notes', { n: nombre })
  if (attente.selection) {
    // Sélection d'une liste : on reste sur la liste, les notes parties n'y sont plus.
    rafraichir()
    return toast(bilan)
  }
  ia.projet = projet.id
  ia.onglet = 'notes'
  allerA('ia-projet')
  toast(bilan)
}

let cibleEnAttente = null

ACTIONS['iaDeplacerAvec'] = (oui) => deplacerVers(cibleEnAttente, oui === '1')

ACTIONS['iaRenvoyer'] = () => {
  enAttente = { notes: [etat.note], ouverte: true }
  deplacerVers(null)
}

// Depuis la liste « où ranger la note » de la note ouverte (vues/note.js) : dans un projet de l'espace IA,
// ou dans une collection de l'espace Notes ('' : hors de toute collection).
ACTIONS['iaRangerProjet'] = (id) => {
  const projet = projetParId(id)
  if (!projet || !etat.note || etat.note.chat) return
  enAttente = { notes: [etat.note], ouverte: true }
  deplacerVers(projet)
}

ACTIONS['iaRangerCollection'] = (id) => {
  if (!etat.note || espaceDe(etat.note) !== 'ia') return
  // Vers une collection Hors IA sans la clé d'appareil : refusé, la note reste dans son projet.
  if (entreeRefusee(id)) return direRefus()
  enAttente = { notes: [etat.note], ouverte: true, versCollection: collectionParId(id) ? id : '' }
  deplacerVers(null)
}

// --- Démarrage ---

// Appelé une fois l'espace ouvert : lit la boîte de dépôt, puis à chaque retour de l'app au premier plan.
export function demarrerEspaceIA() {
  const lire = () =>
    lireLaBoite()
      .then((bilan) => bilan.change && redessinerApresDepot(bilan))
      .catch((erreur) => console.error(erreur))
  // La coque appelle onLyraActive au retour au premier plan : on garde ce qui y était déjà branché (le réveil de l'Univers).
  const dejaBranche = window.onLyraActive
  window.onLyraActive = () => (dejaBranche?.(), lire())
  return lire()
}

// Après un dépôt : l'écran de l'espace IA est redessiné, sauf si une fenêtre, une note ou un fichier est ouvert
// (alors seule la barre latérale change : compteurs, nombre de nouveautés).
function redessinerApresDepot(bilan) {
  if (bilan.message) toast(bilan.message)
  if (etat.genreFenetre || ia.fichier) return
  if (!etat.note && /^ia/.test(etat.vue)) allerA(etat.vue)
  else dessinerVolet()
}
