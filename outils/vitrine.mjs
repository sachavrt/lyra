// node outils/vitrine.mjs
// Fabrique l'espace de démonstration du dépôt (« la vitrine ») et l'écrit dans tests/jeux/vitrine.json.
// C'est l'espace qu'on voit sur les captures de docs/screenshots (outils/captures-vitrine.mjs).
//
// Le contenu est écrit à la main, en anglais, dans tests/jeux/vitrine-notes.mjs (neuf collections) et
// tests/jeux/vitrine-ia.mjs (quatre projets de l'espace IA, journal, conversations). Tout y est inventé.
// Ce script y ajoute ce qui se calcule : identifiants, dates, liens « Related », empreintes des dépôts.
// Rien ne dépend de l'heure ni du hasard de la machine : deux passages donnent le même fichier, à l'octet près
// (tests/unitaires/vitrine.test.js le vérifie).
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { COLLECTIONS, FAVORIS } from '../tests/jeux/vitrine-notes.mjs'
import { PROJETS, JOURNAL, CONVERSATIONS } from '../tests/jeux/vitrine-ia.mjs'
import { COULEURS } from '../interface/src/donnees/exemples.js'

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const FICHIER_VITRINE = path.join(RACINE, 'tests/jeux/vitrine.json')

// La date de référence : « maintenant » pour la vitrine. Toutes les dates en découlent ; les captures figent
// l'horloge du navigateur un peu après (outils/captures-vitrine.mjs).
export const REFERENCE = Date.UTC(2026, 11, 15, 9, 30)
const MINUTE = 6e4
const HEURE = 36e5
const JOUR = 864e5

// --- Hasard semé ---
// Chaque tirage part d'une graine tirée d'un texte (le titre de la note, le plus souvent) : retoucher une note
// ne change ni les identifiants ni les dates des autres.
function graine(texte) {
  let h = 2166136261
  for (let i = 0; i < texte.length; i++) h = Math.imul(h ^ texte.charCodeAt(i), 16777619)
  return h >>> 0
}
function hasard(texte) {
  let a = graine(texte)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
// Un identifiant de note, de collection ou de projet : 24 chiffres hexadécimaux, comme nouvelId().
const idDe = (texte) => {
  const tirage = hasard('id:' + texte)
  return Array.from({ length: 12 }, () => Math.floor(tirage() * 256).toString(16).padStart(2, '0')).join('')
}
const melanger = (liste, tirage) => {
  const copie = [...liste]
  for (let i = copie.length - 1; i > 0; i--) {
    const j = Math.floor(tirage() * (i + 1))
    ;[copie[i], copie[j]] = [copie[j], copie[i]]
  }
  return copie
}

// --- Dates ---
const MOIS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const JOURS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const minuit = (t) => Math.floor(t / JOUR) * JOUR
// Un moment de la journée d'il y a `jours` jours, entre 7 h et 22 h (UTC), jamais après la référence.
const momentDuJour = (jours, tirage) =>
  Math.min(REFERENCE - 5 * MINUTE, minuit(REFERENCE - jours * JOUR) + 7 * HEURE + Math.floor(tirage() * 15 * 60) * MINUTE)
const jourIso = (t) => new Date(t).toISOString().slice(0, 10)
const jourEtMois = (t) => MOIS[new Date(t).getUTCMonth()] + ' ' + new Date(t).getUTCDate()
const dateLongue = (t) => JOURS[new Date(t).getUTCDay()] + ', ' + jourEtMois(t) + ', ' + new Date(t).getUTCFullYear()

// --- Blocs → HTML (le HTML qu'écrit l'éditeur de Lyra) ---
const echapper = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const enLigne = (t) =>
  echapper(t)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
const tache = (texte, faite) =>
  '<li data-type="taskItem" data-checked="' +
  faite +
  '"><label><input type="checkbox"' +
  (faite ? ' checked' : '') +
  '><span></span></label><div><p>' +
  enLigne(texte) +
  '</p></div></li>'

export function enHtml(blocs) {
  let html = ''
  for (let i = 0; i < blocs.length; ) {
    const bloc = blocs[i]
    const suite = (motif) => {
      const lot = []
      while (i < blocs.length && motif.test(blocs[i])) lot.push(blocs[i++])
      return lot
    }
    if (/^- /.test(bloc))
      html += '<ul>' + suite(/^- /).map((b) => '<li><p>' + enLigne(b.slice(2)) + '</p></li>').join('') + '</ul>'
    else if (/^\[[ x]\] /.test(bloc))
      html += '<ul data-type="taskList">' + suite(/^\[[ x]\] /).map((b) => tache(b.slice(4), b[1] === 'x')).join('') + '</ul>'
    else {
      i++
      html += bloc.startsWith('## ')
        ? '<h2>' + enLigne(bloc.slice(3)) + '</h2>'
        : bloc.startsWith('> ')
          ? '<blockquote><p>' + enLigne(bloc.slice(2)) + '</p></blockquote>'
          : '<p>' + enLigne(bloc) + '</p>'
    }
  }
  return html
}

export const liensDuHtml = (html) => Array.from(html.matchAll(/\[\[([^\[\]\n]+)\]\]/g), (m) => m[1])

// Complète les liens d'une note jusqu'à `voulu`, en piochant parmi `voisines` (titres de la même collection ou
// du même projet) : une ligne « Related » en fin de note.
function completerLiens(titre, html, voisines, voulu) {
  const deja = new Set(liensDuHtml(html))
  const candidates = melanger(voisines.filter((v) => v !== titre && !deja.has(v)), hasard('liens:' + titre))
  const ajoutes = candidates.slice(0, Math.max(0, voulu - deja.size))
  return ajoutes.length ? html + '<p>Related: ' + ajoutes.map((t) => '[[' + t + ']]').join(' \xB7 ') + '</p>' : html
}

const empreinteDepot = (titre, corps) => createHash('sha256').update(titre + '\u0000' + corps).digest('hex')
const enSlug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// Réglages d'un espace neuf en anglais, écrits en toutes lettres : la vitrine ne doit pas changer quand un réglage
// s'ajoute à l'app (lireEspace complète ce qui manque).
const REGLAGES = {
  theme: 'Nuit', accent: COULEURS[0], size: 17, font: 'Inter', width: 740, leading: 1.75, spell: true, start: 'space',
  automatic: false, dust: 85, lines: 65, labels: true, shape: 0, palette: 'Collections', blur: true, delay: 5,
  sidebar: true, stars: true, sort: 'date', name: 'My universe', lang: 'en',
}

export function fabriquerVitrine() {
  const notes = []

  // --- Espace Notes : neuf collections ---
  const folders = COLLECTIONS.map((c) => ({ id: idDe('collection:' + c.nom), name: c.nom, color: COULEURS[c.couleur] }))
  COLLECTIONS.forEach((collection, c) => {
    const titres = collection.notes.map((n) => n[0])
    collection.notes.forEach(([titre, etiquettes, ...blocs], k) => {
      const tirage = hasard('note:' + titre)
      // La collection grandit de son premier jour (`debut` jours avant la référence) jusqu'à ces derniers jours,
      // un peu plus vite vers la fin ; la première note (le sommaire) est la plus ancienne.
      const avancee = k / (collection.notes.length - 1)
      const age = Math.max(2, collection.debut * (1 - avancee) ** 1.25 + (tirage() - 0.5) * 12)
      const created = momentDuJour(k ? age : collection.debut, tirage)
      // Deux notes sur cinq ont été reprises plus tard ; le sommaire, lui, vient d'être mis à jour.
      const reprise = tirage() < 0.4
      const edited = !k
        ? momentDuJour(3 + tirage() * 25, tirage)
        : reprise
          ? Math.max(created, momentDuJour(age * tirage() * 0.9, tirage))
          : Math.min(REFERENCE - 5 * MINUTE, created + Math.floor(5 + tirage() * 90) * MINUTE)
      // 2 à 5 liens par note : ceux du texte, complétés par des notes de la même collection.
      const voulu = [2, 2, 3, 3, 3, 4, 4, 5][Math.floor(tirage() * 8)]
      notes.push({
        id: idDe('note:' + titre),
        title: titre,
        tags: etiquettes.split(' ').filter(Boolean),
        body: completerLiens(titre, enHtml(blocs), titres, voulu),
        folder: folders[c].id,
        edited,
        created,
        ...(FAVORIS.includes(titre) ? { fav: true } : {}),
      })
    })
  })

  // --- Journal : une note par jour, sans collection ---
  for (const jour of JOURNAL) {
    const moment = REFERENCE - jour.jours * JOUR
    const titre = dateLongue(moment)
    const tirage = hasard('journal:' + titre)
    const created = jour.jours ? momentDuJour(jour.jours, () => 0.05 + tirage() * 0.1) : REFERENCE - 2 * HEURE
    notes.push({
      id: idDe('journal:' + titre),
      title: titre,
      tags: [],
      body: enHtml([jour.intention, '## Highlights', ...jour.moments.map((m) => '- ' + m), '## What stays with me', jour.retenir]),
      folder: '',
      edited: jour.jours ? momentDuJour(jour.jours, () => 0.85 + tirage() * 0.1) : REFERENCE - 20 * MINUTE,
      created,
      day: jourIso(moment),
    })
  }

  // --- Conversations : fils personnels ---
  for (const fil of CONVERSATIONS) {
    const debut = momentDuJour(fil.jours, hasard('fil:' + fil.titre))
    const msgs = fil.messages.map(([text, minutes]) => ({ text, time: debut + minutes * MINUTE }))
    notes.push({
      id: idDe('fil:' + fil.titre),
      title: fil.titre,
      tags: [],
      body: '',
      folder: '',
      edited: msgs.at(-1).time,
      created: debut,
      chat: true,
      msgs,
    })
  }

  // --- Espace IA : quatre projets, leurs notes, comptes-rendus et décisions ---
  const recus = []
  const projects = PROJETS.map((p) => ({
    id: idDe('projet:' + p.nom),
    name: p.nom,
    color: p.couleur,
    status: p.statut,
    summary: p.resume,
    links: p.liens,
    roots: { instructions: [], skills: [], agents: [], memory: [], docs: [] },
    editedFields: [],
  }))
  PROJETS.forEach((projet, p) => {
    const titreDe = (n) => (n.rapport ? 'Session report, ' + jourEtMois(REFERENCE - n.jours * JOUR) : n.titre)
    const titres = projet.notes.map(titreDe)
    const rapports = projet.notes.filter((n) => n.rapport).sort((a, b) => b.jours - a.jours)
    projet.notes.forEach((n) => {
      const titre = titreDe(n)
      const tirage = hasard('ia:' + projet.nom + ':' + titre)
      const blocs = [...n.blocs]
      // Un compte-rendu renvoie au précédent.
      const precedent = rapports[rapports.indexOf(n) - 1]
      if (n.rapport && precedent) blocs.push('Previous session: [[' + titreDe(precedent) + ']].')
      const body = completerLiens(titre, enHtml(blocs), titres, 2)
      const created = momentDuJour(n.jours, tirage)
      // Ce que Claude dépose n'est pas retouché ; une note de l'utilisateur a pu être reprise le jour même.
      const edited = n.auteur === 'claude' ? created : Math.min(REFERENCE - 5 * MINUTE, created + Math.floor(tirage() * 180) * MINUTE)
      const note = {
        id: idDe('ia:' + projet.nom + ':' + titre),
        title: titre,
        tags: n.etiquettes || [],
        body,
        folder: '',
        edited,
        created,
        ...(n.favori ? { fav: true } : {}),
        space: 'ia',
        project: projects[p].id,
        author: n.auteur,
        kind: n.rapport ? 'compte-rendu' : 'note',
      }
      if (n.auteur === 'claude') {
        // Les champs d'une note arrivée par la boîte de dépôt (interface/src/ia/depot.js).
        const depot = enSlug(projet.nom + ' ' + (n.rapport ? 'session report ' + jourIso(created) : titre))
        note.seen = n.vue !== false
        note.source = { type: 'depot', id: depot, empreinte: empreinteDepot(titre, body) }
        recus.push(depot)
      }
      notes.push(note)
    })
  })

  const espace = { version: 2, folders, notes, prefs: { ...REGLAGES }, projects, depots: { recus, refuses: [] } }
  verifier(espace)
  return espace
}

// Refuse une vitrine incohérente : titre en double, lien vers une note absente, favori inconnu.
function verifier(espace) {
  const lisibles = espace.notes.filter((n) => !n.chat)
  const titres = new Map()
  for (const n of lisibles) {
    const cle = n.title.trim().toLowerCase()
    if (titres.has(cle)) throw new Error('vitrine : deux notes s’appellent « ' + n.title + ' »')
    titres.set(cle, n)
  }
  for (const n of lisibles)
    for (const lien of liensDuHtml(n.body)) {
      if (!titres.has(lien.trim().toLowerCase())) throw new Error('vitrine : « ' + n.title + ' » renvoie à « ' + lien + ' », qui n’existe pas')
      if (lien.trim().toLowerCase() === n.title.trim().toLowerCase()) throw new Error('vitrine : « ' + n.title + ' » renvoie à elle-même')
    }
  for (const favori of FAVORIS) if (!titres.has(favori.toLowerCase())) throw new Error('vitrine : favori inconnu « ' + favori + ' »')
  if (new Set(espace.notes.map((n) => n.id)).size !== espace.notes.length) throw new Error('vitrine : deux notes ont le même identifiant')
}

export const texteVitrine = () => JSON.stringify(fabriquerVitrine(), null, 1) + '\n'

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const texte = texteVitrine()
  fs.writeFileSync(FICHIER_VITRINE, texte)
  const espace = JSON.parse(texte)
  const liens = espace.notes.reduce((n, note) => n + liensDuHtml(note.body || '').length, 0)
  console.log(
    `tests/jeux/vitrine.json : ${espace.notes.length} notes (${espace.notes.filter((n) => n.space === 'ia').length} dans l'espace IA), ` +
      `${espace.folders.length} collections, ${espace.projects.length} projets, ${liens} liens, ${Math.round(texte.length / 1024)} Ko`,
  )
}
