// Un fichier de notes illisible ou disparu ne bloque plus Lyra : écran de récupération (WebKit, coque simulée),
// lecture tolérante à l'ouverture, signal « prête » envoyé à temps.
import { test, expect, beforeAll, afterAll } from 'vitest'
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from './capturer.mjs'
import { fausseCoqueRecuperation } from './coque-recuperation.mjs'

const EXEMPLES = fs.readFileSync(path.join(RACINE, 'tests/jeux/espace-exemples.json'), 'utf8')
const ID = (n) => n.toString(16).padStart(24, '0')
// Des sauvegardes de tailles différentes, pour les reconnaître à leur nombre de notes.
const avecNotes = (n, prefs = {}) => {
  const espace = JSON.parse(EXEMPLES)
  espace.notes = espace.notes.slice(0, n)
  Object.assign(espace.prefs, prefs)
  return JSON.stringify(espace)
}
const TRONQUE = EXEMPLES.slice(0, Math.floor(EXEMPLES.length * 0.6))
const SAUVEGARDES = {
  'espace-2026-12-10-090000.json': avecNotes(20),
  'espace-2026-12-11-080000.json': '{"version":2,"notes":[{"id":"abîmée',
  'espace-2026-12-12-183000-avant-maj-2.3.1.json': avecNotes(30),
  'espace-avant-2.0.json': avecNotes(10),
}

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
  const { page, erreurs } = await ouvrir(navigateur, service.url, JSON.stringify(config), { avant: fausseCoqueRecuperation })
  const attendre = async (ms = 500) => {
    await page.waitForTimeout(60)
    await page.clock.runFor(ms)
  }
  const clic = async (a) => {
    await page.locator(`[data-a="${a}"]`).first().click()
    await attendre()
  }
  const coque = () => page.evaluate(() => ({ ...window.__coque, ecritures: window.__coque.ecritures.length, premiere: window.__coque.ecritures[0] }))
  // Les lignes de la liste des sauvegardes : [texte de la ligne, bouton utilisable ?].
  const lignes = () => page.locator('.recup .copies > li').evaluateAll((l) => l.map((li) => [li.innerText.replace(/\s+/g, ' ').trim(), !!li.querySelector('button:not([disabled])')]))
  try {
    await attendre(800)
    await fn({ page, attendre, clic, coque, lignes })
    expect(erreurs).toEqual([])
  } finally {
    await page.close()
  }
}

test('fichier abîmé : l’écran de récupération liste les sauvegardes, Lyra se dit prête, et rien n’est écrit', async () => {
  await avecLyra({ fichier: TRONQUE, sauvegardes: SAUVEGARDES }, async ({ page, coque, lignes }) => {
    expect(await page.locator('.recup h1').innerText()).toBe('Lyra n’arrive pas à lire tes notes')
    expect(await page.locator('#error').innerText()).toBe('')
    // La plus récente d'abord ; celle qui est illisible est montrée, sans bouton ; la copie sans date vient à la fin.
    const liste = await lignes()
    expect(liste.map(([texte]) => texte.match(/\d+ notes|Illisible/)?.[0])).toEqual(['30 notes', 'Illisible', '20 notes', '10 notes'])
    expect(liste.map(([, bouton]) => bouton)).toEqual([true, false, true, true])
    expect(liste[0][0]).toContain('12 déc. 2026')
    expect(liste[0][0]).toContain('18:30')
    expect(liste[0][0]).toContain('avant-maj-2.3.1')
    expect(liste[3][0]).toContain('espace-avant-2.0.json')
    // Une seule est proposée en premier : la plus récente lisible.
    expect(await page.locator('.recup .copies .primary').count()).toBe(1)
    expect(await page.locator('.recup .copies > li').first().locator('.primary').count()).toBe(1)
    // Pas de « nouvel espace » : il écraserait le fichier abîmé.
    expect(await page.locator('[data-a="recupNouveau"]').count()).toBe(0)
    expect(await page.locator('[data-a="recupDossier"]').count()).toBe(1)
    const etat = await coque()
    expect(etat.actes).toContain('ready')
    expect(etat.ecritures).toBe(0)
    expect(etat.actes.filter((a) => /^(write|sauvegarder)/.test(a))).toEqual([])
    expect(etat.fichier).toBe(TRONQUE)
    // La barre latérale n'est pas là : il n'y a pas d'espace ouvert.
    expect(await page.locator('aside').isVisible()).toBe(false)
  })
})

test('restaurer : le fichier abîmé est d’abord copié à côté, puis remplacé par la sauvegarde, et Lyra s’ouvre dessus', async () => {
  await avecLyra({ fichier: TRONQUE, sauvegardes: SAUVEGARDES }, async ({ page, clic, coque }) => {
    await clic('recupRestaurer:0')
    const etat = await coque()
    const copie = etat.actes.indexOf('sauvegarder:fichier-abime')
    expect(copie).toBeGreaterThan(-1)
    expect(etat.actes.indexOf('write')).toBeGreaterThan(copie)
    // Ce qui est écrit d'abord est la sauvegarde elle-même, au caractère près.
    expect(etat.premiere).toBe(SAUVEGARDES['espace-2026-12-12-183000-avant-maj-2.3.1.json'])
    expect(Object.entries(etat.sauvegardes).find(([nom]) => nom.includes('fichier-abime'))[1]).toBe(TRONQUE)
    expect(JSON.parse(etat.fichier).notes.length).toBe(30)
    expect(etat.actes.filter((a) => a === 'ready').length).toBe(1)
    // Lyra est ouverte sur l'espace restauré.
    expect(await page.locator('.recup').count()).toBe(0)
    expect(await page.locator('aside').isVisible()).toBe(true)
    expect(await page.locator('aside [data-a="notes"]').count()).toBe(1)
    expect(await page.locator('#toast').innerText()).toBe('Sauvegarde restaurée')
  })
})

test('copie du fichier abîmé impossible : la question est posée avant de l’écraser', async () => {
  // Une copie du jour existe déjà : la coque n'en refera pas d'elle-même avant d'écrire.
  const sauvegardes = { ...SAUVEGARDES, 'espace-2026-12-13-070000.json': avecNotes(33) }
  await avecLyra({ fichier: TRONQUE, sauvegardes, echecCopie: true }, async ({ page, clic, coque, attendre }) => {
    await clic('recupRestaurer:0')
    expect(await page.locator('#overlay h2').innerText()).toBe('Le fichier abîmé n’a pas pu être copié')
    expect((await coque()).ecritures).toBe(0)
    await page.keyboard.press('Escape')
    await attendre()
    await clic('close').catch(() => {})
    expect((await coque()).fichier).toBe(TRONQUE)
    expect(await page.locator('.recup').count()).toBe(1)
    await clic('recupRestaurer:0')
    await clic('accept')
    expect(JSON.parse((await coque()).fichier).notes.length).toBe(33)
    expect(await page.locator('.recup').count()).toBe(0)
  })
})

test('fichier introuvable mais sauvegardes présentes : plus d’espace d’exemples créé en silence', async () => {
  await avecLyra({ fichier: null, sauvegardes: SAUVEGARDES }, async ({ page, clic, coque, lignes }) => {
    expect(await page.locator('.recup h1').innerText()).toBe('Le fichier de tes notes est introuvable')
    expect((await lignes()).length).toBe(4)
    expect((await coque()).ecritures).toBe(0)
    expect((await coque()).actes).toContain('ready')
    expect(await page.locator('[data-a="recupNouveau"]').innerText()).toBe('Commencer un nouvel espace')
    // Restaurer : rien à copier (il n'y a pas de fichier), la sauvegarde devient le fichier.
    await clic('recupRestaurer:2')
    const etat = await coque()
    expect(etat.actes).not.toContain('sauvegarder:fichier-abime')
    expect(JSON.parse(etat.fichier).notes.length).toBe(20)
    expect(await page.locator('aside').isVisible()).toBe(true)
  })
})

test('fichier introuvable : « Commencer un nouvel espace » ouvre un espace neuf, comme au premier lancement', async () => {
  await avecLyra({ fichier: null, sauvegardes: SAUVEGARDES }, async ({ page, clic, coque }) => {
    await clic('recupNouveau')
    const etat = await coque()
    expect(etat.ecritures).toBeGreaterThan(0)
    expect(JSON.parse(etat.fichier).notes.length).toBe(35)
    // Les sauvegardes sont toujours là.
    expect(Object.keys(etat.sauvegardes)).toEqual(expect.arrayContaining(Object.keys(SAUVEGARDES)))
    expect(await page.locator('aside').isVisible()).toBe(true)
  })
})

test('premier lancement (ni fichier ni sauvegarde), ou coque qui ne sait pas lister : comme avant, sans écran de récupération', async () => {
  for (const config of [{ fichier: null }, { fichier: null, sauvegardes: SAUVEGARDES, sansListe: true }]) {
    await avecLyra(config, async ({ page, coque }) => {
      expect(await page.locator('.recup').count()).toBe(0)
      expect(await page.locator('aside').isVisible()).toBe(true)
      const etat = await coque()
      expect(JSON.parse(etat.fichier).notes.length).toBe(35)
      expect(etat.actes.filter((a) => a === 'ready').length).toBe(1)
    })
  }
})

test('fichier abîmé sans aucune sauvegarde, ou que la coque ne peut pas lire : l’écran le dit et montre le dossier', async () => {
  for (const config of [{ fichier: TRONQUE }, { fichier: '', erreurLecture: 'Le fichier est vide.' }, { fichier: TRONQUE, sauvegardes: SAUVEGARDES, sansListe: true }]) {
    await avecLyra(config, async ({ page, clic, coque }) => {
      expect(await page.locator('.recup h1').innerText()).toBe('Lyra n’arrive pas à lire tes notes')
      expect(await page.locator('.recup .copies > li').count()).toBe(0)
      expect(await page.locator('.recup').innerText()).toContain('Aucune sauvegarde')
      await clic('recupDossier')
      const etat = await coque()
      expect(etat.actes).toContain('folder')
      expect(etat.actes).toContain('ready')
      expect(etat.ecritures).toBe(0)
    })
  }
})

test('après une mise à jour : l’écran propose de revenir à la version précédente de Lyra', async () => {
  await avecLyra({ fichier: TRONQUE, sauvegardes: SAUVEGARDES, precedente: '2.3.3' }, async ({ page, clic, coque }) => {
    expect(await page.locator('[data-a="recupRevenir"]').innerText()).toContain('2.3.3')
    await clic('recupRevenir')
    expect((await coque()).actes).toContain('majRevenir')
    expect((await coque()).ecritures).toBe(0)
  })
  await avecLyra({ fichier: TRONQUE, sauvegardes: SAUVEGARDES }, async ({ page }) => {
    expect(await page.locator('[data-a="recupRevenir"]').count()).toBe(0)
  })
})

test('l’écran parle la langue de l’espace : celle du fichier abîmé si elle s’y lit, sinon celle de la sauvegarde la plus récente', async () => {
  const anglaises = Object.fromEntries(Object.entries(SAUVEGARDES).map(([nom, texte]) => [nom, texte.startsWith('{"version":2,"notes":[{"id":"ab') ? texte : avecNotes(JSON.parse(texte).notes.length, { lang: 'en' })]))
  await avecLyra({ fichier: TRONQUE, sauvegardes: anglaises }, async ({ page, lignes }) => {
    expect(await page.locator('.recup h1').innerText()).toBe('Lyra can’t read your notes')
    expect((await lignes())[0][0]).toMatch(/30 notes/)
    expect((await lignes())[1][0]).toContain('Unreadable')
    expect(await page.locator('[data-a="recupDossier"]').innerText()).toBe('Show the folder in Finder')
  })
  await avecLyra({ fichier: '{"version":2,"prefs":{"lang":"en","theme":"Nuit"},"notes":[{"id":"00', sauvegardes: SAUVEGARDES }, async ({ page }) => {
    expect(await page.locator('.recup h1').innerText()).toBe('Lyra can’t read your notes')
  })
})

// --- Lecture tolérante à l'ouverture ---

function espaceAbime() {
  const espace = JSON.parse(EXEMPLES)
  espace.notes[3].edited = 'jeudi'
  espace.notes[4] = { title: 'Sans identifiant', body: '<p>perdue ?</p>', tags: [], edited: 5 }
  espace.notes.push(null)
  return espace
}

test('une note abîmée ne bloque plus l’ouverture : elle est mise de côté, l’original du fichier est copié avant toute écriture, et Lyra le dit', async () => {
  await avecLyra({ fichier: JSON.stringify(espaceAbime()), sauvegardes: { 'espace-2026-12-13-070000.json': EXEMPLES } }, async ({ page, clic, coque }) => {
    expect(await page.locator('.recup').count()).toBe(0)
    expect(await page.locator('aside').isVisible()).toBe(true)
    const etat = await coque()
    // La copie de l'original d'abord, l'écriture de l'espace réparé ensuite.
    const copie = etat.actes.indexOf('sauvegarder:avant-reparation')
    expect(copie).toBeGreaterThan(-1)
    expect(etat.actes.indexOf('write')).toBeGreaterThan(copie)
    expect(JSON.parse(Object.entries(etat.sauvegardes).find(([nom]) => nom.includes('avant-reparation'))[1]).notes.length).toBe(36)
    const ecrit = JSON.parse(etat.fichier)
    expect(ecrit.notes.length).toBe(34)
    expect(ecrit.aRevoir.map((r) => r.sorte)).toEqual(['reparee', 'ecartee', 'ecartee'])
    expect(ecrit.aRevoir[1].trouve.title).toBe('Sans identifiant')
    // Lyra le dit, et permet d'exporter ce qui a été mis de côté.
    expect(await page.locator('#overlay h2').innerText()).toBe('Notes mises de côté')
    expect(await page.locator('#overlay .modal').innerText()).toContain('car illisibles : 2 éléments')
    await clic('aRevoirExporter')
    expect((await coque()).actes.some((a) => /^export:Lyra-a-revoir-.*\.json$/.test(a))).toBe(true)
    // Au lancement suivant, plus rien à réparer : pas de nouvelle copie, pas de fenêtre ; les Réglages gardent l'accès.
    await page.keyboard.press('Escape')
    await clic('prefs')
    await clic('tab:Données')
    expect(await page.locator('[data-a="aRevoir"]').innerText()).toContain('3')
  })
})

test('un espace sain s’ouvre comme avant : ni copie, ni fenêtre, ni ligne dans les Réglages', async () => {
  await avecLyra({ fichier: EXEMPLES }, async ({ page, clic, coque }) => {
    const etat = await coque()
    expect(etat.actes.filter((a) => a.startsWith('sauvegarder'))).toEqual([])
    expect(await page.locator('#overlay .modal').count()).toBe(0)
    expect(JSON.parse(etat.fichier).aRevoir).toBeUndefined()
    await clic('prefs')
    await clic('tab:Données')
    expect(await page.locator('[data-a="aRevoir"]').count()).toBe(0)
    // « prête » part après l'ouverture : une mise à jour qui n'arrive pas à ouvrir l'espace reste annulée par la coque.
    expect(etat.actes.indexOf('ready')).toBeGreaterThan(etat.actes.indexOf('depotLister'))
  })
})

test('très gros espace : Lyra se dit prête dès le fichier reçu, avant de le lire', async () => {
  await avecLyra({ fichier: EXEMPLES, gonfler: 17_000_000 }, async ({ page, coque }) => {
    const etat = await coque()
    expect(etat.actes.slice(0, 2)).toEqual(['read', 'ready'])
    expect(etat.actes.filter((a) => a === 'ready').length).toBe(1)
    expect(await page.locator('aside').isVisible()).toBe(true)
  })
})
