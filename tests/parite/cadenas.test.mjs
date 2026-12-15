// Le cadenas à l'écran (WebKit) : trois codes faux, trente minutes d'attente, et le compte survit à une relance.
import { test, expect } from 'vitest'
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from './capturer.mjs'

const JEU = JSON.parse(fs.readFileSync(path.join(RACINE, 'tests/jeux/espace-exemples.json'), 'utf8'))
const NOTE = JEU.notes.find((n) => n.title === 'Jardin numérique')
const AUTRE = JEU.notes.find((n) => n.title === 'Boîte à idées')
const MINUTE = 60e3

async function avecLyra(fn) {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    const { page, erreurs } = await ouvrir(navigateur, url, JSON.stringify(JEU))
    const clic = async (a) => {
      await page.locator(`[data-a="${a}"]`).first().click()
      await page.clock.runFor(400)
    }
    const message = () => page.locator('#overlay .bad').innerText()
    const disque = () => page.evaluate(() => JSON.parse(localStorage.lyra))
    // Saisit un code dans la fenêtre ouverte et attend la réponse (la dérivation de la clé prend un vrai temps).
    const essayer = async (code, attendu) => {
      await page.locator('#pin').fill(code)
      await page.locator('[data-a=validate]').click()
      await expect.poll(message, { timeout: 20000 }).toBe(attendu)
      await page.clock.runFor(400)
    }
    const recharger = async () => {
      await page.reload()
      await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' })
      await page.clock.runFor(1200)
    }
    await fn({ page, clic, message, disque, essayer, recharger })
    expect(erreurs).toEqual([])
  } finally {
    await navigateur.close()
    fermer()
  }
}

async function verrouiller({ page, clic }, id, code) {
  await clic('notes')
  await clic('open:' + id)
  await clic('secure')
  for (const champ of await page.locator('#overlay input').all()) await champ.fill(code)
  await page.locator('[data-a=validate]').click()
  await expect.poll(() => page.locator('#toast').innerText(), { timeout: 20000 }).toBe('Contenu chiffré et verrouillé')
  await page.clock.runFor(600)
}

test('trois codes faux : la fenêtre se bloque trente minutes, relance de Lyra comprise ; le reste de l’app marche', async () => {
  await avecLyra(async (lyra) => {
    const { page, clic, message, disque, essayer, recharger } = lyra
    await verrouiller(lyra, NOTE.id, '1234')
    await clic('open:' + NOTE.id)
    await essayer('0000', 'Code incorrect ou fichier illisible. Encore 2 essais avant 30 min d’attente.')
    expect((await disque()).prefs.pinEchecs).toBe(1)
    await essayer('1111', 'Code incorrect ou fichier illisible. Encore 1 essai avant 30 min d’attente.')
    await essayer('2222', 'Trop d’essais. Réessaie dans 30 min.')
    expect(await page.locator('#pin').isDisabled()).toBe(true)
    expect(await page.locator('[data-a=validate]').isDisabled()).toBe(true)
    const ecrit = (await disque()).prefs
    expect(ecrit.pinEchecs).toBe(3)
    const maintenant = await page.evaluate(() => Date.now())
    expect(ecrit.pinJusqua).toBeGreaterThan(maintenant + 29 * MINUTE)
    expect(ecrit.pinJusqua).toBeLessThanOrEqual(maintenant + 30 * MINUTE)
    // Fermer la fenêtre et rouvrir la note ne donne pas de nouvel essai.
    await page.keyboard.press('Escape')
    await page.clock.runFor(300)
    await clic('open:' + NOTE.id)
    expect(await message()).toBe('Trop d’essais. Réessaie dans 30 min.')
    expect(await page.locator('#pin').isDisabled()).toBe(true)
    await page.keyboard.press('Escape')
    await page.clock.runFor(300)
    // Pendant l'attente, tout le reste marche : une autre note s'ouvre, s'écrit et s'enregistre.
    await clic('open:' + AUTRE.id)
    await page.locator('.tiptap').click()
    await page.keyboard.type('Écrit pendant l’attente. ')
    await page.clock.runFor(800)
    expect((await disque()).notes.find((n) => n.id === AUTRE.id).body).toContain('Écrit pendant l’attente.')
    // Quitter et relancer Lyra : le compte est toujours là.
    await recharger()
    await clic('notes')
    await clic('open:' + NOTE.id)
    expect(await message()).toBe('Trop d’essais. Réessaie dans 30 min.')
    expect(await page.locator('#pin').isDisabled()).toBe(true)
    // Le temps restant se met à jour dans la fenêtre ouverte, qui se débloque d'elle-même à la fin.
    await page.clock.fastForward(10 * MINUTE + 1000)
    await page.clock.runFor(21000)
    expect(await message()).toMatch(/^Trop d’essais\. Réessaie dans (19|20) min\.$/)
    await page.clock.fastForward(20 * MINUTE)
    await page.clock.runFor(21000)
    expect(await message()).toBe('')
    expect(await page.locator('#pin').isDisabled()).toBe(false)
    expect((await disque()).prefs.pinEchecs).toBeUndefined()
    // Trois nouveaux essais ; le bon code ouvre la note et remet le compte à zéro.
    await essayer('0000', 'Code incorrect ou fichier illisible. Encore 2 essais avant 30 min d’attente.')
    await page.locator('#pin').fill('1234')
    await page.locator('[data-a=validate]').click()
    await expect.poll(() => page.locator('.bar .cut').innerText().catch(() => ''), { timeout: 20000 }).toBe('Espace privé')
    await page.clock.runFor(800)
    const prefs = (await disque()).prefs
    expect(prefs.pinEchecs).toBeUndefined()
    expect(prefs.pinJusqua).toBeUndefined()
  })
})

test('choisir un code (protéger une note) n’est jamais bloqué par l’attente : seul le déverrouillage l’est', async () => {
  await avecLyra(async (lyra) => {
    const { page, clic, message, essayer } = lyra
    await verrouiller(lyra, NOTE.id, '1234')
    await clic('open:' + NOTE.id)
    await essayer('0000', 'Code incorrect ou fichier illisible. Encore 2 essais avant 30 min d’attente.')
    await essayer('1111', 'Code incorrect ou fichier illisible. Encore 1 essai avant 30 min d’attente.')
    await essayer('2222', 'Trop d’essais. Réessaie dans 30 min.')
    await page.keyboard.press('Escape')
    await page.clock.runFor(300)
    // Protéger une autre note reste possible : cela ne donne aucun essai sur un code existant.
    await verrouiller(lyra, AUTRE.id, '5678')
    await clic('open:' + AUTRE.id)
    expect(await message()).toBe('Trop d’essais. Réessaie dans 30 min.')
  })
})
