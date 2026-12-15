import { test, expect } from 'vitest'
import fs from 'node:fs'
import { deverrouiller } from '../../interface/src/chiffrement.js'

const lire = f => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8')

test('une note verrouillée par la 1.0 s’ouvre avec son code', async () => {
  const v = JSON.parse(lire('tests/jeux/note-verrouillee-1.0.json')).notes.find(n => n.box)
  const n = await deverrouiller(v, '1234')
  expect(n.title).toBe('Jardin numérique')
  expect(n.id).toBe(v.id)
  await expect(deverrouiller(v, '0000')).rejects.toThrow()
})
