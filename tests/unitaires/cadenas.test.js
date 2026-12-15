// @vitest-environment jsdom
// Le cadenas : trois codes faux, puis trente minutes d'attente. Le compte est commun à toutes les notes et rangé
// dans les réglages de l'espace, pour survivre à une fermeture de Lyra.
import { test, expect } from 'vitest'
import { ESSAIS_MAX, ATTENTE, attenteRestante, essaisRestants, codeFaux, codeJuste } from '../../interface/src/donnees/cadenas.js'
import { lireEspace } from '../../interface/src/donnees/format.js'
import { REGLAGES_DEFAUT } from '../../interface/src/donnees/exemples.js'

const T0 = Date.UTC(2026, 11, 15, 20, 0, 0)
const MINUTE = 60e3

test('trois codes faux ouvrent trente minutes d’attente ; les deux premiers laissent encore essayer', () => {
  expect(ESSAIS_MAX).toBe(3)
  expect(ATTENTE).toBe(30 * MINUTE)
  const prefs = {}
  expect(attenteRestante(prefs, T0)).toBe(0)
  expect(essaisRestants(prefs)).toBe(3)
  codeFaux(prefs, T0)
  expect(essaisRestants(prefs)).toBe(2)
  expect(attenteRestante(prefs, T0)).toBe(0)
  codeFaux(prefs, T0 + 1000)
  expect(essaisRestants(prefs)).toBe(1)
  expect(attenteRestante(prefs, T0 + 1000)).toBe(0)
  codeFaux(prefs, T0 + 2000)
  expect(essaisRestants(prefs)).toBe(0)
  expect(attenteRestante(prefs, T0 + 2000)).toBe(30 * MINUTE)
  expect(attenteRestante(prefs, T0 + 2000 + 3 * MINUTE)).toBe(27 * MINUTE)
  expect(prefs).toEqual({ pinEchecs: 3, pinJusqua: T0 + 2000 + 30 * MINUTE })
})

test('un code juste remet le compte à zéro', () => {
  const prefs = {}
  codeFaux(prefs, T0)
  codeFaux(prefs, T0)
  codeJuste(prefs)
  expect(prefs).toEqual({})
  expect(essaisRestants(prefs)).toBe(3)
})

test('passé le délai, le compte repart à zéro : trois nouveaux essais', () => {
  const prefs = {}
  for (let k = 0; k < 3; k++) codeFaux(prefs, T0)
  expect(attenteRestante(prefs, T0 + 30 * MINUTE - 1)).toBe(1)
  expect(attenteRestante(prefs, T0 + 30 * MINUTE)).toBe(0)
  expect(prefs).toEqual({})
  expect(essaisRestants(prefs)).toBe(3)
})

test('une horloge reculée ne bloque pas pour toujours : l’échéance est ramenée à trente minutes au plus', () => {
  const prefs = {}
  for (let k = 0; k < 3; k++) codeFaux(prefs, T0)
  // L'horloge du Mac recule d'un jour.
  const hier = T0 - 24 * 60 * MINUTE
  expect(attenteRestante(prefs, hier)).toBe(30 * MINUTE)
  expect(prefs.pinJusqua).toBe(hier + 30 * MINUTE)
  expect(attenteRestante(prefs, hier + 30 * MINUTE)).toBe(0)
})

test('des valeurs abîmées dans le fichier ne bloquent ni ne font planter : elles sont ignorées', () => {
  for (const prefs of [{ pinEchecs: 'beaucoup' }, { pinJusqua: 'demain' }, { pinEchecs: -4, pinJusqua: null }, { pinEchecs: 2.5 }]) {
    expect(attenteRestante(prefs, T0)).toBe(0)
    expect(essaisRestants(prefs)).toBeGreaterThan(0)
  }
  // Un compte déjà au maximum sans échéance (fichier retouché) : l'échec suivant ouvre l'attente.
  const prefs = { pinEchecs: 7 }
  codeFaux(prefs, T0)
  expect(attenteRestante(prefs, T0)).toBe(30 * MINUTE)
})

test('le compte survit à la lecture de l’espace (réglages inconnus des versions précédentes conservés)', () => {
  const espace = { version: 2, folders: [], projects: [], notes: [], prefs: { ...REGLAGES_DEFAUT, lang: 'fr', pinEchecs: 3, pinJusqua: T0 + ATTENTE } }
  const lu = lireEspace(JSON.stringify(espace))
  expect(lu.prefs.pinEchecs).toBe(3)
  expect(lu.prefs.pinJusqua).toBe(T0 + ATTENTE)
  expect(attenteRestante(lu.prefs, T0)).toBe(ATTENTE)
})
