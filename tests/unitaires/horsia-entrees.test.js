// @vitest-environment jsdom
// « Hors IA » quand la clé d'appareil manque : rien n'entre en clair sous Hors IA. Chaque geste qui ferait entrer
// une note dans une collection Hors IA (ou copierait une note Hors IA) est refusé, la note reste où elle est, et
// l'écriture n'est jamais bloquée. Avec la clé, les mêmes gestes passent et la note part chiffrée.
// Les modules sont ceux de l'app, chargés dans jsdom, face à une coque simulée (jamais le Trousseau).
import { test, expect, describe, beforeEach } from 'vitest'

document.body.innerHTML = '<aside></aside><main></main><div id="overlay"></div><div id="toast"></div><div id="error"></div>'
Element.prototype.scrollIntoView ??= () => {}
document.elementFromPoint ??= () => null

const CLE64 = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => (i * 7 + 5) & 255)))
// `coque.cle` : 'refus' (le Trousseau refuse), puis 'donnee' quand l'essai fait arriver la clé.
const coque = { cle: 'refus', ecrits: [], demandes: 0 }
window.webkit = { messageHandlers: { lyra: { postMessage: async ({ act, data }) => {
  if (act === 'cleAppareil') {
    coque.demandes++
    if (coque.cle === 'refus') throw new Error('Refus simulé de la clé.')
    return CLE64
  }
  if (act === 'write') coque.ecrits.push(data)
  if (act === 'sauvegardesLister') return '[]'
  return 'ok'
} } } }

const { etat } = await import('../../interface/src/etat.js')
const { lireEspace } = await import('../../interface/src/donnees/format.js')
const { REGLAGES_DEFAUT } = await import('../../interface/src/donnees/exemples.js')
const { allerA, executer } = await import('../../interface/src/vues/navigation.js')
const fenetre = await import('../../interface/src/vues/fenetre.js')
const gestion = await import('../../interface/src/vues/gestion.js')
const { selection } = await import('../../interface/src/selection.js')
await import('../../interface/src/vues/horsia.js')
const note = await import('../../interface/src/vues/note.js')
const { importerFichiers } = await import('../../interface/src/donnees/import.js')
const { proposerDeplacement } = await import('../../interface/src/import/souspages.js')
await import('../../interface/src/ia/pages.js')
const donnees = await import('../../interface/src/donnees/horsia.js')
const { ouvrirHorsIA, texteDisque, obtenirCle, entreeRefusee, copieRefusee, cleConnue } = donnees

const ID = (n) => n.toString(16).padStart(24, '0')
const SECRETE = ID(201), LIBRE = ID(202), PROJET = ID(301)
const [ANCIENNE, DEHORS, AUTRE, MERE, FILLE, DE_PROJET] = [1, 2, 3, 4, 5, 6].map(ID)
const un = (s) => document.querySelector(s)
const toast = () => un('#toast').textContent
const noteDe = (id) => etat.espace.notes.find((n) => n.id === id)
const attendre = (ms = 30) => new Promise((ok) => setTimeout(ok, ms))
const REFUS = 'Clé Hors IA indisponible : cette note ne peut pas y entrer pour l’instant.'
const REFUS_PLUSIEURS = 'Clé Hors IA indisponible : ces notes ne peuvent pas y entrer pour l’instant.'
const REFUS_CREATION = 'Clé Hors IA indisponible : impossible de créer une note dans cette collection pour l’instant.'
const REFUS_COPIE = 'Clé Hors IA indisponible : une note Hors IA ne peut pas être dupliquée pour l’instant.'

// Un espace où la collection « Secrète » est déjà Hors IA. « Ancienne » y est restée en clair (cas hérité d'avant la
// 2.3.4, ou d'une clé perdue) : c'est une note Hors IA « en attente ». Les autres notes sont ordinaires.
async function ouvrir(vue = 'notes', collection = '') {
  etat.espace = await ouvrirHorsIA(
    lireEspace(
      JSON.stringify({
        version: 2,
        projects: [{ id: PROJET, name: 'Atlas', color: '#5ec8ff' }],
        folders: [
          { id: SECRETE, name: 'Secrète', color: '#ab8aff', noai: true },
          { id: LIBRE, name: 'Libre', color: '#5ec8ff' },
        ],
        notes: [
          { id: ANCIENNE, title: 'Ancienne', body: '<p>déjà là</p>', tags: [], folder: SECRETE, edited: 90 },
          { id: DEHORS, title: 'Dehors', body: '<p>texte de dehors</p>', tags: [], folder: LIBRE, edited: 80 },
          { id: AUTRE, title: 'Autre', body: '<p>texte de l’autre</p>', tags: [], folder: '', edited: 70 },
          { id: MERE, title: 'Mère', body: '<p>mère</p>', tags: [], folder: SECRETE, edited: 60 },
          { id: FILLE, title: 'Fille', body: '<p>fille</p>', tags: [], folder: '', edited: 50, parent: MERE },
          { id: DE_PROJET, title: 'De projet', body: '<p>projet</p>', tags: [], folder: '', edited: 40, space: 'ia', project: PROJET },
        ],
        prefs: { ...REGLAGES_DEFAUT, lang: 'fr' },
      }),
    ),
  )
  etat.prefs = etat.espace.prefs
  un('#toast').textContent = ''
  allerA(vue, collection)
}
// Ce qui partirait dans espace.json maintenant.
const disque = () => JSON.parse(texteDisque())
// Les notes lisibles rangées sous Hors IA dans ce qui est écrit : seules les deux d'origine peuvent y être.
const enClairSousHorsIA = () =>
  disque()
    .notes.filter((n) => !n.boxa && (n.noai || n.folder === SECRETE))
    .map((n) => n.id)
    .sort()
const D_ORIGINE = [ANCIENNE, MERE].sort()

beforeEach(() => {
  fenetre.fermerFenetre()
  selection.vider()
})

describe('sans clé d’appareil : rien n’entre en clair sous Hors IA', () => {
  test('la clé manque : les deux fonctions de garde le disent', async () => {
    await ouvrir()
    expect(cleConnue()).toBe(false)
    expect(entreeRefusee(SECRETE)).toBe(true)
    expect(entreeRefusee(LIBRE)).toBe(false)
    expect(entreeRefusee('')).toBe(false)
    expect(entreeRefusee(ID(999))).toBe(false)
    // Copier une note Hors IA restée lisible ferait une nouvelle note en clair sous Hors IA.
    expect(copieRefusee(noteDe(ANCIENNE))).toBe(true)
    expect(copieRefusee(noteDe(DEHORS))).toBe(false)
  })

  test('créer une note dans une collection Hors IA est refusé (bouton, ⌘N, modèle, journal)', async () => {
    await ouvrir('notes', SECRETE)
    const avant = etat.espace.notes.length
    executer('new')
    expect(etat.espace.notes.length).toBe(avant)
    expect(toast()).toBe(REFUS_CREATION)
    expect(etat.note).toBeFalsy()
    note.creerNote(!1, 1)
    expect(etat.espace.notes.length).toBe(avant)
    // Une conversation n'a pas de collection : elle se crée.
    note.creerNote(!0)
    expect(etat.espace.notes.length).toBe(avant + 1)
    expect(etat.espace.notes[0].folder).toBe('')
    expect(enClairSousHorsIA()).toEqual(D_ORIGINE)
  })

  test('ranger une note dans la collection par la liste de la note est refusé : elle reste où elle est', async () => {
    await ouvrir()
    note.ouvrirNote(noteDe(DEHORS))
    const liste = un('#category')
    liste.value = SECRETE
    liste.dispatchEvent(new Event('change', { bubbles: true }))
    expect(noteDe(DEHORS).folder).toBe(LIBRE)
    expect(liste.value).toBe(LIBRE)
    expect(toast()).toBe(REFUS)
    expect(un('.bar .horsia')).toBeNull()
    // La note s'écrit toujours : seul le rangement est refusé.
    etat.note.body = '<p>texte de dehors, complété</p>'
    const { noteModifiee } = await import('../../interface/src/donnees/enregistrement.js')
    noteModifiee()
    expect(disque().notes.find((n) => n.id === DEHORS).body).toContain('complété')
    expect(enClairSousHorsIA()).toEqual(D_ORIGINE)
  })

  test('déplacer des notes vers la collection (barre de sélection, glisser-déposer) est refusé', async () => {
    await ouvrir()
    gestion.deplacerNotes([DEHORS], SECRETE)
    expect(noteDe(DEHORS).folder).toBe(LIBRE)
    expect(toast()).toBe(REFUS)
    gestion.deplacerNotes([DEHORS, AUTRE], SECRETE)
    expect(noteDe(AUTRE).folder).toBe('')
    expect(toast()).toBe(REFUS_PLUSIEURS)
    // Rien n'a été empilé pour ⌘Z.
    expect(selection.annulable).toBe(false)
    // Vers une collection ordinaire, tout marche.
    gestion.deplacerNotes([AUTRE], LIBRE)
    expect(noteDe(AUTRE).folder).toBe(LIBRE)
    expect(enClairSousHorsIA()).toEqual(D_ORIGINE)
  })

  test('importer des fichiers dans la collection ouverte est refusé : rien n’est importé', async () => {
    await ouvrir('notes', SECRETE)
    const avant = etat.espace.notes.length
    await importerFichiers([{ name: 'a.md', text: async () => '# Titre\n\ntexte importé' }])
    expect(etat.espace.notes.length).toBe(avant)
    expect(toast()).toBe(REFUS)
    await importerFichiers([{ name: 'a.md', text: async () => 'a' }, { name: 'b.txt', text: async () => 'b' }])
    expect(etat.espace.notes.length).toBe(avant)
    expect(toast()).toBe(REFUS_PLUSIEURS)
    expect(enClairSousHorsIA()).toEqual(D_ORIGINE)
  })

  test('dupliquer une note Hors IA restée lisible est refusé (note ouverte, ⌘D sur une sélection)', async () => {
    await ouvrir('notes', SECRETE)
    const avant = etat.espace.notes.length
    note.ouvrirNote(noteDe(ANCIENNE))
    executer('duplicate')
    expect(etat.espace.notes.length).toBe(avant)
    expect(etat.note.id).toBe(ANCIENNE)
    expect(toast()).toBe(REFUS_COPIE)
    allerA('notes', SECRETE)
    selection.remplacer([ANCIENNE, MERE])
    document.dispatchEvent(new CustomEvent('lyra:liste'))
    un('#toast').textContent = ''
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', metaKey: true, bubbles: true }))
    expect(etat.espace.notes.length).toBe(avant)
    expect(toast()).toBe(REFUS_COPIE)
    // Une note ordinaire se duplique toujours.
    note.ouvrirNote(noteDe(DEHORS))
    executer('duplicate')
    expect(etat.espace.notes.length).toBe(avant + 1)
    expect(enClairSousHorsIA()).toEqual(D_ORIGINE)
  })

  test('une sous-page ne suit pas sa mère dans la collection : la question n’est même pas posée', async () => {
    await ouvrir()
    proposerDeplacement(noteDe(MERE))
    expect(un('#overlay .modal')).toBeNull()
    expect(noteDe(FILLE).folder).toBe('')
  })

  test('renvoyer une note de projet dans la collection (liste de la note) est refusé', async () => {
    await ouvrir()
    etat.prefs.espaceActif = 'ia'
    note.ouvrirNote(noteDe(DE_PROJET))
    executer('iaRangerCollection', SECRETE)
    expect(noteDe(DE_PROJET).space).toBe('ia')
    expect(noteDe(DE_PROJET).project).toBe(PROJET)
    expect(noteDe(DE_PROJET).folder || '').toBe('')
    expect(toast()).toBe(REFUS)
    expect(enClairSousHorsIA()).toEqual(D_ORIGINE)
  })

  test('⌘Z et la corbeille ne font rien entrer : une note déjà Hors IA qui sort puis revient reste Hors IA tout du long', async () => {
    await ouvrir()
    texteDisque()
    // Sortir une note restée lisible de sa collection Hors IA : permis, et elle garde la marque à son compte.
    gestion.deplacerNotes([ANCIENNE], LIBRE)
    expect(noteDe(ANCIENNE).folder).toBe(LIBRE)
    expect(disque().notes.find((n) => n.id === ANCIENNE).noai).toBe(true)
    // ⌘Z la remet dans sa collection : ce n'est pas une entrée, elle n'a jamais cessé d'être Hors IA.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true }))
    expect(noteDe(ANCIENNE).folder).toBe(SECRETE)
    expect(disque().notes.find((n) => n.id === ANCIENNE).folder).toBe(SECRETE)
    // Corbeille puis restauration : la note ne change pas de collection.
    gestion.jeterNotes([MERE])
    expect(noteDe(MERE).deleted).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true }))
    expect(noteDe(MERE).deleted).toBeUndefined()
    expect(disque().notes.find((n) => n.id === MERE).folder).toBe(SECRETE)
    expect(enClairSousHorsIA()).toEqual(D_ORIGINE)
  })

  test('filet : une entrée par un chemin non prévu est défaite à l’écriture, la note retourne d’où elle vient', async () => {
    await ouvrir()
    let annonces = 0
    const ecoute = (e) => (annonces += e.detail)
    document.addEventListener('lyra:horsia-refoulees', ecoute)
    texteDisque()
    // Un code qui rangerait des notes sans passer par les gardes : une note déplacée, une note toute neuve.
    noteDe(DEHORS).folder = SECRETE
    etat.espace.notes.unshift({ id: ID(77), title: 'Neuve', body: '<p>née dedans</p>', tags: [], folder: SECRETE, edited: 5 })
    const ecrit = disque()
    expect(ecrit.notes.find((n) => n.id === DEHORS)).toMatchObject({ folder: LIBRE, body: '<p>texte de dehors</p>' })
    expect(ecrit.notes.find((n) => n.id === ID(77))).toMatchObject({ folder: '', body: '<p>née dedans</p>' })
    expect(noteDe(DEHORS).folder).toBe(LIBRE)
    expect(annonces).toBe(2)
    await attendre()
    expect(toast()).toBe(REFUS_PLUSIEURS)
    expect(enClairSousHorsIA()).toEqual(D_ORIGINE)
    // Elles ne sont pas pour autant marquées Hors IA au passage suivant.
    expect(disque().notes.find((n) => n.id === DEHORS).noai).toBeUndefined()
    // Les notes déjà là (cas hérité) ne sont jamais délogées, ni à la première écriture, ni après un espace remplacé.
    expect(noteDe(ANCIENNE).folder).toBe(SECRETE)
    await ouvrir()
    expect(disque().notes.find((n) => n.id === ANCIENNE).folder).toBe(SECRETE)
    expect(disque().notes.find((n) => n.id === MERE).folder).toBe(SECRETE)
    document.removeEventListener('lyra:horsia-refoulees', ecoute)
  })

  test('chaque refus redemande la clé : la fenêtre du Trousseau revient, on peut l’accepter', async () => {
    await ouvrir()
    await attendre() // laisse passer les annonces différées de l'essai précédent
    const avant = coque.demandes
    gestion.deplacerNotes([DEHORS], SECRETE)
    await attendre()
    expect(coque.demandes).toBe(avant + 1)
  })
})

describe('la clé arrive : les mêmes gestes passent, et tout part chiffré', () => {
  test('la clé obtenue, une note entre dans la collection et s’écrit chiffrée', async () => {
    await ouvrir()
    coque.cle = 'donnee'
    expect(await obtenirCle()).toBeTruthy()
    expect(entreeRefusee(SECRETE)).toBe(false)
    expect(copieRefusee(noteDe(ANCIENNE))).toBe(false)
    gestion.deplacerNotes([DEHORS], SECRETE)
    expect(noteDe(DEHORS).folder).toBe(SECRETE)
    const ecrit = disque()
    const scellee = ecrit.notes.find((n) => n.id === DEHORS)
    expect(scellee.boxa).toBeTruthy()
    expect(JSON.stringify(scellee)).not.toContain('texte de dehors')
    // Les notes restées en clair faute de clé partent chiffrées elles aussi.
    expect(ecrit.notes.filter((n) => !n.boxa && (n.noai || n.folder === SECRETE))).toEqual([])
  })

  test('création, liste de la note, import, duplication, sous-page, retour de projet : acceptés et chiffrés', async () => {
    await ouvrir('notes', SECRETE)
    const avant = etat.espace.notes.length
    executer('new')
    expect(etat.espace.notes.length).toBe(avant + 1)
    expect(etat.espace.notes[0].folder).toBe(SECRETE)
    await importerFichiers([{ name: 'a.md', text: async () => '# Importée\n\ntexte importé' }])
    expect(etat.espace.notes[0]).toMatchObject({ title: 'Importée', folder: SECRETE })
    note.ouvrirNote(noteDe(ANCIENNE))
    executer('duplicate')
    expect(etat.note.id).not.toBe(ANCIENNE)
    expect(etat.note.folder).toBe(SECRETE)
    note.ouvrirNote(noteDe(AUTRE))
    const liste = un('#category')
    liste.value = SECRETE
    liste.dispatchEvent(new Event('change', { bubbles: true }))
    expect(noteDe(AUTRE).folder).toBe(SECRETE)
    proposerDeplacement(noteDe(MERE))
    expect(un('#overlay h2').textContent).toBe('Déplacer aussi sa sous-page\xA0?')
    executer('accept')
    expect(noteDe(FILLE).folder).toBe(SECRETE)
    etat.prefs.espaceActif = 'ia'
    note.ouvrirNote(noteDe(DE_PROJET))
    executer('iaRangerCollection', SECRETE)
    expect(noteDe(DE_PROJET).folder).toBe(SECRETE)
    const ecrit = disque()
    expect(ecrit.notes.filter((n) => !n.boxa && (n.noai || n.folder === SECRETE))).toEqual([])
    for (const texte of ['texte importé', 'texte de l’autre', 'déjà là', 'fille', 'projet']) expect(JSON.stringify(ecrit.notes)).not.toContain(texte)
  })
})
