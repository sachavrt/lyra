import { test, expect } from 'vitest'
import { capturerFiable, comparer, reference20, sansOngletMaj } from './capturer.mjs'

const JEU = 'tests/jeux/espace-exemples.json'

test('la 1.0 est stable face à elle-même', async () => {
  const a = await capturerFiable('archive/interface-1.0', JEU, { v1: true })
  expect(Object.keys(a).length).toBe(19) // les 19 scénarios communs à la 1.0 et à la 2.0
  expect(await comparer('archive/interface-1.0', JEU, id => a[id], 0.001, { v1: true })).toEqual([])
})

test('la 2.0 est identique à la 1.0, à l’onglet « Mises à jour » près', async () => {
  expect(await comparer('interface/dist', JEU, reference20, 0.005, { adapter: sansOngletMaj })).toEqual([])
})
