// @vitest-environment jsdom
// Les réglages de l'Univers ajoutés par la 2.3 : défauts, bornes, validation à la lecture de l'espace, ambiances.
import { test, expect } from 'vitest'
import { DEFAUTS_UNIVERS, BORNES_UNIVERS, PAS_UNIVERS, AMBIANCES, REGLAGES_AMBIANCE, valeursAmbiance, ambianceCourante, FORMES, BARRE_DEFAUT, barreDe, basculerBarre } from '../../interface/src/univers/reglages.js'
import { REGLAGES_DEFAUT } from '../../interface/src/donnees/exemples.js'
import { lireEspace } from '../../interface/src/donnees/format.js'

const ID = (n) => n.toString(16).padStart(24, '0')
const lire = (prefs) =>
  lireEspace(JSON.stringify({ version: 2, folders: [], projects: [], notes: [{ id: ID(1), title: 'a', body: '', tags: [], edited: 1 }], prefs: { ...REGLAGES_DEFAUT, lang: 'fr', ...prefs } })).prefs

test('chaque réglage de l’Univers a sa valeur par défaut, et elle redonne le rendu de la 1.0', () => {
  // 100 % de halo, de taille, d'écartement, d'épaisseur et de profondeur, vitesse ×1, fond fixe, pas d'économie.
  expect(DEFAUTS_UNIVERS).toEqual({ glow: 100, starSize: 100, spread: 100, linkWidth: 100, depth: 100, speed: 1, liveBackdrop: false, eco: false })
  for (const [cle, valeur] of Object.entries(DEFAUTS_UNIVERS)) expect(REGLAGES_DEFAUT[cle]).toBe(valeur)
})

test('chaque curseur a ses bornes, son pas, et sa valeur par défaut est dans les bornes', () => {
  for (const [cle, valeur] of Object.entries(DEFAUTS_UNIVERS)) {
    if (typeof valeur !== 'number') continue
    const [bas, haut] = BORNES_UNIVERS[cle]
    expect(bas).toBeLessThanOrEqual(valeur)
    expect(haut).toBeGreaterThanOrEqual(valeur)
    expect(PAS_UNIVERS[cle]).toBeGreaterThan(0)
  }
  expect(Object.keys(BORNES_UNIVERS).sort()).toEqual(Object.keys(DEFAUTS_UNIVERS).filter((cle) => typeof DEFAUTS_UNIVERS[cle] === 'number').sort())
})

test('la vitesse de rotation ne descend jamais sous celle de la 1.0 (×1) et monte jusqu’à ×8', () => {
  expect(DEFAUTS_UNIVERS.speed).toBe(1)
  expect(BORNES_UNIVERS.speed).toEqual([1, 8])
  expect(PAS_UNIVERS.speed).toBeLessThanOrEqual(0.25)
  expect(lire({ speed: 0.5 }).speed).toBe(1)
  expect(lire({ speed: 0 }).speed).toBe(1)
  expect(lire({ speed: 12 }).speed).toBe(1)
  expect(lire({ speed: 2.5 }).speed).toBe(2.5)
})

test('à la lecture d’un espace, une valeur dans les bornes est gardée', () => {
  const prefs = lire({ glow: 0, starSize: 200, spread: 60, linkWidth: 300, depth: 0, speed: 8, liveBackdrop: true, eco: true, shape: 7 })
  expect(prefs).toMatchObject({ glow: 0, starSize: 200, spread: 60, linkWidth: 300, depth: 0, speed: 8, liveBackdrop: true, eco: true, shape: 7 })
})

test('une valeur inconnue, hors bornes ou du mauvais type revient au réglage par défaut', () => {
  const prefs = lire({ glow: 201, starSize: 49, spread: 'large', linkWidth: -1, depth: 500, liveBackdrop: 'oui', eco: 1, shape: 8 })
  expect(prefs).toMatchObject({ ...DEFAUTS_UNIVERS, shape: 0 })
})

test('un espace d’avant la 2.3, sans ces réglages, reçoit les valeurs par défaut', () => {
  const anciens = Object.fromEntries(Object.entries(REGLAGES_DEFAUT).filter(([cle]) => !(cle in DEFAUTS_UNIVERS)))
  const prefs = lireEspace(JSON.stringify({ version: 2, folders: [], projects: [], notes: [{ id: ID(1), title: 'a', body: '', tags: [], edited: 1 }], prefs: anciens })).prefs
  expect(prefs).toMatchObject(DEFAUTS_UNIVERS)
})

test('les huit formes sont des valeurs permises de prefs.shape', () => {
  FORMES.forEach((forme, i) => expect(lire({ shape: i }).shape).toBe(i))
})

test('« Par défaut » repose tous les réglages d’apparence du panneau à leur valeur par défaut', () => {
  expect(AMBIANCES[0][0]).toBe('Par défaut')
  const valeurs = valeursAmbiance('Par défaut', REGLAGES_DEFAUT)
  expect(Object.keys(valeurs)).toEqual(REGLAGES_AMBIANCE)
  for (const cle of REGLAGES_AMBIANCE) expect(valeurs[cle]).toBe(REGLAGES_DEFAUT[cle])
  // Une ambiance ne touche ni à la rotation à l'ouverture ni au mode économie d'énergie.
  expect(REGLAGES_AMBIANCE).not.toContain('automatic')
  expect(REGLAGES_AMBIANCE).not.toContain('eco')
})

test('chaque ambiance ne pose que des valeurs valides, et jamais une rotation plus lente que ×1', () => {
  expect(AMBIANCES.length).toBeGreaterThanOrEqual(3)
  for (const [nom, ecarts] of AMBIANCES) {
    for (const cle of Object.keys(ecarts)) expect(REGLAGES_AMBIANCE, nom).toContain(cle)
    const valeurs = valeursAmbiance(nom, REGLAGES_DEFAUT)
    expect(valeurs.speed).toBeGreaterThanOrEqual(1)
    // Passée par la validation de l'espace, l'ambiance ressort telle quelle.
    expect(lire(valeurs), nom).toMatchObject(valeurs)
  }
  // Deux ambiances ne posent pas les mêmes réglages.
  const empreintes = AMBIANCES.map(([nom]) => JSON.stringify(valeursAmbiance(nom, REGLAGES_DEFAUT)))
  expect(new Set(empreintes).size).toBe(AMBIANCES.length)
})

test('l’ambiance courante se déduit des réglages : aucune dès qu’un réglage s’en écarte', () => {
  const prefs = { ...REGLAGES_DEFAUT }
  expect(ambianceCourante(prefs, REGLAGES_DEFAUT)).toBe('Par défaut')
  Object.assign(prefs, valeursAmbiance('Nuit calme', REGLAGES_DEFAUT))
  expect(ambianceCourante(prefs, REGLAGES_DEFAUT)).toBe('Nuit calme')
  prefs.glow += 5
  expect(ambianceCourante(prefs, REGLAGES_DEFAUT)).toBe('')
  // La rotation à l'ouverture et le mode économie ne changent pas d'ambiance.
  const autres = { ...REGLAGES_DEFAUT, automatic: !REGLAGES_DEFAUT.automatic, eco: true }
  expect(ambianceCourante(autres, REGLAGES_DEFAUT)).toBe('Par défaut')
})

// --- La barre du bas, composée par l'utilisateur (2.3.1) ---

test('par défaut, la barre du bas porte les trois formes de la 1.0', () => {
  expect(BARRE_DEFAUT).toEqual([0, 1, 2])
  expect(REGLAGES_DEFAUT.dock).toEqual([0, 1, 2])
  expect(barreDe({})).toEqual([0, 1, 2])
  expect(barreDe(undefined)).toEqual([0, 1, 2])
})

test('ajouter ou retirer une forme rend une nouvelle barre, rangée dans l’ordre des formes', () => {
  const depart = [0, 1, 2]
  expect(basculerBarre(depart, 5)).toEqual([0, 1, 2, 5])
  expect(basculerBarre([0, 1, 2, 5], 3)).toEqual([0, 1, 2, 3, 5])
  expect(basculerBarre(depart, 1)).toEqual([0, 2])
  expect(basculerBarre([4], 4)).toEqual([])
  // La barre de départ n'est jamais modifiée sur place : c'est aussi celle des réglages par défaut.
  expect(depart).toEqual([0, 1, 2])
  expect(barreDe({ dock: [5, 0, 3] })).toEqual([0, 3, 5])
})

test('à la lecture d’un espace, une barre valide est gardée (même vide) ; une barre invalide revient aux trois formes', () => {
  expect(lire({ dock: [0, 3, 7] }).dock).toEqual([0, 3, 7])
  expect(lire({ dock: [] }).dock).toEqual([])
  for (const invalide of ['0,1,2', 3, null, [0, 8], [-1], [1, 1], [0.5], ['1'], { 0: 1 }]) expect(lire({ dock: invalide }).dock).toEqual([0, 1, 2])
  // Un espace d'avant la 2.3.1 n'a pas ce réglage.
  const { dock, ...sans } = { ...REGLAGES_DEFAUT, lang: 'fr' }
  expect(lireEspace(JSON.stringify({ version: 2, folders: [], projects: [], notes: [{ id: ID(1), title: 'a', body: '', tags: [], edited: 1 }], prefs: sans })).prefs.dock).toEqual([0, 1, 2])
  // La barre lue n'est pas celle des réglages par défaut : la changer ne change pas les défauts.
  expect(lire({ dock: 'x' }).dock).not.toBe(REGLAGES_DEFAUT.dock)
})

// --- La fluidité de la rotation, au choix (2.3.4) ---

test('la fluidité vaut 60 images par seconde par défaut ; 30 est permis, toute autre valeur revient à 60', () => {
  expect(REGLAGES_DEFAUT.fps).toBe(60)
  expect(lire({ fps: 30 }).fps).toBe(30)
  expect(lire({ fps: 60 }).fps).toBe(60)
  for (const invalide of [45, 0, 120, '30', null]) expect(lire({ fps: invalide }).fps).toBe(60)
  // Ce n'est pas une affaire de goût : une ambiance n'y touche pas.
  expect(REGLAGES_AMBIANCE).not.toContain('fps')
})
