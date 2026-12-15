// Captures de l'écran de récupération et de la fenêtre « Notes mises de côté », en français et en anglais.
// Usage : npm run build && node tests/parite/captures-recuperation.mjs <dossier de sortie>
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from './capturer.mjs'
import { fausseCoqueRecuperation } from './coque-recuperation.mjs'

const sortie = path.resolve(process.argv[2] || 'captures-recuperation')
fs.mkdirSync(sortie, { recursive: true })
const EXEMPLES = fs.readFileSync(path.join(RACINE, 'tests/jeux/espace-exemples.json'), 'utf8')
const avecNotes = (n, lang) => {
  const espace = JSON.parse(EXEMPLES)
  espace.notes = espace.notes.slice(0, n)
  if (lang) espace.prefs.lang = lang
  return JSON.stringify(espace)
}
const sauvegardes = (lang) => ({
  'espace-2026-12-09-081200.json': avecNotes(24, lang),
  'espace-2026-12-10-090000.json': avecNotes(27, lang),
  'espace-2026-12-11-080000.json': '{"version":2,"notes":[{"id":"00',
  'espace-2026-12-12-183000-avant-maj-2.3.3.json': avecNotes(33, lang),
  'espace-avant-2.0.json': avecNotes(12, lang),
})
const TRONQUE = EXEMPLES.slice(0, Math.floor(EXEMPLES.length * 0.6))
const abime = (lang) => {
  const espace = JSON.parse(avecNotes(35, lang))
  espace.notes[3].edited = 'jeudi'
  espace.notes[4] = { title: 'Sans identifiant', body: '<p>…</p>', tags: [], edited: 5 }
  espace.notes.push(null)
  return JSON.stringify(espace)
}

const service = await servir('interface/dist')
const navigateur = await webkit.launch()
async function capture(nom, config, etapes = async () => {}) {
  const { page, erreurs } = await ouvrir(navigateur, service.url, JSON.stringify(config), { avant: fausseCoqueRecuperation, police: true })
  await page.waitForTimeout(200)
  await page.clock.runFor(1500)
  await etapes(page)
  await page.clock.runFor(800)
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(sortie, nom + '.png') })
  if (erreurs.length) console.log(nom, erreurs)
  await page.close()
}
for (const lang of ['fr', 'en']) {
  await capture('fichier-abime-' + lang, { fichier: TRONQUE, sauvegardes: sauvegardes(lang), precedente: '2.3.3' })
  await capture('fichier-introuvable-' + lang, { fichier: null, sauvegardes: sauvegardes(lang) })
  await capture('aucune-sauvegarde-' + lang, { fichier: lang === 'fr' ? TRONQUE : '{"prefs":{"lang":"en"},"notes":[{"id":"00' })
  await capture('notes-mises-de-cote-' + lang, { fichier: abime(lang) })
}
await navigateur.close()
service.fermer()
console.log('captures dans', sortie)
