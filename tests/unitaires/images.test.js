// L'allègement des images à l'entrée d'une note (interface/src/images.js) : les règles, sans navigateur.
// Le redimensionnement lui-même se joue dans WebKit : tests/parite/images.test.mjs.
import { test, expect } from 'vitest'
import { COTE_MAX, tailleCible, gifAnime, retenir, octetsDuDataUrl } from '../../interface/src/images.js'

test('le plus grand côté est ramené à 1 600 points, sans déformer ni jamais agrandir', () => {
  expect(COTE_MAX).toBe(1600)
  expect(tailleCible(4000, 3000)).toEqual([1600, 1200])
  expect(tailleCible(1000, 5000)).toEqual([320, 1600])
  expect(tailleCible(2880, 1800)).toEqual([1600, 1000])
  expect(tailleCible(1600, 900)).toEqual([1600, 900])
  expect(tailleCible(800, 600)).toEqual([800, 600])
  // Une image très allongée garde au moins un point d'épaisseur.
  expect(tailleCible(16000, 4)).toEqual([1600, 1])
})

const octets = (...morceaux) => Uint8Array.from(morceaux.flatMap((m) => (typeof m === 'string' ? [...m].map((c) => c.charCodeAt(0)) : m)))
const IMAGE_GIF = [0x21, 0xf9, 0x04, 0x00, 0x0a, 0x00, 0x00, 0x00, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0x02, 0x02, 0x44, 0x01, 0x00]

test('un GIF animé se reconnaît à ses images successives, ou à sa boucle', () => {
  const entete = ['GIF89a', [1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255]]
  expect(gifAnime(octets(...entete, IMAGE_GIF, [0x3b]))).toBe(false)
  expect(gifAnime(octets(...entete, IMAGE_GIF, IMAGE_GIF, [0x3b]))).toBe(true)
  expect(gifAnime(octets(...entete, [0x21, 0xff, 0x0b], 'NETSCAPE2.0', [3, 1, 0, 0, 0], IMAGE_GIF, [0x3b]))).toBe(true)
  expect(gifAnime(octets([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a]))).toBe(false)
  expect(gifAnime(new Uint8Array(0))).toBe(false)
})

test('une image transparente reste en PNG ; sans gain d’au moins un dixième, on garde l’original', () => {
  expect(retenir({ origine: 500, png: 100, transparente: true })).toBe('png')
  expect(retenir({ origine: 500, png: 100, jpeg: 20, transparente: true })).toBe('png')
  expect(retenir({ origine: 500, png: 480, transparente: true })).toBe('origine')
  expect(retenir({ origine: 500, png: 900, transparente: true })).toBe('origine')
})

test('une photo part en JPEG ; une capture d’écran, que le PNG compresse bien, reste en PNG pour garder son texte net', () => {
  // Photo : le PNG pèse bien plus du double du JPEG.
  expect(retenir({ origine: 2900, png: 1500, jpeg: 200 })).toBe('jpeg')
  // Capture d'écran : aplats de couleur, le PNG réduit pèse à peine plus que le JPEG.
  expect(retenir({ origine: 1000, png: 300, jpeg: 180 })).toBe('png')
  expect(retenir({ origine: 1000, png: 360, jpeg: 180 })).toBe('png')
  expect(retenir({ origine: 1000, png: 361, jpeg: 180 })).toBe('jpeg')
})

test('une capture très dense, que le PNG réduit n’allège pas, ne passe en JPEG que pour un quart de gain au moins', () => {
  // Mesuré sur une capture de 2 880 points pleine de texte : 1 058 Ko d'origine, 1 130 Ko en PNG réduit, 664 Ko en JPEG.
  expect(retenir({ origine: 1058, png: 1130, jpeg: 664 })).toBe('jpeg')
  // Perdre la netteté sans perte d'un PNG pour moins d'un quart : non.
  expect(retenir({ origine: 1058, png: 1130, jpeg: 900 })).toBe('origine')
  expect(retenir({ origine: 1000, png: 2000, jpeg: 750 })).toBe('jpeg')
  expect(retenir({ origine: 1000, png: 2000, jpeg: 751 })).toBe('origine')
})

test('un JPEG d’origine n’est réencodé que s’il y gagne vraiment ; un résultat plus lourd n’est jamais retenu', () => {
  expect(retenir({ origine: 1000, jpeg: 400 })).toBe('jpeg')
  expect(retenir({ origine: 1000, jpeg: 950 })).toBe('origine')
  expect(retenir({ origine: 1000, jpeg: 1200 })).toBe('origine')
  expect(retenir({ origine: 200, png: 250, jpeg: 260 })).toBe('origine')
  // Rien n'a pu être produit (image illisible) : l'original.
  expect(retenir({ origine: 200 })).toBe('origine')
})

test('le poids d’une image se lit dans son adresse « data: »', () => {
  expect(octetsDuDataUrl('data:image/png;base64,AAAA')).toBe(3)
  expect(octetsDuDataUrl('data:image/png;base64,AAA=')).toBe(2)
  expect(octetsDuDataUrl('data:image/png;base64,AA==')).toBe(1)
  expect(octetsDuDataUrl('data:image/png;base64,')).toBe(0)
})
