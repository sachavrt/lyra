// Onglet Structure : les vrais fichiers qui pilotent Claude sur un projet (instructions, skills, agents, mémoire,
// documents), lus sur le disque par la coque. Enregistrer écrit dans le vrai fichier. Ces fichiers ne sont jamais
// copiés dans l'espace : Lyra n'en garde que les emplacements, dans la fiche du projet.
// Tous les garde-fous (emplacements admis, type, taille, copie avant écriture, conflit) sont dans la coque.
import { etat } from '../etat.js'
import { un, echapper, icone, bouton, boutonIcone, champ, option, pluriel, zonePrincipale, toast } from '../outils.js'
import { ACTIONS, GARDES, AVANT_DE_QUITTER, allerA } from '../vues/navigation.js'
import { enTete, boutonVolet, dessinerVolet } from '../vues/volet.js'
import { ouvrirFenetre, fermerFenetre, confirmer } from '../vues/fenetre.js'
import { appliquerApparence } from '../reglages.js'
import { enregistrer } from '../donnees/enregistrement.js'
import { projetParId } from '../donnees/acces.js'
import { appeler } from '../pont.js'
import { tr, trv, localeDates } from '../i18n.js'
import { ia, projets } from './base.js'
import { modifierProjet, lireChemins, lireRacines, CATEGORIES } from './projets.js'

// Libellé, icône et aide de chaque catégorie. Les textes s'affichent par trv().
const LIBELLES = {
  instructions: ['Instructions', 'BookText', 'CLAUDE.md et AGENTS.md du dossier du projet'],
  skills: ['Skills', 'Sparkles', 'Un par dossier de skill (SKILL.md)'],
  agents: ['Agents', 'WandSparkles', 'Un par fichier d’agent'],
  memory: ['M\xE9moire', 'Lightbulb', 'Ce que Claude a retenu sur ce projet'],
  docs: ['Documents', 'FileText', 'Passations, plans, \xE9tat du projet'],
}

// Les skills et agents personnels, communs à tous les projets.
const RACINES_PERSONNELLES = { instructions: [], skills: ['~/.claude/skills'], agents: ['~/.claude/agents'], memory: [], docs: [] }

const message = (erreur) => String(erreur?.message || erreur || tr('Erreur'))

// Demande à la coque. Hors de l'app il n'y a pas de coque : `null`. Un refus de la coque lève une erreur avec sa raison.
async function demander(acte, donnees) {
  const reponse = await appeler(acte, typeof donnees == 'string' ? donnees : JSON.stringify(donnees))
  try {
    return JSON.parse(reponse)
  } catch {
    return null
  }
}

export async function listerFichiers(racines) {
  try {
    const liste = await demander('projetFichiers', { racines: lireRacines(racines) })
    if (liste?.fichiers) return liste
  } catch {}
  return { fichiers: [], refusees: [], indisponible: true }
}

// --- Liste des fichiers ---

// Les fichiers affichés à l'écran : l'action « iaFichier:<rang> » ouvre celui de ce rang.
let affiches = []

function ligneFichier(fichier, racines, contexte) {
  const rang = affiches.push({ ...fichier, racines, contexte }) - 1
  return bouton(
    'iaFichier:' + rang,
    LIBELLES[fichier.categorie]?.[1] || 'FileText',
    '<div class="grow"><b class="cut">' +
      echapper(fichier.nom) +
      '</b><small class="cut">' +
      echapper(fichier.chemin) +
      '</small></div>' +
      (fichier.lectureSeule ? '<small class="mentionIA">' + tr('lecture seule') + '</small>' : '') +
      icone('ChevronRight'),
    'row',
  )
}

const aDesRacines = (racines) => CATEGORIES.some((c) => racines?.[c]?.length)

export function contenuStructure() {
  return '<section class="iaBloc iaFichiers" id="structure"><p class="iaVide">' + tr('Lecture des fichiers…') + '</p></section>'
}

export async function brancherStructure(projet) {
  const racines = lireRacines(projet.roots)
  const liste = aDesRacines(racines) ? await listerFichiers(racines) : { fichiers: [], refusees: [] }
  const cible = un('#structure')
  if (!cible || ia.projet !== projet.id) return // l'écran a changé pendant la lecture
  affiches = []
  const emplacements = bouton('iaEmplacements', 'Folder', tr('Emplacements…'), 'soft')
  if (liste.indisponible) {
    cible.innerHTML = '<p class="iaVide">' + tr('Les fichiers du projet se lisent sur le Mac : cet onglet n’est disponible que dans l’app.') + '</p>'
    return
  }
  if (!aDesRacines(racines)) {
    cible.innerHTML =
      '<div class="empty">' +
      icone('Folder', 32) +
      '<h2>' +
      tr('Aucun emplacement déclaré') +
      '</h2><p>' +
      tr('Indique où sont les instructions, les skills, les agents, la mémoire et les documents de ce projet.') +
      '</p>' +
      emplacements +
      '</div>'
    return
  }
  cible.innerHTML =
    CATEGORIES.map((categorie) => {
      const libelle = trv(LIBELLES[categorie][0]),
        aide = trv(LIBELLES[categorie][2])
      const fichiers = liste.fichiers.filter((f) => f.categorie === categorie)
      const creer =
        categorie === 'skills'
          ? boutonIcone('iaFichierCreer:skills', 'Plus', tr('Nouveau skill'))
          : categorie === 'agents'
            ? boutonIcone('iaFichierCreer:agents', 'Plus', tr('Nouvel agent'))
            : ''
      return (
        '<h5>' +
        libelle +
        creer +
        '</h5>' +
        (fichiers.map((f) => ligneFichier(f, racines, projet.name + ' › ' + tr('Structure') + ' › ' + libelle)).join('') ||
          '<p class="iaVide">' + (racines[categorie].length ? tr('Aucun fichier.') : tr('Aucun emplacement déclaré.')) + ' ' + aide + '.</p>')
      )
    }).join('') +
    liste.refusees
      .map((r) => '<p class="iaVide">' + tr('Emplacement refusé : {racine} — {raison}', { racine: echapper(r.racine), raison: echapper(r.raison) }) + '</p>')
      .join('') +
    emplacements
}

// --- Vue « Skills et agents » : ceux de tous les projets, plus les skills et agents personnels ---

export async function dessinerSkillsEtAgents() {
  if (ia.fichier) return rouvrirFichier()
  zonePrincipale.innerHTML =
    enTete(tr('Skills et agents'), '', '') + '<section class="iaBloc iaFichiers" id="skills"><p class="iaVide">' + tr('Lecture des fichiers…') + '</p></section>'
  // Les projets qui ont déclaré un emplacement de skills ou d'agents, puis les skills et agents personnels.
  const groupes = [
    ...projets()
      .map((p) => ({ nom: p.name, racines: lireRacines(p.roots) }))
      .filter((g) => g.racines.skills.length || g.racines.agents.length),
    { nom: tr('Personnels'), racines: RACINES_PERSONNELLES },
  ]
  const listes = []
  for (const groupe of groupes) {
    const racines = { instructions: [], skills: groupe.racines.skills, agents: groupe.racines.agents, memory: [], docs: [] }
    listes.push(racines.skills.length || racines.agents.length ? await listerFichiers(racines) : { fichiers: [], refusees: [] })
  }
  const cible = un('#skills')
  if (!cible || etat.vue !== 'ia-skills') return
  affiches = []
  if (listes.some((l) => l.indisponible)) {
    cible.innerHTML = '<p class="iaVide">' + tr('Les skills et les agents se lisent sur le Mac : cette vue n’est disponible que dans l’app.') + '</p>'
    return
  }
  let skills = 0,
    agents = 0
  cible.innerHTML = groupes
    .map((groupe, i) => {
      const fichiers = listes[i].fichiers.filter((f) => f.categorie === 'skills' || f.categorie === 'agents')
      skills += fichiers.filter((f) => f.categorie === 'skills').length
      agents += fichiers.filter((f) => f.categorie === 'agents').length
      return (
        '<h5>' +
        echapper(groupe.nom) +
        '</h5>' +
        (fichiers
          .map((f) => ligneFichier(f, groupe.racines, groupe.nom + ' › ' + trv(LIBELLES[f.categorie][0])))
          .join('') || '<p class="iaVide">' + tr('Aucun skill ni agent.') + '</p>')
      )
    })
    .join('')
  un('.top small', zonePrincipale)?.remove()
  un('.top .grow', zonePrincipale).insertAdjacentHTML(
    'beforeend',
    '<small>' + pluriel(skills, 'skill') + '   \xB7   ' + pluriel(agents, 'agent') + '</small>',
  )
}

// --- Éditeur d'un fichier ---

const fichierModifie = () => !!ia.fichier && ia.fichier.texte !== ia.fichier.enregistre

ACTIONS['iaFichier'] = async (rang) => {
  const fichier = affiches[+rang]
  if (!fichier) return
  try {
    const lu = await demander('projetFichierLire', { racines: fichier.racines, chemin: fichier.chemin })
    if (!lu) return toast(tr('Fichier illisible'))
    ia.fichier = { ...fichier, texte: lu.texte, enregistre: lu.texte, empreinte: lu.empreinte, lectureSeule: !!lu.lectureSeule, conflit: null }
    dessinerFichier()
  } catch (erreur) {
    toast(message(erreur))
  }
}

const nomDuFichier = (fichier) => fichier.nom.replace(/\.md$/i, '')

function etatDuFichier() {
  const f = ia.fichier
  return f.lectureSeule ? tr('Lecture seule : fourni par un plugin') : fichierModifie() ? tr('Modifié, pas encore enregistré') : tr('Enregistré dans le vrai fichier')
}

function barreFichier(actions) {
  return (
    '<div class="bar">' +
    boutonVolet() +
    boutonIcone('iaFichierFermer', 'ArrowLeft', tr('Retour')) +
    '<span class="cut">' +
    echapper(ia.fichier.contexte) +
    '</span>' +
    actions +
    '</div>'
  )
}

function dessinerFichier() {
  const f = ia.fichier
  if (f.conflit) return dessinerConflit()
  appliquerApparence()
  dessinerVolet()
  zonePrincipale.className = 'edit'
  zonePrincipale.innerHTML =
    barreFichier(
      '<small class="push" id="saved">' +
        etatDuFichier() +
        '</small>' +
        bouton('iaFichierVersions', 'RotateCcw', tr('Versions précédentes'), 'soft') +
        (f.lectureSeule ? '' : bouton('iaFichierEnregistrer', '', tr('Enregistrer'), 'primary')),
    ) +
    '<section class="page fichier"><h1>' +
    echapper(nomDuFichier(f)) +
    '</h1><small class="cut">' +
    echapper(f.chemin) +
    '</small><textarea id="iaTexte" spellcheck="false" aria-label="' +
    tr('Contenu du fichier') +
    '"' +
    (f.lectureSeule ? ' readonly' : '') +
    '></textarea></section>'
  const zone = un('#iaTexte')
  zone.value = f.texte
  zone.oninput = () => {
    f.texte = zone.value
    un('#saved').textContent = etatDuFichier()
  }
  zone.onkeydown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && !f.lectureSeule) {
      e.preventDefault()
      e.stopPropagation()
      ACTIONS['iaFichierEnregistrer']()
    }
  }
}

// Réaffiche le fichier ouvert (après un changement de barre latérale, un retour depuis une note…).
export function rouvrirFichier() {
  dessinerFichier()
}

ACTIONS['iaFichierEnregistrer'] = async () => {
  const f = ia.fichier
  if (!f || f.lectureSeule) return
  const texte = f.texte
  try {
    const reponse = await demander('projetFichierEcrire', { racines: f.racines, chemin: f.chemin, texte, empreinte: f.empreinte })
    if (!reponse) return toast(tr('Enregistrement impossible hors de l’app'))
    if (ia.fichier !== f) return
    if (reponse.conflit) {
      // Le fichier a changé sur le disque depuis son ouverture : rien n'a été écrit, on montre les deux versions.
      f.conflit = { texte: reponse.texte, empreinte: reponse.empreinte }
      return dessinerConflit()
    }
    f.empreinte = reponse.empreinte
    f.enregistre = texte
    if (un('#saved')) un('#saved').textContent = etatDuFichier()
    toast(tr('Enregistré dans le vrai fichier'))
  } catch (erreur) {
    toast(message(erreur))
  }
}

function fermerFichier() {
  const vue = etat.vue
  ia.fichier = null
  allerA(vue)
}

// La question posée avant d'abandonner un fichier modifié ; `suite` se fait si l'utilisateur confirme.
const demanderAvantDAbandonner = (suite) =>
  confirmer(tr('Fermer sans enregistrer'), tr('Tes modifications de ce fichier seront perdues.'), tr('Fermer'), suite, !0)

ACTIONS['iaFichierFermer'] = () => {
  if (!fichierModifie()) return fermerFichier()
  demanderAvantDAbandonner(fermerFichier)
}

// Un fichier modifié n'est jamais abandonné sans question, quelle que soit la sortie : barre latérale, autre
// espace, nouvelle note, recherche, mise à jour installée depuis les Réglages… Toute action passe par ici, sauf
// celles qui restent dans le fichier (les siennes, et celles qui ouvrent ou referment une fenêtre par-dessus).
const RESTE_DANS_LE_FICHIER = new Set(['close', 'accept', 'dismiss', 'sidebar', 'focus', 'search', 'help', 'prefs', 'tab', 'finder', 'majChercher', 'backup', 'export'])
GARDES.push((action, argument, poursuivre) => {
  if (!fichierModifie() || /^ia(Fichier|Conflit)/.test(action) || RESTE_DANS_LE_FICHIER.has(action)) return !1
  demanderAvantDAbandonner(() => ((ia.fichier = null), poursuivre()))
  return !0
})
// Quitter Lyra : la fermeture est retenue et la même question posée. Après « Fermer », on peut quitter.
AVANT_DE_QUITTER.push(() => {
  if (!fichierModifie()) return !1
  demanderAvantDAbandonner(fermerFichier)
  return !0
})

// --- Conflit : le fichier a changé sur le disque pendant qu'il était ouvert dans Lyra ---

function dessinerConflit() {
  const f = ia.fichier
  appliquerApparence()
  dessinerVolet()
  zonePrincipale.className = 'edit'
  zonePrincipale.innerHTML =
    barreFichier('<small class="push">' + tr('Rien n’a été écrasé') + '</small>') +
    '<section class="page fichier conflit"><h1>' +
    echapper(nomDuFichier(f)) +
    '</h1><p>' +
    tr('Ce fichier a changé sur le Mac depuis que tu l’as ouvert dans Lyra : Claude ou un autre éditeur l’a modifié. Quelle version veux-tu garder ? L’autre restera dans les versions précédentes si tu gardes la tienne.') +
    '</p><div class="versions"><div><h5>' +
    tr('Ta version, dans Lyra') +
    '</h5><textarea id="iaMienne" readonly spellcheck="false"></textarea>' +
    bouton('iaConflit:mienne', '', tr('Garder ma version'), 'primary') +
    '</div><div><h5>' +
    tr('La version du disque') +
    '</h5><textarea id="iaDisque" readonly spellcheck="false"></textarea>' +
    bouton('iaConflit:disque', '', tr('Garder celle du disque'), 'soft') +
    '</div></div></section>'
  un('#iaMienne').value = f.texte
  un('#iaDisque').value = f.conflit.texte
}

ACTIONS['iaConflit'] = (choix) => {
  const f = ia.fichier
  if (!f?.conflit) return
  const disque = f.conflit
  f.conflit = null
  // Dans les deux cas, la version du disque devient la référence pour la prochaine écriture.
  f.empreinte = disque.empreinte
  f.enregistre = disque.texte
  if (choix === 'disque') {
    f.texte = disque.texte
    return dessinerFichier()
  }
  // « Garder ma version » : la coque range d'abord celle du disque dans les versions précédentes.
  dessinerFichier()
  return ACTIONS['iaFichierEnregistrer']()
}

// --- Versions précédentes ---

let versions = []
let versionChoisie = null

ACTIONS['iaFichierVersions'] = async () => {
  const f = ia.fichier
  try {
    versions = (await demander('projetFichierVersions', { racines: f.racines, chemin: f.chemin })) || []
  } catch (erreur) {
    return toast(message(erreur))
  }
  versionChoisie = null
  ouvrirFenetre(
    tr('Versions précédentes'),
    '<p>' +
      tr('Avant chaque enregistrement, Lyra garde une copie de l’ancienne version. Les {n} dernières sont conservées.', { n: 30 }) +
      '</p><div class="results">' +
      (versions
        .map((v, i) =>
          bouton(
            'iaFichierVersion:' + i,
            'Clock',
            '<div class="grow"><b class="cut">' +
              echapper(dateDeVersion(v.date)) +
              '</b><small class="cut">' +
              echapper(tr('{n} Ko', { n: Math.max(1, Math.round(v.taille / 1024)) })) +
              '</small></div>' +
              icone('ChevronRight'),
            'row',
          ),
        )
        .join('') || '<p>' + tr('Aucune version précédente : ce fichier n’a pas encore été modifié depuis Lyra.') + '</p>') +
      '</div>',
    'wide',
    'versions',
  )
}

function dateDeVersion(texte) {
  const date = new Date(String(texte).replace(' ', 'T'))
  return isNaN(date)
    ? String(texte)
    : date.toLocaleString(localeDates(), { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

ACTIONS['iaFichierVersion'] = async (rang) => {
  const f = ia.fichier,
    version = versions[+rang]
  if (!version) return
  try {
    const lue = await demander('projetFichierVersion', { racines: f.racines, chemin: f.chemin, version: version.nom })
    versionChoisie = { ...version, texte: lue?.texte ?? '' }
  } catch (erreur) {
    return toast(message(erreur))
  }
  ouvrirFenetre(
    tr('Version du {date}', { date: dateDeVersion(version.date) }),
    '<textarea id="iaVersion" class="apercu" readonly spellcheck="false"></textarea><div class="actions">' +
      bouton('iaFichierVersions', '', tr('Autres versions'), 'soft') +
      (f.lectureSeule ? '' : bouton('iaFichierRestaurer', 'RotateCcw', tr('Restaurer cette version'), 'primary')) +
      '</div>',
    'wide',
    'versions',
  )
  un('#iaVersion').value = versionChoisie.texte
}

// Restaurer, c'est enregistrer l'ancienne version par-dessus l'actuelle (qui rejoint les versions précédentes).
ACTIONS['iaFichierRestaurer'] = () => {
  const f = ia.fichier
  if (!f || !versionChoisie) return
  f.texte = versionChoisie.texte
  fermerFenetre()
  dessinerFichier()
  return ACTIONS['iaFichierEnregistrer']()
}

// --- Créer un skill ou un agent depuis un modèle ---

let categorieCreee = ''

ACTIONS['iaFichierCreer'] = (categorie) => {
  const projet = projetParId(ia.projet)
  // Un plugin fournit ses propres skills : on ne crée rien chez lui.
  const racines = (lireRacines(projet?.roots)[categorie] || []).filter((r) => !r.split('/').includes('plugins'))
  if (!racines.length)
    return toast(
      categorie === 'skills'
        ? tr('Déclare d’abord un emplacement pour les skills (Emplacements…)')
        : tr('Déclare d’abord un emplacement pour les agents (Emplacements…)'),
    )
  categorieCreee = categorie
  ouvrirFenetre(
    categorie === 'skills' ? tr('Nouveau skill') : tr('Nouvel agent'),
    '<p>' +
      (categorie === 'skills'
        ? tr('Lyra crée le vrai dossier du skill et son fichier SKILL.md, à partir d’un modèle.')
        : tr('Lyra crée le vrai fichier de l’agent, à partir d’un modèle.')) +
      '</p>' +
      champ('fnom', tr('nom-en-minuscules-avec-tirets'), '', 'maxlength="63" spellcheck="false"') +
      (racines.length > 1
        ? '<label class="pref">' + tr('Emplacement') + '<select id="fracine">' + racines.map((r) => option(r, r, racines[0])).join('') + '</select></label>'
        : '<input type="hidden" id="fracine" value="' + echapper(racines[0]) + '">') +
      '<div class="actions">' +
      bouton('iaFichierCreerValider', '', tr('Créer'), 'primary push') +
      '</div>',
    'projet',
    'creation',
  )
  un('#fnom').onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      ACTIONS['iaFichierCreerValider']()
    }
  }
}

ACTIONS['iaFichierCreerValider'] = async () => {
  const projet = projetParId(ia.projet)
  const nom = un('#fnom').value.trim()
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(nom)) return toast(tr('Nom invalide : minuscules, chiffres et tirets seulement'))
  const racines = lireRacines(projet.roots)
  try {
    const cree = await demander('projetFichierCreer', { racines, categorie: categorieCreee, racine: un('#fracine').value, nom })
    if (!cree) return toast(tr('Création impossible hors de l’app'))
    fermerFenetre()
    const lu = await demander('projetFichierLire', { racines, chemin: cree.chemin })
    ia.fichier = {
      categorie: categorieCreee,
      nom: categorieCreee === 'skills' ? nom : nom + '.md',
      chemin: cree.chemin,
      racines,
      contexte: projet.name + ' › ' + tr('Structure') + ' › ' + trv(LIBELLES[categorieCreee][0]),
      texte: lu.texte,
      enregistre: lu.texte,
      empreinte: lu.empreinte,
      lectureSeule: false,
      conflit: null,
    }
    dessinerFichier()
    toast(categorieCreee === 'skills' ? tr('Skill créé') : tr('Agent créé'))
  } catch (erreur) {
    toast(message(erreur))
  }
}

// --- Emplacements déclarés par la fiche du projet ---

ACTIONS['iaEmplacements'] = () => {
  const projet = projetParId(ia.projet)
  const racines = lireRacines(projet.roots)
  ouvrirFenetre(
    tr('Emplacements de la structure'),
    '<p>' +
      tr('Lyra ne lit et n’écrit que dans ces dossiers. Un chemin par ligne.') +
      '</p>' +
      CATEGORIES.map(
        (c) =>
          '<label class="emplacement"><span>' +
          trv(LIBELLES[c][0]) +
          '</span><textarea id="racines-' +
          c +
          '" rows="2" spellcheck="false" placeholder="' +
          echapper(trv(LIBELLES[c][2])) +
          '">' +
          echapper(racines[c].join('\n')) +
          '</textarea></label>',
      ).join('') +
      '<div class="actions">' +
      (projet.path ? bouton('iaEmplacementsProposer', 'Folder', tr('Proposer d’après le dossier'), 'soft') : '') +
      bouton('iaEmplacementsEnregistrer', '', tr('Enregistrer'), 'primary push') +
      '</div>',
    'wide projet',
    'emplacements',
  )
}

ACTIONS['iaEmplacementsProposer'] = async () => {
  const projet = projetParId(ia.projet)
  let proposees = null
  try {
    proposees = await demander('projetEmplacements', projet.path)
  } catch {}
  if (!proposees) return toast(tr('Aucune proposition : le dossier du projet est introuvable'))
  for (const c of CATEGORIES) {
    const zone = un('#racines-' + c)
    if (zone) zone.value = lireChemins(zone.value + '\n' + (proposees[c] || []).join('\n')).join('\n')
  }
}

ACTIONS['iaEmplacementsEnregistrer'] = () => {
  const projet = projetParId(ia.projet)
  const racines = {}
  for (const c of CATEGORIES) racines[c] = lireChemins(un('#racines-' + c).value)
  modifierProjet(projet, { roots: racines })
  enregistrer()
  fermerFenetre()
  allerA('ia-projet')
}
