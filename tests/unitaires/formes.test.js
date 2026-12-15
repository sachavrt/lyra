// Les nouvelles formes de l'Univers : des fonctions pures qui placent les notes en 3D.
import { test, expect, describe } from 'vitest'
import { PLACEMENTS, placer, hasardSeme } from '../../interface/src/univers/formes.js'
import { FORMES } from '../../interface/src/univers/reglages.js'
import { jeuDeNotes } from './formes-toile.js'

const NOUVELLES = ['brain', 'tree', 'archipelago', 'helix', 'constellations']
const JEUX = {
  '30 notes': [7, 6, 5, 5, 4, 3],
  '300 notes': [70, 55, 50, 45, 40, 40],
  'douze groupes inégaux': [40, 3, 1, 22, 9, 2, 14, 5, 1, 30, 8, 6],
  'une seule collection': [24],
  'une seule note': [1],
  'deux notes': [1, 1],
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const plusProche = (points, i) => {
  let meilleur = -1
  for (let j = 0; j < points.length; j++)
    if (j !== i && (meilleur < 0 || distance(points[i], points[j]) < distance(points[i], points[meilleur]))) meilleur = j
  return meilleur
}
// Le groupe (collection) de chaque note, dans l'ordre des points.
const groupeDe = (groupes) => groupes.flatMap((g, i) => g.notes.map(() => i))
const dateDe = (note) => note.created ?? note.edited

test('les cinq nouvelles formes suivent les trois de la 1.0, dans l’ordre de prefs.shape', () => {
  expect(FORMES.map((f) => f[2])).toEqual(['galaxy', 'sphere', 'network', ...NOUVELLES])
  expect(FORMES.map((f) => f[1])).toEqual(['Galaxie', 'Sphère', 'Réseau', 'Cerveau', 'Arbre', 'Archipel', 'Double hélice', 'Constellations'])
  expect(Object.keys(PLACEMENTS)).toEqual(NOUVELLES)
})

describe.each(NOUVELLES)('forme « %s »', (forme) => {
  test.each(Object.entries(JEUX))('%s : un point par note, reproductible, borné, sans doublon', (nom, tailles) => {
    const { groupes, notes } = jeuDeNotes(tailles)
    const plan = placer(forme, groupes)
    expect(plan.points.length).toBe(notes.length)
    // Reproductible : le même espace donne exactement le même dessin, sans toucher aux notes.
    const avant = JSON.stringify(groupes)
    expect(JSON.stringify(placer(forme, groupes).points)).toBe(JSON.stringify(plan.points))
    expect(JSON.stringify(groupes)).toBe(avant)
    for (const p of plan.points) {
      expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)).toBe(true)
      expect(Math.abs(p.x)).toBeLessThanOrEqual(1.05)
      expect(Math.abs(p.y)).toBeLessThanOrEqual(0.82)
      expect(Math.abs(p.z)).toBeLessThanOrEqual(1.05)
    }
    // Aucune note à la même place : deux étoiles restent séparées à l'écran (une unité vaut environ 450 points).
    for (let i = 0; i < notes.length; i++) {
      const j = plusProche(plan.points, i)
      if (j >= 0) expect(distance(plan.points[i], plan.points[j]), `${notes[i].id} et ${notes[j].id}`).toBeGreaterThan(0.012)
    }
    // Les amas et les traits renvoient à des points qui existent.
    for (const amas of plan.amas) expect(Number.isFinite(amas.x + amas.y + amas.z + amas.halo)).toBe(true)
    for (const p of plan.points) expect(p.amas >= -1 && p.amas < plan.amas.length).toBe(true)
    for (const [a, b] of plan.traits) expect(a !== b && plan.points[a] && plan.points[b]).toBeTruthy()
  })

  test('sans aucune note, la forme ne casse pas', () => {
    const plan = placer(forme, [])
    expect(plan.points).toEqual([])
    expect(plan.traits).toEqual([])
    const p = plan.poussiere(hasardSeme(1))
    expect(Number.isFinite(p.x + p.y + p.z)).toBe(true)
  })

  test('la poussière épouse la forme : reproductible et bornée', () => {
    const { groupes } = jeuDeNotes(JEUX['300 notes'])
    const plan = placer(forme, groupes)
    const grains = (graine) => {
      const hasard = hasardSeme(graine)
      return Array.from({ length: 3000 }, () => plan.poussiere(hasard))
    }
    const a = grains(39280)
    expect(JSON.stringify(grains(39280))).toBe(JSON.stringify(a))
    for (const p of a) {
      expect(Math.hypot(p.x, p.y, p.z)).toBeLessThan(1.6)
      expect(p.groupe >= -1 && p.groupe < groupes.length).toBe(true)
      // L'opacité peut dépasser 1 pour les grains de l'ossature (le moteur la plafonne), leur taille reste modeste.
      expect(p.o > 0 && p.o <= 2).toBe(true)
      expect((p.t ?? 1) >= 1 && (p.t ?? 1) <= 3).toBe(true)
    }
  })
})

// --- Le regroupement propre à chaque forme ---

// Part des notes dont la plus proche voisine est du même ensemble (pour les ensembles d'au moins trois notes).
function voisinage(points, ensembleDe) {
  const tailles = new Map()
  for (const e of ensembleDe) tailles.set(e, (tailles.get(e) || 0) + 1)
  let bons = 0
  let total = 0
  points.forEach((p, i) => {
    if (ensembleDe[i] == null || tailles.get(ensembleDe[i]) < 3) return
    total++
    if (ensembleDe[plusProche(points, i)] === ensembleDe[i]) bons++
  })
  return bons / total
}

test.each(['brain', 'tree', 'archipelago'])('%s : les notes d’une collection sont voisines', (forme) => {
  for (const tailles of [JEUX['30 notes'], JEUX['300 notes'], JEUX['douze groupes inégaux']]) {
    const { groupes } = jeuDeNotes(tailles)
    const plan = placer(forme, groupes)
    expect(voisinage(plan.points, groupeDe(groupes))).toBeGreaterThan(forme === 'archipelago' ? 0.999 : 0.85)
    // Un amas par collection, et la première note de la collection en est l'étoile principale.
    expect(plan.amas.map((a) => a.groupe)).toEqual(groupes.map((g, i) => i))
    let rang = 0
    groupes.forEach((g, i) => {
      g.notes.forEach((note, k) => {
        expect(plan.points[rang].amas).toBe(i)
        expect(plan.points[rang].rang).toBe(k)
        rang++
      })
    })
  }
})

test('cerveau : deux hémisphères, séparés par un sillon', () => {
  const { groupes } = jeuDeNotes(JEUX['300 notes'])
  const plan = placer('brain', groupes)
  const cotes = plan.points.map((p) => p.cote)
  expect(cotes.filter((c) => c === 1).length).toBeGreaterThan(100)
  expect(cotes.filter((c) => c === -1).length).toBeGreaterThan(100)
  // Chaque collection a des notes dans les deux hémisphères : une région du cerveau, pas un côté.
  const parGroupe = groupeDe(groupes)
  for (let g = 0; g < groupes.length; g++) {
    const duGroupe = cotes.filter((c, i) => parGroupe[i] === g)
    expect(duGroupe.includes(1) && duGroupe.includes(-1)).toBe(true)
  }
})

test('arbre : un tronc, une branche par collection, les feuilles au-dessus du pied', () => {
  const { groupes } = jeuDeNotes(JEUX['300 notes'])
  const plan = placer('tree', groupes)
  expect(plan.branches.length).toBe(groupes.length)
  // Le pied du tronc est en bas (y vers le bas à l'écran), toutes les feuilles sont au-dessus.
  expect(plan.tronc.pied.y).toBeGreaterThan(0.6)
  for (const p of plan.points) expect(p.y).toBeLessThan(plan.tronc.pied.y - 0.2)
  // Chaque branche part du tronc et arrive au cœur de son feuillage.
  plan.branches.forEach((branche, g) => {
    expect(Math.hypot(branche.depart.x, branche.depart.z)).toBeLessThan(0.12)
    expect(distance(branche.arrivee, plan.amas[g])).toBeLessThan(1e-9)
  })
})

test('archipel : les îles sont séparées par du vide', () => {
  for (const tailles of [JEUX['30 notes'], JEUX['300 notes'], JEUX['douze groupes inégaux']]) {
    const { groupes } = jeuDeNotes(tailles)
    const plan = placer('archipelago', groupes)
    const parGroupe = groupeDe(groupes)
    let dansIle = 0
    let entreIles = Infinity
    plan.points.forEach((p, i) => {
      plan.points.forEach((q, j) => {
        if (j <= i) return
        if (parGroupe[i] !== parGroupe[j]) entreIles = Math.min(entreIles, distance(p, q))
      })
      const voisine = plusProche(plan.points, i)
      if (parGroupe[voisine] === parGroupe[i]) dansIle = Math.max(dansIle, distance(p, plan.points[voisine]))
    })
    // Le bras de mer le plus étroit est plus large que le plus grand écart entre deux voisines d'une même île.
    expect(entreIles).toBeGreaterThan(dansIle * 1.15)
  }
})

test('double hélice : les notes se suivent dans l’ordre chronologique, sur deux brins', () => {
  for (const tailles of [JEUX['30 notes'], JEUX['300 notes']]) {
    const { groupes, notes } = jeuDeNotes(tailles)
    const plan = placer('helix', groupes)
    const ordre = notes.map((note, i) => i).sort((a, b) => plan.points[a].x - plan.points[b].x || dateDe(notes[a]) - dateDe(notes[b]))
    // De gauche à droite, les dates ne reculent jamais (date d'une note : created, sinon edited).
    for (let k = 1; k < ordre.length; k++) expect(dateDe(notes[ordre[k]])).toBeGreaterThanOrEqual(dateDe(notes[ordre[k - 1]]))
    const brins = plan.points.map((p) => p.brin)
    expect(Math.abs(brins.filter((b) => b === 0).length - brins.filter((b) => b === 1).length)).toBeLessThanOrEqual(1)
    // Les deux brins se font face : chaque barreau relie une note de chaque brin, à la même avancée.
    expect(plan.traits.length).toBe(Math.floor(notes.length / 2))
    for (const [a, b] of plan.traits) {
      expect(plan.points[a].brin).not.toBe(plan.points[b].brin)
      expect(Math.abs(plan.points[a].x - plan.points[b].x)).toBeLessThan(1e-9)
    }
    // Toutes les notes sont à la même distance de l'axe, et l'hélice tourne sur elle-même.
    const rayons = plan.points.map((p) => Math.hypot(p.y, p.z))
    expect(Math.max(...rayons) - Math.min(...rayons)).toBeLessThan(1e-9)
    expect(plan.vue.axe).toBe('x')
    // Aucune étoile principale : l'hélice n'a pas d'amas.
    expect(plan.points.every((p) => p.rang > 0 && p.amas === -1)).toBe(true)
  }
})

test('double hélice : une note sans date de création se range par sa date de modification', () => {
  const groupes = [{ notes: [{ id: 'a', edited: 300 }, { id: 'b', edited: 900, created: 100 }, { id: 'c', edited: 200 }] }]
  const plan = placer('helix', groupes)
  const avancee = (i) => plan.points[i].x
  expect(avancee(1)).toBeLessThanOrEqual(avancee(2)) // b (créée à 100) avant c (200)
  expect(avancee(2)).toBeLessThanOrEqual(avancee(0)) // c (200) avant a (300)
})

test('constellations : les notes se regroupent par étiquette principale et se relient en figures', () => {
  for (const tailles of [JEUX['30 notes'], JEUX['300 notes']]) {
    const { groupes, notes } = jeuDeNotes(tailles)
    const plan = placer('constellations', groupes)
    const etiquette = notes.map((note) => note.tags?.[0] ?? null)
    expect(voisinage(plan.points, etiquette)).toBeGreaterThan(0.85)
    // Une constellation par étiquette, nommée par elle ; les notes sans étiquette restent des étoiles isolées.
    const noms = [...new Set(etiquette.filter(Boolean))]
    expect(plan.amas.map((a) => a.nom).sort()).toEqual(noms.map((n) => '#' + n).sort())
    notes.forEach((note, i) => {
      if (etiquette[i]) expect(plan.amas[plan.points[i].amas].nom).toBe('#' + etiquette[i])
      else expect(plan.points[i].amas).toBe(-1)
    })
    // Une figure ne relie que des notes de la même étiquette, et les relie toutes : un arbre par constellation.
    for (const [a, b] of plan.traits) expect(etiquette[a]).toBe(etiquette[b])
    for (const nom of noms) {
      const membres = notes.map((note, i) => i).filter((i) => etiquette[i] === nom)
      const traits = plan.traits.filter(([a]) => etiquette[a] === nom)
      expect(traits.length).toBe(membres.length - 1)
      const atteints = new Set([membres[0]])
      for (let tour = 0; tour < membres.length; tour++)
        for (const [a, b] of traits) (atteints.has(a) || atteints.has(b)) && (atteints.add(a), atteints.add(b))
      expect(atteints.size).toBe(membres.length)
      // Une seule étoile principale par constellation.
      expect(membres.filter((i) => plan.points[i].rang === 0).length).toBe(1)
    }
  }
})
