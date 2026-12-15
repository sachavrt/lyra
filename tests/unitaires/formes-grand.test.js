// Les formes de la 2.3 sur de grands espaces : le placement se termine toujours, et vite.
// Chaque mesure tourne dans un processus à part, arrêté au bout de 30 s : une boucle sans fin ferait sinon
// attendre toute la suite.
import { test, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import path from 'node:path'

const RACINE = path.resolve(import.meta.dirname, '../..')

function mesurer(forme, total, etiquette) {
  const script = `
    import { placer } from './interface/src/univers/formes.js'
    const notes = Array.from({ length: ${total} }, (x, i) => ({ id: 'n' + i, title: 'Note ' + i, tags: ${etiquette}, edited: 1e12 + i * 1e6 }))
    const groupes = Array.from({ length: 8 }, (x, g) => ({ id: 'g' + g, name: 'Groupe ' + g, color: '#ab8aff', notes: notes.filter((n, i) => i % 8 === g) }))
    const debut = Date.now()
    const plan = placer('${forme}', groupes)
    const fini = plan.points.every((p) => [p.x, p.y, p.z].every(Number.isFinite))
    console.log(JSON.stringify({ ms: Date.now() - debut, points: plan.points.length, fini }))
  `
  try {
    return JSON.parse(execFileSync('node', ['--input-type=module', '-e', script], { cwd: RACINE, encoding: 'utf8', timeout: 30000 }))
  } catch (erreur) {
    return { ms: Infinity, points: 0, fini: false, arret: erreur.signal || String(erreur.message).slice(0, 120) }
  }
}

test('le cerveau place 5 000 notes sans tourner en rond', () => {
  const r = mesurer('brain', 5000, '[]')
  expect(r).toMatchObject({ points: 5000, fini: true })
  expect(r.ms).toBeLessThan(10000)
})

test('les constellations placent 3 000 notes sans étiquette en quelques secondes', () => {
  const r = mesurer('constellations', 3000, '[]')
  expect(r).toMatchObject({ points: 3000, fini: true })
  expect(r.ms).toBeLessThan(5000)
})

test('les cinq formes placent 2 000 notes étiquetées en moins de 5 s chacune', () => {
  for (const forme of ['brain', 'tree', 'archipelago', 'helix', 'constellations']) {
    const r = mesurer(forme, 2000, "['e' + (i % 40)]")
    expect([forme, r.points, r.fini]).toEqual([forme, 2000, true])
    expect(r.ms, forme).toBeLessThan(5000)
  }
})
