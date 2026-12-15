// « Hors IA » à l'écran, face à une coque simulée qui fournit (ou refuse) une clé d'appareil fixe.
// On relève ce que l'interface envoie par `write` : c'est ce qui irait dans espace.json.
// LYRA_CAPTURES=1 enregistre en plus les captures de docs/captures/etape-5/.
import { test, expect } from 'vitest'
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from './capturer.mjs'
import { chiffrerPourDisque, dechiffrerDepuisDisque } from '../../interface/src/horsia.js'
import { deposerExport, validerImport } from './depot-notion.mjs'

// Le jeu d'exemples, où la note qui passera Hors IA reçoit un titre qu'aucune autre note ne cite.
const TITRE = 'Pangolin cobalt'
const JEU = JSON.parse(fs.readFileSync(path.join(RACINE, 'tests/jeux/espace-exemples.json'), 'utf8'))
JEU.notes.find(n => n.title === 'Jardin numérique').title = TITRE
const NOTE = JEU.notes.find(n => n.title === TITRE)
const AUTRE = JEU.notes.find(n => n.title === 'Boîte à idées')
const COLLECTION = JEU.folders.find(f => f.name === 'Idées')
const CLE = Uint8Array.from({ length: 32 }, (_, i) => (i * 11 + 3) & 255)
const CLE64 = Buffer.from(CLE).toString('base64')
// Le titre et deux passages du texte de la note : rien de tout cela ne doit rester lisible une fois la note Hors IA.
const SECRETS = [TITRE, 'Une idée commence par une phrase', 'Relier deux idées éloignées']
const DOSSIER_CAPTURES = path.join(RACINE, 'docs/captures/etape-5')

// Coque simulée. L'espace et les sauvegardes vivent dans localStorage (ils survivent au rechargement),
// chaque message reçu est noté dans window.__actes, chaque écriture dans window.__ecrits.
function fausseCoque({ cle, refus, attente, sauvegardes }) {
  window.__actes = []
  window.__ecrits = []
  window.__attente = attente
  if (sauvegardes && !localStorage.sauvegardes) localStorage.sauvegardes = JSON.stringify(sauvegardes)
  const copies = () => JSON.parse(localStorage.sauvegardes || '{}')
  window.webkit = { messageHandlers: { lyra: { postMessage: async ({ act, data, name }) => {
    window.__actes.push({ act, name })
    if (act === 'read') return localStorage.lyra || ''
    if (act === 'write') { window.__ecrits.push(data); localStorage.lyra = data; return 'ok' }
    if (act === 'cleAppareil') {
      if (refus) throw new Error(refus)
      return window.__attente ? 'attente' : cle
    }
    if (act === 'sauvegardesLister') return JSON.stringify(Object.keys(copies()).sort())
    if (act === 'sauvegardeLire') { if (!(name in copies())) throw new Error('inconnue'); return copies()[name] }
    if (act === 'sauvegardeReecrire') {
      if (!(name in copies())) throw new Error('inconnue')
      localStorage.sauvegardes = JSON.stringify({ ...copies(), [name]: data })
      return 'ok'
    }
    return 'ok'
  } } } }
}

async function avecCoque(options, espace, fn) {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    const avant = `(${fausseCoque})(${JSON.stringify({ cle: CLE64, ...options })})`
    const { page, erreurs } = await ouvrir(navigateur, url, JSON.stringify(espace), { avant, police: !!process.env.LYRA_CAPTURES })
    const outils = {
      page,
      clic: async a => { await page.locator(`[data-a="${a}"]`).first().click(); await page.clock.runFor(400) },
      // Laisse passer les échanges avec la coque (promesses), puis les minuteries de l'interface.
      attendre: async () => { await page.waitForTimeout(250); await page.clock.runFor(500); await page.waitForTimeout(100) },
      ecrits: () => page.evaluate(() => window.__ecrits),
      actes: async () => (await page.evaluate(() => window.__actes)).map(a => a.act),
      disque: async () => JSON.parse(await page.evaluate(() => localStorage.lyra)),
      copies: async () => JSON.parse(await page.evaluate(() => localStorage.sauvegardes || '{}')),
      recharger: async () => {
        await page.reload()
        await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' })
        await page.clock.runFor(1200)
      },
      capture: async nom => {
        if (!process.env.LYRA_CAPTURES) return
        fs.mkdirSync(DOSSIER_CAPTURES, { recursive: true })
        await page.waitForTimeout(400)
        await page.screenshot({ path: path.join(DOSSIER_CAPTURES, nom + '.png') })
      },
    }
    await fn(outils)
    expect(erreurs).toEqual([])
  } finally { await navigateur.close(); fermer() }
}

const sansSecret = texte => { for (const mot of SECRETS) expect(texte).not.toContain(mot) }
const interrupteur = page => page.locator('#overlay input[data-horsia]')

test('activer « Hors IA » sur une note : plus rien de lisible ne part vers le disque, et la note s’ouvre toujours', async () => {
  // Deux copies de sauvegarde : l'une contient la note en clair, l'autre date d'avant sa création.
  const sauvegardes = {
    'espace-2026-12-12-090000.json': JSON.stringify(JEU),
    'espace-2026-12-01-090000.json': JSON.stringify({ ...JEU, notes: JEU.notes.filter(n => n.id !== NOTE.id) }),
  }
  await avecCoque({ sauvegardes }, JEU, async ({ page, clic, attendre, ecrits, actes, disque, copies, recharger, capture }) => {
    expect(await actes()).not.toContain('cleAppareil') // personne n'utilise Hors IA : la clé n'est pas demandée
    await clic(`open:${NOTE.id}`)
    await clic('more')
    await expect(interrupteur(page).isChecked()).resolves.toBe(false)
    await capture('options-interrupteur')
    await interrupteur(page).click()
    await attendre()

    // Ce qui est parti par `write` : la note sous sa forme chiffrée, sans titre ni texte.
    const dernier = (await ecrits()).at(-1)
    sansSecret(dernier)
    const surDisque = JSON.parse(dernier).notes.find(n => n.id === NOTE.id)
    expect(surDisque).toMatchObject({ id: NOTE.id, noai: true, chat: false })
    expect(surDisque.boxa).toBeTruthy()
    expect(surDisque.title).toBe('') // champs vides, gardés pour les interfaces d'avant « Hors IA »
    expect(surDisque.body).toBe('')
    // Les autres notes ne sont pas touchées (l'enregistrement leur donne seulement leur date de création, depuis la 2.3),
    // et la clé rend bien la note.
    expect(JSON.parse(dernier).notes.find(n => n.id === AUTRE.id)).toEqual({ ...AUTRE, created: AUTRE.edited })
    expect(dechiffrerDepuisDisque(JSON.parse(dernier), CLE).notes.find(n => n.id === NOTE.id)).toMatchObject({ title: NOTE.title, body: NOTE.body, noai: true })

    // Les sauvegardes : la copie qui contenait la note est réécrite, l'autre reste telle quelle.
    const apres = await copies()
    sansSecret(apres['espace-2026-12-12-090000.json'])
    expect(apres['espace-2026-12-01-090000.json']).toBe(sauvegardes['espace-2026-12-01-090000.json'])
    // Restaurée, cette copie rendrait la note avec son contenu de l'époque, et Hors IA.
    expect(dechiffrerDepuisDisque(JSON.parse(apres['espace-2026-12-12-090000.json']), CLE).notes)
      .toEqual(JEU.notes.map(n => (n.id === NOTE.id ? { ...n, noai: true } : n)))

    // Le message dit ce qui est fait et ce que Lyra ne peut pas traiter.
    const message = await page.locator('#overlay').innerText()
    expect(message).toContain('Hors IA activé')
    expect(message).toContain('1 copie sur 2')
    expect(message).toContain('exports Notion')
    expect(message).toContain('sauvegardes rangées ailleurs')
    await capture('message-activation')
    await clic('close')
    // Une fois les sauvegardes traitées, la marque d'attente a disparu du fichier.
    await attendre()
    expect((await disque()).noaiPending).toBeUndefined()

    // La note reste ouverte, avec sa pastille.
    expect(await page.locator('#title').inputValue()).toBe(NOTE.title)
    expect(await page.locator('.bar .horsia').innerText()).toBe('Hors IA')
    await capture('note-pastille')

    // Rechargement : le fichier est chiffré, la note s'ouvre normalement, se cherche et porte sa pastille en liste.
    await recharger()
    sansSecret(await page.evaluate(() => localStorage.lyra))
    expect(await actes()).toContain('cleAppareil')
    await clic('notes')
    const carte = page.locator(`article[data-a="open:${NOTE.id}"]`)
    expect(await carte.locator('h3').innerText()).toBe(NOTE.title)
    expect(await carte.locator('.horsia').innerText()).toBe('Hors IA')
    expect(await page.locator('article .horsia').count()).toBe(1)
    await capture('liste-carte')
    await page.locator('#find').fill('commence par une phrase')
    await page.clock.runFor(400)
    expect(await page.locator('article').count()).toBe(1)
    await clic(`open:${NOTE.id}`)
    expect(await page.locator('#title').inputValue()).toBe(NOTE.title)
    expect(await page.locator('.ProseMirror').innerText()).toContain('Une idée commence par une phrase')
    // Rien n'a changé : rien n'a été réécrit, et le fichier est resté identique.
    expect(await ecrits()).toEqual([])

    // Modifier la note : elle repart chiffrée.
    await page.locator('#title').fill(TITRE + ', suite')
    await attendre()
    sansSecret((await ecrits()).at(-1))
    expect(dechiffrerDepuisDisque(JSON.parse((await ecrits()).at(-1)), CLE).notes.find(n => n.id === NOTE.id).title).toBe(TITRE + ', suite')
    await page.locator('#title').fill(NOTE.title)
    await attendre()

    // Retirer « Hors IA » : après confirmation, la note repart en clair.
    await clic('more')
    await expect(interrupteur(page).isChecked()).resolves.toBe(true)
    await interrupteur(page).click()
    await page.clock.runFor(400)
    expect(await page.locator('#overlay').innerText()).toContain('enregistrée en clair')
    await clic('accept')
    await attendre()
    const enClair = JSON.parse((await ecrits()).at(-1)).notes.find(n => n.id === NOTE.id)
    expect(enClair.title).toBe(NOTE.title)
    expect(enClair.boxa).toBeUndefined()
    expect(enClair.noai).toBeUndefined()
    expect(await page.locator('.bar .horsia').count()).toBe(0)
  })
})

test('sans clé : la note Hors IA est « indisponible », intouchable, et réécrite telle quelle', async () => {
  const chiffre = JSON.parse(JSON.stringify(chiffrerPourDisque({ ...JEU, notes: JEU.notes.map(n => (n.id === NOTE.id ? { ...n, noai: true } : n)) }, CLE)))
  const scellee = chiffre.notes.find(n => n.id === NOTE.id)
  await avecCoque({ refus: 'macOS n\'a pas donné la clé des notes Hors IA : l\'accès au Trousseau a été refusé.' }, chiffre, async ({ page, clic, attendre, ecrits, actes, capture }) => {
    expect(await actes()).toContain('cleAppareil')
    expect((await actes()).filter(a => a === 'ready').length).toBe(1) // l'interface démarre quand même
    await clic('notes')
    const carte = page.locator(`article[data-a="open:${NOTE.id}"]`)
    expect(await carte.locator('h3').innerText()).toBe('Note Hors IA — indisponible')
    expect(await carte.locator('p').innerText()).toBe('Clé indisponible')
    sansSecret(await page.locator('main').innerText())
    await capture('liste-indisponible')

    // L'ouvrir n'ouvre rien : une explication, pas d'éditeur.
    await carte.click()
    await page.clock.runFor(400)
    const fenetre = await page.locator('#overlay').innerText()
    expect(fenetre).toContain('Note Hors IA — indisponible')
    expect(fenetre).toContain('Trousseau a été refusé')
    expect(await page.locator('#title').count()).toBe(0)
    await capture('note-indisponible')
    await clic('close')

    // Elle ne sort ni dans la recherche de contenu, ni dans la corbeille : rien ne permet de la supprimer.
    await clic('trash')
    expect(await page.locator('article').count()).toBe(JEU.notes.filter(n => n.deleted).length)

    // Le reste de l'espace vit : une autre note est modifiée, le fichier est réécrit, la note chiffrée n'a pas bougé.
    await clic('notes')
    await clic(`open:${AUTRE.id}`)
    await page.locator('#title').fill('Boîte à idées, modifiée')
    await attendre()
    const dernier = JSON.parse((await ecrits()).at(-1))
    expect(dernier.notes.find(n => n.id === AUTRE.id).title).toBe('Boîte à idées, modifiée')
    expect(dernier.notes.find(n => n.id === NOTE.id)).toEqual(scellee)
    expect(dernier.notes.length).toBe(JEU.notes.length)

    // Activer « Hors IA » sans clé est refusé, avec la raison : la note reste comme elle était.
    const avant = (await ecrits()).length
    await clic('more')
    await interrupteur(page).click()
    await attendre()
    const refus = await page.locator('#overlay').innerText()
    expect(refus).toContain('Hors IA indisponible')
    expect(refus).toContain('Trousseau a été refusé')
    await clic('close')
    await attendre()
    for (const ecrit of (await ecrits()).slice(avant)) expect(JSON.parse(ecrit).notes.find(n => n.id === AUTRE.id).noai).toBeUndefined()
    expect(await page.locator('.bar .horsia').count()).toBe(0)
  })
})

test('collection Hors IA : ses notes partent chiffrées, celles qu’on y crée aussi', async () => {
  const dedans = JEU.notes.filter(n => n.folder === COLLECTION.id && !n.deleted)
  expect(dedans.length).toBeGreaterThan(0)
  await avecCoque({}, JEU, async ({ page, clic, attendre, ecrits, disque, capture }) => {
    await clic('notes')
    // Le bouton « Modifier la collection » n'apparaît qu'au survol.
    await page.locator(`[data-a="folder:${COLLECTION.id}"]`).hover()
    await clic(`editfolder:${COLLECTION.id}`)
    await capture('collection-interrupteur')
    const avant = (await ecrits()).length
    await page.locator('#fnoai').check()
    await attendre()
    expect((await ecrits()).length).toBe(avant) // rien ne change avant « Enregistrer »
    await clic('folderSave')
    await attendre()
    expect(await page.locator('#overlay').innerText()).toMatch(new RegExp(`Les ${dedans.length} notes de «\\s${COLLECTION.name}\\s» sont maintenant chiffrées`))
    await clic('close')
    await attendre()
    const ecrit = await disque()
    expect(ecrit.folders.find(f => f.id === COLLECTION.id).noai).toBe(true)
    expect(ecrit.noaiPending).toBeUndefined()
    for (const n of dedans) {
      expect(ecrit.notes.find(x => x.id === n.id).boxa).toBeTruthy()
      // (Le titre peut rester cité par une autre note, entre doubles crochets : c'est le texte de cette autre note.)
      expect(JSON.stringify(ecrit)).not.toContain('"title":' + JSON.stringify(n.title))
      expect(JSON.stringify(ecrit)).not.toContain(JSON.stringify(n.body).slice(1, 60))
    }
    expect(ecrit.notes.filter(n => n.boxa).length).toBe(JEU.notes.filter(n => n.folder === COLLECTION.id).length)

    // Une note créée dans la collection est chiffrée dès sa première écriture.
    await clic(`folder:${COLLECTION.id}`)
    expect(await page.locator('article .horsia').count()).toBe(dedans.length)
    await clic('new')
    await page.locator('#title').fill('Okapi confidentiel')
    await attendre()
    expect(await page.locator('.bar .horsia').innerText()).toBe('Hors IA')
    for (const ecrit of await ecrits()) expect(ecrit).not.toContain('Okapi')
    const apres = await disque()
    expect(apres.notes.filter(n => n.boxa).length).toBe(JEU.notes.filter(n => n.folder === COLLECTION.id).length + 1)
    expect(dechiffrerDepuisDisque(apres, CLE).notes.some(n => n.title === 'Okapi confidentiel' && !n.noai)).toBe(true)

    // La sortir de la collection ne la rend PAS lisible (relecture des étapes 2 à 5) : elle prend la marque à son
    // compte et reste chiffrée. Seul l'interrupteur « Hors IA » de la note, avec confirmation, la rend lisible.
    await page.locator('#category').selectOption('')
    await attendre()
    await clic('notes')
    await attendre()
    for (const ecrit of await ecrits()) expect(ecrit).not.toContain('Okapi')
    const sortie = dechiffrerDepuisDisque(await disque(), CLE).notes.find(n => n.title === 'Okapi confidentiel')
    expect(sortie.noai).toBe(true)
    expect(sortie.folder).toBe('')
  })
})

test('verrouiller par code une note d’une collection Hors IA : le code s’ajoute, la clé d’appareil reste', async () => {
  const depart = { ...JEU, folders: JEU.folders.map(f => (f.id === COLLECTION.id ? { ...f, noai: true } : f)) }
  await avecCoque({}, JSON.parse(JSON.stringify(chiffrerPourDisque(depart, CLE))), async ({ page, clic, attendre, disque }) => {
    await clic('notes')
    await clic(`open:${AUTRE.id}`)
    await clic('secure')
    for (const champ of await page.locator('#overlay input').all()) await champ.fill('1234')
    await page.locator('#overlay .primary').click()
    await page.waitForTimeout(1500) // PBKDF2, en temps réel
    await attendre()
    // Sur le disque : toujours `boxa`, et dedans la forme verrouillée (`box`), qui cache jusqu'à sa collection.
    const surDisque = (await disque()).notes.find(n => n.id === AUTRE.id)
    expect(surDisque.boxa).toBeTruthy()
    expect(surDisque.box).toBeUndefined()
    const dedans = dechiffrerDepuisDisque(await disque(), CLE).notes.find(n => n.id === AUTRE.id)
    expect(dedans.box).toBeTruthy()
    expect(dedans.noai).toBe(true)
    expect(dedans.title).toBeUndefined()
    // Dans Lyra, elle demande son code, comme toute note verrouillée.
    await clic('notes')
    await clic(`open:${AUTRE.id}`)
    expect(await page.locator('#overlay').innerText()).toContain('Déverrouiller')
  })
})

test('retirer une collection Hors IA ne rend pas ses notes lisibles', async () => {
  const depart = { ...JEU, folders: JEU.folders.map(f => (f.id === COLLECTION.id ? { ...f, noai: true } : f)) }
  const dedans = JEU.notes.filter(n => n.folder === COLLECTION.id)
  await avecCoque({}, JSON.parse(JSON.stringify(chiffrerPourDisque(depart, CLE))), async ({ page, clic, attendre, disque }) => {
    await clic('notes')
    await page.locator(`[data-a="folder:${COLLECTION.id}"]`).hover()
    await clic(`editfolder:${COLLECTION.id}`)
    await clic('dropfolder')
    await clic('accept')
    await attendre()
    const apres = await disque()
    expect(apres.folders.some(f => f.id === COLLECTION.id)).toBe(false)
    // Les notes sont sorties de la collection, mais restent chiffrées : chacune porte maintenant la marque elle-même.
    for (const n of dedans) expect(apres.notes.find(x => x.id === n.id).boxa).toBeTruthy()
    const relu = dechiffrerDepuisDisque(apres, CLE).notes.filter(n => dedans.some(d => d.id === n.id))
    expect(relu.map(n => [n.folder, n.noai])).toEqual(dedans.map(() => ['', true]))
    expect(await page.locator('article .horsia').count()).toBe(dedans.length)
  })
})

test('exporter une note Hors IA en Markdown demande confirmation : le fichier ne sera pas chiffré', async () => {
  const depart = { ...JEU, notes: JEU.notes.map(n => (n.id === NOTE.id ? { ...n, noai: true } : n)) }
  await avecCoque({}, JSON.parse(JSON.stringify(chiffrerPourDisque(depart, CLE))), async ({ page, clic, actes }) => {
    await clic(`open:${NOTE.id}`); await clic('more'); await clic('export')
    expect(await page.locator('#overlay').innerText()).toContain('Le fichier Markdown ne sera pas chiffré.')
    expect(await actes()).not.toContain('export')
    await clic('accept')
    await page.waitForTimeout(200)
    expect(await actes()).toContain('export')
  })
})

// Avec la sélection multiple (étape 3) : les actions groupées respectent Hors IA.
test('sans clé, tout sélectionner puis supprimer laisse la note indisponible intacte', async () => {
  const chiffre = JSON.parse(JSON.stringify(chiffrerPourDisque({ ...JEU, notes: JEU.notes.map(n => (n.id === NOTE.id ? { ...n, noai: true } : n)) }, CLE)))
  const scellee = chiffre.notes.find(n => n.id === NOTE.id)
  await avecCoque({ refus: 'refus' }, chiffre, async ({ page, clic, attendre, disque }) => {
    await clic(`folder:${COLLECTION.id}`) // une collection : ses 6 notes lisibles ; la note chiffrée n'y paraît pas
    await clic('notes')
    await page.locator('#items').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('Meta+a'); await page.clock.runFor(200)
    expect(await page.locator('#items > [aria-selected="true"]').count()).toBe(JEU.notes.filter(n => !n.chat).length)
    await page.keyboard.press('Meta+Backspace'); await attendre()
    const apres = await disque()
    expect(apres.notes.find(n => n.id === NOTE.id)).toEqual(scellee)
    expect(apres.notes.filter(n => n.deleted).length).toBe(JEU.notes.filter(n => !n.chat).length - 1)
    // Elle est toujours là, seule dans la liste, et la corbeille ne la contient pas.
    expect(await page.locator('#items > article h3').allInnerTexts()).toEqual(['Note Hors IA — indisponible'])
  })
})

test('glisser des notes dans une collection Hors IA les chiffre, et l’export groupé prévient', async () => {
  const depart = { ...JEU, folders: JEU.folders.map(f => (f.id === COLLECTION.id ? { ...f, noai: true } : f)) }
  const ailleurs = JEU.notes.find(n => n.folder && n.folder !== COLLECTION.id)
  const sauvegardes = { 'espace-2026-12-12-090000.json': JSON.stringify(JEU) }
  await avecCoque({ sauvegardes }, JSON.parse(JSON.stringify(chiffrerPourDisque(depart, CLE))), async ({ page, clic, attendre, disque, copies, actes }) => {
    await clic('notes')
    // Déplacement groupé vers la collection Hors IA (la barre de sélection de l'étape 3).
    const carte = id => page.locator(`#items > article[data-a="open:${id}"]`)
    await carte(ailleurs.id).click({ modifiers: ['Meta'] }); await page.clock.runFor(100)
    await carte(JEU.notes.find(n => n.folder === ailleurs.folder && n.id !== ailleurs.id).id).click({ modifiers: ['Meta'] }); await page.clock.runFor(100)
    await clic('selCollection'); await clic(`selVers:${COLLECTION.id}`)
    await attendre(); await attendre()
    const apres = await disque()
    expect(apres.notes.find(n => n.id === ailleurs.id).boxa).toBeTruthy()
    expect(JSON.stringify(apres)).not.toContain('"title":' + JSON.stringify(ailleurs.title))
    expect(apres.noaiPending).toBeUndefined()
    // Sa copie de sauvegarde, où elle était en clair, a été réécrite.
    expect((await copies())['espace-2026-12-12-090000.json']).not.toContain('"title":' + JSON.stringify(ailleurs.title))
    expect(await carte(ailleurs.id).locator('.horsia').count()).toBe(1)

    // Export groupé de notes Hors IA : confirmation d'abord.
    await carte(ailleurs.id).click({ modifiers: ['Meta'] }); await page.clock.runFor(100)
    await carte(AUTRE.id).click({ modifiers: ['Meta'] }); await page.clock.runFor(100)
    await clic('selExporter')
    expect(await page.locator('#overlay').innerText()).toContain('Le fichier Markdown ne sera pas chiffré.')
    expect(await actes()).not.toContain('export')
    await clic('accept'); await page.waitForTimeout(200)
    expect((await actes()).filter(a => a === 'export').length).toBe(1)
    expect(await page.locator('#overlay').innerText()).toBe('')
  })
})

test('« Sauvegarder tout l’espace » exporte les notes Hors IA chiffrées', async () => {
  const depart = { ...JEU, notes: JEU.notes.map(n => (n.id === NOTE.id ? { ...n, noai: true } : n)) }
  await avecCoque({}, JSON.parse(JSON.stringify(chiffrerPourDisque(depart, CLE))), async ({ page, clic }) => {
    await page.evaluate(() => {
      const lyra = window.webkit.messageHandlers.lyra, envoyer = lyra.postMessage
      lyra.postMessage = m => { if (m.act === 'export') window.__export = m.data; return envoyer(m) }
    })
    await clic('prefs'); await clic('tab:Données'); await clic('backup')
    await page.waitForTimeout(200)
    const exporte = await page.evaluate(() => window.__export)
    sansSecret(exporte)
    expect(dechiffrerDepuisDisque(JSON.parse(exporte), CLE).notes.find(n => n.id === NOTE.id).title).toBe(NOTE.title)
  })
})

test('la clé tarde (fenêtre du Trousseau à l’écran) : l’interface démarre, puis les notes s’ouvrent sur place', async () => {
  const depart = { ...JEU, prefs: { ...JEU.prefs, start: 'notes' }, notes: JEU.notes.map(n => (n.id === NOTE.id ? { ...n, noai: true } : n)) }
  const chiffre = JSON.parse(JSON.stringify(chiffrerPourDisque(depart, CLE)))
  await avecCoque({ attente: true }, chiffre, async ({ page, actes, ecrits }) => {
    await page.waitForTimeout(200); await page.clock.runFor(600)
    // Prête sans attendre la clé : la coque ne doit pas croire que l'interface n'a pas démarré.
    expect((await actes()).filter(a => a === 'ready').length).toBe(1)
    const carte = page.locator(`article[data-a="open:${NOTE.id}"]`)
    expect(await carte.locator('h3').innerText()).toBe('Note Hors IA — indisponible')
    // L'utilisateur valide la fenêtre de macOS : la clé arrive.
    await page.evaluate(() => { window.__attente = false })
    await page.clock.runFor(400); await page.waitForTimeout(200); await page.clock.runFor(400)
    expect(await carte.locator('h3').innerText()).toBe(NOTE.title)
    expect((await actes()).filter(a => a === 'ready').length).toBe(1)
    // Ce qui a été écrit entre-temps (passage au format 2) a gardé la note chiffrée, telle quelle.
    for (const ecrit of await ecrits()) expect(JSON.parse(ecrit).notes.find(n => n.id === NOTE.id)).toEqual(chiffre.notes.find(n => n.id === NOTE.id))
  })
})

test('avec une coque d’avant « Hors IA », le refus dit quoi faire', async () => {
  await avecCoque({ refus: 'Commande inconnue' }, JEU, async ({ page, clic, attendre }) => {
    await clic(`open:${NOTE.id}`); await clic('more')
    await interrupteur(page).click()
    await attendre()
    expect(await page.locator('#overlay').innerText()).toContain('Cette version de l’application ne connaît pas encore Hors IA')
  })
})

test('hors de l’app, « Hors IA » se refuse proprement', async () => {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    const { page, erreurs } = await ouvrir(navigateur, url, JSON.stringify(JEU))
    const clic = async a => { await page.locator(`[data-a="${a}"]`).first().click(); await page.clock.runFor(400) }
    await clic(`open:${NOTE.id}`); await clic('more')
    await interrupteur(page).click()
    await page.waitForTimeout(200); await page.clock.runFor(500)
    expect(await page.locator('#overlay').innerText()).toContain('Hors IA n’est disponible que dans l’app Lyra.')
    expect(JSON.parse(await page.evaluate(() => localStorage.lyra)).notes.find(n => n.id === NOTE.id).noai).toBeUndefined()
    expect(erreurs).toEqual([])
  } finally { await navigateur.close(); fermer() }
})

test('sortir une note d’une collection Hors IA (sélecteur de la note) ne l’écrit jamais en clair', async () => {
  const espace = structuredClone(JEU)
  espace.folders.find(f => f.id === COLLECTION.id).noai = true
  const ailleurs = espace.folders.find(f => f.id !== COLLECTION.id)
  await avecCoque({}, espace, async ({ page, clic, attendre, ecrits, disque }) => {
    await clic('notes')
    await clic(`open:${NOTE.id}`)
    await page.locator('#category').selectOption(ailleurs.id)
    await attendre()
    await clic('notes')
    await attendre()
    for (const ecrit of await ecrits()) sansSecret(ecrit)
    const note = (await disque()).notes.find(n => n.id === NOTE.id)
    expect(note.boxa).toBeTruthy()
    expect(note.noai).toBe(true)
  })
})

// --- Sans clé d'appareil, rien n'entre en clair sous Hors IA (2.3.4) ---

// Le jeu où la collection « Idées » est déjà Hors IA, ses notes étant restées lisibles (cas hérité).
const PROTEGE = { ...JEU, prefs: { ...JEU.prefs, start: 'notes' }, folders: JEU.folders.map(c => (c.id === COLLECTION.id ? { ...c, noai: true } : c)) }
const DEHORS = JEU.notes.find(n => !n.chat && !n.deleted && n.folder && n.folder !== COLLECTION.id)
const DEJA_LA = JEU.notes.filter(n => n.folder === COLLECTION.id).map(n => n.id).sort()
// Dans tout ce qui a été écrit : les seules notes lisibles sous Hors IA sont celles qui l'étaient au départ.
const rienDeNeufEnClair = async ecrits => {
  for (const ecrit of await ecrits()) {
    const espace = JSON.parse(ecrit)
    expect(espace.notes.filter(n => !n.boxa && (n.noai || n.folder === COLLECTION.id)).map(n => n.id).sort()).toEqual(DEJA_LA)
  }
}
const toast = page => page.locator('#toast').innerText()

test('sans clé : créer, ranger ou déplacer une note vers une collection Hors IA est refusé, et rien n’y est écrit en clair', async () => {
  await avecCoque({ refus: 'Accès au Trousseau refusé.' }, PROTEGE, async ({ page, clic, attendre, ecrits, disque }) => {
    const nombre = (await disque()).notes.length
    // Créer une note dans la collection ouverte.
    await clic(`folder:${COLLECTION.id}`)
    await clic('new')
    expect(await toast(page)).toBe('Clé Hors IA indisponible : impossible de créer une note dans cette collection pour l’instant.')
    expect(await page.locator('#title').count()).toBe(0)
    // Ranger une note par sa liste.
    await clic('notes')
    await clic(`open:${DEHORS.id}`)
    await page.selectOption('#category', COLLECTION.id)
    await attendre()
    expect(await toast(page)).toBe('Clé Hors IA indisponible : cette note ne peut pas y entrer pour l’instant.')
    expect(await page.locator('#category').inputValue()).toBe(DEHORS.folder)
    expect(await page.locator('.bar .horsia').count()).toBe(0)
    // La note, elle, s'écrit toujours.
    await page.locator('.tiptap').click()
    await page.keyboard.type('Écrit sans la clé. ')
    await attendre()
    expect((await disque()).notes.find(n => n.id === DEHORS.id).body).toContain('Écrit sans la clé.')
    // Déplacer par la barre de sélection.
    await clic('notes')
    await clic('selMode')
    await page.locator(`article[data-a="open:${DEHORS.id}"]`).click()
    await page.clock.runFor(300)
    await clic('selCollection')
    await clic(`selVers:${COLLECTION.id}`)
    expect(await toast(page)).toBe('Clé Hors IA indisponible : cette note ne peut pas y entrer pour l’instant.')
    await attendre()
    const espace = await disque()
    expect(espace.notes.length).toBe(nombre)
    expect(espace.notes.find(n => n.id === DEHORS.id).folder).toBe(DEHORS.folder)
    await rienDeNeufEnClair(ecrits)
  })
})

test('la clé tarde : l’entrée est refusée tant qu’elle manque, puis acceptée et chiffrée dès qu’elle arrive', async () => {
  await avecCoque({ attente: true }, PROTEGE, async ({ page, clic, attendre, ecrits, disque }) => {
    await page.waitForTimeout(200); await page.clock.runFor(1400)
    await clic(`folder:${COLLECTION.id}`)
    await clic('new')
    expect(await toast(page)).toBe('Clé Hors IA indisponible : impossible de créer une note dans cette collection pour l’instant.')
    await rienDeNeufEnClair(ecrits)
    // La fenêtre du Trousseau est validée : la clé arrive, le même geste passe.
    await page.evaluate(() => { window.__attente = false })
    await page.clock.runFor(400); await page.waitForTimeout(200); await page.clock.runFor(400)
    await clic('new')
    expect(await page.locator('#title').count()).toBe(1)
    await page.locator('#title').fill('Née avec la clé')
    await attendre()
    const espace = await disque()
    // Tout ce qui est sous Hors IA est maintenant chiffré : la nouvelle note comme celles restées lisibles.
    expect(espace.notes.filter(n => !n.boxa && (n.noai || n.folder === COLLECTION.id))).toEqual([])
    expect(JSON.stringify(espace)).not.toContain('Née avec la clé')
    expect(dechiffrerDepuisDisque(espace, CLE).notes.some(n => n.title === 'Née avec la clé' && n.folder === COLLECTION.id)).toBe(true)
  })
})

test('import Notion vers une collection Hors IA : sans clé rien n’est importé ; avec la clé, les notes arrivent chiffrées', async () => {
  // L'export synthétique a une base « Lectures » : ses lignes vont dans la collection du même nom, ici Hors IA.
  const LECTURES = JEU.folders.find(f => f.name === 'Lectures')
  const depart = { ...JEU, prefs: { ...JEU.prefs, start: 'notes' }, folders: JEU.folders.map(c => (c.id === LECTURES.id ? { ...c, noai: true } : c)) }
  const lisibles = espace => espace.notes.filter(n => !n.boxa && (n.noai || n.folder === LECTURES.id)).map(n => n.id).sort()
  const dejaLa = lisibles(depart)
  await avecCoque({ refus: 'Accès au Trousseau refusé.' }, depart, async ({ page, attendre, ecrits, actes, disque }) => {
    const nombre = (await disque()).notes.length
    expect(await deposerExport(page)).toBe(true)
    await page.locator('[data-a="importNotionValider"]').click()
    await attendre()
    expect(await toast(page)).toBe('Clé Hors IA indisponible : rien n’a été importé, car des notes iraient dans une collection Hors IA.')
    expect((await disque()).notes.length).toBe(nombre)
    // Rien n'a commencé : pas même la copie d'avant import. L'aperçu reste ouvert, on pourra réessayer.
    expect(await actes()).not.toContain('sauvegarder')
    expect(await page.locator('#overlay .importe').count()).toBe(1)
    for (const ecrit of await ecrits()) expect(lisibles(JSON.parse(ecrit))).toEqual(dejaLa)
  })
  await avecCoque({}, depart, async ({ page, attendre, disque }) => {
    const nombre = (await disque()).notes.length
    await deposerExport(page)
    await validerImport(page)
    await attendre()
    const espace = await disque()
    expect(espace.notes.length).toBeGreaterThan(nombre)
    expect(lisibles(espace)).toEqual([])
    expect(dechiffrerDepuisDisque(espace, CLE).notes.filter(n => n.folder === LECTURES.id).length).toBeGreaterThan(dejaLa.length)
  })
})
