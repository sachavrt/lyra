// Jeu d'essai synthétique pour l'exploration de l'Univers : treize notes lisibles créées sur deux ans, des étiquettes,
// des favoris, des liens, quatre notes isolées, et ce qui ne doit jamais compter (corbeille, note verrouillée,
// conversation). Rien ne vient de vraies notes. Les dates sont calées sur l'horloge figée du banc (13 décembre 2026, 10 h).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ID = (n) => n.toString(16).padStart(24, '0')
const JOUR = 864e5
export const MAINTENANT = Date.parse('2026-12-13T10:00:00+01:00')
const ilYA = (jours) => MAINTENANT - jours * JOUR

export const COLLECTIONS = { voyages: ID(0xa1), lectures: ID(0xa2), jardin: ID(0xa3) }

// Les réglages du jeu d'exemples (sans langue : l'espace s'ouvre en français).
const prefs = () =>
  JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'espace-exemples.json'), 'utf8')).prefs

export function espaceExploration() {
  let n = 0x100
  // `cree` et `modifie` : en jours avant l'horloge du banc. Sans `cree`, la note n'a pas de date de création (note d'avant la 2.3).
  const note = (title, folder, { cree, modifie, tags = [], fav, cite = [], ...reste } = {}) => ({
    id: ID(n++),
    title,
    tags,
    body: '<p>Quelques lignes sur « ' + title + ' ».</p>' + cite.map((titre) => '<p>Voir [[' + titre + ']].</p>').join(''),
    folder,
    edited: ilYA(modifie),
    ...(cree === undefined ? {} : { created: ilYA(cree) }),
    ...(fav ? { fav: true } : {}),
    ...reste,
  })
  const { voyages, lectures, jardin } = COLLECTIONS
  return {
    version: 2,
    folders: [
      { id: voyages, name: 'Voyages', color: '#5ec8ff' },
      { id: lectures, name: 'Lectures', color: '#ffba70' },
      { id: jardin, name: 'Jardin', color: '#56dfbc' },
    ],
    projects: [],
    prefs: prefs(),
    notes: [
      note('Carnet de bord', voyages, { cree: 700, modifie: 2, tags: ['voyage'], fav: true, cite: ['Lisbonne', 'Kyoto'] }),
      note('Lisbonne', voyages, { cree: 650, modifie: 400, tags: ['voyage', 'ville'], cite: ['Carnet de bord'] }),
      note('Kyoto', voyages, { cree: 500, modifie: 20, tags: ['voyage', 'ville'], fav: true, cite: ['Jardins secs'] }),
      note('Liste de bagages', voyages, { cree: 480, modifie: 480, tags: ['voyage'] }),
      note('Pile à lire', lectures, { cree: 600, modifie: 5, tags: ['livre'], cite: ['Le Livre du thé'] }),
      note('Le Livre du thé', lectures, { cree: 420, modifie: 300, tags: ['livre'], fav: true, cite: ['Kyoto'] }),
      note('Citations', lectures, { cree: 340, modifie: 340, tags: ['livre'] }),
      note('Jardins secs', jardin, { cree: 300, modifie: 25, tags: ['jardin'], cite: ['Kyoto'] }),
      note('Semis de printemps', jardin, { cree: 250, modifie: 6, tags: ['jardin'], cite: ['Calendrier lunaire'] }),
      note('Calendrier lunaire', jardin, { cree: 240, modifie: 240, tags: ['jardin'] }),
      note('Compost', jardin, { cree: 90, modifie: 90, tags: ['jardin'] }),
      note('Idées en vrac', '', { cree: 40, modifie: 1 }),
      // Une note d'avant la 2.3 : pas de date de création, sa dernière modification en tient lieu.
      note('Bilan de l’année', '', { modifie: 3, cite: ['Carnet de bord', 'Pile à lire'] }),
      // Ce qui ne se voit pas dans l'Univers, et dont les liens ne comptent pas.
      note('Brouillon jeté', voyages, { cree: 30, modifie: 30, cite: ['Kyoto', 'Compost'], deleted: true }),
      { id: ID(n++), edited: ilYA(10), chat: false, salt: 'c2Vs', iv: 'bm9uY2U=', box: 'Y2hpZmZyw6k=' },
      { id: ID(n++), title: 'Fil de discussion', tags: [], body: '', folder: '', edited: ilYA(8), chat: true, msgs: [{ text: 'Penser à [[Compost]]', time: ilYA(8) }] },
    ],
  }
}

// Ce que le jeu contient, pour les tests : notes lisibles, liens, et ce que chaque filtre doit laisser.
export const ATTENDU = {
  notes: 13,
  liens: 8,
  etiquettes: ['jardin', 'livre', 'ville', 'voyage'],
  '7j': ['Carnet de bord', 'Pile à lire', 'Semis de printemps', 'Idées en vrac', 'Bilan de l’année'],
  '30j': 7,
  annee: 11,
  ville: ['Lisbonne', 'Kyoto'],
  favoris: ['Carnet de bord', 'Kyoto', 'Le Livre du thé'],
  isolees: ['Liste de bagages', 'Citations', 'Compost', 'Idées en vrac'],
  voisinesDeKyoto: ['Carnet de bord', 'Kyoto', 'Le Livre du thé', 'Jardins secs'],
  // À mi-parcours du temps (il y a 350 jours) : les six notes créées avant.
  miParcours: ['Carnet de bord', 'Lisbonne', 'Kyoto', 'Liste de bagages', 'Pile à lire', 'Le Livre du thé'],
}
