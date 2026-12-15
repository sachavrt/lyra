// Fabrique tests/jeux/note-verrouillee-1.0.json : un espace dont la note « Jardin numérique »
// a été verrouillée avec le code 1234 par l'interface 1.0 d'origine (archive), dans le banc.
import { webkit } from 'playwright'
import fs from 'node:fs'
import { servir, ouvrir, RACINE } from '../parite/capturer.mjs'
import path from 'node:path'

const espace = fs.readFileSync(path.join(RACINE, 'tests/jeux/espace-exemples.json'), 'utf8')
const id = JSON.parse(espace).notes.find(n => n.title === 'Jardin numérique').id
const { url, fermer } = await servir('archive/interface-1.0')
const navigateur = await webkit.launch()
const { page } = await ouvrir(navigateur, url, espace)
const clic = async a => { await page.locator(`[data-a="${a}"]`).first().click(); await page.clock.runFor(400) }
await clic(`open:${id}`)
await clic('secure')
for (const champ of await page.locator('#overlay input').all()) await champ.fill('1234')
await page.locator('#overlay .primary').click()
await page.waitForTimeout(1500)
await page.clock.runFor(1500)
const resultat = await page.evaluate(() => localStorage.lyra)
await navigateur.close(); fermer()
const verrouillee = JSON.parse(resultat).notes.find(n => n.id === id)
if (!verrouillee.box) throw new Error('la note n’a pas été verrouillée')
fs.writeFileSync(path.join(RACINE, 'tests/jeux/note-verrouillee-1.0.json'), resultat)
console.log('note verrouillée par la 1.0 :', Object.keys(verrouillee).join(', '))
