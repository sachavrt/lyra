// Les images sont allégées à leur entrée dans une note (interface/src/images.js), rejoué dans WebKit avec des
// images fabriquées sur place. Les règles de choix sont testées sans navigateur : tests/unitaires/images.test.js.
import { test, expect, beforeAll, afterAll } from 'vitest'
import { webkit } from 'playwright'
import { servir, ouvrir } from './capturer.mjs'
import { espaceIA } from '../jeux/espace-ia.mjs'
import { deposerExport, validerImport } from './depot-notion.mjs'

const ID = (n) => n.toString(16).padStart(24, '0')
const NOTE = ID(0x900)

let navigateur
let service
beforeAll(async () => {
  service = await servir('interface/dist')
  navigateur = await webkit.launch()
})
afterAll(async () => {
  await navigateur.close()
  service.fermer()
})

function jeu(modifier = () => {}) {
  const espace = espaceIA()
  espace.notes.push({ id: NOTE, title: 'Carnet de voyage', tags: [], body: '<p>Texte.</p>', folder: '', edited: 5000 })
  modifier(espace)
  return espace
}

async function avecLyra(espace, fn) {
  const { page, erreurs } = await ouvrir(navigateur, service.url, JSON.stringify(espace))
  const attendre = async (ms = 500) => {
    await page.waitForTimeout(60)
    await page.clock.runFor(ms)
  }
  const clic = async (a) => {
    await page.locator(`[data-a="${a}"]`).first().click()
    await attendre()
  }
  const note = (id = NOTE) => page.evaluate((i) => JSON.parse(localStorage.lyra).notes.find((n) => n.id === i), id)
  // Choisit un fichier par le bouton « Image locale » de la note ouverte, et attend que la note soit enregistrée.
  const inserer = async (fichier, { attendue = true } = {}) => {
    const choix = page.waitForEvent('filechooser')
    await page.locator('.toolbar [data-a="cmd:image"]').click()
    await (await choix).setFiles(fichier)
    for (let k = 0; k < 80; k++) {
      await attendre(400)
      if (!attendue || /<img /.test((await note()).body)) break
    }
    return (await note()).body
  }
  try {
    await fn({ page, attendre, clic, note, inserer })
    expect(erreurs).toEqual([])
  } finally {
    await page.close()
  }
}

// Fabrique une image dans la page : { base64, type }.
const fabriquer = (page, genre, largeur, hauteur) =>
  page.evaluate(
    ({ genre, largeur, hauteur }) => {
      const toile = document.createElement('canvas')
      ;((toile.width = largeur), (toile.height = hauteur))
      const c = toile.getContext('2d')
      if (genre === 'photo') {
        // Un dégradé bruité, comme une photo : incompressible sans perte.
        const image = c.createImageData(largeur, hauteur)
        let graine = 20261215
        for (let i = 0; i < image.data.length; i += 4) {
          graine = (Math.imul(graine, 1664525) + 1013904223) >>> 0
          const x = ((i / 4) % largeur) / largeur
          ;((image.data[i] = 40 + 180 * x + (graine & 31)), (image.data[i + 1] = 90 + ((graine >> 8) & 31)), (image.data[i + 2] = 200 - 150 * x + ((graine >> 16) & 31)), (image.data[i + 3] = 255))
        }
        c.putImageData(image, 0, 0)
        return { base64: toile.toDataURL('image/jpeg', 0.92).split(',')[1], type: 'image/jpeg' }
      }
      // Une capture d'écran : lignes de texte et aplats, sur fond blanc ('capture') ou transparent ('ajouree').
      genre === 'capture' && ((c.fillStyle = '#ffffff'), c.fillRect(0, 0, largeur, hauteur))
      ;((c.fillStyle = '#1b1c2a'), (c.font = '26px Helvetica'))
      for (let ligne = 0; ligne * 44 + 60 < hauteur; ligne++) c.fillText('Ligne ' + ligne + ' — le renard brun saute par-dessus le chien paresseux, 0123456789.', 60, 60 + ligne * 44)
      ;((c.fillStyle = '#ab8aff'), c.fillRect(largeur - 420, 40, 360, 120))
      return { base64: toile.toDataURL('image/png').split(',')[1], type: 'image/png' }
    },
    { genre, largeur, hauteur },
  )
const fichier = (image, nom) => ({ name: nom, mimeType: image.type, buffer: Buffer.from(image.base64, 'base64') })
const octets = (image) => Buffer.from(image.base64, 'base64').length
// L'image stockée dans le texte d'une note : son type, son poids, ses dimensions, et l'opacité de son coin.
async function stockee(page, corps) {
  const src = /<img [^>]*src="([^"]+)"/.exec(corps)?.[1]
  if (!src) return null
  const vue = await page.evaluate(async (s) => {
    const image = new Image()
    image.src = s
    await image.decode()
    const toile = document.createElement('canvas')
    ;((toile.width = image.naturalWidth), (toile.height = image.naturalHeight))
    const c = toile.getContext('2d')
    c.drawImage(image, 0, 0)
    return { largeur: image.naturalWidth, hauteur: image.naturalHeight, coin: c.getImageData(5, 5, 1, 1).data[3] }
  }, src)
  return { ...vue, type: /^data:([^;]+)/.exec(src)[1], octets: Buffer.from(src.split(',')[1], 'base64').length, src }
}

test('une photo de plus de 1 600 points est réduite et stockée en JPEG, bien plus légère', async () => {
  await avecLyra(jeu(), async ({ page, clic, inserer }) => {
    await clic('notes')
    await clic('open:' + NOTE)
    const photo = await fabriquer(page, 'photo', 2800, 2100)
    expect(octets(photo)).toBeGreaterThan(1e6)
    expect(octets(photo)).toBeLessThan(3e6)
    const image = await stockee(page, await inserer(fichier(photo, 'photo.jpg')))
    expect(image).toMatchObject({ type: 'image/jpeg', largeur: 1600, hauteur: 1200 })
    expect(image.octets).toBeLessThan(octets(photo) / 2)
  })
})

test('une petite image est stockée telle quelle, à l’octet près', async () => {
  await avecLyra(jeu(), async ({ page, clic, inserer }) => {
    await clic('notes')
    await clic('open:' + NOTE)
    const petite = await fabriquer(page, 'capture', 640, 400)
    const image = await stockee(page, await inserer(fichier(petite, 'petite.png')))
    expect(image.src).toBe('data:image/png;base64,' + petite.base64)
  })
})

test('une image transparente reste un PNG transparent, réduit', async () => {
  await avecLyra(jeu(), async ({ page, clic, inserer }) => {
    await clic('notes')
    await clic('open:' + NOTE)
    const dessin = await fabriquer(page, 'ajouree', 3200, 2000)
    const image = await stockee(page, await inserer(fichier(dessin, 'dessin.png')))
    expect(image).toMatchObject({ type: 'image/png', largeur: 1600, hauteur: 1000, coin: 0 })
    expect(image.octets).toBeLessThan(octets(dessin) * 0.9)
  })
})

test('une capture d’écran de texte est réduite mais reste en PNG, sans perte : son texte reste net', async () => {
  await avecLyra(jeu(), async ({ page, clic, inserer }) => {
    await clic('notes')
    await clic('open:' + NOTE)
    const capture = await fabriquer(page, 'capture', 2880, 1800)
    const image = await stockee(page, await inserer(fichier(capture, 'capture.png')))
    expect(image).toMatchObject({ type: 'image/png', largeur: 1600, hauteur: 1000, coin: 255 })
    expect(image.octets).toBeLessThan(octets(capture) * 0.9)
  })
})

test('un GIF animé n’est pas touché ; une image de plus de 3 Mo est toujours refusée', async () => {
  await avecLyra(jeu(), async ({ page, clic, inserer, attendre }) => {
    await clic('notes')
    await clic('open:' + NOTE)
    const cadre = [0x21, 0xf9, 0x04, 0x00, 0x0a, 0x00, 0x00, 0x00, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0x02, 0x02, 0x44, 0x01, 0x00]
    const gif = Buffer.from([...Buffer.from('GIF89a'), 1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255, ...cadre, ...cadre, 0x3b])
    const corps = await inserer({ name: 'anime.gif', mimeType: 'image/gif', buffer: gif })
    expect(/<img [^>]*src="([^"]+)"/.exec(corps)[1]).toBe('data:image/gif;base64,' + gif.toString('base64'))
    const avant = (corps.match(/<img /g) || []).length
    const apres = await inserer({ name: 'enorme.png', mimeType: 'image/png', buffer: Buffer.alloc(3_100_000, 7) }, { attendue: false })
    await attendre()
    expect((apres.match(/<img /g) || []).length).toBe(avant)
    expect(await page.locator('#toast').innerText()).toContain('3 Mo')
  })
})

test('import Notion : les images de l’export sont allégées elles aussi, avec le bon type', async () => {
  await avecLyra(jeu(), async ({ page, clic }) => {
    await clic('notes')
    const photo = await fabriquer(page, 'photo', 2800, 2100)
    const dossier = 'Voyage 0123456789abcdef0123456789abcdef'
    await deposerExport(page, [
      { chemin: dossier + '.md', texte: '# Voyage\n\nUne photo du port.\n\n![le port](' + encodeURI(dossier) + '/port.jpg)\n', taille: 80 },
      { chemin: dossier + '/port.jpg', base64: photo.base64, taille: octets(photo) },
    ])
    await validerImport(page)
    await page.clock.runFor(800)
    const importee = await page.evaluate(() => JSON.parse(localStorage.lyra).notes.find((n) => n.title === 'Voyage'))
    const image = await stockee(page, importee.body)
    expect(image).toMatchObject({ type: 'image/jpeg', largeur: 1600, hauteur: 1200 })
    expect(image.octets).toBeLessThan(octets(photo) / 2)
    expect(importee.body).toContain('alt="le port"')
  })
})

test('Réglages → Données dit le poids de l’espace et la part des images, en français et en anglais', async () => {
  const lourd = (espace) => espace.notes.push({ id: ID(0x901), title: 'Photos', tags: [], body: '<p>x</p><img src="data:image/jpeg;base64,' + 'A'.repeat(1_400_000) + '">', folder: '', edited: 4000 })
  await avecLyra(jeu(lourd), async ({ page, clic }) => {
    await clic('prefs')
    await clic('tab:Données')
    expect(await page.locator('#overlay .poids').innerText()).toMatch(/^Ton espace pèse 1,4 Mo, dont 1,4 Mo d’images\.$/)
  })
  await avecLyra(jeu((espace) => (lourd(espace), (espace.prefs.lang = 'en'))), async ({ page, clic }) => {
    await clic('prefs')
    await clic('tab:Données')
    expect(await page.locator('#overlay .poids').innerText()).toMatch(/^Your space weighs 1\.4 MB, including 1\.4 MB of images\.$/)
  })
  // Sans image : la phrase le dit simplement.
  await avecLyra(jeu(), async ({ page, clic }) => {
    await clic('prefs')
    await clic('tab:Données')
    expect(await page.locator('#overlay .poids').innerText()).toMatch(/^Ton espace pèse \d+ Ko\.$/)
  })
})

// --- Couleur et identifiant de projet (vérification du 15 décembre) ---

test('un projet à la couleur ou à l’identifiant fabriqués n’injecte rien et ne casse pas l’Univers', async () => {
  const piege = '"><button id="piege" data-a="trash" style="position:fixed;inset:0;z-index:99">x</button><i x="'
  const espace = jeu((e) => {
    e.projects.push({ id: 'p"><b id="piege2">', name: 'Piégé', color: piege, status: 'en cours' }, { id: ID(0xabc), name: 'Sans couleur', status: 'en cours' })
    e.notes.push(
      { id: ID(0x910), title: 'Dans le piégé', tags: [], body: '<p>a</p>', folder: '', edited: 3000, space: 'ia', project: 'p"><b id="piege2">' },
      { id: ID(0x911), title: 'Sans couleur', tags: [], body: '<p>b</p>', folder: '', edited: 2000, space: 'ia', project: ID(0xabc) },
    )
    e.prefs.start = 'space'
  })
  await avecLyra(espace, async ({ page, clic, attendre }) => {
    const pieges = () => page.locator('#piege, #piege2').count()
    // L'Univers se dessine (une couleur absente faisait lever une erreur au canvas), aperçu d'une note compris.
    expect(await page.locator('canvas').count()).toBe(1)
    expect(await pieges()).toBe(0)
    await clic('espace:ia')
    expect(await pieges()).toBe(0)
    await clic('iaNotes')
    expect(await pieges()).toBe(0)
    for (const presentation of [0, 1]) {
      await clic('view')
      expect(await pieges(), 'présentation ' + presentation).toBe(0)
    }
    await clic('open:' + ID(0x910))
    expect(await pieges()).toBe(0)
    await attendre()
  })
})

test('« Lier une note » puis Entrée insère la note qui porte ce titre, pas la première qui contient le mot', async () => {
  const espace = jeu((e) => {
    e.notes.unshift({ id: ID(0x920), title: 'Vacances', tags: [], body: '<p>Penser au budget du voyage.</p>', folder: '', edited: 9000 })
    e.notes.push({ id: ID(0x921), title: 'Budget', tags: [], body: '<p>Les chiffres.</p>', folder: '', edited: 1000 })
  })
  await avecLyra(espace, async ({ page, clic, attendre, note }) => {
    await clic('notes')
    await clic('open:' + NOTE)
    await page.locator('.tiptap').click()
    await page.locator('.toolbar [data-a="cmd:link"]').click()
    await attendre(200)
    await page.locator('#word').fill('Budget')
    await attendre(200)
    expect((await page.locator('.results button').allInnerTexts())[0]).toBe('Budget')
    await page.keyboard.press('Enter')
    await attendre(800)
    expect((await note()).body).toContain('[[Budget]]')
  })
})
