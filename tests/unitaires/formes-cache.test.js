// @vitest-environment jsdom
// Le placement d'une forme ne dépend que des notes : il n'est calculé qu'une fois par forme, pas à chaque cran d'un
// curseur de « Personnaliser ».
import { test, expect, vi, beforeEach } from 'vitest'

const appels = vi.hoisted(() => ({ n: 0 }))
vi.mock('../../interface/src/univers/formes.js', async (original) => {
  const vrai = await original()
  return { ...vrai, placer: (...args) => (appels.n++, vrai.placer(...args)) }
})

import { installerToile, jeuDeNotes, REGLAGES_1_0 } from './formes-toile.js'
import { creerGalaxie } from '../../interface/src/galaxie.js'
import { DEFAUTS_UNIVERS } from '../../interface/src/univers/reglages.js'
import { etat } from '../../interface/src/etat.js'

beforeEach(() => {
  etat.prefs = { lang: 'fr' }
  appels.n = 0
})

test('changer l’éclat, la taille ou l’épaisseur des liens ne replace pas les notes ; revenir à une forme déjà vue non plus', () => {
  const banc = installerToile()
  const jeu = jeuDeNotes([10, 8, 6])
  const prefs = { ...REGLAGES_1_0, ...DEFAUTS_UNIVERS, shape: 7 }
  const galaxie = creerGalaxie(banc.toile, jeu.groupes, jeu.liens, prefs, { zoom: () => {}, pick: () => {} })
  expect(appels.n).toBe(1)
  for (const [cle, valeur] of [['glow', 150], ['starSize', 120], ['linkWidth', 140], ['spread', 130], ['dust', 20], ['palette', 'Argent']]) {
    prefs[cle] = valeur
    galaxie.refresh()
  }
  expect(appels.n).toBe(1)
  prefs.shape = 3
  galaxie.refresh()
  expect(appels.n).toBe(2)
  prefs.shape = 7
  galaxie.refresh()
  expect(appels.n).toBe(2)
  galaxie.dispose?.()
})
