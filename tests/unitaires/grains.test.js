// Les grains de poussière posés directement dans un tampon de pixels (univers/grains.js).
import { test, expect } from 'vitest'
import { poserGrain, rvb } from '../../interface/src/univers/grains.js'

const tampon = (largeur, hauteur) => new Uint8ClampedArray(largeur * hauteur * 4)
const pixel = (pixels, largeur, x, y) => [...pixels.subarray((y * largeur + x) * 4, (y * largeur + x) * 4 + 3)]

test('un grain qui couvre exactement un pixel lui ajoute sa couleur, à son opacité, et ne touche pas les voisins', () => {
  const p = tampon(4, 4)
  poserGrain(p, 4, 4, 1, 2, 1, 200, 100, 50, 0.5)
  expect(pixel(p, 4, 1, 2)).toEqual([100, 50, 25])
  expect(p.reduce((s, v) => s + v, 0)).toBe(175)
})

test('à cheval sur deux pixels, le grain se partage selon la surface couverte', () => {
  const p = tampon(4, 4)
  poserGrain(p, 4, 4, 0.5, 0, 1, 200, 200, 200, 1)
  expect(pixel(p, 4, 0, 0)).toEqual([100, 100, 100])
  expect(pixel(p, 4, 1, 0)).toEqual([100, 100, 100])
  expect(pixel(p, 4, 2, 0)).toEqual([0, 0, 0])
})

test('un grain plus petit qu’un pixel compte pour sa surface', () => {
  const p = tampon(2, 2)
  poserGrain(p, 2, 2, 0.25, 0.25, 0.5, 200, 0, 0, 1)
  expect(pixel(p, 2, 0, 0)).toEqual([50, 0, 0])
})

test('un grain de plusieurs pixels remplit l’intérieur et fond ses bords', () => {
  const p = tampon(4, 1)
  poserGrain(p, 4, 1, 0.5, 0, 2.5, 100, 0, 0, 1)
  expect([0, 1, 2, 3].map((x) => p[x * 4])).toEqual([50, 100, 100, 0])
})

test('les grains s’additionnent, sans dépasser le blanc', () => {
  const p = tampon(1, 1)
  poserGrain(p, 1, 1, 0, 0, 1, 200, 10, 0, 1)
  poserGrain(p, 1, 1, 0, 0, 1, 200, 10, 0, 1)
  expect(pixel(p, 1, 0, 0)).toEqual([255, 20, 0])
})

test('un grain qui dépasse du bord est coupé : rien n’est écrit ailleurs, ni sur la ligne suivante', () => {
  const p = tampon(3, 3)
  poserGrain(p, 3, 3, 2.5, 0, 1, 200, 200, 200, 1)
  expect(pixel(p, 3, 2, 0)).toEqual([100, 100, 100])
  expect(pixel(p, 3, 0, 1)).toEqual([0, 0, 0])
  poserGrain(p, 3, 3, -0.5, 2.5, 1, 200, 200, 200, 1)
  expect(pixel(p, 3, 0, 2)).toEqual([50, 50, 50])
  poserGrain(p, 3, 3, -5, -5, 1, 200, 200, 200, 1)
  poserGrain(p, 3, 3, 9, 9, 1, 200, 200, 200, 1)
  expect(p.length).toBe(36)
  expect(p.reduce((s, v) => s + v, 0)).toBe(450)
})

test('rvb lit une couleur « #rrggbb » ou « #rgb »', () => {
  expect(rvb('#aabbcc')).toEqual([170, 187, 204])
  expect(rvb('#ABC')).toEqual([170, 187, 204])
  expect(rvb('#fffaef')).toEqual([255, 250, 239])
  // Une couleur illisible ne fait rien planter : le grain est blanc.
  expect(rvb('rouge')).toEqual([255, 255, 255])
})
