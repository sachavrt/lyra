import { test, expect } from 'vitest'
import fs from 'node:fs'
import { extraire, identifiantsLibres, BUNDLE } from '../../outils/extraire.mjs'

const source = fs.readFileSync(BUNDLE, 'utf8')

test('les segments recomposent le bundle', () => {
  const { prefixe, segments, suffixe } = extraire(source)
  expect(prefixe + segments.map(s => s.texte).join('') + suffixe).toBe(source)
  expect(segments.map(s => s.origine)).toEqual(['lyra', 'bibliotheque', 'lyra', 'bibliotheque', 'lyra'])
})

test('aucun identifiant de bibliothèque sans origine connue', () => {
  const { bibliotheque } = identifiantsLibres(source)
  const connus = JSON.parse(fs.readFileSync(new URL('../../docs/recuperation/symboles.json', import.meta.url), 'utf8'))
  expect([...bibliotheque.keys()].filter(nom => !connus[nom])).toEqual([])
  for (const { paquet, export: exp } of Object.values(connus)) { expect(paquet).toBeTruthy(); expect(exp).toBeTruthy() }
})
