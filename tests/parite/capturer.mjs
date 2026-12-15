// Banc de parité : charge un dossier d'interface dans WebKit, joue des scénarios,
// relève le HTML et une capture de chaque écran. Tout est figé (horloge, hasard)
// pour que deux passages donnent exactement le même résultat.
import { webkit } from 'playwright'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'
import { SCENARIOS } from './scenarios.mjs'
import { ADMIS, IMAGES_A_REENREGISTRER } from './admis.mjs'

export const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const HORLOGE = new Date('2026-12-13T10:00:00+01:00')
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }

export function servir(dossier) {
  const racine = path.resolve(RACINE, dossier)
  const serveur = http.createServer((req, res) => {
    const chemin = decodeURIComponent(req.url.split('?')[0])
    const fichier = path.join(racine, chemin === '/' ? 'index.html' : chemin)
    if (!fichier.startsWith(racine) || !fs.existsSync(fichier)) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'content-type': TYPES[path.extname(fichier)] || 'application/octet-stream' })
    res.end(fs.readFileSync(fichier))
  })
  return new Promise(ok => serveur.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${serveur.address().port}/`, fermer: () => serveur.close() })))
}

// Injecté avant tout script de la page : espace de départ, hasard reproductible.
function preparer(espace) {
  if (espace !== null && localStorage.lyra === undefined) localStorage.lyra = espace
  let graine = 20261213
  const suivant = () => { graine = (graine * 1664525 + 1013904223) >>> 0; return graine }
  Math.random = () => suivant() / 4294967296
  crypto.getRandomValues = t => { for (let i = 0; i < t.length; i++) t[i] = suivant() & 255; return t }
}

// Un jeu d'essai d'avant la 2.3 passerait à « rotation à l'ouverture » dès sa lecture (donnees/version.js) : tous les
// écrans de l'Univers tourneraient, alors que la 1.0 à laquelle on les compare ne tourne pas. Le banc pose donc la
// marque `rotation23` : le jeu garde le réglage qu'il déclare. `brut: true` pour un essai de la bascule elle-même.
function garderLaRotation(espace) {
  try {
    const lu = JSON.parse(espace)
    if (!lu?.prefs || lu.prefs.rotation23 !== undefined) return espace
    lu.prefs.rotation23 = true
    return JSON.stringify(lu)
  } catch {
    return espace
  }
}

export async function ouvrir(navigateur, url, espace, { avant, police = false, brut = false } = {}) {
  if (typeof espace === 'string' && !brut) espace = garderLaRotation(espace)
  const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Europe/Paris' })
  const erreurs = []
  page.on('pageerror', e => erreurs.push(e.message))
  await page.clock.install({ time: HORLOGE })
  await page.clock.pauseAt(HORLOGE)
  // WebKit charge Inter en différé et le canvas part parfois avec la police de secours : dans le banc,
  // la police n'est jamais servie, pour que les deux côtés de la comparaison soient tracés pareil.
  if (!police) await page.route('**/inter.woff2', r => r.abort())
  await page.addInitScript(preparer, espace)
  if (avant) await page.addInitScript(avant)
  await page.goto(url)
  // Les animations CSS suivent l'horloge réelle : on les coupe, des deux côtés de la comparaison.
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}' })
  await page.clock.runFor(1200)
  return { page, erreurs }
}

async function relever(page) {
  await page.clock.runFor(1500)
  const html = await page.evaluate(() => ['aside', 'main', '#overlay'].map(s => `<!-- ${s} -->\n` + document.querySelector(s).innerHTML).join('\n'))
  // Le flou d'arrière-plan se compose en différé : on attend deux captures de suite identiques.
  let png = await page.screenshot()
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(120)
    const suivante = await page.screenshot()
    if (suivante.equals(png)) break
    png = suivante
  }
  return { html, png }
}

// `v1` : on capture l'interface 1.0, les scénarios propres à la 2.0 sont sautés.
// `scenarios` et `police` servent à la comparaison sur les vraies données (outils/comparer-reel.mjs).
export async function capturer(dossier, jeu, { seulement, v1 = false, scenarios = SCENARIOS, police = false } = {}) {
  const espace = jeu ? fs.readFileSync(path.resolve(RACINE, jeu), 'utf8') : null
  const { url, fermer } = await servir(dossier)
  const navigateur = await webkit.launch()
  const resultat = {}
  try {
    for (const s of scenarios) {
      if ((seulement && !seulement.includes(s.id)) || (v1 && s.depuis)) continue
      const { page, erreurs } = await ouvrir(navigateur, url, espace, { police })
      await s.etapes(page)
      resultat[s.id] = { ...(await relever(page)), erreurs }
      await page.close()
    }
  } finally { await navigateur.close(); fermer() }
  return resultat
}

export function ecartPixels(a, b) {
  const x = PNG.sync.read(a), y = PNG.sync.read(b)
  if (x.width !== y.width || x.height !== y.height) return 1
  return pixelmatch(x.data, y.data, null, x.width, x.height, { threshold: 0.1 }) / (x.width * x.height)
}

// Capture de référence : chaque scénario est pris jusqu'à obtenir deux images identiques,
// pour ne jamais enregistrer la variante « police de secours ».
export async function capturerFiable(dossier, jeu, options = {}) {
  const a = await capturer(dossier, jeu, options), b = await capturer(dossier, jeu, options)
  for (const id of Object.keys(a)) {
    let vues = [a[id], b[id]]
    while (!vues.some((v, i) => vues.some((w, j) => j > i && ecartPixels(v.png, w.png) === 0))) {
      if (vues.length >= 6) throw new Error(`capture instable : ${id}`)
      vues.push((await capturer(dossier, jeu, { seulement: [id] }))[id])
    }
    a[id] = vues.find((v, i) => vues.some((w, j) => j !== i && ecartPixels(v.png, w.png) === 0))
  }
  return a
}

// Compare des captures à une référence. En cas d'écart de pixels, le scénario est recapturé jusqu'à
// trois fois (composition différée de WebKit). Le HTML, lui, doit être identique du premier coup.
// `htmlSeul` : on ne compare pas les images (utile tant que les images de référence de la 2.0 ne sont pas réenregistrées).
export async function comparer(dossier, jeu, reference, seuil, { adapter = (id, html) => html, v1 = false, htmlSeul = false } = {}) {
  const obtenu = await capturer(dossier, jeu, { v1 })
  const ecarts = []
  for (const [id, r] of Object.entries(obtenu)) {
    const ref = reference(id)
    if (r.erreurs.length) ecarts.push(`${id} : erreurs de page ${r.erreurs.join(' | ')}`)
    if (adapter(id, r.html) !== ref.html) ecarts.push(`${id} : HTML différent`)
    if (htmlSeul || (!v1 && IMAGES_A_REENREGISTRER.includes(id))) continue
    let ecart = ecartPixels(r.png, ref.png)
    for (let essai = 0; ecart >= seuil && essai < 3; essai++) {
      const encore = (await capturer(dossier, jeu, { seulement: [id] }))[id]
      ecart = Math.min(ecart, ecartPixels(encore.png, ref.png))
    }
    if (ecart >= seuil) ecarts.push(`${id} : ${(ecart * 100).toFixed(3)} % de pixels différents`)
  }
  return ecarts
}

export const lireReference = base => id => ({ html: fs.readFileSync(cheminReference(id, 'html', base), 'utf8'), png: fs.readFileSync(cheminReference(id, 'png', base)) })

// Référence de la 2.0. Le HTML attendu reste celui de la 1.0 tant que le scénario y existe ; l'image vient de
// reference-2.0 pour les écrans que la 2.0 change volontairement (les réglages ont un onglet de plus).
const V1 = 'tests/parite/reference', V2 = 'tests/parite/reference-2.0'
const existe = (id, ext, base) => fs.existsSync(cheminReference(id, ext, base))
export const reference20 = id => ({
  html: fs.readFileSync(cheminReference(id, 'html', existe(id, 'html', V1) ? V1 : V2), 'utf8'),
  png: fs.readFileSync(cheminReference(id, 'png', existe(id, 'png', V2) ? V2 : V1)),
})
// Les seules différences admises avec la 1.0 sont listées dans admis.mjs.
export const sansAjouts = (id, html) => (existe(id, 'html', V1) ? ADMIS.reduce((h, ajout) => h.replaceAll(ajout, ''), html) : html)
export const sansOngletMaj = sansAjouts
export const ONGLET_MAJ = ADMIS[0]

export const cheminReference = (id, ext, base = 'tests/parite/reference') => path.resolve(RACINE, base, `${id}.${ext}`)

// node tests/parite/capturer.mjs <dossier> --enregistrer [--vers <dossier de référence>]
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dossier, ...opts] = process.argv.slice(2)
  if (!dossier || !opts.includes('--enregistrer')) { console.error('usage : capturer.mjs <dossier> --enregistrer [--vers <référence>]'); process.exit(2) }
  const base = opts.includes('--vers') ? opts[opts.indexOf('--vers') + 1] : 'tests/parite/reference'
  const seulement = opts.includes('--seulement') ? opts[opts.indexOf('--seulement') + 1].split(',') : undefined
  const r = await capturerFiable(dossier, 'tests/jeux/espace-exemples.json', { v1: opts.includes('--v1'), seulement })
  fs.mkdirSync(path.resolve(RACINE, base), { recursive: true })
  for (const [id, { html, png, erreurs }] of Object.entries(r)) {
    if (erreurs.length) { console.error(id, 'erreurs de page :', erreurs); process.exit(1) }
    fs.writeFileSync(cheminReference(id, 'html', base), html)
    fs.writeFileSync(cheminReference(id, 'png', base), png)
  }
  console.log(`${Object.keys(r).length} scénarios enregistrés dans ${base}`)
}
