// Ce que la coque 2.4.0 ajoute aux Réglages (WebKit, coque simulée) : recherche de mise à jour en ligne, à la demande,
// et dossier de secours. Avec une coque plus ancienne, rien de tout cela n'apparaît et aucun de ses actes n'est tenté.
import { test, expect, beforeAll, afterAll } from 'vitest'
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from './capturer.mjs'
import { fausseCoque240 } from './coque-240.mjs'

const EXEMPLES = fs.readFileSync(path.join(RACINE, 'tests/jeux/espace-exemples.json'), 'utf8')
const enFrancais = () => {
  const espace = JSON.parse(EXEMPLES)
  espace.prefs.lang = 'fr'
  return JSON.stringify(espace)
}
const ALLUME = { dossier: '/Volumes/Nuage/Secours Lyra', derniere: '2026-12-12', copies: 3, erreur: null }
const NOUVEAUX = ['majEnLigne', 'majOuvrirPage', 'secoursInfo', 'secoursChoisir', 'secoursMaintenant', 'secoursArreter']

let navigateur, service
beforeAll(async () => {
  service = await servir('interface/dist')
  navigateur = await webkit.launch()
})
afterAll(async () => {
  await navigateur.close()
  service.fermer()
})

async function avecLyra(config, fn) {
  const { page, erreurs } = await ouvrir(navigateur, service.url, JSON.stringify({ fichier: enFrancais(), ...config }), { avant: fausseCoque240 })
  const attendre = async (ms = 500) => {
    await page.waitForTimeout(60)
    await page.clock.runFor(ms)
    await page.waitForTimeout(60)
  }
  const clic = async (a, ms) => {
    await page.locator(`[data-a="${a}"]`).first().click()
    await attendre(ms)
  }
  const onglet = async (nom) => {
    if (!(await page.locator('#overlay .tabs').count())) await clic('prefs')
    await clic('tab:' + nom)
  }
  const actes = () => page.evaluate(() => window.__coque.actes)
  const texte = (selecteur) => page.locator(selecteur).innerText()
  try {
    await attendre(800)
    await fn({ page, attendre, clic, onglet, actes, texte })
    expect(erreurs).toEqual([])
  } finally {
    await page.close()
  }
}

test('coque 2.2.0 : ni recherche en ligne, ni dossier de secours, et aucun de leurs actes n’est envoyé', async () => {
  await avecLyra({ coque: '2.2.0' }, async ({ page, onglet, actes }) => {
    await onglet('Mises à jour')
    expect(await page.locator('#maj [data-a="majChercher"]').count()).toBe(1)
    expect(await page.locator('[data-a="majEnLigne"]').count()).toBe(0)
    expect(await page.locator('#maj').innerText()).not.toContain('github.com')
    await onglet('Données')
    expect(await page.locator('#secours').innerText()).toBe('')
    expect(await page.locator('[data-a="secoursChoisir"]').count()).toBe(0)
    expect((await actes()).filter((a) => NOUVEAUX.includes(a))).toEqual([])
  })
})

test('rechercher en ligne : rien n’est demandé avant le clic, puis « Recherche… », puis la réponse', async () => {
  await avecLyra({ enLigne: [{ etat: 'aJour' }, { etat: 'injoignable' }, { etat: 'refusee', raison: 'empreinte de app.js' }], delai: 2000 }, async ({ page, onglet, clic, attendre, actes, texte }) => {
    await onglet('Mises à jour')
    expect(await texte('#maj [data-a="majEnLigne"]')).toBe('Rechercher en ligne')
    expect(await texte('#maj')).toContain('github.com')
    // Ouvrir l'onglet n'interroge pas le réseau : seul le clic le fait.
    expect(await actes()).not.toContain('majEnLigne')
    await clic('majEnLigne', 300)
    expect(await texte('#maj [data-a="majEnLigne"]')).toBe('Recherche…')
    expect(await page.locator('#maj [data-a="majEnLigne"]').isDisabled()).toBe(true)
    await attendre(2500)
    expect(await texte('#maj')).toContain('Aucune version plus récente en ligne.')
    expect(await page.locator('#maj [data-a="majEnLigne"]').isDisabled()).toBe(false)
    expect((await actes()).filter((a) => a === 'majEnLigne').length).toBe(1)
    await clic('majEnLigne', 2500)
    expect(await texte('#maj')).toContain('GitHub ne répond pas.')
    await clic('majEnLigne', 2500)
    expect(await texte('#maj')).toContain('La mise à jour téléchargée a été refusée : empreinte de app.js')
    // Changer d'onglet et revenir : la réponse d'une recherche terminée ne reste pas affichée.
    await onglet('Données')
    await onglet('Mises à jour')
    expect(await texte('#maj')).not.toContain('refusée')
    expect(await texte('#maj')).toContain('github.com')
  })
})

test('une version qui demande une app plus récente : le bouton ouvre la page de téléchargement par la coque', async () => {
  await avecLyra({ enLigne: [{ etat: 'appRequise', version: '2.5.0' }] }, async ({ page, onglet, clic, actes, texte }) => {
    await onglet('Mises à jour')
    await clic('majEnLigne')
    expect(await texte('#maj')).toContain('Lyra 2.5.0 demande une app plus récente')
    expect(await texte('#maj [data-a="majOuvrirPage"]')).toBe('Ouvrir la page de téléchargement')
    expect(await actes()).not.toContain('majOuvrirPage')
    await clic('majOuvrirPage')
    expect((await actes()).filter((a) => a === 'majOuvrirPage').length).toBe(1)
  })
})

test('une version trouvée en ligne est proposée comme une mise à jour déposée sur le Mac', async () => {
  const paquet = { version: '2.4.1', date: '2026-12-20', nouveautes: ['Un correctif'], coqueMin: '2.4.0', format: 2, fichiers: {} }
  await avecLyra({ enLigne: [{ etat: 'disponible', version: '2.4.1' }], paquet }, async ({ page, onglet, clic, texte }) => {
    await onglet('Mises à jour')
    await clic('majEnLigne')
    expect(await texte('#maj')).toContain('Lyra 2.4.1 est disponible')
    expect(await texte('#maj')).toContain('Un correctif')
    expect(await page.locator('#maj [data-a="majInstaller"]').count()).toBe(1)
    expect(await page.locator('#maj [data-a="majEnLigne"]').count()).toBe(0)
  })
})

test('dossier de secours : éteint par défaut, puis allumé une fois le dossier choisi', async () => {
  await avecLyra({ choix: ALLUME }, async ({ page, onglet, clic, actes, texte }) => {
    await onglet('Données')
    expect(await texte('#secours h5')).toBe('DOSSIER DE SECOURS')
    expect(await texte('#secours')).toContain('la copie quitte ton Mac')
    expect(await texte('#secours')).toContain('ne se rouvrent que sur ce Mac')
    expect(await texte('#secours')).toContain('protégées que par leur code')
    expect(await page.locator('#secours [data-a="secoursMaintenant"]').count()).toBe(0)
    // Rien n'est choisi ni copié sans le clic.
    expect((await actes()).filter((a) => a.startsWith('secours'))).toEqual(['secoursInfo'])
    await clic('secoursChoisir')
    expect(await texte('#secours')).toContain('/Volumes/Nuage/Secours Lyra')
    expect(await texte('#secours')).toContain('Dernière copie : 12 décembre 2026')
    expect(await texte('#secours')).toContain('3 copies dans ce dossier')
    expect(await texte('#secours')).toContain('ne se rouvrent que sur ce Mac')
    expect(await texte('#toast')).toBe('Dossier de secours activé')
    await clic('secoursMaintenant')
    expect(await texte('#secours')).toContain('Dernière copie : 13 décembre 2026')
    expect(await texte('#secours')).toContain('4 copies dans ce dossier')
    expect(await texte('#toast')).toBe('Copie faite')
    await clic('secoursArreter')
    expect(await page.locator('#secours [data-a="secoursChoisir"]').innerText()).toBe('Choisir un dossier…')
    expect(await page.locator('#secours [data-a="secoursMaintenant"]').count()).toBe(0)
    // Les autres boutons de l'onglet sont toujours là.
    expect(await page.locator('#overlay [data-a="backup"]').count()).toBe(1)
  })
})

test('dossier de secours : panneau annulé, rien ne change ; état allumé relu à l’ouverture, erreur comprise', async () => {
  await avecLyra({ choix: '' }, async ({ page, onglet, clic, texte }) => {
    await onglet('Données')
    await clic('secoursChoisir')
    expect(await texte('#secours [data-a="secoursChoisir"]')).toBe('Choisir un dossier…')
    expect(await texte('#toast')).toBe('')
  })
  await avecLyra({ secours: { ...ALLUME, erreur: 'Le dossier est introuvable.' } }, async ({ onglet, texte }) => {
    await onglet('Données')
    expect(await texte('#secours')).toContain('La dernière copie n’a pas pu être faite : Le dossier est introuvable.')
    expect(await texte('#secours [data-a="secoursChoisir"]')).toBe('Changer de dossier…')
  })
})

test('en anglais, les deux nouveautés sont traduites', async () => {
  const espace = JSON.parse(EXEMPLES)
  espace.prefs.lang = 'en'
  await avecLyra({ fichier: JSON.stringify(espace), secours: ALLUME }, async ({ onglet, texte }) => {
    await onglet('Données')
    expect(await texte('#secours h5')).toBe('BACKUP FOLDER')
    expect(await texte('#secours')).toContain('Off AI notes stay encrypted in the copy')
    expect(await texte('#secours')).toContain('passcode')
    expect(await texte('#secours')).toContain('Last copy: December 12, 2026')
    await onglet('Mises à jour')
    expect(await texte('#maj [data-a="majEnLigne"]')).toBe('Check online')
  })
})
