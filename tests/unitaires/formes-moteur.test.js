// @vitest-environment jsdom
// Le moteur de l'Univers (galaxie.js), essayé sur une fausse toile qui note chaque appel au canvas.
import { test, expect, describe, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { installerToile, parcours, jeuDeNotes, ETALONS, REGLAGES_1_0 } from './formes-toile.js'
import { creerGalaxie } from '../../interface/src/galaxie.js'
import { DEFAUTS_UNIVERS, FORMES } from '../../interface/src/univers/reglages.js'
import { etat } from '../../interface/src/etat.js'

// Les empreintes de ce que dessinait le moteur de la 1.0 (commit 8a3f0a0), relevées avec le même parcours :
// ouverture, survol, zoom, rotation à la souris, rotation automatique, réglage changé, pour les trois formes d'origine.
// Pour les refaire : passer `parcours` sur l'ancien galaxie.js (git show 8a3f0a0:interface/src/galaxie.js).
const ETALON = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'formes-etalon.json'), 'utf8'))

beforeEach(() => {
  etat.prefs = { lang: 'fr' }
})

function ouvrir(tailles, reglages = {}, retours = {}) {
  const banc = installerToile()
  const jeu = jeuDeNotes(tailles)
  const prefs = { ...REGLAGES_1_0, ...DEFAUTS_UNIVERS, ...reglages }
  const choisies = []
  const entrees = []
  const galaxie = creerGalaxie(banc.toile, jeu.groupes, jeu.liens, prefs, {
    zoom: () => {},
    pick: (note) => choisies.push(note?.id),
    enter: (note) => entrees.push(note.id),
    ...retours,
  })
  banc.empreinte()
  // Redessine sans rien changer, et rend les appels au canvas principal.
  const dessin = () => banc.relever(() => galaxie.scale(1))
  const etoile = (id) => galaxie.etoiles().find((e) => e.id === id)
  const viser = (id) => ({ offsetX: etoile(id).x, offsetY: etoile(id).y, clientX: etoile(id).x, clientY: etoile(id).y, pointerId: 1 })
  const clic = (id) => (banc.toile.onpointerdown(viser(id)), banc.toile.onpointerup(viser(id)))
  return { banc, galaxie, prefs, choisies, entrees, dessin, etoile, viser, clic, ...jeu }
}
const disques = (appels) => appels.filter(([nom]) => nom === 'p.arc').length
// Les grains de poussière : de petits carrés posés à l'écran (un halo, lui, se peint autour de l'origine).
const grains = (appels) => appels.filter(([nom, args]) => nom === 'p.fillRect' && args[0] >= 0 && args[2] === args[3]).length
const traces = (appels) => appels.filter(([nom]) => nom === 'p.stroke').length

describe('les trois formes de la 1.0 se dessinent exactement comme avant', () => {
  test.each(ETALONS.map((e, i) => [i, JSON.stringify(e.reglages), e.tailles.join('+') || 'vide', e]))('étalon %i : %s, notes %s', (i, r, t, etalon) => {
    const resultat = parcours(creerGalaxie, installerToile(), etalon)
    expect([...resultat.empreintes, resultat.choisies.join('|')]).toEqual(ETALON[i])
  })

  test('les réglages de la 2.3, à leur valeur par défaut, ne changent rien au dessin', () => {
    for (const i of [0, 1, 2, 5]) {
      const etalon = { ...ETALONS[i], reglages: { ...DEFAUTS_UNIVERS, ...ETALONS[i].reglages } }
      const resultat = parcours(creerGalaxie, installerToile(), etalon)
      expect([...resultat.empreintes, resultat.choisies.join('|')]).toEqual(ETALON[i])
    }
  })
})

describe('les cinq nouvelles formes', () => {
  test.each([3, 4, 5, 6, 7].flatMap((forme) => [[FORMES[forme][2], forme, [7, 6, 5, 5, 4, 3]], [FORMES[forme][2], forme, [70, 55, 50, 45, 40, 40]], [FORMES[forme][2], forme, []]]))(
    '%s se dessine avec les mêmes étoiles que les autres (%i, %j)',
    (nom, forme, tailles) => {
      const { dessin, notes, galaxie, banc } = ouvrir(tailles, { shape: forme, dust: 10 })
      const appels = dessin()
      // Deux disques par étoile, plus l'anneau des étoiles principales : au moins deux par note.
      expect(disques(appels)).toBeGreaterThanOrEqual(notes.length * 2)
      for (const e of galaxie.etoiles()) expect(Number.isFinite(e.x + e.y)).toBe(true)
      // La forme tient dans l'écran (1201 × 900), sous l'en-tête et au-dessus de la barre du bas.
      if (notes.length) {
        expect(Math.min(...galaxie.etoiles().map((e) => e.x))).toBeGreaterThan(20)
        expect(Math.max(...galaxie.etoiles().map((e) => e.x))).toBeLessThan(1181)
        expect(Math.min(...galaxie.etoiles().map((e) => e.y))).toBeGreaterThan(84)
        expect(Math.max(...galaxie.etoiles().map((e) => e.y))).toBeLessThan(830)
      }
      // Même rotation, même zoom, mêmes réglages : rien ne casse.
      galaxie.play()
      banc.image(0)
      banc.image(50)
      galaxie.play()
      galaxie.scale(1.2)
      galaxie.reset()
      galaxie.refresh()
      galaxie.dispose()
    },
  )

  test('la poussière suit la forme : aucune sans poussière, et la palette la recolore', () => {
    const poussiere = (reglages) => grains(ouvrir([20, 20, 20], { shape: 4, ...reglages }).dessin())
    expect(poussiere({ dust: 0 })).toBe(0)
    expect(poussiere({ dust: 85 })).toBeGreaterThan(10000)
    expect(poussiere({ dust: 40 })).toBeLessThan(poussiere({ dust: 85 }))
  })

  test('l’hélice et les constellations tracent leur figure, en plus des liens', () => {
    const sansLiens = (forme) => traces(ouvrir([10, 10, 10], { shape: forme, lines: 0, labels: false, dust: 0 }).dessin())
    // 30 notes : 15 barreaux pour l'hélice, et un anneau par étoile principale s'il y en a.
    expect(sansLiens(6)).toBe(15)
    expect(sansLiens(7)).toBeGreaterThan(15)
    // Les formes sans figure ne tracent que les anneaux des étoiles principales (une par collection).
    expect(sansLiens(4)).toBe(3)
  })
})

describe('montrer(ids)', () => {
  test('les notes absentes de l’ensemble ne sont plus dessinées, leurs liens non plus, après un fondu court', () => {
    const { galaxie, banc, dessin, notes, liens } = ouvrir([6, 6, 6], { dust: 0, labels: false })
    const avant = dessin()
    const montrees = new Set(notes.slice(0, 9).map((n) => n.id))
    galaxie.montrer(montrees)
    // Le fondu : une image demandée, des étoiles encore là mais plus pâles, puis plus rien.
    expect(banc.imagesEnAttente()).toBe(1)
    banc.image(1000)
    const pendant = banc.relever(() => banc.image(1100))
    expect(disques(pendant)).toBe(disques(avant))
    const opacites = pendant.filter(([nom]) => nom === 'p.globalAlpha=').map(([, [v]]) => v)
    expect(opacites.some((v) => v > 0 && v < 1)).toBe(true)
    banc.image(1300)
    expect(banc.imagesEnAttente()).toBe(0)
    const apres = dessin()
    // 9 notes montrées sur 18 : deux collections sur trois ont encore leur étoile principale (un disque de plus chacune).
    const principales = (ids) => [0, 6, 12].filter((k) => ids.has('n' + k)).length
    expect(disques(apres)).toBe(9 * 2 + principales(montrees))
    const liensVisibles = liens.filter(([a, b]) => montrees.has(a) && montrees.has(b)).length
    expect(liensVisibles).toBeGreaterThan(0)
    expect(liensVisibles).toBeLessThan(liens.length)
    expect(apres.filter(([nom]) => nom === 'p.quadraticCurveTo').length).toBe(liensVisibles)
  })

  test('les positions ne changent pas, et null remontre tout, à l’identique', () => {
    const { galaxie, banc, notes, dessin } = ouvrir([6, 6, 6], { dust: 20 })
    const places = JSON.stringify(galaxie.etoiles().map(({ id, x, y }) => [id, x, y]))
    const toutes = banc.empreinteDe(dessin())
    galaxie.montrer(new Set([notes[2].id, notes[7].id]))
    banc.image(0)
    banc.image(500)
    expect(JSON.stringify(galaxie.etoiles().map(({ id, x, y }) => [id, x, y]))).toBe(places)
    expect(galaxie.etoiles().filter((e) => e.visible).map((e) => e.id)).toEqual([notes[2].id, notes[7].id])
    expect(banc.empreinteDe(dessin())).not.toBe(toutes)
    galaxie.montrer(null)
    banc.image(1000)
    banc.image(1500)
    expect(banc.empreinteDe(dessin())).toBe(toutes)
  })

  test('une note masquée n’est plus cliquable ni survolable ; elle le redevient', () => {
    const { galaxie, banc, notes, choisies, clic, viser } = ouvrir([6, 6, 6], { dust: 10 })
    clic(notes[4].id)
    expect(choisies).toEqual([notes[4].id])
    galaxie.montrer(new Set([notes[0].id]))
    banc.image(0)
    banc.image(500)
    clic(notes[4].id)
    expect(choisies).toEqual([notes[4].id, undefined])
    banc.toile.onpointermove(viser(notes[4].id))
    expect(banc.toile.style.cursor).not.toBe('pointer')
    clic(notes[0].id)
    expect(choisies.at(-1)).toBe(notes[0].id)
    galaxie.montrer(null)
    clic(notes[4].id)
    expect(choisies.at(-1)).toBe(notes[4].id)
  })

  test('la poussière des notes qui restent ne bouge pas quand une autre est masquée', () => {
    // Une seule note montrée : ses grains sont exactement ceux qu'elle avait quand tout était visible.
    const { galaxie, banc, dessin, notes, etoile } = ouvrir([6, 6, 6], { lines: 0, labels: false, stars: false })
    const grainsAutour = (appels, { x, y }) =>
      appels.filter(([nom, args]) => nom === 'p.fillRect' && args[2] === args[3] && Math.hypot(args[0] - x, args[1] - y) < 12).map(([, args]) => args.join(','))
    const cible = notes[10].id
    const avant = grainsAutour(dessin(), etoile(cible))
    galaxie.montrer(new Set([cible]))
    banc.image(0)
    banc.image(500)
    const apres = grainsAutour(dessin(), etoile(cible))
    expect(apres.length).toBeGreaterThan(20)
    // Tous les grains de la note montrée y sont encore (ceux des voisines masquées ont disparu).
    for (const grain of apres) expect(avant).toContain(grain)
  })

  test('le choix tient après un changement de réglage, et montrer deux fois la même chose ne redessine rien', () => {
    const { galaxie, banc, notes, prefs } = ouvrir([6, 6, 6], { dust: 10 })
    const ids = new Set([notes[1].id, notes[2].id])
    galaxie.montrer(ids)
    banc.image(0)
    banc.image(500)
    galaxie.montrer(new Set(ids))
    expect(banc.imagesEnAttente()).toBe(0)
    prefs.lines = 10
    galaxie.refresh()
    expect(galaxie.etoiles().filter((e) => e.visible).length).toBe(2)
  })

  test.each([3, 4, 5, 6, 7])('forme %i : montrer masque aussi les étoiles et la figure des nouvelles formes', (forme) => {
    const { galaxie, banc, dessin, notes } = ouvrir([10, 10, 10], { shape: forme, dust: 0, labels: false, lines: 0 })
    const tracesAvant = traces(dessin())
    galaxie.montrer(new Set([notes[3].id]))
    banc.image(0)
    banc.image(500)
    const apres = dessin()
    expect(disques(apres)).toBeLessThanOrEqual(3)
    expect(traces(apres)).toBeLessThanOrEqual(1)
    galaxie.montrer(null)
    banc.image(1000)
    banc.image(1500)
    expect(traces(dessin())).toBe(tracesAvant)
  })
})

describe('entrer dans une collection', () => {
  test('un double-clic sur une étoile appelle enter avec sa note ; dans le vide, rien', () => {
    const { banc, notes, entrees, viser } = ouvrir([6, 6, 6], { dust: 10 })
    banc.toile.ondblclick(viser(notes[8].id))
    expect(entrees).toEqual([notes[8].id])
    banc.toile.ondblclick({ offsetX: 3, offsetY: 3 })
    expect(entrees).toEqual([notes[8].id])
  })
})

describe('la rotation', () => {
  // La place des étoiles à l'écran après quelques images de rotation automatique.
  const apres = (reglages, instants, retours) => {
    const essai = ouvrir([6, 6, 6], { dust: 10, ...reglages }, retours)
    for (const t of instants) essai.banc.image(t)
    return essai.galaxie.etoiles().map((e) => [e.x, e.y])
  }
  const immobile = () => apres({}, [])

  test('l’Univers tourne à l’ouverture selon « Rotation à l’ouverture », sauf si l’écran en décide autrement', () => {
    expect(apres({ automatic: false }, [0, 50])).toEqual(immobile())
    expect(apres({ automatic: true }, [0, 50])).not.toEqual(immobile())
    // `rotation` : l'état de l'écran (bouton lecture / pause), qui l'emporte sur le réglage enregistré.
    expect(apres({ automatic: true }, [0, 50], { rotation: false })).toEqual(immobile())
    expect(apres({ automatic: false }, [0, 50], { rotation: true })).toEqual(apres({ automatic: true }, [0, 50]))
  })

  test('play bascule la rotation et rend le nouvel état, sans toucher aux réglages', () => {
    const { galaxie, prefs } = ouvrir([6, 6, 6], { automatic: true, dust: 10 })
    expect(galaxie.play()).toBe(false)
    expect(galaxie.play()).toBe(true)
    expect(prefs.automatic).toBe(true)
  })

  test('à ×4, la rotation avance quatre fois plus par image qu’à ×1', () => {
    const lente = apres({ automatic: true, speed: 1 }, [0, 50, 100, 150, 200])
    const rapide = apres({ automatic: true, speed: 4 }, [0, 50])
    rapide.forEach(([x, y], i) => {
      expect(x).toBeCloseTo(lente[i][0], 8)
      expect(y).toBeCloseTo(lente[i][1], 8)
    })
    expect(apres({ automatic: true, speed: 4 }, [0, 50])).not.toEqual(apres({ automatic: true, speed: 1 }, [0, 50]))
  })

  test('changer la vitesse s’applique à l’image suivante, sans rien redessiner', () => {
    const { galaxie, banc, prefs } = ouvrir([6, 6, 6], { automatic: true, dust: 10 })
    banc.image(0)
    banc.image(50)
    const depart = galaxie.etoiles().map((e) => e.x)
    banc.empreinte()
    prefs.speed = 4
    galaxie.refresh()
    expect(banc.empreinte()).toMatch(/^0:/)
    banc.image(100)
    const rapide = galaxie.etoiles().map((e) => e.x)
    // La même image à ×1 : quatre pas de moins.
    const temoin = ouvrir([6, 6, 6], { automatic: true, dust: 10 })
    for (const t of [0, 50, 100, 150, 200, 250]) temoin.banc.image(t)
    expect(rapide).not.toEqual(depart)
    temoin.galaxie.etoiles().forEach((e, i) => expect(rapide[i]).toBeCloseTo(e.x, 8))
  })

  test('mode économie d’énergie : moins d’images, pas de poussière, et la même vitesse de rotation', () => {
    const { banc, dessin } = ouvrir([6, 6, 6], { automatic: true, eco: true })
    expect(grains(dessin())).toBe(0)
    banc.empreinte()
    banc.image(0)
    banc.image(50)
    banc.image(100)
    expect(banc.empreinte()).toMatch(/^0:/) // aucune image dessinée avant 125 ms
    banc.image(126)
    expect(banc.empreinte()).not.toMatch(/^0:/)
    // Sur 5,25 secondes : 42 images en mode économie, 125 à la cadence normale, et le même angle parcouru.
    const econome = apres({ automatic: true, eco: true }, Array.from({ length: 43 }, (_, k) => k * 125))
    const normale = apres({ automatic: true }, Array.from({ length: 126 }, (_, k) => k * 42))
    econome.forEach(([x, y], i) => {
      expect(x).toBeCloseTo(normale[i][0], 6)
      expect(y).toBeCloseTo(normale[i][1], 6)
    })
    expect(econome).not.toEqual(apres({ automatic: true, eco: true }, []))
  })
})

describe('les réglages du panneau Personnaliser', () => {
  const rayons = (appels) => appels.filter(([nom]) => nom === 'p.arc').map(([, args]) => args[2])

  test('taille des étoiles : à 200 %, chaque disque est deux fois plus grand', () => {
    const normales = rayons(ouvrir([6, 6, 6], { dust: 0, labels: false }).dessin())
    const grandes = rayons(ouvrir([6, 6, 6], { dust: 0, labels: false, starSize: 200 }).dessin())
    // Les anneaux des étoiles principales gardent leur marge de 5 points : on compare les deux disques de chaque étoile.
    const disquesSeuls = (liste) => liste.filter((r, i) => !(i >= 2 && Math.abs(liste[i] - liste[i - 2] - 5) < 1e-9 && liste[i - 1] < liste[i - 2]))
    expect(grandes.length).toBe(normales.length)
    disquesSeuls(normales).slice(0, 2).forEach((r, i) => expect(grandes[i]).toBeCloseTo(r * 2, 9))
  })

  test('éclat des étoiles : à 0, plus de halo autour des étoiles ; à 200 %, des halos deux fois plus larges', () => {
    const halos = (reglages) =>
      ouvrir([6, 6, 6], { dust: 0, labels: false, lines: 0, ...reglages }).dessin().filter(([nom]) => nom === 'p.createRadialGradient').map(([, args]) => args[5])
    expect(halos({ glow: 0 })).toEqual([])
    const normaux = halos({})
    const larges = halos({ glow: 200 })
    expect(normaux.length).toBeGreaterThan(18 * 2 - 1)
    larges.forEach((r, i) => expect(r).toBeCloseTo(normaux[i] * 2, 9))
  })

  test('épaisseur des liens : le trait suit le réglage', () => {
    const epaisseurs = (reglages) => ouvrir([6, 6, 6], { dust: 0, labels: false, ...reglages }).dessin().filter(([nom]) => nom === 'p.lineWidth=').map(([, [v]]) => v)
    expect(epaisseurs({})).toContain(0.85)
    expect(epaisseurs({ linkWidth: 200 })).toContain(1.7)
    expect(epaisseurs({ linkWidth: 200 })).not.toContain(0.85)
  })

  test('écartement : les notes s’éloignent du centre de leur groupe, les étoiles principales ne bougent pas', () => {
    for (const forme of [0, 2, 4, 5]) {
      const serre = ouvrir([6, 6, 6], { shape: forme, dust: 10 }).galaxie.etoiles()
      const large = ouvrir([6, 6, 6], { shape: forme, dust: 10, spread: 150 }).galaxie.etoiles()
      // n0, n6 et n12 sont les étoiles principales des trois collections.
      for (const k of [0, 6, 12]) expect(Math.hypot(large[k].x - serre[k].x, large[k].y - serre[k].y)).toBeLessThan(1e-6)
      const ecart = (liste, k, chef) => Math.hypot(liste[k].x - liste[chef].x, liste[k].y - liste[chef].y)
      for (const k of [1, 2, 3, 4, 5]) expect(ecart(large, k, 0)).toBeGreaterThan(ecart(serre, k, 0) * 1.2)
    }
  })

  test('profondeur 3D : à 0, la vue est à plat (une étoile proche n’est pas plus grosse qu’une lointaine)', () => {
    const tailles = (reglages) => rayons(ouvrir([40], { shape: 1, dust: 0, labels: false, lines: 0, ...reglages }).dessin())
    // Sphère, une seule collection : hors étoile principale, les rayons ne dépendent que du rang (4 valeurs) à plat.
    const aPlat = new Set(tailles({ depth: 0 }).map((r) => r.toFixed(6)))
    const profond = new Set(tailles({ depth: 100 }).map((r) => r.toFixed(6)))
    expect(aPlat.size).toBeLessThanOrEqual(11)
    expect(profond.size).toBeGreaterThan(40)
  })

  test('fond animé : les étoiles lointaines bougent d’une image à l’autre, même sans rotation', () => {
    const fixe = ouvrir([6, 6, 6], { dust: 10 })
    expect(fixe.banc.imagesEnAttente()).toBe(0)
    expect(fixe.dessin().filter(([nom]) => nom === 'p.drawImage').length).toBe(1)
    const anime = ouvrir([6, 6, 6], { liveBackdrop: true, dust: 10 })
    expect(anime.banc.imagesEnAttente()).toBe(1)
    anime.banc.image(0)
    const premiere = anime.banc.relever(() => anime.banc.image(1000)).filter(([nom]) => nom === 'p.drawImage')
    const seconde = anime.banc.relever(() => anime.banc.image(3000)).filter(([nom]) => nom === 'p.drawImage')
    // Le fond, puis trois couches d'étoiles dessinées deux fois chacune (elles rebouclent d'un bord à l'autre).
    expect(premiere.length).toBe(7)
    expect(seconde.map(([, args]) => args[1])).not.toEqual(premiere.map(([, args]) => args[1]))
    // Les notes, elles, ne tournent pas : seule la rotation automatique les fait tourner.
    expect(anime.galaxie.etoiles().map((e) => e.x)).toEqual(fixe.galaxie.etoiles().map((e) => e.x))
    // Sans fond étoilé ou en mode économie, pas d'animation.
    expect(ouvrir([6], { liveBackdrop: true, stars: false }).banc.imagesEnAttente()).toBe(0)
    expect(ouvrir([6], { liveBackdrop: true, eco: true }).banc.imagesEnAttente()).toBe(0)
  })
})
