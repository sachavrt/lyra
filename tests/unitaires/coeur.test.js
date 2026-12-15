// @vitest-environment jsdom
// Chantier « cœur » de la 2.3 : la langue se choisit dans les Réglages, et les écrans du cœur se disent en anglais
// sans que les valeurs enregistrées ni les identifiants changent.
import { test, expect, beforeAll, beforeEach, vi } from 'vitest'

let etat, reglages, navigation, volet, acces, liste, taches, recherche, misesajour, enregistrement, collections, conversation
let REGLAGES_DEFAUT, coeur

// Coque simulée : note chaque message reçu. Elle peut refuser l'acte « lang », comme la coque 2.1.0 qui ne le connaît pas.
const actes = []
let refuserLang = false
let refuserEcriture = false

const ID = (n) => n.toString(16).padStart(24, '0')
const note = (n, plus = {}) => ({ id: ID(n), title: 'Titre ' + n, tags: [], body: '<p>corps ' + n + '</p>', folder: '', edited: 1000 + n, ...plus })
const un = (s) => document.querySelector(s)
const tous = (s) => [...document.querySelectorAll(s)]
const texte = (s) => un(s).textContent

beforeAll(async () => {
  document.body.innerHTML = '<aside></aside><main></main><div id="overlay"></div><div id="toast"></div><div id="error"></div>'
  window.webkit = { messageHandlers: { lyra: { postMessage: async ({ act, data, name }) => {
    actes.push({ act, data, name })
    if (act === 'lang' && refuserLang) throw 'Commande inconnue'
    if (act === 'write' && refuserEcriture) throw 'disque plein'
    if (act === 'info') return JSON.stringify({ coque: '2.2.0', interface: '2.3.0', format: 2, precedente: '2.2.3', historique: [] })
    if (act === 'majChercher' || act === 'read') return ''
    return 'ok'
  } } } }
  ;({ etat } = await import('../../interface/src/etat.js'))
  navigation = await import('../../interface/src/vues/navigation.js')
  reglages = await import('../../interface/src/reglages.js')
  volet = await import('../../interface/src/vues/volet.js')
  acces = await import('../../interface/src/donnees/acces.js')
  liste = await import('../../interface/src/vues/liste.js')
  taches = await import('../../interface/src/vues/taches.js')
  recherche = await import('../../interface/src/vues/recherche.js')
  misesajour = await import('../../interface/src/misesajour.js')
  enregistrement = await import('../../interface/src/donnees/enregistrement.js')
  collections = await import('../../interface/src/vues/collections.js')
  conversation = await import('../../interface/src/vues/conversation.js')
  ;({ REGLAGES_DEFAUT } = await import('../../interface/src/donnees/exemples.js'))
  coeur = (await import('../../interface/src/i18n/en/coeur.js')).default
})

function espace(lang) {
  const { lang: _, ...prefs } = REGLAGES_DEFAUT
  etat.espace = {
    version: 2,
    folders: [{ id: ID(900), name: 'Carnet', color: '#ab8aff' }],
    projects: [],
    prefs: { ...prefs, lang },
    notes: [
      note(1, { folder: ID(900), fav: true }),
      note(2, { body: '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><div><p>arroser</p></div></li><li data-type="taskItem" data-checked="true"><div><p>semer</p></div></li></ul>' }),
      note(3, { title: '', body: '' }),
      note(4, { deleted: true }),
      note(5, { chat: true, msgs: [], body: '' }),
      note(6, { day: '2026-12-13' }),
    ],
  }
  etat.prefs = etat.espace.prefs
  etat.note = null
  etat.cleNote = null
  etat.ongletReglages = 'Apparence'
  etat.presentation = 'grid'
  navigation.allerA('notes')
}
const fr = () => espace('fr')
const en = () => espace('en')

beforeEach(() => {
  actes.length = 0
  refuserLang = false
  refuserEcriture = false
  un('#toast').textContent = ''
  un('#error').textContent = ''
})

const choisirLangue = (lang) => {
  const choix = un('#overlay select[data-pref="lang"]')
  choix.value = lang
  reglages.reglageChange(choix)
}

// --- Le sélecteur de langue ---

test('Réglages → Apparence commence par le choix de la langue', () => {
  fr()
  navigation.executer('prefs')
  const premier = un('#overlay .options').firstElementChild
  expect(premier.className).toBe('pref')
  expect(premier.firstChild.textContent).toBe('Langue')
  expect([...premier.querySelectorAll('select[data-pref="lang"] option')].map((o) => [o.value, o.textContent, o.selected])).toEqual([
    ['en', 'English', false],
    ['fr', 'Français', true],
  ])
  en()
  navigation.executer('prefs')
  expect(un('#overlay .options').firstElementChild.firstChild.textContent).toBe('Language')
  expect(un('#overlay select[data-pref="lang"]').value).toBe('en')
})

test('changer de langue redessine tout de suite la barre latérale, la vue et les Réglages, restés ouverts', async () => {
  fr()
  navigation.executer('prefs')
  expect(texte('aside [data-a="notes"]')).toBe('Toutes les notes')
  choisirLangue('en')
  expect(etat.prefs.lang).toBe('en')
  expect(document.documentElement.lang).toBe('en')
  expect(texte('aside [data-a="notes"]')).toBe('All notes')
  expect(texte('aside [data-a="trash"]')).toBe('Trash')
  expect(texte('main h1')).toBe('All notes')
  expect(etat.genreFenetre).toBe('prefs')
  expect(texte('#overlay h2')).toBe('Settings')
  expect(texte('#overlay .tabs .chosen')).toBe('Appearance')
  expect(un('#overlay .tabs .chosen').dataset.a).toBe('tab:Apparence')
  expect(un('#overlay select[data-pref="lang"]').value).toBe('en')
  expect(actes.filter((a) => a.act === 'lang').map((a) => a.data)).toEqual(['en'])
  // L'espace est enregistré avec sa nouvelle langue.
  await enregistrement.ecrireMaintenant()
  expect(JSON.parse(actes.findLast((a) => a.act === 'write').data).prefs.lang).toBe('en')

  choisirLangue('fr')
  expect(etat.prefs.lang).toBe('fr')
  expect(document.documentElement.lang).toBe('fr')
  expect(texte('aside [data-a="notes"]')).toBe('Toutes les notes')
  expect(texte('main h1')).toBe('Toutes les notes')
  expect(texte('#overlay h2')).toBe('Réglages')
  expect(texte('#overlay .tabs .chosen')).toBe('Apparence')
  expect(actes.filter((a) => a.act === 'lang').map((a) => a.data)).toEqual(['en', 'fr'])
})

test('une note ouverte reste ouverte quand la langue change', () => {
  fr()
  navigation.executer('open', ID(5))
  navigation.executer('prefs')
  choisirLangue('en')
  expect(etat.note.id).toBe(ID(5))
  expect(etat.genreFenetre).toBe('prefs')
  expect(texte('aside [data-a="chats"]')).toBe('Conversations')
  expect(texte('aside [data-a="trash"]')).toBe('Trash')
})

test('la coque 2.1.0 refuse l’acte « lang » : ni message à l’écran, ni erreur', async () => {
  fr()
  refuserLang = true
  const rejets = []
  const noter = (raison) => rejets.push(raison)
  process.on('unhandledRejection', noter)
  const console_ = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    navigation.executer('prefs')
    choisirLangue('en')
    await new Promise((ok) => setTimeout(ok, 30))
    expect(actes.some((a) => a.act === 'lang' && a.data === 'en')).toBe(true)
    expect(etat.prefs.lang).toBe('en')
    expect(texte('#toast')).toBe('')
    expect(texte('#error')).toBe('')
    expect(console_).not.toHaveBeenCalled()
    expect(rejets).toEqual([])
  } finally {
    process.off('unhandledRejection', noter)
    console_.mockRestore()
  }
})

test('appliquerLangue pose la langue de la page et prévient la coque (démarrage, restauration)', () => {
  en()
  document.documentElement.lang = ''
  reglages.appliquerLangue()
  expect(document.documentElement.lang).toBe('en')
  expect(actes.filter((a) => a.act === 'lang').map((a) => a.data)).toEqual(['en'])
})

test('le nom par défaut de l’univers suit la langue ; un nom saisi ne se traduit jamais', () => {
  fr()
  expect(etat.prefs.name).toBe('Mon univers')
  navigation.executer('prefs')
  choisirLangue('en')
  expect(etat.prefs.name).toBe('My universe')
  expect(un('#universe').placeholder).toBe('My universe')
  choisirLangue('fr')
  expect(etat.prefs.name).toBe('Mon univers')
  expect(un('#universe').placeholder).toBe('Mon univers')

  etat.prefs.name = 'Atlas'
  choisirLangue('en')
  expect(etat.prefs.name).toBe('Atlas')
  expect(un('#universe').value).toBe('Atlas')
  // Champ vidé : le nom de repli est celui de la langue courante.
  un('#universe').value = ''
  un('#universe').oninput({ target: un('#universe') })
  expect(etat.prefs.name).toBe('My universe')
})

// --- Valeurs enregistrées et identifiants : seul le libellé change ---

test('les onglets, thèmes et vues gardent leurs identifiants ; seul le libellé est traduit', () => {
  en()
  navigation.executer('prefs')
  expect(tous('#overlay .tabs button').map((b) => [b.dataset.a, b.textContent])).toEqual([
    ['tab:Apparence', 'Appearance'],
    ['tab:Écriture', 'Writing'],
    ['tab:Confidentialité', 'Privacy'],
    ['tab:Données', 'Data'],
    ['tab:Mises à jour', 'Updates'],
  ])
  expect(tous('#overlay select[data-pref="theme"] option').map((o) => [o.value, o.textContent])).toEqual([
    ['Nuit', 'Night'],
    ['Graphite', 'Graphite'],
    ['Papier', 'Paper'],
  ])
  expect(tous('#overlay select[data-pref="start"] option').map((o) => [o.value, o.textContent])).toEqual([
    ['space', 'Universe'],
    ['notes', 'All notes'],
    ['daily', 'Journal'],
    ['tasks', 'Tasks'],
    ['chats', 'Conversations'],
  ])
  expect(volet.VUES.map((v) => v[2])).toEqual(['Univers', 'Toutes les notes', 'Journal', 'Tâches', 'Conversations'])
  // Choisir un thème en anglais enregistre la valeur de toujours.
  const theme = un('#overlay select[data-pref="theme"]')
  theme.value = 'Papier'
  reglages.reglageChange(theme)
  expect(etat.prefs.theme).toBe('Papier')
  expect(document.documentElement.dataset.theme).toBe('Papier')
})

test('chaque onglet des Réglages se dit en anglais', async () => {
  en()
  const onglet = (nom) => {
    navigation.executer('tab', nom)
    return un('#overlay .options').textContent
  }
  expect(onglet('Apparence')).toMatch(/Language.*Universe name.*Theme.*Accent.*On launch.*Sidebar.*Reset settings/s)
  expect(onglet('Écriture')).toMatch(/Font.*Text size.*Page width.*Line spacing.*Spell check.*The best ideas often start with a question\./s)
  expect(onglet('Confidentialité')).toMatch(/Lock when leaving Lyra.*Idle time before locking.*The padlock protects.*Turn on FileVault on your Mac\./s)
  expect(onglet('Données')).toMatch(/^6 items in this local space, including the trash\..*Back up the whole space.*Restore a backup.*Import Markdown or text files.*Import a Notion export.*Show the file in Finder/s)
  expect(onglet('Mises à jour')).toBe('Checking…')
  await new Promise((ok) => setTimeout(ok, 10))
  expect(un('#maj').textContent).toMatch(/Version 2\.3\.0.*Lyra is up to date\..*Check for updates.*Go back to the previous version \(2\.2\.3\)/s)
})

test('la section Mises à jour en anglais : mise à jour disponible, historique, hors de l’app', () => {
  en()
  const html = misesajour.sectionMisesAJour({ horsApp: false, coque: '2.2.0', interface: '2.3.0', precedente: null,
    disponible: { version: '2.3.1', nouveautes: ['Shapes'] }, historique: [{ version: '2.3.0', date: '2026-12-15', nouveautes: ['English'] }] })
  expect(html).toContain('<b>Lyra 2.3.1 is available</b>')
  expect(html).toContain('Your notes are backed up before installing.')
  expect(html).toContain('Install update')
  expect(html).toContain('>Go back to the previous version</button>')
  expect(html).toContain('<h5>History</h5>')
  expect(misesajour.sectionMisesAJour({ horsApp: true })).toBe('<p>Updates are unavailable outside the app.</p>')
})

// --- Les écrans du cœur ---

test('la barre latérale en anglais', () => {
  en()
  const aside = un('aside')
  expect(texte('aside [data-a="new"]')).toBe('New note ⌘ N')
  expect(texte('aside [data-a="search"]')).toBe('Search ⌘ K')
  expect(texte('aside [data-a="prefs"]')).toBe('Settings ⌘ ,')
  expect(tous('aside .scrollNav > button.nav').slice(1, 6).map((b) => b.textContent)).toEqual(['Universe', 'All notes', 'Journal', 'Tasks', 'Conversations'])
  expect(tous('aside h5').map((h) => h.textContent)).toEqual(['Collections', 'Favorites'])
  expect(un('aside [data-a="sidebar"]').title).toBe('Hide sidebar')
  expect(un('aside [data-a="addfolder"]').title).toBe('Create a collection')
  expect(un('aside [data-a="editfolder:' + ID(900) + '"]').title).toBe('Edit collection')
  // Ce que l'utilisateur a écrit ne se traduit pas.
  expect(aside.textContent).toContain('Carnet')
  expect(aside.textContent).toContain('Titre 1')
})

test('les listes en anglais : toutes les notes, journal, conversations, corbeille', () => {
  en()
  expect(texte('main h1')).toBe('All notes')
  expect(texte('main .top small')).toBe('4 notes')
  expect(texte('main .top .primary')).toBe('New note')
  expect(un('#find').placeholder).toBe('Filter…')
  expect(tous('main select[data-pref="sort"] option').map((o) => [o.value, o.textContent])).toEqual([['date', 'Last modified'], ['name', 'Title A–Z']])
  expect(un('main [data-a="view"]').title).toBe('Change layout')
  expect(tous('#items article h3').map((h) => h.textContent)).toContain('Untitled')
  expect(tous('#items article p').map((p) => p.textContent)).toContain('Empty page')
  expect(tous('#items article header small').map((s) => s.textContent).sort()).toEqual(['Carnet', 'Journal', 'Note', 'Note'])

  navigation.allerA('daily')
  expect(texte('main h1')).toBe('Journal')
  expect(texte('main .top .primary')).toBe('Write entry')

  navigation.allerA('chats')
  expect(texte('main h1')).toBe('Conversations')
  expect(texte('main .top small')).toBe('1 conversation')
  expect(texte('main .top .primary')).toBe('New conversation')
  expect(texte('#items article header small')).toBe('Conversation')

  navigation.allerA('trash')
  expect(texte('main h1')).toBe('Trash')
  expect(texte('main .top small')).toBe('1 item')
  expect(texte('#items [data-a="restore:' + ID(4) + '"]')).toBe('Restore')
  expect(un('#items [data-a="purge:' + ID(4) + '"]').title).toBe('Delete permanently')
  etat.espace.notes = etat.espace.notes.filter((n) => !n.deleted)
  navigation.allerA('trash')
  expect(texte('#items .empty h2')).toBe('Trash is empty')

  etat.espace.notes = []
  navigation.allerA('notes')
  expect(texte('#items .empty h2')).toBe('Nothing here yet')
  etat.filtreTexte = 'introuvable'
  liste.dessinerCartes()
  expect(texte('#items .empty h2')).toBe('No results')
})

test('les titres de repli en anglais, et toujours en français', () => {
  en()
  expect(acces.titreDe({ title: '' })).toBe('Untitled')
  expect(acces.titreDe({ box: {}, title: '' })).toBe('Private note')
  expect(acces.titreDe({ box: {}, chat: true })).toBe('Private conversation')
  expect(acces.titreDe({ boxa: {} })).toBe('Off AI note — unavailable')
  expect(acces.titreDe({ boxa: {}, chat: true })).toBe('Off AI conversation — unavailable')
  expect(acces.titreDe({ title: 'Mon titre' })).toBe('Mon titre')
  fr()
  expect(acces.titreDe({ title: '' })).toBe('Sans titre')
  expect(acces.titreDe({ box: {} })).toBe('Note privée')
  expect(acces.titreDe({ box: {}, chat: true })).toBe('Conversation privée')
  expect(acces.titreDe({ boxa: {} })).toBe('Note Hors IA — indisponible')
  expect(acces.titreDe({ boxa: {}, chat: true })).toBe('Conversation Hors IA — indisponible')
})

test('la recherche en anglais', () => {
  en()
  navigation.executer('search')
  expect(texte('#overlay h2')).toBe('Search')
  expect(un('#query').placeholder).toBe('Note, conversation, keyword…')
  expect(un('#overlay [data-a="close"]').title).toBe('Close')
  un('#query').value = 'introuvable'
  un('#query').oninput()
  expect(texte('#overlay .results')).toBe('No results')
  expect(recherche.ligneResultat({ id: ID(7), box: {}, tags: [] })).toContain('Passcode required')
  expect(recherche.ligneResultat({ id: ID(7), boxa: {}, tags: [] })).toContain('Key unavailable')
})

test('les tâches en anglais', () => {
  en()
  navigation.allerA('tasks')
  expect(texte('main h1')).toBe('Tasks')
  expect(texte('main .top small')).toBe('1 task to do')
  expect(texte('main .top .primary')).toBe('New list')
  expect(tous('main .tasklist h3').map((h) => h.textContent)).toEqual(['To do', 'Done'])
  expect(un('main .taskrow input').getAttribute('aria-label')).toBe('Complete task')
  etat.espace.notes = []
  taches.dessinerTaches()
  expect(texte('main .top small')).toBe('0 tasks to do')
  expect(tous('main .tasklist p').map((p) => p.textContent)).toEqual(['No tasks', 'No tasks'])
  fr()
  navigation.allerA('tasks')
  expect(texte('main .top small')).toBe('1 tâche à faire')
})

test('une conversation vide en anglais', () => {
  en()
  etat.note = etat.espace.notes.find((n) => n.chat)
  un('main').innerHTML = '<div class="messages"></div>'
  conversation.dessinerMessages()
  expect(texte('main .messages h2')).toBe('A thread for your thoughts')
  expect(texte('main .messages p')).toBe('Messages stay on this device.')
  expect(texte('main .messages [data-a="secure"]')).toBe('Protect this thread')
  etat.note.msgs.push({ text: 'bonjour', time: 1 })
  conversation.dessinerMessages()
  expect(un('main .messages [data-a="delmsg:0"]').title).toBe('Delete message')
  etat.note = null
})

test('la fenêtre d’une collection en anglais', () => {
  en()
  navigation.executer('addfolder')
  expect(texte('#overlay h2')).toBe('New collection')
  expect(un('#fname').placeholder).toBe('Collection name')
  expect(texte('#overlay [data-a="folderSave"]')).toBe('Save')
  navigation.executer('folderSave')
  expect(texte('#toast')).toBe('Choose a name')
  navigation.executer('editfolder', ID(900))
  expect(texte('#overlay h2')).toBe('Edit collection')
  expect(un('#overlay [data-a="dropfolder"]').title).toBe('Remove collection')
  navigation.executer('dropfolder')
  expect(texte('#overlay h2')).toBe('Remove collection')
  expect(texte('#overlay p')).toBe('Its notes will stay in All notes.')
  expect(tous('#overlay .actions button').map((b) => b.textContent)).toEqual(['Cancel', 'Remove'])
})

test('les confirmations et les toasts en anglais', () => {
  en()
  navigation.allerA('trash')
  navigation.executer('purge', ID(4))
  expect(texte('#overlay h2')).toBe('Delete permanently')
  expect(texte('#overlay p')).toBe('This cannot be undone.')
  expect(tous('#overlay .actions button').map((b) => b.textContent)).toEqual(['Cancel', 'Delete'])
  navigation.executer('close')

  etat.espace.notes.push(note(8, { demo: true }))
  navigation.executer('clearDemo')
  expect(texte('#overlay h2')).toBe('Remove the samples')
  expect(tous('#overlay .actions button').map((b) => b.textContent)).toEqual(['Cancel', 'Remove'])
  navigation.executer('close')

  etat.note = etat.espace.notes.find((n) => n.chat)
  navigation.executer('delmsg', '0')
  expect(texte('#overlay h2')).toBe('Delete this message')
  navigation.executer('close')
  navigation.executer('delete')
  expect(texte('#toast')).toBe('Moved to Trash')
})

test('les messages d’enregistrement en anglais', async () => {
  en()
  un('main').insertAdjacentHTML('beforeend', '<span id="saved"></span>')
  enregistrement.enregistrer()
  expect(texte('#saved')).toBe('Saving…')
  await enregistrement.ecrireMaintenant()
  expect(texte('#saved')).toBe('Saved on this Mac')
  refuserEcriture = true
  enregistrement.enregistrer()
  await enregistrement.ecrireMaintenant()
  expect(texte('#error')).toBe('Saving failed. Export a backup from Settings. disque plein')
  refuserEcriture = false
  enregistrement.enregistrer()
  await enregistrement.ecrireMaintenant()
  expect(texte('#error')).toBe('')
})

// --- Le fragment du dictionnaire ---

test('dans le fragment « coeur », chaque traduction reprend les valeurs entre accolades de sa clé', () => {
  const valeurs = (s) => (s.match(/\{\w+\}/g) || []).sort()
  const fautes = Object.entries(coeur).filter(([cle, valeur]) => !valeur || String(valeurs(cle)) !== String(valeurs(valeur)))
  expect(fautes).toEqual([])
  expect(Object.keys(coeur).length).toBeGreaterThan(100)
})
