// Captures de la 2.3.4 : la fenêtre de code bloquée après trois codes faux, et le refus d'entrée en Hors IA sans clé.
// node tests/parite/captures-cadenas.mjs <dossier de sortie>   (après `npm run build`)
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE, HORLOGE } from './capturer.mjs'

const sortie = path.resolve(process.argv[2] || 'captures-cadenas')
fs.mkdirSync(sortie, { recursive: true })
const verrouille = JSON.parse(fs.readFileSync(path.join(RACINE, 'tests/jeux/note-verrouillee-1.0.json'), 'utf8'))
const exemples = JSON.parse(fs.readFileSync(path.join(RACINE, 'tests/jeux/espace-exemples.json'), 'utf8'))

// Coque simulée : garde l'espace en mémoire et refuse la clé d'appareil. Jamais le Trousseau.
function coqueSansCle() {
  window.webkit = { messageHandlers: { lyra: { postMessage: async ({ act, data }) => {
    if (act === 'read') return localStorage.lyra || ''
    if (act === 'write') { localStorage.lyra = data; return 'ok' }
    if (act === 'cleAppareil') throw new Error('Keychain access was refused.')
    if (act === 'sauvegardesLister') return '[]'
    return 'ok'
  } } } }
}

const { url, fermer } = await servir('interface/dist')
const navigateur = await webkit.launch()
try {
  for (const lang of ['fr', 'en']) {
    // 1. Le cadenas : trois codes faux ont déjà été saisis, il reste vingt-sept minutes.
    {
      const jeu = JSON.parse(JSON.stringify(verrouille))
      Object.assign(jeu.prefs, { lang, start: 'notes', pinEchecs: 3, pinJusqua: HORLOGE.getTime() + 27 * 60e3 - 1000 })
      const { page } = await ouvrir(navigateur, url, JSON.stringify(jeu), { police: true })
      await page.locator('#items article').filter({ has: page.locator('svg') }).first().waitFor()
      const scellee = jeu.notes.find((n) => n.box)
      await page.locator(`[data-a="open:${scellee.id}"]`).first().click()
      await page.clock.runFor(400)
      await page.waitForTimeout(400)
      await page.screenshot({ path: path.join(sortie, `code-bloque-${lang}.png`) })
      await page.close()
    }
    // 2. Hors IA sans clé : créer une note dans une collection Hors IA est refusé.
    {
      const jeu = JSON.parse(JSON.stringify(exemples))
      Object.assign(jeu.prefs, { lang, start: 'notes' })
      const collection = jeu.folders.find((c) => c.name === 'Idées')
      collection.noai = true
      const { page } = await ouvrir(navigateur, url, JSON.stringify(jeu), { police: true, avant: `(${coqueSansCle})()` })
      await page.waitForTimeout(300)
      await page.clock.runFor(1500)
      await page.locator(`[data-a="folder:${collection.id}"]`).first().click()
      await page.clock.runFor(400)
      await page.locator('main [data-a="new"]').first().click()
      await page.clock.runFor(200)
      await page.waitForTimeout(400)
      await page.screenshot({ path: path.join(sortie, `horsia-refus-${lang}.png`) })
      await page.close()
    }
  }
  console.log(fs.readdirSync(sortie).join('\n'))
} finally {
  await navigateur.close()
  fermer()
}
