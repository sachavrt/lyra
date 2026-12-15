// La boîte de dépôt, côté interface. Claude pose un fichier Markdown dans `depot/` ; ce module lit son
// en-tête et décide ce qu'il devient dans l'espace. Fonctions pures : rien n'est lu ni écrit sur le disque ici
// (la coque liste, lit et range les fichiers ; `ingestion.js` fait le lien).
//
//   ---
//   id: atlas-compte-rendu-2026-12-13
//   projet: Atlas
//   type: compte-rendu            # note | compte-rendu | projet
//   titre: Compte-rendu du 13 décembre
//   date: 2026-12-13
//   etiquettes: [tuiles, cache]
//   ---
//   Contenu en Markdown…
//
// L'en-tête s'écrit aussi en anglais (project, title, tags, type: report…) : voir CLES_ANGLAISES plus bas.
//
// Règle d'or : un dépôt n'écrase jamais ce que l'utilisateur a écrit, ni une note verrouillée ou « Hors IA ».
import { sha256 } from '@noble/hashes/sha2'
import { nouvelId as idAleatoire } from '../donnees/exemples.js'
import { nouveauProjet, modifierProjet, lireLiens, lireRacines, STATUTS_PERMIS } from './projets.js'
import { estHorsIA } from '../horsia.js'
import EN from '../i18n/en/index.js'

const sansAccents = (t) =>
  String(t)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()

const refus = (raison) => ({ ok: false, raison })

// --- Langue ---

// La raison d'un refus est écrite à côté du fichier refusé (`.raison.txt`), dans la langue de l'espace qui reçoit
// le dépôt. Ces fonctions sont pures : elles ne lisent pas la langue de l'écran, elles la reçoivent.
// Sans réglage de langue, l'espace date d'avant la traduction : il est en français (comme dans `lireEspace`).
const langueDe = (espace) => (espace?.prefs?.lang === undefined || espace.prefs.lang === 'fr' ? 'fr' : 'en')

// Rend un traducteur pour cette langue. Là où il sert, il s'appelle `tr`, comme celui de l'interface et avec le même
// contrat (texte français écrit en dur, valeurs entre accolades) : le garde-fou du dictionnaire voit ainsi ses textes.
const traducteur = (langue) => (texte, valeurs) =>
  (langue === 'fr' ? texte : (EN[texte] ?? texte)).replace(/\{(\w+)\}/g, (tout, nom) => valeurs?.[nom] ?? tout)

// --- Lecture de l'en-tête ---

// Une valeur simple : guillemets retirés ; sans guillemets, un commentaire « # … » en fin de ligne est ignoré.
function lireValeur(brut) {
  const v = brut.trim()
  const entreGuillemets = v.match(/^"((?:[^"\\]|\\.)*)"\s*(#.*)?$/) || v.match(/^'([^']*)'\s*(#.*)?$/)
  if (entreGuillemets) return entreGuillemets[1].replace(/\\(["\\])/g, '$1')
  return v.replace(/\s+#.*$/, '').trim()
}

// Une liste sur une ligne : [a, "b, c", d]
function lireListe(brut) {
  const interieur = brut.trim().replace(/\s+#[^\]]*$/, '').replace(/^\[/, '').replace(/\]$/, '')
  const elements = interieur.match(/"(?:[^"\\]|\\.)*"|'[^']*'|[^,]+/g) || []
  return elements.map(lireValeur).filter(Boolean)
}

const estListe = (brut) => /^\[.*\]\s*(#.*)?$/.test(brut.trim())

// L'en-tête est un petit sous-ensemble de YAML : « clé: valeur », listes sur une ligne ou en bloc (« - élément »),
// et un seul niveau de clés imbriquées (pour `racines`). Rend {cle: valeur} ou lève une erreur qui porte la ligne.
// Une clé anglaise est rangée sous son nom français ; écrite deux fois, une clé garde sa dernière valeur.
function lireEntete(lignes) {
  const entete = {}
  let cle = null // clé dont la valeur continue sur les lignes suivantes (liste en bloc ou clés imbriquées)
  let sousCle = null
  lignes.forEach((ligne, i) => {
    if (!ligne.trim() || /^\s*#/.test(ligne)) return
    const illisible = () => Object.assign(new Error('en-tête illisible'), { ligne: i + 2 })
    const retrait = ligne.match(/^\s*/)[0].length
    const element = ligne.match(/^\s*-\s+(.*)$/)
    if (element && cle) {
      const cible = sousCle ? entete[cle][sousCle] : entete[cle]
      if (!Array.isArray(cible)) throw illisible()
      const valeur = lireValeur(element[1])
      if (valeur) cible.push(valeur)
      return
    }
    const paire = ligne.match(/^\s*([^:#\s][^:]*?)\s*:(?:\s+(.*)|\s*)$/)
    if (!paire) throw illisible()
    const ecrit = sansAccents(paire[1]),
      nom = retrait > 0 ? ecrit : (CLES_ANGLAISES[ecrit] ?? ecrit),
      brut = paire[2] ?? ''
    // Une couleur écrite sans guillemets (« couleur: #5ec8ff ») n'est pas un commentaire.
    const couleur = /^#[0-9a-f]{6}$/i.test(brut.trim())
    const valeur = couleur
      ? brut.trim()
      : brut.trim() === '' || /^#/.test(brut.trim())
        ? null
        : estListe(brut)
          ? lireListe(brut)
          : lireValeur(brut)
    if (retrait > 0 && cle) {
      // Clé imbriquée (racines → skills, agents…).
      if (Array.isArray(entete[cle])) {
        if (entete[cle].length) throw illisible()
        entete[cle] = {}
      }
      entete[cle][nom] = valeur ?? []
      sousCle = nom
      return
    }
    if (retrait > 0) throw illisible()
    entete[nom] = valeur ?? []
    cle = valeur === null ? nom : null
    sousCle = null
  })
  return entete
}

const TYPES = ['note', 'compte-rendu', 'projet']

// Ce qu'un en-tête peut écrire en anglais, et la forme française sous laquelle c'est lu puis rangé :
// l'espace ne contient qu'une seule forme, quelle que soit la langue du dépôt.
const CLES_ANGLAISES = {
  project: 'projet',
  title: 'titre',
  tags: 'etiquettes',
  status: 'statut',
  summary: 'resume',
  path: 'chemin',
  color: 'couleur',
  links: 'liens',
  roots: 'racines',
}
const TYPES_ANGLAIS = { report: 'compte-rendu', project: 'projet' }
const STATUTS_ANGLAIS = { active: 'en-cours', paused: 'en-pause', done: 'termine' }

const lireStatut = (valeur) => {
  const ecrit = sansAccents(valeur).replace(/[\s_]+/g, '-'),
    s = STATUTS_ANGLAIS[ecrit] ?? ecrit
  return STATUTS_PERMIS.includes(s) ? s : undefined
}

const enListe = (v) => (Array.isArray(v) ? v : typeof v == 'string' && v ? [v] : [])

// Analyse le texte d'un fichier déposé. Rend {ok: true, entete, corps} ou {ok: false, raison}.
// L'en-tête rendu est mis en forme : clés françaises, étiquettes en liste, type, statut et racines aux valeurs de Lyra.
// `langue` : celle de la raison d'un refus.
export function analyserDepot(texte, { langue = 'fr' } = {}) {
  const tr = traducteur(langue)
  if (typeof texte != 'string' || !texte.trim()) return refus(tr('Fichier vide.'))
  const lignes = texte.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')
  while (lignes.length && !lignes[0].trim()) lignes.shift()
  if (lignes[0]?.trim() !== '---') return refus(tr('Pas d’en-tête : le fichier doit commencer par une ligne « --- ».'))
  const fin = lignes.findIndex((l, i) => i > 0 && l.trim() === '---')
  if (fin < 0) return refus(tr('L’en-tête n’est pas refermé par une ligne « --- ».'))
  let lu
  try {
    lu = lireEntete(lignes.slice(1, fin))
  } catch (erreur) {
    if (!erreur.ligne) throw erreur
    return refus(tr('Fichier illisible : en-tête illisible à la ligne {n}.', { n: erreur.ligne }))
  }
  let corps = lignes.slice(fin + 1).join('\n')
  const texteDe = (cle) => (typeof lu[cle] == 'string' ? lu[cle].trim() : '')

  const typeEcrit = lu.type === undefined || (Array.isArray(lu.type) && !lu.type.length) ? 'note' : sansAccents(texteDe('type'))
  const type = TYPES_ANGLAIS[typeEcrit] ?? typeEcrit
  if (!TYPES.includes(type)) return refus(tr('Le type « {type} » est inconnu : note, compte-rendu ou projet.', { type: texteDe('type') }))
  const projet = texteDe('projet')
  if (!projet) return refus(tr('Il manque « projet » dans l’en-tête.'))

  if (type === 'projet') {
    const entete = { projet, type }
    if (texteDe('statut') && lireStatut(lu.statut)) entete.statut = lireStatut(lu.statut)
    if ('resume' in lu) entete.resume = texteDe('resume')
    if ('chemin' in lu) entete.chemin = texteDe('chemin')
    if (/^#[0-9a-f]{6}$/i.test(texteDe('couleur'))) entete.couleur = texteDe('couleur').toLowerCase()
    if ('liens' in lu)
      entete.liens = lireLiens(
        enListe(lu.liens).map((l) => {
          const [nom, ...reste] = l.split('|')
          return reste.length ? { label: nom.trim(), url: reste.join('|').trim() } : l
        }),
      )
    if (lu.racines && !Array.isArray(lu.racines) && typeof lu.racines == 'object') {
      const r = lu.racines
      entete.racines = lireRacines({
        instructions: enListe(r.instructions),
        skills: enListe(r.skills),
        agents: enListe(r.agents),
        memory: enListe(r.memoire ?? r.memory),
        docs: enListe(r.documents ?? r.docs),
      })
    }
    return { ok: true, entete, corps }
  }

  const id = texteDe('id')
  if (!id) return refus(tr('Il manque « id » dans l’en-tête.'))
  if (id.length > 200) return refus(tr('L’identifiant « id » est trop long.'))
  let titre = texteDe('titre')
  // Le titre peut aussi être le premier titre du texte ; dans les deux cas il n'est pas répété dans la note.
  const premierTitre = corps.match(/^\s*# (.+)\n?/)
  if (premierTitre && (!titre || sansAccents(premierTitre[1]) === sansAccents(titre))) {
    titre ||= premierTitre[1].trim()
    corps = corps.replace(/^\s*# .+\n?/, '')
  }
  if (!titre) return refus(tr('Il manque « titre » dans l’en-tête.'))
  const entete = { id, projet, type, titre: titre.slice(0, 160) }
  if (/^\d{4}-\d{2}-\d{2}/.test(texteDe('date')) && !isNaN(Date.parse(texteDe('date').slice(0, 10) + 'T12:00:00')))
    entete.date = texteDe('date').slice(0, 10)
  entete.etiquettes = [...new Set(enListe(lu.etiquettes).map((e) => e.replace(/^#/, '').trim()).filter(Boolean))]
  return { ok: true, entete, corps }
}

// --- Empreinte ---

// L'empreinte du titre et du texte d'une note, telle que le dépôt l'a laissée. Elle est gardée dans `source` :
// tant qu'elle correspond, l'utilisateur n'a rien changé à la note (favoris, étiquettes et déplacements ne comptent pas).
export function empreinteDe(titre, corps) {
  const octets = sha256(new TextEncoder().encode((titre ?? '') + '\u0000' + (corps ?? '')))
  return Array.from(octets, (o) => o.toString(16).padStart(2, '0')).join('')
}

export const estModifiee = (note) => !note.source?.empreinte || empreinteDe(note.title, note.body) !== note.source.empreinte

// --- Application à l'espace ---

const trouverProjet = (espace, nom) => (espace.projects || []).find((p) => sansAccents(p.name) === sansAccents(nom))

function registre(espace) {
  if (!espace.depots || typeof espace.depots != 'object') espace.depots = {}
  if (!Array.isArray(espace.depots.recus)) espace.depots.recus = []
  if (!Array.isArray(espace.depots.refuses)) espace.depots.refuses = []
  return espace.depots
}

const CHAMPS_FICHE = [
  ['statut', 'status'],
  ['resume', 'summary'],
  ['chemin', 'path'],
  ['liens', 'links'],
  ['couleur', 'color'],
  ['racines', 'roots'],
]

// Applique un fichier déposé à l'espace (modifié sur place). Rend ce qu'il est devenu :
//   {issue: 'traite', effet: 'creee' | 'mise-a-jour' | 'inchangee' | 'nouvelle-version' | 'projet', note?, projet?}
//   {issue: 'refuse', raison}     rien n'a été créé ni modifié (sauf la liste des dépôts refusés)
//   {issue: 'attente'}            la note visée est ouverte dans l'éditeur : le fichier reste dans la boîte
// `versHtml` convertit le Markdown en HTML nettoyé (dans l'app : l'éditeur, comme pour l'import de fichiers).
export function appliquerDepot(espace, texte, { versHtml, maintenant = Date.now(), nouvelId = idAleatoire, noteOuverte = '' } = {}) {
  const tr = traducteur(langueDe(espace))
  const lu = analyserDepot(texte, { langue: langueDe(espace) })
  if (!lu.ok) return { issue: 'refuse', raison: lu.raison }
  const { entete, corps } = lu

  if (entete.type === 'projet') {
    let projet = trouverProjet(espace, entete.projet)
    if (!projet) projet = nouveauProjet(espace, { name: entete.projet }, { id: nouvelId() })
    const ignores = []
    for (const [cle, champ] of CHAMPS_FICHE) {
      if (!(cle in entete)) continue
      // Un champ que l'utilisateur a changé lui-même dans Lyra n'est plus jamais remplacé par un dépôt.
      if ((projet.editedFields || []).includes(champ)) ignores.push(champ)
      else modifierProjet(projet, { [champ]: entete[cle] }, { aLaMain: false })
    }
    return { issue: 'traite', effet: 'projet', projet, ignores }
  }

  const depots = registre(espace)
  const refuser = (raison) => ({ issue: 'refuse', raison })
  if (depots.refuses.includes(entete.id))
    return refuser(tr('La note de ce dépôt a été supprimée définitivement dans Lyra : elle n’est pas recréée.'))

  // La note que ce dépôt met à jour : celle qui porte son identifiant et ne s'en est pas détachée.
  const cible = espace.notes.find((n) => n.source?.type === 'depot' && n.source.id === entete.id && !n.source.detache)

  if (!cible && depots.recus.includes(entete.id)) {
    depots.refuses.push(entete.id)
    return refuser(tr('La note de ce dépôt a été supprimée définitivement dans Lyra : elle n’est pas recréée.'))
  }
  if (cible?.box) return refuser(tr('La note visée est verrouillée par code : un dépôt ne la modifie jamais.'))
  // Hors IA : par sa propre marque, par sa collection, ou restée chiffrée faute de clé d'appareil (horsia.js).
  if (cible && estHorsIA(cible, espace)) return refuser(tr('La note visée est « Hors IA » : un dépôt ne la modifie jamais.'))
  if (cible && cible.id === noteOuverte) return { issue: 'attente' }

  const titre = entete.titre,
    html = versHtml(corps),
    empreinte = empreinteDe(titre, html),
    date = entete.date ? Date.parse(entete.date + 'T12:00:00') : maintenant

  if (cible && !estModifiee(cible)) {
    if (cible.source.empreinte === empreinte) return { issue: 'traite', effet: 'inchangee', note: cible }
    // L'utilisateur n'a pas touché au titre ni au texte : la note suit le dépôt, là où elle est (projet, corbeille comprise).
    cible.title = titre
    cible.body = html
    cible.tags = [...new Set([...(cible.tags || []), ...entete.etiquettes])]
    cible.kind = entete.type
    cible.edited = date
    cible.seen = false
    cible.source = { ...cible.source, empreinte }
    return { issue: 'traite', effet: 'mise-a-jour', note: cible }
  }

  // Les champs d'une note déposée, dans l'ordre d'une note de projet créée dans Lyra.
  const nouvelleNote = (place) => ({
    id: nouvelId(),
    title: titre,
    tags: [...entete.etiquettes],
    body: html,
    folder: '',
    edited: date,
    space: 'ia',
    ...place,
    author: 'claude',
    kind: entete.type,
    seen: false,
    source: { type: 'depot', id: entete.id, empreinte },
  })

  if (cible) {
    // L'utilisateur a modifié la note : sa version reste intacte et ne suit plus le dépôt. Celle de Claude arrive à côté
    // (même espace, même projet, même collection, corbeille comprise) ; c'est elle que les dépôts suivants mettront à jour.
    cible.source = { ...cible.source, detache: true }
    const note = nouvelleNote({
      space: cible.space === 'ia' ? 'ia' : 'notes',
      ...(cible.folder ? { folder: cible.folder } : {}),
      ...(cible.project ? { project: cible.project } : {}),
    })
    note.source.nouvelleVersion = true
    if (cible.deleted) note.deleted = true
    espace.notes.splice(espace.notes.indexOf(cible), 0, note)
    return { issue: 'traite', effet: 'nouvelle-version', note, detachee: cible }
  }

  // Projet inconnu : il est créé, avec son seul nom.
  const projet = trouverProjet(espace, entete.projet) || nouveauProjet(espace, { name: entete.projet }, { id: nouvelId() })
  const note = nouvelleNote({ project: projet.id })
  espace.notes.unshift(note)
  depots.recus.push(entete.id)
  return { issue: 'traite', effet: 'creee', note, projet }
}
