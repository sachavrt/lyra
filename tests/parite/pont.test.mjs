// L'interface face à une coque simulée : on relève les messages qu'elle envoie par le pont.
import { test, expect } from 'vitest'
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from './capturer.mjs'

const JEU = fs.readFileSync(path.join(RACINE, 'tests/jeux/espace-exemples.json'), 'utf8')

// Coque simulée : garde l'espace en mémoire, note chaque message reçu dans window.__actes.
function fausseCoque() {
  window.__actes = []
  const manifeste = (version, nouveautes) => ({ version, date: '2026-12-13', nouveautes, coqueMin: '2.0.0', format: 2, fichiers: {} })
  window.webkit = { messageHandlers: { lyra: { postMessage: async ({ act, data, name }) => {
    window.__actes.push({ act, name, data: act === 'ready' ? data : undefined })
    if (act === 'read') return localStorage.lyra || ''
    if (act === 'write') { localStorage.lyra = data; return 'ok' }
    if (act === 'info') return JSON.stringify({ coque: '2.0.0', interface: '2.0.0', format: 2, precedente: null, historique: [manifeste('2.0.0', ['Socle de la 2.0'])] })
    if (act === 'majChercher') return JSON.stringify(manifeste('2.0.1', ['Import Notion complet']))
    return 'ok'
  } } } }
}

async function avecCoque(fn) {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    const { page, erreurs } = await ouvrir(navigateur, url, JEU, { avant: fausseCoque })
    const clic = async a => { await page.locator(`[data-a="${a}"]`).first().click(); await page.clock.runFor(400) }
    await fn(page, clic)
    expect(erreurs).toEqual([])
  } finally { await navigateur.close(); fermer() }
}

test('« prête » est signalé une seule fois, avec la version de l’interface', async () => {
  await avecCoque(async (page, clic) => {
    await clic('notes'); await clic('prefs')
    const prets = (await page.evaluate(() => window.__actes)).filter(a => a.act === 'ready')
    expect(prets).toEqual([{ act: 'ready', name: '', data: '2.0.0' }])
  })
})

test('Réglages → Mises à jour montre la version et la mise à jour disponible', async () => {
  await avecCoque(async (page, clic) => {
    await clic('prefs'); await clic('tab:Mises à jour')
    const texte = await page.locator('#overlay').innerText()
    expect(texte).toContain('Version 2.0.0')
    expect(texte).toContain('Lyra 2.0.1 est disponible')
    expect(texte).toContain('Import Notion complet')
    expect(texte).toContain('Socle de la 2.0')
    await clic('majInstaller')
    expect((await page.evaluate(() => window.__actes)).some(a => a.act === 'majInstaller')).toBe(true)
  })
})

test('restaurer une sauvegarde fait d’abord une copie de l’espace actuel', async () => {
  await avecCoque(async (page, clic) => {
    await clic('prefs'); await clic('tab:Données')
    const choix = page.waitForEvent('filechooser')
    await clic('load')
    await (await choix).setFiles({ name: 'Lyra-sauvegarde.json', mimeType: 'application/json', buffer: Buffer.from(JEU) })
    await page.waitForTimeout(300); await page.clock.runFor(400)
    await page.evaluate(() => { window.__actes.length = 0 })
    await page.locator('#overlay button', { hasText: 'Remplacer' }).last().click()
    await page.waitForTimeout(300); await page.clock.runFor(800)
    const actes = (await page.evaluate(() => window.__actes)).map(a => a.act + (a.name ? ':' + a.name : ''))
    expect(actes.indexOf('sauvegarder:avant-restauration')).toBeGreaterThanOrEqual(0)
    expect(actes.indexOf('write')).toBeGreaterThan(actes.indexOf('sauvegarder:avant-restauration'))
  })
})
