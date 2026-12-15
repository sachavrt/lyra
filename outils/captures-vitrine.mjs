// node outils/captures-vitrine.mjs [--seulement a,b] [--sortie <dossier>] [--echelle 2] [--png]
// Les captures d'écran du dépôt (README, site) : charge interface/dist dans WebKit avec l'espace de démonstration
// tests/jeux/vitrine.json (outils/vitrine.mjs) et écrit des JPEG dans docs/screenshots/.
//
// Fenêtre de 1440 × 900 points, capturée à l'échelle 2 (2880 × 1800 pixels). Contrairement au banc de parité,
// la police Inter est servie et le flou des panneaux est gardé : c'est l'app telle qu'on la voit.
// Le résultat est reproductible : l'horloge du navigateur est figée un peu après la date de référence de la vitrine
// et n'avance que quand le script le demande (c'est ainsi qu'on laisse tourner la galaxie, image par image),
// le hasard est semé, et chaque image est prise jusqu'à en obtenir deux identiques de suite.
//
// `npm run build` d'abord. Une capture par forme de la galaxie : la liste se lit dans FORMES, une forme ajoutée
// à l'app est donc photographiée sans toucher à ce script.
import { webkit } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { servir, RACINE } from '../tests/parite/capturer.mjs'
import { FORMES } from '../interface/src/univers/reglages.js'
import { REFERENCE, FICHIER_VITRINE } from './vitrine.mjs'

export const SORTIE = path.join(RACINE, 'docs/screenshots')
const FENETRE = { width: 1440, height: 900 }
// Un quart d'heure après la date de référence : la note de journal du jour est bien « aujourd'hui ».
const HORLOGE = new Date(REFERENCE + 15 * 6e4)

// --- La vitrine, telle qu'on la charge ---
const VITRINE = JSON.parse(fs.readFileSync(FICHIER_VITRINE, 'utf8'))
const note = (titre) => {
  const trouvee = VITRINE.notes.find((n) => n.title === titre)
  if (!trouvee) throw new Error('note absente de la vitrine : ' + titre)
  return trouvee
}
const projet = (nom) => VITRINE.projects.find((p) => p.name === nom)
const espace = (reglages = {}) => JSON.stringify({ ...VITRINE, prefs: { ...VITRINE.prefs, ...reglages } })

// --- Gestes ---
// Écarte la souris : un bouton survolé change d'aspect, une étoile survolée allume ses liens et éteint les autres.
const lacherLaSouris = async (page) => {
  await page.mouse.move(2, 2)
  await page.clock.runFor(100)
}
const clic = async (page, action) => {
  await page.locator(`[data-a="${action}"]`).first().click()
  await page.clock.runFor(300)
  await lacherLaSouris(page)
}
const centre = async (page) => {
  const cadre = await page.locator('main canvas').boundingBox()
  return [cadre.x + cadre.width / 2, cadre.y + cadre.height / 2]
}
// Fait pivoter la galaxie en la tirant à la souris : dx vers la droite, dy vers le bas (0,004 radian par point).
const tourner = async (page, dx, dy) => {
  const [x, y] = await centre(page)
  await page.mouse.move(x, y + 250)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + 250 + dy, { steps: 6 })
  await page.mouse.up()
  await lacherLaSouris(page)
}
// Zoom : `crans` positifs pour approcher (un cran de molette = quelques pour cent).
const zoomer = async (page, crans) => {
  const [x, y] = await centre(page)
  await page.mouse.move(x, y)
  for (let i = 0; i < Math.abs(crans); i++) await page.mouse.wheel(0, crans > 0 ? -16 : 16)
  await lacherLaSouris(page)
}
// Laisse tourner la galaxie d'elle-même pendant `ms` millisecondes d'horloge, puis l'arrête.
const laisserTourner = async (page, ms) => {
  await clic(page, 'play')
  await page.clock.runFor(ms)
  await clic(page, 'play')
}
// Où est l'étoile d'une note à l'écran ? L'app ne le dit pas : on sonde la carte point par point (un relâché de
// souris ouvre l'aperçu de l'étoile la plus proche) et on garde le milieu des points qui répondent par ce titre.
async function etoile(page, titre) {
  const point = await page.evaluate((titre) => {
    const carte = document.querySelector('main canvas')
    const cadre = carte.getBoundingClientRect()
    const trouves = []
    for (let y = cadre.top + 90; y < cadre.bottom - 90; y += 5)
      for (let x = cadre.left + 20; x < cadre.right - 20; x += 5) {
        carte.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: y, bubbles: true }))
        if (document.querySelector('#panel h2')?.textContent === titre) trouves.push([x, y])
      }
    document.querySelector('#panel').innerHTML = ''
    if (!trouves.length) return null
    return [0, 1].map((i) => trouves.reduce((s, p) => s + p[i], 0) / trouves.length)
  }, titre)
  if (!point) throw new Error('étoile introuvable à l’écran : ' + titre)
  return point
}
// Survole puis choisit l'étoile d'une note : ses liens s'allument, son aperçu s'ouvre.
const choisirEtoile = async (page, titre) => {
  const [x, y] = await etoile(page, titre)
  await page.mouse.move(x, y, { steps: 3 })
  await page.mouse.down()
  await page.mouse.up()
  await page.clock.runFor(300)
}
const ouvrirNote = async (page, titre) => {
  await page.locator(`#items [data-a="open:${note(titre).id}"]`).first().click()
  await page.clock.runFor(900)
  await lacherLaSouris(page)
}

// --- Cadrage de la galaxie, forme par forme ---
// La galaxie s'ouvre de face. Les formes en volume gagnent à être vues un peu de biais : on laisse la rotation
// automatique tourner quelques secondes, puis on incline la carte. Une forme inconnue de cette table (ajoutée à
// l'app plus tard) est prise telle qu'elle s'ouvre, après quelques secondes de rotation.
const CADRAGES = {
  galaxy: async () => {},
  sphere: async (page) => {
    await laisserTourner(page, 6000)
    await tourner(page, 0, -40)
    await zoomer(page, 2)
  },
  network: async (page) => {
    await laisserTourner(page, 4000)
    await tourner(page, 0, -30)
  },
}
const cadrageParDefaut = async (page) => {
  await laisserTourner(page, 5000)
}
// La galaxie vue de trois quarts : cinq secondes de rotation, puis la carte basculée vers l'avant.
const deTroisQuarts = async (page) => {
  await laisserTourner(page, 5000)
  await tourner(page, 0, -40)
}

// --- Les captures ---
// { nom, reglages (posés dans l'espace avant l'ouverture), locale, etapes(page) }
export const listeDesCaptures = (formes = FORMES) => [
  ...formes.map(([, , identifiant], forme) => ({
    nom: 'universe-' + identifiant,
    reglages: { shape: forme },
    etapes: CADRAGES[identifiant] || cadrageParDefaut,
  })),
  {
    nom: 'universe-note',
    etapes: async (page) => {
      await choisirEtoile(page, 'The map is not the territory')
    },
  },
  {
    nom: 'universe-immersive',
    etapes: async (page) => {
      await clic(page, 'focus')
      await deTroisQuarts(page)
      await zoomer(page, 3)
    },
  },
  { nom: 'notes', etapes: (page) => clic(page, 'notes') },
  {
    nom: 'note',
    etapes: async (page) => {
      await clic(page, 'notes')
      await ouvrirNote(page, 'Sourdough, day 12')
    },
  },
  {
    nom: 'search',
    etapes: async (page) => {
      await clic(page, 'notes')
      await clic(page, 'search')
      await page.locator('#query').fill('tide')
      await page.clock.runFor(300)
    },
  },
  { nom: 'ai-dashboard', etapes: (page) => clic(page, 'espace:ia') },
  {
    nom: 'ai-project',
    etapes: async (page) => {
      await clic(page, 'espace:ia')
      await clic(page, 'iaProjet:' + projet('Tidewatch').id)
    },
  },
  {
    nom: 'ai-note',
    etapes: async (page) => {
      await clic(page, 'espace:ia')
      await clic(page, 'iaProjet:' + projet('Tidewatch').id)
      await ouvrirNote(page, 'Decision: compute tides on the device')
    },
  },
  {
    nom: 'settings',
    etapes: async (page) => {
      await clic(page, 'prefs')
      await clic(page, 'tab:Apparence')
    },
  },
  { nom: 'universe-galaxy-fr', reglages: { shape: 0, lang: 'fr', name: 'Mon univers' }, locale: 'fr-FR', etapes: CADRAGES.galaxy },
  // Le haut du README : l'app entière, la galaxie de trois quarts, le cœur dégagé.
  { nom: 'hero', echelle: 2, etapes: deTroisQuarts },
]
export const CAPTURES = listeDesCaptures()

// Injecté avant tout script de la page : l'espace de départ et un hasard reproductible.
function preparer(texteEspace) {
  if (localStorage.lyra === undefined) localStorage.lyra = texteEspace
  let graine = 20261215
  const suivant = () => {
    graine = (graine * 1664525 + 1013904223) >>> 0
    return graine
  }
  Math.random = () => suivant() / 4294967296
  crypto.getRandomValues = (t) => {
    for (let i = 0; i < t.length; i++) t[i] = suivant() & 255
    return t
  }
}

async function ouvrir(navigateur, url, capture, echelle) {
  const page = await navigateur.newPage({
    viewport: FENETRE,
    deviceScaleFactor: echelle,
    locale: capture.locale || 'en-US',
    timezoneId: 'UTC',
    colorScheme: 'dark',
  })
  const erreurs = []
  page.on('pageerror', (e) => erreurs.push(e.message))
  await page.clock.install({ time: HORLOGE })
  await page.clock.pauseAt(HORLOGE)
  await page.addInitScript(preparer, espace(capture.reglages))
  await page.goto(url)
  // La galaxie écrit ses étiquettes en Inter : on attend la police, puis on la fait redessiner (un changement de
  // taille de la fenêtre), pour ne jamais photographier la police de secours.
  await page.evaluate(() => Promise.all(['450 12px Inter', '600 14px Inter'].map((p) => document.fonts.load(p))).then(() => document.fonts.ready))
  await page.setViewportSize({ width: FENETRE.width + 2, height: FENETRE.height })
  await page.waitForTimeout(120)
  await page.setViewportSize(FENETRE)
  await page.waitForTimeout(120)
  await page.clock.runFor(1200)
  return { page, erreurs }
}

// Le flou des panneaux se compose en différé : on attend deux images de suite identiques.
async function photographier(page) {
  await page.clock.runFor(600)
  await page.waitForTimeout(250)
  let image = await page.screenshot()
  for (let i = 0; i < 15; i++) {
    await page.waitForTimeout(150)
    const suivante = await page.screenshot()
    if (suivante.equals(image)) return image
    image = suivante
  }
  return image
}

// `echelle` : densité des images (1 = 1440 × 900). Une capture peut fixer la sienne (`hero` est en 2).
export async function capturerVitrine({ seulement, echelle, dossier = 'interface/dist' } = {}) {
  const inconnues = (seulement || []).filter((nom) => !CAPTURES.some((c) => c.nom === nom))
  if (inconnues.length) throw new Error('captures inconnues : ' + inconnues.join(', ') + ' (connues : ' + CAPTURES.map((c) => c.nom).join(', ') + ')')
  const { url, fermer } = await servir(dossier)
  const navigateur = await webkit.launch()
  const images = {}
  try {
    for (const capture of CAPTURES) {
      if (seulement?.length && !seulement.includes(capture.nom)) continue
      const { page, erreurs } = await ouvrir(navigateur, url, capture, echelle || capture.echelle || 1)
      await capture.etapes(page)
      images[capture.nom] = await photographier(page)
      await page.close()
      if (erreurs.length) throw new Error(capture.nom + ' : erreurs de page ' + erreurs.join(' | '))
    }
  } finally {
    await navigateur.close()
    fermer()
  }
  return images
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const options = process.argv.slice(2)
  const valeur = (nom) => (options.includes(nom) ? options[options.indexOf(nom) + 1] : undefined)
  const sortie = valeur('--sortie') ? path.resolve(valeur('--sortie')) : SORTIE
  const images = await capturerVitrine({ seulement: valeur('--seulement')?.split(',').filter(Boolean), echelle: Number(valeur('--echelle') || 0) || undefined })
  fs.mkdirSync(sortie, { recursive: true })
  // Le dépôt garde des JPEG (un README qui se charge vite) : la conversion passe par `sips`, fourni avec macOS.
  // `--png` garde les images sans perte.
  const temporaire = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-captures-'))
  for (const [nom, png] of Object.entries(images)) {
    if (options.includes('--png')) {
      fs.writeFileSync(path.join(sortie, nom + '.png'), png)
      console.log(nom + '.png  ' + Math.round(png.length / 1024) + ' Ko')
      continue
    }
    const source = path.join(temporaire, nom + '.png')
    const cible = path.join(sortie, nom + '.jpg')
    fs.writeFileSync(source, png)
    execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '88', source, '--out', cible], { stdio: 'ignore' })
    console.log(nom + '.jpg  ' + Math.round(fs.statSync(cible).size / 1024) + ' Ko')
  }
  fs.rmSync(temporaire, { recursive: true, force: true })
  console.log(Object.keys(images).length + ' capture(s) dans ' + path.relative(RACINE, sortie))
}
