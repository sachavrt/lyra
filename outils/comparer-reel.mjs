// Comparaison 1.0 / 2.0 sur un vrai fichier de notes, pour la bascule.
// Écrit une page côte à côte dans le dossier donné (hors du dépôt : les captures montrent les notes).
// N'affiche dans le terminal que des chiffres, jamais un contenu de note.
//
//   node outils/comparer-reel.mjs <espace.json> <dossier de sortie>
import fs from 'node:fs'
import path from 'node:path'
import { capturer, ecartPixels, ONGLET_MAJ } from '../tests/parite/capturer.mjs'

const [fichier, sortie] = process.argv.slice(2)
if (!fichier || !sortie) { console.error('usage : comparer-reel.mjs <espace.json> <dossier de sortie>'); process.exit(2) }

const clic = async (page, a) => { await page.locator(`[data-a="${a}"]`).first().click(); await page.clock.runFor(400) }
const reglages = onglet => async page => { await clic(page, 'prefs'); await clic(page, `tab:${onglet}`) }
const scenarios = [
  ['Univers — Galaxie', async () => {}],
  ['Univers — Sphère', page => clic(page, 'shape:1')],
  ['Univers — Réseau', page => clic(page, 'shape:2')],
  ['Toutes les notes', page => clic(page, 'notes')],
  ['Une note ouverte', async page => { await clic(page, 'notes'); const premiere = page.locator('main [data-a^="open:"]').first(); if (await premiere.count()) { await premiere.click(); await page.clock.runFor(500) } }],
  ['Journal', page => clic(page, 'daily')],
  ['Tâches', page => clic(page, 'tasks')],
  ['Conversations', page => clic(page, 'chats')],
  ['Corbeille', page => clic(page, 'trash')],
  ['Réglages — Apparence', reglages('Apparence')],
  ['Réglages — Écriture', reglages('Écriture')],
  ['Réglages — Confidentialité', reglages('Confidentialité')],
  ['Réglages — Données', reglages('Données')],
].map(([titre, etapes], i) => ({ id: String(i + 1).padStart(2, '0'), titre, etapes }))

const jeu = path.resolve(fichier)
const options = { scenarios, police: true }
const v1 = await capturer('archive/interface-1.0', jeu, options)
const v2 = await capturer('interface/dist', jeu, options)

fs.mkdirSync(sortie, { recursive: true })
let lignes = '', identiques = 0
for (const s of scenarios) {
  const a = v1[s.id], b = v2[s.id]
  const memeHtml = a.html === b.html.replace(ONGLET_MAJ, '')
  const ecart = ecartPixels(a.png, b.png)
  if (memeHtml) identiques++
  fs.writeFileSync(path.join(sortie, `${s.id}-1.0.png`), a.png)
  fs.writeFileSync(path.join(sortie, `${s.id}-2.0.png`), b.png)
  lignes += `<section><h2>${s.titre}</h2><p>${memeHtml ? 'Contenu identique' : 'Contenu différent'} · ${(ecart * 100).toFixed(2)} % de pixels différents</p>
<div class="paire"><figure><img src="${s.id}-1.0.png"><figcaption>Lyra 1.0</figcaption></figure><figure><img src="${s.id}-2.0.png"><figcaption>Lyra 2.0</figcaption></figure></div></section>\n`
  console.log(s.id, s.titre.padEnd(30), memeHtml ? 'contenu identique' : 'CONTENU DIFFÉRENT', `${(ecart * 100).toFixed(2)} % de pixels`, [...a.erreurs, ...b.erreurs].length ? 'ERREURS DE PAGE' : '')
}
fs.writeFileSync(path.join(sortie, 'comparaison.html'), `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Lyra 1.0 et 2.0 côte à côte</title>
<style>body{font:15px/1.5 -apple-system,sans-serif;background:#111;color:#eee;margin:32px}h1{font-size:22px}h2{font-size:17px;margin:36px 0 4px}p{color:#aaa;margin:0 0 10px}
.paire{display:grid;grid-template-columns:1fr 1fr;gap:16px}figure{margin:0}img{width:100%;border:1px solid #333;border-radius:8px}figcaption{color:#aaa;margin-top:6px}</style>
<h1>Lyra 1.0 et 2.0 côte à côte, sur tes notes</h1>
<p>${identiques} écrans sur ${scenarios.length} ont exactement le même contenu. Les réglages ont un onglet de plus en 2.0 (« Mises à jour »), c'est la seule différence voulue.</p>
${lignes}</html>`)
console.log(`\n${identiques}/${scenarios.length} écrans au contenu identique → ${path.join(sortie, 'comparaison.html')}`)
