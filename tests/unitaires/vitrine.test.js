// @vitest-environment jsdom
// La vitrine : l'espace de démonstration du dépôt (tests/jeux/vitrine.json), fabriqué par outils/vitrine.mjs.
import { test, expect } from 'vitest'
import fs from 'node:fs'
import { texteVitrine, fabriquerVitrine, FICHIER_VITRINE, REFERENCE } from '../../outils/vitrine.mjs'
import { lireEspace } from '../../interface/src/donnees/format.js'
import { liensDe } from '../../interface/src/donnees/acces.js'
import { normaliser } from '../../interface/src/outils.js'
import { COULEURS } from '../../interface/src/donnees/exemples.js'
import { estModifiee } from '../../interface/src/ia/depot.js'
import { STATUTS_PERMIS } from '../../interface/src/ia/projets.js'

const texte = fs.readFileSync(FICHIER_VITRINE, 'utf8')
const espace = lireEspace(texte)
const lisibles = espace.notes.filter((n) => !n.chat)
const deNotes = lisibles.filter((n) => n.space !== 'ia')
const deIA = espace.notes.filter((n) => n.space === 'ia')
const MOIS = 30.44 * 864e5

test('le fichier commité est exactement ce que le script régénère', () => {
  expect(texteVitrine()).toBe(texte)
  expect(texteVitrine()).toBe(texteVitrine())
})

test('la vitrine s’ouvre avec lireEspace : espace valide, en anglais, au format courant', () => {
  expect(espace.version).toBe(2)
  expect(espace.prefs.lang).toBe('en')
  expect(espace.notes.every((n) => !n.deleted && !n.box && !n.boxa)).toBe(true)
})

test('environ 220 notes dans 9 collections aux couleurs de la palette', () => {
  const notes = espace.notes.filter((n) => n.space !== 'ia')
  expect(notes.length).toBeGreaterThanOrEqual(210)
  expect(notes.length).toBeLessThanOrEqual(230)
  expect(espace.folders.length).toBe(9)
  expect(espace.folders.every((f) => COULEURS.includes(f.color))).toBe(true)
  for (const collection of espace.folders) expect(notes.filter((n) => n.folder === collection.id).length).toBeGreaterThanOrEqual(15)
})

test('des étiquettes, des favoris, des tâches, un journal sur plusieurs jours, des conversations', () => {
  expect(new Set(deNotes.flatMap((n) => n.tags)).size).toBeGreaterThanOrEqual(20)
  expect(deNotes.filter((n) => n.folder).every((n) => n.tags.length >= 1)).toBe(true)
  expect(espace.notes.filter((n) => n.fav).length).toBeGreaterThanOrEqual(5)
  expect(deNotes.filter((n) => n.body.includes('data-type="taskList"')).length).toBeGreaterThanOrEqual(6)
  const journal = deNotes.filter((n) => n.day)
  expect(journal.length).toBeGreaterThanOrEqual(7)
  expect(journal.every((n) => /^\d{4}-\d{2}-\d{2}$/.test(n.day))).toBe(true)
  const fils = espace.notes.filter((n) => n.chat)
  expect(fils.length).toBeGreaterThanOrEqual(2)
  expect(fils.length).toBeLessThanOrEqual(3)
  expect(fils.every((n) => n.msgs.length >= 3)).toBe(true)
})

test('les dates de création et de modification s’étalent sur 18 mois, jamais après la date de référence', () => {
  for (const n of espace.notes) {
    expect(Number.isInteger(n.created) && Number.isInteger(n.edited)).toBe(true)
    expect(n.created).toBeLessThanOrEqual(n.edited)
    expect(n.edited).toBeLessThanOrEqual(REFERENCE)
  }
  const plusAncienne = Math.min(...espace.notes.map((n) => n.created))
  expect((REFERENCE - plusAncienne) / MOIS).toBeGreaterThan(17)
  expect((REFERENCE - plusAncienne) / MOIS).toBeLessThanOrEqual(18.1)
  // Chacun des 18 mois a vu naître des notes.
  const parMois = new Set(espace.notes.map((n) => Math.floor((REFERENCE - n.created) / MOIS)))
  expect(parMois.size).toBe(18)
})

test('tous les liens [[…]] pointent sur une note qui existe, et chaque note en a de 2 à 6', () => {
  const titres = new Set(lisibles.map((n) => normaliser(n.title)))
  expect(titres.size).toBe(lisibles.length)
  const orphelins = lisibles.flatMap((n) => liensDe(n).filter((l) => !titres.has(normaliser(l))).map((l) => n.title + ' → ' + l))
  expect(orphelins).toEqual([])
  const hors = lisibles.filter((n) => liensDe(n).length < 2 || liensDe(n).length > 6).map((n) => n.title + ' : ' + liensDe(n).length)
  expect(hors).toEqual([])
})

test('les liens restent surtout dans la même collection, avec des ponts entre collections', () => {
  const parTitre = new Map(lisibles.map((n) => [normaliser(n.title), n]))
  const rangement = (n) => (n.space === 'ia' ? n.project : n.folder)
  const liens = deNotes.filter((n) => n.folder).flatMap((n) => liensDe(n).map((l) => [n, parTitre.get(normaliser(l))]))
  const ponts = liens.filter(([a, b]) => rangement(a) !== rangement(b))
  expect(liens.length).toBeGreaterThan(550)
  expect(ponts.length / liens.length).toBeGreaterThan(0.08)
  expect(ponts.length / liens.length).toBeLessThan(0.3)
})

test('espace IA : 4 projets, des comptes-rendus et des décisions, des notes de Claude et de l’utilisateur', () => {
  expect(espace.projects.length).toBe(4)
  expect(new Set(espace.projects.map((p) => p.status))).toEqual(new Set(STATUTS_PERMIS))
  for (const projet of espace.projects) {
    const notes = deIA.filter((n) => n.project === projet.id)
    expect(notes.length).toBeGreaterThanOrEqual(5)
    expect(notes.some((n) => n.kind === 'compte-rendu')).toBe(true)
    expect(notes.some((n) => /^Decision: /.test(n.title))).toBe(true)
    expect(notes.some((n) => n.author === 'claude')).toBe(true)
    expect(notes.some((n) => n.author === 'moi')).toBe(true)
    expect(/^#[0-9a-f]{6}$/.test(projet.color) && projet.summary.length > 20).toBe(true)
  }
  expect(deIA.every((n) => espace.projects.some((p) => p.id === n.project) && !n.folder && ['claude', 'moi'].includes(n.author))).toBe(true)
  // Ce que Claude a déposé porte la marque d'un dépôt intact ; quelques notes n'ont pas encore été ouvertes.
  const deClaude = deIA.filter((n) => n.author === 'claude')
  expect(deClaude.every((n) => n.source.type === 'depot' && !estModifiee(n) && typeof n.seen === 'boolean')).toBe(true)
  expect(new Set(deClaude.map((n) => n.source.id)).size).toBe(deClaude.length)
  expect([...espace.depots.recus].sort()).toEqual(deClaude.map((n) => n.source.id).sort())
  const nouvelles = deClaude.filter((n) => n.seen === false).length
  expect(nouvelles).toBeGreaterThanOrEqual(2)
  expect(nouvelles).toBeLessThanOrEqual(4)
})

test('aucun texte français, aucun caractère hors de l’anglais courant, rien de personnel', () => {
  expect(texte.match(/[àâäçéèêëîïôöùûüÿœæÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸŒÆ]/)).toBe(null)
  // Hormis les valeurs de réglages (« Nuit »…), tout est en ASCII, plus la ponctuation typographique.
  expect([...new Set(texte.match(/[^\x20-\x7E\n]/g))].sort().join('')).toMatch(/^[’“”—–…·×]*$/)
  expect(texte).not.toMatch(/\/Users\/|@[a-z0-9-]+\.[a-z]{2,}/i)
  // Les seuls liens externes sont des adresses d'exemple.
  expect((texte.match(/https?:\/\/[^"\s]+/g) || []).every((u) => u.startsWith('https://example.org/'))).toBe(true)
})

test('fabriquerVitrine ne dépend ni de l’heure ni du hasard de la machine', () => {
  const avant = Date.now, hasard = Math.random
  Date.now = () => 0
  Math.random = () => 0.5
  try {
    expect(JSON.stringify(fabriquerVitrine(), null, 1) + '\n').toBe(texte)
  } finally {
    Date.now = avant
    Math.random = hasard
  }
})
