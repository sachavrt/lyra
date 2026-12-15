// Exploration de l'Univers à l'écran : filtres, liens d'une note, croissance dans le temps, date de création.
// Jeu synthétique tests/jeux/espace-exploration.mjs, horloge figée du banc (13 décembre 2026, 10 h).
import { test, expect } from 'vitest'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'
import { capturer, reference20, sansAjouts } from './capturer.mjs'
import { ADMIS, IMAGES, UNIVERS, DERRIERE_UNE_FENETRE } from './admis/exploration.mjs'
import { avecLyra, jeuExploration, compteur, filtrer, cliquerEtoile } from './exploration-aides.mjs'
import { ATTENDU, COLLECTIONS, MAINTENANT } from '../jeux/espace-exploration.mjs'

const JOUR = 864e5
const idDe = (titre) => jeuExploration().notes.find((n) => n.title === titre).id
// Lance Lyra sur le jeu de l'exploration et vérifie qu'aucune erreur de page n'est survenue.
const explorerLyra = async (lang, fn) => expect(await avecLyra(jeuExploration(lang), fn)).toEqual([])
const texte = (page, selecteur) => page.locator(selecteur).first().innerText()

// --- Sans filtre, rien ne bouge

// La part de pixels différents entre deux captures, sous le bandeau de l'en-tête (les 112 premiers pixels).
function ecartSousEnTete(a, b) {
  const x = PNG.sync.read(a), y = PNG.sync.read(b)
  if (x.width !== y.width || x.height !== y.height) return 1
  const haut = 112, octets = haut * x.width * 4, hauteur = x.height - haut
  return pixelmatch(x.data.subarray(octets), y.data.subarray(octets), null, x.width, hauteur, { threshold: 0.1 }) / (x.width * hauteur)
}

test('sans filtre, les écrans de l’Univers sont ceux d’avant, au bouton « Explorer » près', async () => {
  const JEU = 'tests/jeux/espace-exemples.json'
  expect(ADMIS.length).toBe(1)
  expect(UNIVERS).toEqual(['univers-galaxie', 'univers-sphere', 'univers-reseau', 'univers-palette-emeraude'])
  expect(IMAGES).toEqual([]) // images de référence réenregistrées à la fusion de la 2.3
  const obtenu = await capturer('interface/dist', JEU, { seulement: UNIVERS })
  for (const id of UNIVERS) {
    const { html, erreurs } = obtenu[id]
    expect(erreurs).toEqual([])
    // Un seul ajout : le bouton, juste avant « Personnaliser ».
    const ajouts = html.match(ADMIS[0])
    expect(ajouts?.length).toBe(1)
    expect(html).toContain(ajouts[0] + '<button type="button" class="glass" data-a="custom">')
    expect(html.replace(ADMIS[0], '')).not.toMatch(/explo|id="temps"/)
    // Le bouton retiré (avec les autres ajouts admis de la 2.0), le HTML est celui de la 1.0.
    expect(sansAjouts(id, html)).toBe(reference20(id).html)
    // Sous l'en-tête, l'image est la même qu'avant : la galaxie, la barre du bas et le panneau n'ont pas bougé.
    // (WebKit compose parfois en différé : l'écran est repris jusqu'à trois fois avant de conclure.)
    let ecart = ecartSousEnTete(obtenu[id].png, reference20(id).png)
    for (let essai = 0; ecart >= 0.005 && essai < 3; essai++)
      ecart = Math.min(ecart, ecartSousEnTete((await capturer('interface/dist', JEU, { seulement: [id] }))[id].png, reference20(id).png))
    expect(ecart, id).toBeLessThan(0.005)
  }
})

// --- Les filtres

test('le bouton « Explorer » ouvre le panneau des filtres ; chaque filtre montre les bonnes notes et le compteur suit', async () => {
  await explorerLyra('', async ({ page, attendre, clic }) => {
    expect(await compteur(page)).toEqual([ATTENDU.notes, ATTENDU.liens])
    expect(await texte(page, '[data-a="explorer"]')).toBe('Explorer')
    expect(await page.locator('[data-a="explorer"]').getAttribute('class')).toBe('glass')
    // Rien d'autre que le bouton tant qu'aucun filtre n'est actif.
    expect(await page.locator('main [data-a^="explo"]').count()).toBe(1)
    expect(await page.locator('#temps').count()).toBe(0)

    await clic('explorer')
    expect(await texte(page, '#panel h2')).toBe('Explorer')
    expect(await page.locator('#panel label.pref').evaluateAll((lignes) => lignes.map((l) => l.firstChild.textContent))).toEqual([
      'Période',
      'Étiquette',
      'Favoris seulement',
      'Notes isolées',
    ])
    expect(await page.locator('#panel [data-explo="periode"] option').allInnerTexts()).toEqual(['Tout', '7 derniers jours', '30 derniers jours', 'Cette année'])
    expect(await page.locator('#panel [data-explo="etiquette"] option').allInnerTexts()).toEqual(['Toutes', ...ATTENDU.etiquettes])
    expect(await texte(page, '#panel [data-a="exploTemps"]')).toBe('Remonter le temps')

    // Période
    await filtrer(page, attendre, 'periode', '7j')
    expect(await compteur(page)).toEqual([ATTENDU['7j'].length, 2])
    // Le panneau reste ouvert, le bouton est allumé, et une croix efface tout d'un clic.
    expect(await page.locator('#panel [data-explo="periode"]').inputValue()).toBe('7j')
    expect(await page.locator('.top [data-a="explorer"]').getAttribute('class')).toBe('glass on')
    expect(await page.locator('.top [data-a="exploRaz"]').getAttribute('title')).toBe('Effacer les filtres')
    await filtrer(page, attendre, 'periode', '30j')
    expect((await compteur(page))[0]).toBe(ATTENDU['30j'])
    await filtrer(page, attendre, 'periode', 'annee')
    expect((await compteur(page))[0]).toBe(ATTENDU.annee)
    await filtrer(page, attendre, 'periode', '')
    expect(await compteur(page)).toEqual([ATTENDU.notes, ATTENDU.liens])
    expect(await page.locator('.top [data-a="explorer"]').getAttribute('class')).toBe('glass')
    expect(await page.locator('.top [data-a="exploRaz"]').count()).toBe(0)

    // Étiquette
    await filtrer(page, attendre, 'etiquette', 'ville')
    expect(await compteur(page)).toEqual([ATTENDU.ville.length, 0])
    await filtrer(page, attendre, 'etiquette', '')

    // Favoris seulement
    await filtrer(page, attendre, 'favoris', true)
    expect(await compteur(page)).toEqual([ATTENDU.favoris.length, 2])
    await filtrer(page, attendre, 'favoris', false)

    // Notes isolées : aucune n'a de lien, par définition.
    await filtrer(page, attendre, 'isolees', true)
    expect(await compteur(page)).toEqual([ATTENDU.isolees.length, 0])
    await filtrer(page, attendre, 'isolees', false)
    expect(await compteur(page)).toEqual([ATTENDU.notes, ATTENDU.liens])
  })
})

test('les filtres se combinent entre eux et avec le sélecteur de collection ; un clic remet tout à zéro', async () => {
  await explorerLyra('', async ({ page, attendre, clic }) => {
    // Favoris portant l'étiquette « voyage » : Carnet de bord et Kyoto, reliées entre elles.
    await filtrer(page, attendre, 'favoris', true)
    await filtrer(page, attendre, 'etiquette', 'voyage')
    expect(await compteur(page)).toEqual([2, 1])
    // … modifiées depuis 7 jours : Carnet de bord seulement.
    await filtrer(page, attendre, 'periode', '7j')
    expect(await compteur(page)).toEqual([1, 0])

    // La croix de l'en-tête efface tout ; le panneau, resté ouvert, revient à zéro lui aussi.
    await clic('exploRaz')
    expect(await compteur(page)).toEqual([ATTENDU.notes, ATTENDU.liens])
    expect(await page.locator('#panel [data-explo="periode"]').inputValue()).toBe('')
    expect(await page.locator('#panel [data-explo="favoris"]').isChecked()).toBe(false)
    expect(await page.locator('main [data-a="exploRaz"]').count()).toBe(0)

    // Avec le sélecteur de collection : les notes isolées de « Voyages » (Liste de bagages).
    await page.locator('#filter').selectOption(COLLECTIONS.voyages)
    await attendre()
    expect(await compteur(page)).toEqual([4, 2])
    await filtrer(page, attendre, 'isolees', true)
    expect(await compteur(page)).toEqual([1, 0])
    expect(await texte(page, 'main .picker .cut')).toBe('Voyages')
    // Le panneau ne propose alors que les étiquettes de cette collection.
    expect(await page.locator('#panel [data-explo="etiquette"] option').allInnerTexts()).toEqual(['Toutes', 'ville', 'voyage'])
    // Changer de collection garde le filtre : les notes isolées de « Jardin » (Compost).
    await page.locator('#filter').selectOption(COLLECTIONS.jardin)
    await attendre()
    expect(await compteur(page)).toEqual([1, 0])
    expect(await page.locator('.top [data-a="explorer"]').getAttribute('class')).toBe('glass on')
  })
})

test('quand les filtres ne laissent aucune note, l’écran le dit et propose de les effacer', async () => {
  await explorerLyra('', async ({ page, attendre }) => {
    await filtrer(page, attendre, 'etiquette', 'jardin')
    await filtrer(page, attendre, 'favoris', true)
    expect(await compteur(page)).toEqual([0, 0])
    expect(await texte(page, '.noStars h2')).toBe('Aucune note ne correspond')
    expect(await texte(page, '.noStars p')).toBe('Change les filtres ou efface-les pour revoir tout ton univers.')
    await page.locator('.noStars [data-a="exploRaz"]').click()
    await attendre()
    expect(await compteur(page)).toEqual([ATTENDU.notes, ATTENDU.liens])
    expect(await page.locator('.noStars').count()).toBe(0)
  })
})

test('« Explorer » et « Personnaliser » se partagent le panneau : un clic passe de l’un à l’autre', async () => {
  await explorerLyra('', async ({ page, clic }) => {
    await clic('explorer')
    await clic('custom')
    expect(await texte(page, '#panel h2')).toBe('Personnaliser')
    expect(await page.locator('#panel [data-explo]').count()).toBe(0)
    await clic('explorer')
    expect(await texte(page, '#panel h2')).toBe('Explorer')
    expect(await page.locator('#panel [data-pref]').count()).toBe(0)
    // Un second clic referme le panneau, comme « Personnaliser » ; Échap aussi.
    await clic('explorer')
    expect(await page.locator('#panel .popover').count()).toBe(0)
    await clic('explorer')
    await page.keyboard.press('Escape')
    expect(await page.locator('#panel .popover').count()).toBe(0)
  })
})

test('les filtres ne sont pas un réglage : rien n’est enregistré, et ils survivent à un aller-retour dans une note', async () => {
  await explorerLyra('', async ({ page, attendre, clic }) => {
    const avant = await page.evaluate(() => localStorage.lyra)
    await filtrer(page, attendre, 'favoris', true)
    await filtrer(page, attendre, 'periode', '30j')
    await attendre(1000)
    expect(await page.evaluate(() => localStorage.lyra)).toBe(avant)
    // Ouvrir une note depuis la barre latérale puis revenir à l'Univers : le filtre est toujours là.
    await clic('open:' + idDe('Kyoto'))
    await clic('space')
    expect(await compteur(page)).toEqual([2, 1])
    expect(await page.locator('.top [data-a="explorer"]').getAttribute('class')).toBe('glass on')
  })
})

// --- Les liens d'une note

test('« Voir ses liens » ne garde que la note et ses voisines ; la pastille de l’en-tête la nomme et en sort d’un clic', async () => {
  await explorerLyra('', async ({ page, attendre, clic }) => {
    // Une note isolée : son aperçu ne propose rien de plus qu'avant.
    await cliquerEtoile(page, attendre, 'Compost')
    expect(await page.locator('#panel .popover button').count()).toBe(2)
    expect(await page.locator('#panel [data-a^="exploCentre"]').count()).toBe(0)

    await cliquerEtoile(page, attendre, 'Kyoto')
    expect(await texte(page, '#panel [data-a^="exploCentre"]')).toBe('Voir ses liens')
    // Le bouton tient sur la ligne de « Ouvrir la note ».
    const [ouvrir, voir] = await Promise.all(['#panel .primary', '#panel [data-a^="exploCentre"]'].map((s) => page.locator(s).boundingBox()))
    expect(voir.y).toBe(ouvrir.y)
    expect(voir.x).toBeGreaterThan(ouvrir.x + ouvrir.width)
    await page.locator('#panel [data-a^="exploCentre"]').click()
    await attendre()

    // Kyoto, Carnet de bord, Le Livre du thé, Jardins secs : trois liens, tous vers Kyoto.
    expect(await compteur(page)).toEqual([ATTENDU.voisinesDeKyoto.length, 3])
    const pastille = page.locator('.top [data-a="exploCentre"]')
    expect(await pastille.innerText()).toBe('Kyoto')
    expect(await pastille.getAttribute('title')).toBe('Revenir à tout l’univers')
    // « Explorer » ne s'allume pas : la pastille suffit, et aucun filtre du panneau n'est actif.
    expect(await page.locator('.top [data-a="explorer"]').getAttribute('class')).toBe('glass')

    // D'une voisine, on saute à ses propres liens : Jardins secs n'est reliée qu'à Kyoto.
    await cliquerEtoile(page, attendre, 'Jardins secs')
    await page.locator('#panel [data-a^="exploCentre"]').click()
    await attendre()
    expect(await compteur(page)).toEqual([2, 1])
    expect(await pastille.innerText()).toBe('Jardins secs')
    // Sur la note centrée, l'aperçu ne repropose pas ses liens.
    await cliquerEtoile(page, attendre, 'Jardins secs')
    expect(await page.locator('#panel [data-a^="exploCentre"]').count()).toBe(0)

    // Le voisinage se combine au sélecteur de collection : dans « Voyages », il ne reste que Kyoto.
    await page.locator('#filter').selectOption(COLLECTIONS.voyages)
    await attendre()
    expect(await compteur(page)).toEqual([1, 0])
    await page.locator('#filter').selectOption('')
    await attendre()

    await clic('exploCentre')
    expect(await compteur(page)).toEqual([ATTENDU.notes, ATTENDU.liens])
    expect(await page.locator('.top [data-a="exploCentre"]').count()).toBe(0)
  })
})

// --- Le temps

test('« Remonter le temps » : un curseur au-dessus de la barre du bas montre l’univers à une date', async () => {
  await explorerLyra('', async ({ page, attendre, clic }) => {
    await clic('explorer')
    await clic('exploTemps')
    // Le panneau se referme, la barre du temps apparaît sur aujourd'hui : rien d'autre ne change.
    expect(await page.locator('#panel .popover').count()).toBe(0)
    expect(await compteur(page)).toEqual([ATTENDU.notes, ATTENDU.liens])
    const curseur = page.locator('#temps input[type="range"]')
    expect(await curseur.inputValue()).toBe('1000')
    expect(await texte(page, '#temps b')).toBe('13 déc. 2026')
    expect(await texte(page, '#temps small')).toBe('13 notes')
    // Au-dessus de la barre du bas, sans la recouvrir, et sans sortir de l'écran.
    const [temps, bas, zone] = await Promise.all(['#temps', '#dock', 'main'].map((s) => page.locator(s).boundingBox()))
    expect(temps.y + temps.height).toBeLessThanOrEqual(bas.y)
    expect(bas.y - (temps.y + temps.height)).toBeLessThan(24)
    expect(temps.x).toBeGreaterThanOrEqual(zone.x)
    expect(temps.x + temps.width).toBeLessThanOrEqual(zone.x + zone.width)

    // À mi-parcours (il y a 350 jours) : les six notes créées avant, et leurs quatre liens.
    await curseur.fill('500')
    await attendre()
    expect(await texte(page, '#temps b')).toBe('28 déc. 2025')
    expect(await texte(page, '#temps small')).toBe(ATTENDU.miParcours.length + ' notes')
    expect(await compteur(page)).toEqual([ATTENDU.miParcours.length, 4])
    expect(await curseur.inputValue()).toBe('500')
    // Tout au début : la première note, seule.
    await curseur.fill('0')
    await attendre()
    expect(await texte(page, '#temps b')).toBe('12 janv. 2025')
    expect(await texte(page, '#temps small')).toBe('1 note')
    expect(await compteur(page)).toEqual([1, 0])
    // Une note sans date de création (d'avant la 2.3) apparaît à sa dernière modification : il y a trois jours.
    await curseur.fill('995')
    await attendre()
    expect(await compteur(page)).toEqual([ATTENDU.notes - 1, ATTENDU.liens - 2])
    await curseur.fill('997')
    await attendre()
    expect(await compteur(page)).toEqual([ATTENDU.notes, ATTENDU.liens])

    // Le temps se combine aux filtres : parmi les favoris, à mi-parcours, Carnet de bord, Kyoto et Le Livre du thé.
    await curseur.fill('500')
    await attendre()
    await filtrer(page, attendre, 'favoris', true)
    expect(await compteur(page)).toEqual([3, 2])
    expect(await texte(page, '#temps small')).toBe('3 notes')
    await filtrer(page, attendre, 'favoris', false)
    await clic('dismiss')

    // La fermeture revient à l'état normal.
    await clic('exploTempsFermer')
    expect(await page.locator('#temps').count()).toBe(0)
    expect(await compteur(page)).toEqual([ATTENDU.notes, ATTENDU.liens])
    expect(await page.locator('main [data-a^="explo"]').count()).toBe(1)
  })
})

test('la lecture rejoue la création de l’univers en une quinzaine de secondes ; pause, reprise, fermeture', async () => {
  await explorerLyra('', async ({ page, attendre, clic }) => {
    await clic('explorer')
    await clic('exploTemps')
    const lecture = page.locator('#temps [data-a="exploLecture"]')
    expect(await lecture.getAttribute('title')).toBe('Lecture')
    // Lancée depuis aujourd'hui, la lecture repart de la première note.
    await lecture.click()
    await page.waitForTimeout(60)
    expect(await lecture.getAttribute('title')).toBe('Pause')
    expect(await compteur(page)).toEqual([1, 0])
    // Sept secondes et demie plus tard : la moitié des deux ans est passée.
    await page.clock.runFor(7500)
    expect(await compteur(page)).toEqual([ATTENDU.miParcours.length, 4])
    expect(await texte(page, '#temps small')).toBe('6 notes')
    const position = Number(await page.locator('#temps input').inputValue())
    expect(position).toBeGreaterThan(480)
    expect(position).toBeLessThan(520)

    // Pause : le temps s'arrête là.
    await lecture.click()
    await page.waitForTimeout(60)
    expect(await lecture.getAttribute('title')).toBe('Lecture')
    await page.clock.runFor(5000)
    expect(await compteur(page)).toEqual([ATTENDU.miParcours.length, 4])
    expect(Number(await page.locator('#temps input').inputValue())).toBe(position)

    // Reprise : la seconde moitié prend sept secondes et demie, puis la lecture s'arrête sur aujourd'hui.
    await lecture.click()
    await page.waitForTimeout(60)
    await page.clock.runFor(5000)
    expect((await compteur(page))[0]).toBeGreaterThan(ATTENDU.miParcours.length)
    expect((await compteur(page))[0]).toBeLessThan(ATTENDU.notes)
    expect(await lecture.getAttribute('title')).toBe('Pause')
    await page.clock.runFor(3000)
    expect(await compteur(page)).toEqual([ATTENDU.notes, ATTENDU.liens])
    expect(await lecture.getAttribute('title')).toBe('Lecture')
    expect(await page.locator('#temps input').inputValue()).toBe('1000')
    expect(await texte(page, '#temps b')).toBe('13 déc. 2026')

    // Fermer pendant la lecture : retour à l'état normal, et plus rien ne bouge ensuite.
    await lecture.click()
    await page.waitForTimeout(60)
    await page.clock.runFor(2000)
    await clic('exploTempsFermer')
    expect(await page.locator('#temps').count()).toBe(0)
    expect(await compteur(page)).toEqual([ATTENDU.notes, ATTENDU.liens])
    await page.clock.runFor(5000)
    expect(await compteur(page)).toEqual([ATTENDU.notes, ATTENDU.liens])
    expect(await page.locator('#temps').count()).toBe(0)
  })
})

test('quitter l’Univers pendant la lecture ne casse rien : au retour, le temps est en pause', async () => {
  await explorerLyra('', async ({ page, attendre, clic }) => {
    await clic('explorer')
    await clic('exploTemps')
    await clic('exploLecture')
    await page.clock.runFor(3000)
    await clic('notes')
    await page.clock.runFor(3000)
    expect(await texte(page, 'main h1')).toBe('Toutes les notes')
    await clic('space')
    expect(await page.locator('#temps [data-a="exploLecture"]').getAttribute('title')).toBe('Lecture')
    const montrees = (await compteur(page))[0]
    await page.clock.runFor(3000)
    expect((await compteur(page))[0]).toBe(montrees)
  })
})

// --- En anglais

test('en anglais, toute l’exploration parle anglais', async () => {
  await explorerLyra('en', async ({ page, attendre, clic }) => {
    expect(await texte(page, '[data-a="explorer"]')).toBe('Explore')
    await clic('explorer')
    expect(await texte(page, '#panel h2')).toBe('Explore')
    expect(await page.locator('#panel label.pref').evaluateAll((lignes) => lignes.map((l) => l.firstChild.textContent))).toEqual([
      'Period',
      'Tag',
      'Favorites only',
      'Unlinked notes',
    ])
    expect(await page.locator('#panel [data-explo="periode"] option').allInnerTexts()).toEqual(['Any time', 'Last 7 days', 'Last 30 days', 'This year'])
    // Les étiquettes sont ce que l'utilisateur a écrit : elles ne se traduisent pas.
    expect(await page.locator('#panel [data-explo="etiquette"] option').allInnerTexts()).toEqual(['All', ...ATTENDU.etiquettes])
    expect(await texte(page, '#panel [data-a="exploTemps"]')).toBe('Go back in time')
    expect(await page.locator('#panel [data-a="dismiss"]').getAttribute('title')).toBe('Close')

    await filtrer(page, attendre, 'isolees', true)
    expect(await texte(page, 'main .top small')).toBe('4 notes   ·   0 links')
    expect(await page.locator('.top [data-a="exploRaz"]').getAttribute('title')).toBe('Clear filters')
    expect(await texte(page, '#panel .actions [data-a="exploRaz"]')).toBe('Clear filters')
    // Aucun texte français de l'exploration ne reste dans le panneau.
    expect(await texte(page, '#panel')).not.toMatch(/Explorer|Période|Étiquette|Favoris|isolées|Remonter|Effacer|Tout|jours|année/)

    await filtrer(page, attendre, 'etiquette', 'ville')
    expect(await texte(page, '.noStars h2')).toBe('No matching notes')
    expect(await texte(page, '.noStars p')).toBe('Change the filters or clear them to see your whole universe again.')
    expect(await texte(page, '.noStars [data-a="exploRaz"]')).toBe('Clear filters')
    await clic('exploRaz')
    await clic('dismiss')

    await cliquerEtoile(page, attendre, 'Kyoto')
    expect(await texte(page, '#panel [data-a^="exploCentre"]')).toBe('Show links')
    await page.locator('#panel [data-a^="exploCentre"]').click()
    await attendre()
    expect(await texte(page, 'main .top small')).toBe('4 notes   ·   3 links')
    // Le titre de la note reste tel que l'utilisateur l'a écrit.
    expect(await texte(page, '.top [data-a="exploCentre"]')).toBe('Kyoto')
    expect(await page.locator('.top [data-a="exploCentre"]').getAttribute('title')).toBe('Back to the whole universe')
    await clic('exploCentre')

    await clic('explorer')
    await clic('exploTemps')
    expect(await texte(page, '#temps b')).toBe('Dec 13, 2026')
    expect(await texte(page, '#temps small')).toBe('13 notes')
    expect(await page.locator('#temps input').getAttribute('aria-label')).toBe('Go back in time')
    expect(await page.locator('#temps [data-a="exploLecture"]').getAttribute('title')).toBe('Play')
    expect(await page.locator('#temps [data-a="exploTempsFermer"]').getAttribute('title')).toBe('Close')
    await page.locator('#temps input').fill('0')
    await attendre()
    expect(await texte(page, '#temps b')).toBe('Jan 12, 2025')
    expect(await texte(page, '#temps small')).toBe('1 note')
    await clic('exploLecture')
    expect(await page.locator('#temps [data-a="exploLecture"]').getAttribute('title')).toBe('Pause')
  })
})

test('le même écran en français : les libellés de l’exploration sont en français', async () => {
  await explorerLyra('fr', async ({ page, attendre, clic }) => {
    expect(await texte(page, '[data-a="explorer"]')).toBe('Explorer')
    await filtrer(page, attendre, 'isolees', true)
    expect(await texte(page, 'main .top small')).toBe('4 notes   ·   0 lien')
    expect(await texte(page, '#panel .actions [data-a="exploRaz"]')).toBe('Effacer les filtres')
    await clic('exploTemps')
    expect(await texte(page, '#temps b')).toBe('13 déc. 2026')
    expect(await texte(page, '#temps small')).toBe('4 notes')
  })
})

// --- La date de création

test('à l’enregistrement, chaque note reçoit sa date de création ; une note créée maintenant est datée de maintenant', async () => {
  await explorerLyra('', async ({ page, attendre, clic }) => {
    const depart = jeuExploration()
    await clic('new')
    await page.locator('#title').fill('Note du jour')
    await attendre(1000)
    const ecrit = JSON.parse(await page.evaluate(() => localStorage.lyra))
    expect(ecrit.notes.length).toBe(depart.notes.length + 1)
    const nouvelle = ecrit.notes.find((n) => n.title === 'Note du jour')
    expect(nouvelle.created).toBeGreaterThanOrEqual(MAINTENANT)
    expect(nouvelle.created).toBeLessThan(MAINTENANT + 60000)
    expect(nouvelle.edited).toBeGreaterThanOrEqual(nouvelle.created)
    for (const avant of depart.notes) {
      const apres = ecrit.notes.find((n) => n.id === avant.id)
      // Une note chiffrée n'est pas datée : sa date de création, si elle en a une, est dans le chiffré.
      if (avant.box) expect('created' in apres).toBe(false)
      // Une note qui avait sa date la garde ; une note d'avant la 2.3 prend sa dernière modification.
      else expect(apres.created).toBe(avant.created ?? avant.edited)
      expect(apres.edited).toBe(avant.edited)
    }
    // La nouvelle note apparaît au bout du temps : absente une heure plus tôt, présente maintenant.
    await clic('back')
    await clic('space')
    expect((await compteur(page))[0]).toBe(ATTENDU.notes + 1)
    await clic('explorer')
    await clic('exploTemps')
    expect(await texte(page, '#temps small')).toBe('14 notes')
    await page.locator('#temps input').fill('999')
    await attendre()
    expect(await texte(page, '#temps small')).toBe('13 notes')
  })
})

test('modifier une note ne change pas sa date de création', async () => {
  await explorerLyra('', async ({ page, attendre, clic }) => {
    const kyoto = jeuExploration().notes.find((n) => n.title === 'Kyoto')
    await clic('open:' + kyoto.id)
    await page.locator('.ProseMirror').click()
    await page.keyboard.press('Meta+ArrowDown')
    await page.keyboard.type(' Une phrase de plus.')
    await attendre(1000)
    const apres = JSON.parse(await page.evaluate(() => localStorage.lyra)).notes.find((n) => n.id === kyoto.id)
    expect(apres.body).toContain('Une phrase de plus.')
    expect(apres.edited).toBeGreaterThanOrEqual(MAINTENANT)
    expect(apres.created).toBe(MAINTENANT - 500 * JOUR)
  })
})
