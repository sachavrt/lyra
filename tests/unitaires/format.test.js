// @vitest-environment jsdom
import { test, expect, beforeAll } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { DEFAUTS_UNIVERS } from '../../interface/src/univers/reglages.js'

const lire = f => fs.readFileSync(path.resolve(__dirname, '../..', f), 'utf8')
let migrer, VERSION_FORMAT, CHAMPS_CLAIRS, lireEspace, verrouiller, deverrouiller

beforeAll(async () => {
  document.body.innerHTML = '<aside></aside><main></main><div id="overlay"></div><div id="toast"></div><div id="error"></div>'
  ;({ migrer, VERSION_FORMAT, CHAMPS_CLAIRS } = await import('../../interface/src/donnees/version.js'))
  ;({ lireEspace } = await import('../../interface/src/donnees/format.js'))
  ;({ verrouiller, deverrouiller } = await import('../../interface/src/chiffrement.js'))
})

const ID = n => String(n).padStart(24, '0')

test('migration 1 → 2 : rien ne change sauf version, projects et la rotation à l’ouverture (activée une fois par la 2.3)', () => {
  const v1 = JSON.parse(lire('tests/jeux/espace-exemples.json'))
  const v2 = migrer(structuredClone(v1))
  expect(VERSION_FORMAT).toBe(2)
  expect(v2.version).toBe(2)
  expect(v2.projects).toEqual([])
  expect(v2.notes).toEqual(v1.notes)
  expect(v2.folders).toEqual(v1.folders)
  expect(v2.prefs).toEqual({ ...v1.prefs, automatic: true, rotation23: true })
  expect(migrer(structuredClone(v2))).toEqual(v2)
})

test('un espace de la 1.0 se lit et passe en version 2', () => {
  const e = lireEspace(lire('tests/jeux/espace-exemples.json'))
  expect(e.version).toBe(2)
  expect(e.notes.length).toBe(35)
})

test('les champs inconnus survivent à lire → écrire', () => {
  const prefs = JSON.parse(lire('tests/jeux/espace-exemples.json')).prefs
  const e = { version: 7, futur: { a: 1 }, folders: [{ id: ID(1), name: 'C', color: '#123abc', noai: true }], projects: [{ id: 'p' }],
              prefs: { ...prefs, reglageFutur: 'x' },
              notes: [{ id: ID(2), title: 't', tags: [], body: '', folder: '', edited: 1, plusTard: [1, 2], source: { type: 'notion', id: 'n' } }] }
  // Seuls ajouts : la langue, qu'un espace d'avant la traduction n'avait pas (il était en français), la rotation
  // à l'ouverture de l'Univers, activée une fois par la 2.3 (donnees/version.js), et les réglages de l'Univers
  // de la 2.3, à leur valeur par défaut (celle qui redonne le rendu de la 1.0), dont la barre du bas (2.3.1).
  expect(JSON.parse(JSON.stringify(lireEspace(JSON.stringify(e))))).toEqual({ ...e, prefs: { ...e.prefs, lang: 'fr', automatic: true, rotation23: true, ...DEFAUTS_UNIVERS, dock: [0, 1, 2], fps: 60 } })
})

test('une valeur de réglage inconnue revient au réglage par défaut au lieu de bloquer l’ouverture', () => {
  const e = JSON.parse(lire('tests/jeux/espace-exemples.json'))
  e.prefs.theme = 'Nebula'; e.prefs.shape = 9; e.prefs.size = 400
  const lu = lireEspace(JSON.stringify(e))
  expect(lu.prefs.theme).toBe('Nuit')
  expect(lu.prefs.shape).toBe(0)
  expect(lu.prefs.size).toBe(17)
})

test('un fichier qui n’est pas un espace est refusé', () => {
  expect(() => lireEspace('{"version":2,"notes":"non"}')).toThrow()
  expect(() => lireEspace('pas du json')).toThrow()
})

test('verrouiller garde les champs en clair, chiffre le reste', async () => {
  const n = { id: ID(3), title: 'Secret', tags: ['a'], body: '<p>b</p>', folder: 'f', edited: 1,
              space: 'ia', project: 'p1', parent: 'm', source: { type: 'depot', id: 'd' }, seen: false }
  const v = await verrouiller(n, '1234')
  expect(v).toMatchObject({ id: ID(3), space: 'ia', project: 'p1', parent: 'm', seen: false, source: { type: 'depot', id: 'd' } })
  expect(JSON.stringify(v)).not.toContain('Secret')
  expect(v.folder).toBeUndefined()
  expect(CHAMPS_CLAIRS).toEqual(['space', 'project', 'author', 'kind', 'parent', 'source', 'seen', 'noai'])
  expect(await deverrouiller(v, '1234')).toEqual(n)
})

test('un champ en clair modifié pendant que la note est verrouillée est repris à l’ouverture', async () => {
  const v = await verrouiller({ id: ID(4), title: 'T', tags: [], body: '', folder: '', edited: 1, space: 'ia', project: 'p1' }, '1234')
  v.project = 'p2'
  expect((await deverrouiller(v, '1234')).project).toBe('p2')
})

test('une note verrouillée portant des champs en clair est acceptée à la lecture', async () => {
  const e = JSON.parse(lire('tests/jeux/espace-exemples.json'))
  e.notes[0] = { ...(await verrouiller(e.notes[0], '1234')), space: 'ia', project: 'p1', seen: true }
  expect(lireEspace(JSON.stringify(e)).notes[0].project).toBe('p1')
})

test('un champ en clair inconnu d’une note verrouillée survit à ouvrir → modifier → reverrouiller', async () => {
  const { deriverCle, chiffrerNote, dechiffrerNote } = await import('../../interface/src/chiffrement.js')
  const cle = await deriverCle('1234')
  const disque = { ...chiffrerNote({ id: ID(5), title: 'T', tags: [], body: '', folder: '', edited: 1, space: 'ia' }, cle), champFutur: { a: 1 } }
  const ouverte = dechiffrerNote(disque, cle)
  ouverte.title = 'T modifié'
  const redisque = chiffrerNote(ouverte, cle)
  expect(redisque.champFutur).toEqual({ a: 1 })
  expect(redisque.space).toBe('ia')
  expect(dechiffrerNote(redisque, cle).title).toBe('T modifié')
  expect(JSON.stringify(redisque)).not.toContain('T modifié')
})
