// La langue de l'interface, à l'écran (WebKit) : un espace neuf est en anglais, la langue se change dans les Réglages
// sans recharger, la coque est prévenue, et les écrans du cœur n'affichent plus de français quand l'espace est en anglais.
import { test, expect } from 'vitest'
import { webkit } from 'playwright'
import { servir, ouvrir } from './capturer.mjs'
import { espaceCoeur, CONVERSATION_VIDE } from '../jeux/espace-coeur.mjs'
import EN from '../../interface/src/i18n/en/index.js'

// Le jeu d'exemples complété (conversations, journal, corbeille, favori) : tests/jeux/espace-coeur.mjs.
const jeuComplet = espaceCoeur

// Relevé des erreurs dès le chargement : exceptions, promesses rejetées sans suite, console.error.
function ecouterErreurs() {
  window.__erreurs = []
  window.addEventListener('error', (e) => window.__erreurs.push('error : ' + e.message))
  window.addEventListener('unhandledrejection', (e) => window.__erreurs.push('rejet : ' + (e.reason?.message ?? e.reason)))
  const erreur = console.error
  console.error = (...a) => (window.__erreurs.push('console : ' + a.join(' ')), erreur.apply(console, a))
}

// Coque simulée : garde l'espace, note les messages reçus. `sansLang` : elle ne connaît pas l'acte « lang »,
// comme la coque 2.1.0 installée, et le refuse comme tout acte inconnu.
function fausseCoque(sansLang) {
  window.__actes = []
  window.webkit = { messageHandlers: { lyra: { postMessage: async ({ act, data, name }) => {
    window.__actes.push({ act, data: act === 'lang' ? data : undefined, name })
    if (act === 'read') return localStorage.lyra || ''
    if (act === 'write') { localStorage.lyra = data; return 'ok' }
    if (act === 'info') return JSON.stringify({ coque: '2.1.0', interface: '2.3.0', format: 2, precedente: null, historique: [] })
    if (act === 'majChercher') return ''
    if (act === 'lang' && sansLang) throw new Error('Commande inconnue')
    return 'ok'
  } } } }
}

async function avecLyra(espace, fn, { coque, sansLang = false } = {}) {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    const avant = `(${ecouterErreurs})();` + (coque ? `(${fausseCoque})(${sansLang});` : '')
    const { page, erreurs } = await ouvrir(navigateur, url, espace, { avant })
    const attendre = async (ms = 500) => { await page.waitForTimeout(40); await page.clock.runFor(ms) }
    const clic = async (a) => { await page.locator(`[data-a="${a}"]`).first().click(); await attendre() }
    const choisirLangue = async (lang) => { await page.locator('#overlay select[data-pref="lang"]').selectOption(lang); await attendre() }
    const texte = (s) => page.locator(s).first().innerText()
    const actesLang = async () => (await page.evaluate(() => window.__actes)).filter((a) => a.act === 'lang').map((a) => a.data)
    const langueEnregistree = () => page.evaluate(() => JSON.parse(localStorage.lyra).prefs.lang)
    await fn({ page, clic, attendre, choisirLangue, texte, actesLang, langueEnregistree })
    expect(erreurs).toEqual([])
    expect(await page.evaluate(() => window.__erreurs)).toEqual([])
  } finally { await navigateur.close(); fermer() }
}

test('un espace neuf s’ouvre en anglais : barre latérale, titres, langue de la page', async () => {
  await avecLyra(null, async ({ page, clic, texte, langueEnregistree }) => {
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('en')
    expect(await langueEnregistree()).toBe('en')
    const volet = await texte('aside')
    for (const libelle of ['New note', 'Search', 'Universe', 'All notes', 'Journal', 'Tasks', 'Conversations', 'Trash', 'Settings'])
      expect(volet).toContain(libelle)
    expect(await page.locator('aside h5').first().textContent()).toBe('Collections')
    expect(await page.locator('aside [data-a="addfolder"]').getAttribute('title')).toBe('Create a collection')
    for (const libelle of ['Nouvelle note', 'Rechercher', 'Toutes les notes', 'Tâches', 'Corbeille', 'Réglages']) expect(volet).not.toContain(libelle)
    expect(await texte('main h1')).toBe('My universe')
    await clic('notes'); expect(await texte('main h1')).toBe('All notes')
    await clic('tasks'); expect(await texte('main h1')).toBe('Tasks')
    await clic('trash'); expect(await texte('main h1')).toBe('Trash')
    await clic('prefs'); expect(await texte('#overlay h2')).toBe('Settings')
    expect(await page.locator('#overlay select[data-pref="lang"]').inputValue()).toBe('en')
    expect(await page.locator('#universe').getAttribute('placeholder')).toBe('My universe')
  })
})

test('un espace d’avant la traduction s’ouvre en français', async () => {
  await avecLyra(jeuComplet(), async ({ page, clic, texte }) => {
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('fr')
    expect(await texte('main h1')).toBe('Mon univers')
    await clic('notes')
    expect(await texte('main h1')).toBe('Toutes les notes')
    expect(await texte('aside [data-a="trash"]')).toBe('Corbeille')
    await clic('prefs')
    expect(await texte('#overlay .options .pref')).toContain('Langue')
    expect(await page.locator('#overlay select[data-pref="lang"]').inputValue()).toBe('fr')
  })
})

test('passer en français puis revenir en anglais depuis les Réglages redessine tout, sans recharger', async () => {
  await avecLyra(jeuComplet('en'), async ({ page, clic, choisirLangue, texte, langueEnregistree }) => {
    await page.evaluate(() => { window.__temoin = 'même page' })
    await clic('notes')
    await clic('prefs')
    expect(await texte('#overlay h2')).toBe('Settings')

    await choisirLangue('fr')
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('fr')
    expect(await texte('aside [data-a="notes"]')).toBe('Toutes les notes')
    expect(await texte('aside [data-a="trash"]')).toBe('Corbeille')
    expect(await texte('main h1')).toBe('Toutes les notes')
    expect(await texte('main .top .primary')).toBe('Nouvelle note')
    expect(await texte('#overlay h2')).toBe('Réglages')
    expect(await texte('#overlay .tabs .chosen')).toBe('Apparence')
    expect(await texte('#overlay .options .pref')).toContain('Langue')
    expect(await langueEnregistree()).toBe('fr')

    await choisirLangue('en')
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('en')
    expect(await texte('aside [data-a="notes"]')).toBe('All notes')
    expect(await texte('aside [data-a="trash"]')).toBe('Trash')
    expect(await texte('main h1')).toBe('All notes')
    expect(await texte('main .top .primary')).toBe('New note')
    expect(await texte('#overlay h2')).toBe('Settings')
    expect(await texte('#overlay .tabs .chosen')).toBe('Appearance')
    expect(await texte('#overlay .options .pref')).toContain('Language')
    expect(await langueEnregistree()).toBe('en')
    expect(await page.evaluate(() => window.__temoin)).toBe('même page')
  })
})

test('la langue change aussi depuis l’Univers et depuis une note ouverte, qui reste ouverte', async () => {
  await avecLyra(jeuComplet(), async ({ page, clic, choisirLangue, texte }) => {
    // Depuis l'Univers : la carte est redessinée, le nom par défaut de l'univers suit la langue.
    await clic('prefs')
    await choisirLangue('en')
    expect(await page.locator('main canvas').count()).toBe(1)
    expect(await texte('main h1')).toBe('My universe')
    expect(await texte('aside [data-a="space"]')).toBe('Universe')
    expect(await texte('#overlay h2')).toBe('Settings')
    await clic('close')
    // Depuis une conversation ouverte.
    await clic('chats')
    await page.locator('#items article', { hasText: 'Fil du matin' }).click()
    await page.clock.runFor(500)
    await clic('prefs')
    await choisirLangue('fr')
    expect(await page.locator('#title').inputValue()).toBe('Fil du matin')
    expect(await texte('main .messages .bubble')).toContain('Premier message du fil')
    expect(await texte('aside [data-a="chats"]')).toBe('Conversations')
    expect(await texte('aside [data-a="trash"]')).toBe('Corbeille')
    expect(await texte('#overlay h2')).toBe('Réglages')
  })
})

test('« Réinitialiser les réglages » garde la langue de l’espace', async () => {
  for (const [lang, titre, nom] of [['en', 'Settings', 'My universe'], ['fr', 'Réglages', 'Mon univers']])
    await avecLyra(jeuComplet(lang), async ({ page, clic, texte, attendre, langueEnregistree }) => {
      await clic('prefs')
      await page.locator('#universe').fill('Atlas')
      await page.locator('#overlay select[data-pref="theme"]').selectOption('Papier')
      await attendre()
      await clic('default')
      expect(await texte('#overlay h2')).toBe(titre)
      expect(await page.locator('#overlay select[data-pref="theme"]').inputValue()).toBe('Nuit')
      expect(await page.locator('#overlay select[data-pref="lang"]').inputValue()).toBe(lang)
      expect(await texte('main h1')).toBe(nom)
      expect(await langueEnregistree()).toBe(lang)
    })
})

test('la coque est prévenue de la langue au démarrage et à chaque changement', async () => {
  await avecLyra(jeuComplet(), async ({ page, clic, choisirLangue, attendre, actesLang, texte }) => {
    expect(await actesLang()).toEqual(['fr'])
    await clic('prefs')
    await choisirLangue('en')
    expect(await actesLang()).toEqual(['fr', 'en'])
    await choisirLangue('fr')
    expect(await actesLang()).toEqual(['fr', 'en', 'fr'])
    // Restaurer une sauvegarde faite en anglais : l'espace restauré a sa langue, la coque l'apprend.
    await clic('tab:Données')
    const choix = page.waitForEvent('filechooser')
    await clic('load')
    await (await choix).setFiles({ name: 'Lyra-sauvegarde.json', mimeType: 'application/json', buffer: Buffer.from(jeuComplet('en')) })
    await page.waitForTimeout(300); await attendre()
    await page.locator('#overlay .actions button').last().click()
    await page.waitForTimeout(300); await attendre(800)
    expect(await actesLang()).toEqual(['fr', 'en', 'fr', 'en'])
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('en')
    expect(await texte('aside [data-a="trash"]')).toBe('Trash')
  }, { coque: true })
})

test('la coque 2.1.0 ne connaît pas l’acte « lang » : son refus ne produit ni message ni erreur', async () => {
  await avecLyra(jeuComplet(), async ({ page, clic, choisirLangue, actesLang, texte }) => {
    expect(await actesLang()).toEqual(['fr'])
    expect(await texte('main h1')).toBe('Mon univers')
    await clic('notes')
    await clic('prefs')
    await choisirLangue('en')
    expect(await actesLang()).toEqual(['fr', 'en'])
    expect(await texte('main h1')).toBe('All notes')
    expect(await texte('#overlay h2')).toBe('Settings')
    expect(await page.locator('#toast').innerText()).toBe('')
    expect(await page.locator('#error').innerText()).toBe('')
    // avecLyra vérifie en sortant qu'aucune erreur n'a été relevée (exception, promesse rejetée, console.error).
  }, { coque: true, sansLang: true })
})

test('fichier illisible au démarrage : l’écran de récupération remplace le bandeau d’erreur, dans la langue du système faute d’espace ouvert', async () => {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    // Le banc se présente comme un système en français (locale fr-FR) ; le fichier ne dit rien de sa langue.
    const { page } = await ouvrir(navigateur, url, 'ceci n’est pas un espace')
    expect(await page.locator('#error').innerText()).toBe('')
    expect(await page.locator('.recup h1').innerText()).toBe('Lyra n’arrive pas à lire tes notes')
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('fr')
    // Rien n'a été écrit par-dessus le fichier.
    expect(await page.evaluate(() => localStorage.lyra)).toBe('ceci n’est pas un espace')
  } finally { await navigateur.close(); fermer() }
})

// --- Plus de texte français de l'interface quand l'espace est en anglais ---

// Morceaux d'écran qui appartiennent à un autre chantier de la 2.3 (traduits et vérifiés par lui) :
const AUTRES_CHANTIERS = [
  '.espaces', // sélecteur « Notes | IA » de la barre latérale (espace IA)
  '[data-a="selMode"]', '[data-a="selTout"]', // sélection multiple dans les listes (notes)
  '.horsia', '.horsia-choix', // pastille et interrupteur « Hors IA » (notes)
].join(',')

// Tous les textes visibles d'un écran : nœuds de texte, infobulles, libellés d'accessibilité, textes d'aide.
function releverTextes([racines, exclus]) {
  const textes = []
  for (const racine of document.querySelectorAll(racines)) {
    const marcheur = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT)
    for (let n; (n = marcheur.nextNode()); ) {
      const t = n.textContent.trim()
      if (t && !n.parentElement.closest(exclus)) textes.push(t)
    }
    for (const e of racine.querySelectorAll('[title],[aria-label],[placeholder]'))
      if (!e.closest(exclus)) for (const a of ['title', 'aria-label', 'placeholder']) e.getAttribute(a) && textes.push(e.getAttribute(a))
  }
  return textes
}

// Ce que l'utilisateur a écrit : titres, noms de collections, étiquettes, texte des notes et des messages.
function contenuUtilisateur() {
  const espace = JSON.parse(localStorage.lyra)
  const texteDe = (html) => { const t = document.createElement('template'); t.innerHTML = (html || '').replace(/<\/(p|h.|li|pre|td|th)>/g, ' '); return t.content.textContent }
  return {
    exacts: [...espace.notes.map((n) => n.title), ...espace.folders.map((f) => f.name), ...espace.notes.flatMap((n) => (n.tags || []).map((e) => '#' + e)), espace.prefs.name],
    corps: espace.notes.map((n) => (n.chat ? n.msgs.map((m) => m.text).join(' ') : texteDe(n.body))),
  }
}

// Les écrans du cœur, parcourus dans une même page. Chaque étape rend la liste des zones à relever.
const TOUT = 'aside, main, #overlay, #toast'
const ECRANS = [
  ['toutes les notes (grille)', async ({ clic }) => { await clic('notes'); return TOUT }],
  ['toutes les notes (lignes)', async ({ clic }) => { await clic('view'); return TOUT }],
  ['filtre sans résultat', async ({ page, attendre }) => { await page.locator('#find').fill('zzzz'); await attendre(); return TOUT }],
  ['collection ouverte', async ({ page, clic, attendre }) => { await clic('view'); await page.locator('aside .folder button.nav').first().click(); await attendre(); return TOUT }],
  ['journal', async ({ clic }) => { await clic('daily'); return TOUT }],
  ['tâches', async ({ clic }) => { await clic('tasks'); return TOUT }],
  ['conversations', async ({ clic }) => { await clic('chats'); return TOUT }],
  // La page d'une conversation appartient au chantier « notes » ; le fil de messages est au cœur.
  ['conversation vide', async ({ clic }) => { await clic(`open:${CONVERSATION_VIDE}`); return 'aside, main .messages' }],
  ['conversation avec un message', async ({ page, attendre }) => { await page.locator('main textarea').fill('Un message'); await page.locator('[data-a="send"]').click(); await attendre(); return 'aside, main .messages' }],
  ['supprimer un message', async ({ clic }) => { await clic('delmsg:0'); return '#overlay' }],
  ['corbeille', async ({ clic }) => { await clic('close'); await clic('trash'); return TOUT }],
  ['suppression définitive', async ({ page, attendre }) => { await page.locator('#items [data-a^="purge:"]').first().click(); await attendre(); return TOUT }],
  ['corbeille vide', async ({ clic }) => { await clic('accept'); return TOUT }],
  ['recherche', async ({ page, clic, attendre }) => { await clic('search'); await page.locator('#query').fill('carte'); await attendre(); return TOUT }],
  ['recherche sans résultat', async ({ page, attendre }) => { await page.locator('#query').fill('zzzz'); await attendre(); return TOUT }],
  ['nouvelle collection', async ({ clic }) => { await clic('close'); await clic('addfolder'); return TOUT }],
  ['collection sans nom', async ({ clic }) => { await clic('folderSave'); return TOUT }],
  ['modifier la collection', async ({ page, clic, attendre }) => { await clic('close'); await page.locator('aside [data-a^="editfolder:"]').first().dispatchEvent('click'); await attendre(); return TOUT }],
  ['retirer la collection', async ({ clic }) => { await clic('dropfolder'); return TOUT }],
  ['Réglages → Apparence', async ({ clic }) => { await clic('close'); await clic('prefs'); await clic('tab:Apparence'); return TOUT }],
  ['Réglages → Écriture', async ({ clic }) => { await clic('tab:Écriture'); return TOUT }],
  ['Réglages → Confidentialité', async ({ clic }) => { await clic('tab:Confidentialité'); return TOUT }],
  ['Réglages → Données', async ({ clic }) => { await clic('tab:Données'); return TOUT }],
  ['retirer les exemples', async ({ clic }) => { await clic('clearDemo'); return '#overlay' }],
  ['Réglages → Mises à jour', async ({ clic }) => { await clic('close'); await clic('prefs'); await clic('tab:Mises à jour'); return TOUT }],
]

async function parcourir(lang) {
  const releve = {}
  await avecLyra(jeuComplet(lang), async (lyra) => {
    for (const [nom, etape] of ECRANS) {
      const racines = await etape(lyra)
      releve[nom] = { textes: await lyra.page.evaluate(releverTextes, [racines, AUTRES_CHANTIERS]), contenu: await lyra.page.evaluate(contenuUtilisateur) }
    }
  })
  return releve
}

// Un texte qui ne dépend pas de la langue : sans lettre, raccourci clavier, nom propre, mot identique dans les deux langues
// (le dictionnaire le dit), compte d'un mot identique (« 3 notes »).
const NEUTRES = new Set(['Lyra', 'Inter', 'Georgia', 'Menlo', 'Helvetica', 'English', 'Français'])
const neutre = (t) =>
  !/\p{L}/u.test(t) || /^⌘ .$/u.test(t) || NEUTRES.has(t) || EN[t] === t || /^\d+ (notes?|conversations?|minutes?)$/.test(t) || /^#[0-9a-f]{6}$/.test(t)

test('en anglais, les écrans du cœur n’affichent plus de texte français de l’interface', async () => {
  const fr = await parcourir('fr'), en = await parcourir('en')
  const restes = []
  for (const [nom] of ECRANS) {
    const { textes, contenu } = en[nom]
    const duContenu = (t) => contenu.exacts.includes(t) || contenu.corps.some((c) => c.includes(t)) || t.split(' ').every((mot) => contenu.exacts.includes(mot))
    // Un texte affiché à l'identique dans les deux langues est soit du contenu, soit un texte neutre ; sinon il n'est pas traduit.
    for (const t of new Set(textes)) if (fr[nom].textes.includes(t) && !neutre(t) && !duContenu(t)) restes.push(`${nom} : ${JSON.stringify(t)}`)
    // Et aucun texte affiché n'est une clé du dictionnaire restée en français.
    for (const t of new Set(textes)) if (EN[t] !== undefined && EN[t] !== t && !duContenu(t)) restes.push(`${nom} : ${JSON.stringify(t)} (clé du dictionnaire)`)
    // L'écran a bien changé de langue : il montre des textes que le français ne montre pas.
    expect(textes.filter((t) => !fr[nom].textes.includes(t)).length, nom).toBeGreaterThan(0)
  }
  expect(restes).toEqual([])
  // Quelques libellés attendus, pour que le test ne passe pas à vide.
  expect(en['toutes les notes (grille)'].textes).toEqual(expect.arrayContaining(['All notes', 'New note', 'Filter…', 'Last modified', 'Trash', 'Settings', 'Favorites']))
  expect(en['tâches'].textes).toEqual(expect.arrayContaining(['Tasks', 'New list', 'To do', 'Done', 'Complete task']))
  expect(en['corbeille'].textes).toEqual(expect.arrayContaining(['Trash', '1 item', 'Restore', 'Delete permanently']))
  expect(en['corbeille vide'].textes).toContain('Trash is empty')
  expect(en['recherche'].textes).toEqual(expect.arrayContaining(['Search', 'Note, conversation, keyword…', 'Close']))
  expect(en['conversation vide'].textes).toEqual(expect.arrayContaining(['A thread for your thoughts', 'Messages stay on this device.']))
  expect(en['collection sans nom'].textes).toContain('Choose a name')
  expect(en['Réglages → Apparence'].textes).toEqual(expect.arrayContaining(['Settings', 'Appearance', 'Writing', 'Privacy', 'Data', 'Updates', 'Language', 'Theme', 'Night', 'On launch']))
  expect(en['Réglages → Mises à jour'].textes).toContain('Updates are unavailable outside the app.')
  // En français, les mêmes écrans gardent leurs libellés de toujours.
  expect(fr['toutes les notes (grille)'].textes).toEqual(expect.arrayContaining(['Toutes les notes', 'Nouvelle note', 'Filtrer…', 'Corbeille', 'Réglages', 'Favoris']))
  expect(fr['Réglages → Apparence'].textes).toEqual(expect.arrayContaining(['Réglages', 'Apparence', 'Langue', 'Thème', 'Nuit', 'Au lancement']))
})
