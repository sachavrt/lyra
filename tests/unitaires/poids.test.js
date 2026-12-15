// Le poids de l'espace et la part des images (interface/src/donnees/poids.js).
import { test, expect } from 'vitest'
import { poidsEspace, arrondirPoids, SEUIL_LOURD } from '../../interface/src/donnees/poids.js'

const image = (n) => '<img src="data:image/jpeg;base64,' + 'A'.repeat(n) + '">'

test('le poids de l’espace est celui de son fichier ; celui des images, la place de leurs données dans les notes', () => {
  const espace = {
    version: 2,
    folders: [],
    prefs: {},
    notes: [
      { id: 'a', title: 'Sans image', body: '<p>texte accentué : é</p>', tags: [] },
      { id: 'b', title: 'Deux images', body: '<p>avant</p>' + image(3000) + '<p>entre</p>' + image(5000), tags: [] },
      { id: 'c', title: 'Conversation', chat: true, msgs: [{ text: 'bonjour', time: 1 }], tags: [] },
      { id: 'd', title: 'À la corbeille', deleted: true, body: image(2000), tags: [] },
      { id: 'e', box: 'chiffré', tags: [] },
    ],
  }
  const poids = poidsEspace(espace)
  expect(poids.images).toBe(10000)
  expect(poids.total).toBe(new TextEncoder().encode(JSON.stringify(espace)).length)
  expect(poids.total).toBeGreaterThan(poids.images)
  expect(poidsEspace({ notes: [] }).images).toBe(0)
})

test('un poids se dit en Ko, en Mo ou en Go, avec une décimale seulement sous dix', () => {
  expect(arrondirPoids(0)).toEqual([0, 'Ko'])
  expect(arrondirPoids(400)).toEqual([1, 'Ko'])
  expect(arrondirPoids(52_400)).toEqual([52, 'Ko'])
  expect(arrondirPoids(1_540_000)).toEqual([1.5, 'Mo'])
  expect(arrondirPoids(9_960_000)).toEqual([10, 'Mo'])
  expect(arrondirPoids(12_300_000)).toEqual([12, 'Mo'])
  expect(arrondirPoids(2_340_000_000)).toEqual([2.3, 'Go'])
})

test('le conseil apparaît à partir de 50 Mo', () => {
  expect(SEUIL_LOURD).toBe(50e6)
})

// --- La phrase de Réglages → Données (interface/src/vues/poids.js) ---

import { lignePoids, poidsLisible } from '../../interface/src/vues/poids.js'
import { etat } from '../../interface/src/etat.js'

const avecImages = (octets) => ({ notes: [{ id: 'a', body: '<img src="data:image/jpeg;base64,' + 'A'.repeat(octets) + '">' }] })

test('la phrase dit le poids dans la langue de l’espace, avec la virgule ou le point', () => {
  etat.prefs = { lang: 'fr' }
  expect(poidsLisible(1_540_000)).toBe('1,5 Mo')
  expect(lignePoids(avecImages(2_300_000))).toBe('<p class="poids">Ton espace pèse 2,3 Mo, dont 2,3 Mo d’images.</p>')
  expect(lignePoids({ notes: [{ id: 'a', body: '<p>texte</p>' }] })).toMatch(/^<p class="poids">Ton espace pèse 1 Ko\.<\/p>$/)
  etat.prefs = { lang: 'en' }
  expect(poidsLisible(1_540_000)).toBe('1.5 MB')
  expect(lignePoids(avecImages(2_300_000))).toBe('<p class="poids">Your space weighs 2.3 MB, including 2.3 MB of images.</p>')
})

test('à partir de 50 Mo, un conseil s’ajoute ; en dessous, rien', () => {
  etat.prefs = { lang: 'fr' }
  expect(lignePoids(avecImages(49_000_000))).not.toContain('conseilPoids')
  const lourd = lignePoids(avecImages(51_000_000))
  expect(lourd).toContain('<p class="poids">Ton espace pèse 51 Mo, dont 51 Mo d’images.</p>')
  expect(lourd).toContain('<p class="conseilPoids">Au-delà de 50 Mo, Lyra enregistre et démarre moins vite.')
  etat.prefs = { lang: 'en' }
  expect(lignePoids(avecImages(51_000_000))).toContain('<p class="conseilPoids">Beyond 50 MB, Lyra saves and starts more slowly.')
})
