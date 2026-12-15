// @vitest-environment jsdom
// Chantier « notes » de la traduction. Tout ce qui touche à une note parle anglais dans un espace en anglais,
// et reste identique, au caractère près, dans un espace en français. Les modules sont ceux de l'app, chargés
// dans jsdom : les messages sont lus là où l'app les écrit (#toast, #overlay, barre de sélection).
import { test, expect, beforeEach, describe } from 'vitest'

document.body.innerHTML = '<aside></aside><main></main><div id="overlay"></div><div id="toast"></div><div id="error"></div>'
// jsdom ne sait ni mesurer ni faire défiler : de quoi laisser tourner l'éditeur.
Element.prototype.scrollIntoView ??= () => {}
document.elementFromPoint ??= () => null

// Coque simulée, posée avant le chargement de pont.js. Pas de Trousseau : la clé d'appareil est une suite d'octets fixe,
// que l'essai donne, refuse ou ignore (`coque.cle`).
const CLE64 = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => (i * 7 + 5) & 255)))
const coque = { cle: 'absente', sauvegardes: {}, exports: [] }
window.webkit = { messageHandlers: { lyra: { postMessage: async ({ act, data, name }) => {
  if (act === 'cleAppareil') {
    if (coque.cle === 'refus') throw new Error('Refus simulé de la clé.')
    return coque.cle === 'donnee' ? CLE64 : 'ok'
  }
  if (act === 'sauvegardesLister') return JSON.stringify(Object.keys(coque.sauvegardes))
  if (act === 'sauvegardeLire') { if (name.startsWith('echec')) throw new Error('illisible'); return coque.sauvegardes[name] }
  if (act === 'sauvegardeReecrire') { coque.sauvegardes[name] = data; return 'ok' }
  if (act === 'export') coque.exports.push({ nom: name, contenu: data })
  return 'ok'
} } } }

const { etat } = await import('../../interface/src/etat.js')
const { lireEspace } = await import('../../interface/src/donnees/format.js')
const { REGLAGES_DEFAUT } = await import('../../interface/src/donnees/exemples.js')
const { ACTIONS, allerA, executer } = await import('../../interface/src/vues/navigation.js')
const fenetre = await import('../../interface/src/vues/fenetre.js')
const gestion = await import('../../interface/src/vues/gestion.js')
const { selection } = await import('../../interface/src/selection.js')
const horsia = await import('../../interface/src/vues/horsia.js')
const note = await import('../../interface/src/vues/note.js')
const verrou = await import('../../interface/src/vues/verrou.js')
const glisser = await import('../../interface/src/vues/glisser.js')
const lots = await import('../../interface/src/donnees/lots.js')
const editeur = await import('../../interface/src/editeur.js')
const { enregistrer } = await import('../../interface/src/donnees/enregistrement.js')
const { liberer } = await import('../../interface/src/donnees/horsia.js')
const { default: EN, FRAGMENTS } = await import('../../interface/src/i18n/en/index.js')

const ID = (n) => n.toString(16).padStart(24, '0')
const ATLAS = ID(101), BOREAL = ID(102)
const [ALPHA, BETA, GAMMA, FIL, SCELLEE, JETEE, JETEE2, FIL2, SCELLEE2, DELTA] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(ID)
const un = (s) => document.querySelector(s)
const toast = () => un('#toast').textContent
// Le HTML d'une zone, sans le tracé des icônes.
const html = (s) => un(s).innerHTML.replace(/<svg.*?<\/svg>/g, '')
const noteDe = (id) => etat.espace.notes.find((n) => n.id === id)
// Laisse passer les échanges avec la coque simulée (promesses) et les minuteries courtes.
const attendre = (ms = 30) => new Promise((ok) => setTimeout(ok, ms))

// Un petit espace synthétique : trois notes rangées, une conversation, deux notes verrouillées, deux à la corbeille.
function ouvrir(lang, vue = 'notes', notesEnPlus = []) {
  const prefs = { ...REGLAGES_DEFAUT, lang }
  if (!lang) delete prefs.lang
  etat.espace = lireEspace(
    JSON.stringify({
      version: 2,
      projects: [],
      folders: [
        { id: ATLAS, name: 'Atlas', color: '#ab8aff' },
        { id: BOREAL, name: 'Boréal', color: '#ab8aff' },
      ],
      notes: [
        { id: ALPHA, title: 'Alpha', body: '<p>un deux trois</p>', tags: [], folder: ATLAS, edited: 90 },
        { id: BETA, title: 'Bêta', body: '<p>quatre</p>', tags: [], folder: ATLAS, edited: 80 },
        { id: GAMMA, title: '', body: '', tags: [], folder: '', edited: 70 },
        { id: DELTA, title: 'Delta', body: '<p>[[Alpha]]</p>', tags: [], folder: '', edited: 65 },
        { id: FIL, title: 'Fil', body: '', chat: true, msgs: [], tags: [], folder: '', edited: 60 },
        { id: FIL2, title: 'Fil bis', body: '', chat: true, msgs: [], tags: [], folder: '', edited: 55 },
        { id: SCELLEE, edited: 50, chat: false, salt: 'c2Vs', iv: 'aXY=', box: 'Ym9pdGU=' },
        { id: SCELLEE2, edited: 45, chat: false, salt: 'c2Vs', iv: 'aXY=', box: 'Ym9pdGU=' },
        { id: JETEE, title: 'Jetée', body: '', tags: [], folder: '', edited: 40, deleted: true },
        { id: JETEE2, title: 'Jetée bis', body: '', tags: [], folder: '', edited: 30, deleted: true },
        ...notesEnPlus,
      ],
      prefs,
    }),
  )
  etat.prefs = etat.espace.prefs
  un('#toast').textContent = ''
  allerA(vue)
}
// Sélectionne ces notes dans la liste affichée, comme le ferait ⌘ + clic, et redessine la barre.
function choisir(...ids) {
  selection.remplacer(ids)
  document.dispatchEvent(new CustomEvent('lyra:liste'))
}
const touche = (key, options = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...options }))
// Les libellés des boutons d'une zone (ou des boutons désignés, si le sélecteur les nomme).
const libelles = (zone) => [...document.querySelectorAll(zone.includes('button') ? zone : zone + ' button')].map((b) => b.getAttribute('aria-label') || b.textContent)

beforeEach(() => {
  fenetre.fermerFenetre()
  selection.vider()
})

describe('en français, rien ne bouge', () => {
  test('barre de sélection : compteur accordé et libellés', () => {
    ouvrir('fr')
    choisir(ALPHA, BETA)
    expect(un('#selection b').textContent).toBe('2 notes sélectionnées')
    expect(un('#selection [role=toolbar]').getAttribute('aria-label')).toBe('Actions sur la sélection')
    expect(libelles('#selection button:not([data-a^=ia])')).toEqual(['Collection', 'Étiqueter', 'Favori', 'Verrouiller', 'Exporter', 'Supprimer', 'Désélectionner (Échap)'])
    expect(libelles('.tools').slice(0, 2)).toEqual(['Sélectionner des notes', 'Tout sélectionner'])
    ACTIONS.selMode()
    expect(toast()).toBe('Clique sur les notes à sélectionner. Échap pour terminer.')
    choisir(ALPHA)
    expect(un('#selection b').textContent).toBe('1 note sélectionnée')
    ACTIONS.selVider()

    ouvrir('fr', 'chats')
    ACTIONS.selMode()
    choisir(FIL)
    expect(un('#selection b').textContent).toBe('1 conversation sélectionnée')
    expect(libelles('#selection')).toEqual(['Favori', 'Verrouiller', 'Supprimer', 'Désélectionner (Échap)'])
    choisir(FIL, FIL2)
    expect(un('#selection b').textContent).toBe('2 conversations sélectionnées')
    ACTIONS.selVider()

    ouvrir('fr', 'trash')
    choisir(JETEE, JETEE2)
    expect(un('#selection b').textContent).toBe('2 éléments sélectionnés')
    expect(libelles('#selection')).toEqual(['Restaurer', 'Supprimer définitivement', 'Désélectionner (Échap)'])
    ACTIONS.selMode()
    choisir(JETEE)
    expect(un('#selection b').textContent).toBe('1 élément sélectionné')
    ACTIONS.selVider()
  })

  test('favoris, corbeille, annulation : les messages s’accordent avec ce qui est compté', () => {
    ouvrir('fr')
    choisir(ALPHA, BETA)
    ACTIONS.selFavori()
    expect(toast()).toBe('2 notes ajoutées aux favoris')
    ACTIONS.selFavori()
    expect(toast()).toBe('2 notes retirées des favoris')
    choisir(ALPHA, SCELLEE)
    ACTIONS.selFavori()
    expect(toast()).toBe('1 note ajoutée aux favoris  ·  1 note verrouillée laissée telle quelle')
    choisir(SCELLEE, SCELLEE2)
    ACTIONS.selFavori()
    expect(toast()).toBe('2 notes verrouillées laissées telles quelles')

    gestion.jeterNotes([ALPHA])
    expect(toast()).toBe('1 note déplacée dans la corbeille — Annuler (⌘ Z)')
    touche('z', { metaKey: true })
    expect(toast()).toBe('1 note restaurée')
    gestion.jeterNotes([ALPHA, FIL])
    expect(toast()).toBe('2 éléments déplacés dans la corbeille — Annuler (⌘ Z)')
    touche('z', { metaKey: true })
    expect(toast()).toBe('2 éléments restaurés')
    gestion.jeterNotes([FIL, FIL2])
    expect(toast()).toBe('2 conversations déplacées dans la corbeille — Annuler (⌘ Z)')
    touche('z', { metaKey: true })
    expect(toast()).toBe('2 conversations restaurées')
    gestion.jeterNotes([FIL])
    touche('z', { metaKey: true })
    expect(toast()).toBe('1 conversation restaurée')

    ouvrir('fr', 'chats')
    ACTIONS.selMode()
    choisir(FIL)
    ACTIONS.selFavori()
    expect(toast()).toBe('1 conversation ajoutée aux favoris')
    ACTIONS.selFavori()
    expect(toast()).toBe('1 conversation retirée des favoris')
    ACTIONS.selVider()
  })

  test('déplacer vers une collection, en sortir, remettre en place', () => {
    ouvrir('fr')
    gestion.deplacerNotes([ALPHA, BETA], BOREAL)
    expect(toast()).toBe('2 notes déplacées vers « Boréal » — Annuler (⌘ Z)')
    gestion.deplacerNotes([ALPHA, BETA], BOREAL)
    expect(toast()).toBe('Déjà dans cette collection')
    gestion.deplacerNotes([ALPHA], ATLAS)
    expect(toast()).toBe('1 note déplacée vers « Atlas » — Annuler (⌘ Z)')
    touche('z', { metaKey: true })
    expect(toast()).toBe('1 note remise à sa place')
    gestion.deplacerNotes([ALPHA, BETA], '')
    expect(toast()).toBe('2 notes retirées de leur collection — Annuler (⌘ Z)')
    touche('z', { metaKey: true })
    expect(toast()).toBe('2 notes remises à leur place')
    gestion.deplacerNotes([ALPHA, SCELLEE], '')
    expect(toast()).toBe('1 note retirée de sa collection  ·  1 note verrouillée laissée telle quelle — Annuler (⌘ Z)')
    gestion.deplacerNotes([SCELLEE], ATLAS)
    expect(toast()).toBe('1 note verrouillée laissée telle quelle')

    choisir(ALPHA)
    ACTIONS.selCollection()
    expect(un('#overlay h2').textContent).toBe('Déplacer vers une collection')
    expect(libelles('#overlay').slice(1)).toEqual(['Atlas', 'Boréal', 'Sans collection'])
  })

  test('dupliquer : le double porte « · copie », une note sans titre s’appelle « Sans titre »', () => {
    ouvrir('fr')
    choisir(ALPHA, GAMMA)
    touche('d', { metaKey: true })
    expect(toast()).toBe('2 notes dupliquées')
    expect(etat.espace.notes.slice(0, 2).map((n) => n.title)).toEqual(['Alpha · copie', 'Sans titre · copie'])
    choisir(ALPHA)
    touche('d', { metaKey: true })
    expect(toast()).toBe('1 note dupliquée')
    choisir(SCELLEE)
    touche('d', { metaKey: true })
    expect(toast()).toBe('Une note verrouillée ne se duplique pas')
  })

  test('étiqueter', () => {
    ouvrir('fr')
    choisir(ALPHA, BETA)
    ACTIONS.selEtiqueter()
    expect(un('#overlay h2').textContent).toBe('Étiqueter')
    expect(un('#etiquette').placeholder).toBe('Ajouter des étiquettes…')
    expect(un('#etiquette').title).toBe('Séparer par des virgules')
    expect(libelles('#overlay').slice(1)).toEqual(['Annuler', 'Ajouter'])
    ACTIONS.selEtiqueterOk()
    expect(toast()).toBe('Saisis une étiquette')
    un('#etiquette').value = 'relire, hiver'
    ACTIONS.selEtiqueterOk()
    expect(toast()).toBe('Étiquettes #relire #hiver ajoutées à 2 notes')
    choisir(ALPHA, SCELLEE)
    ACTIONS.selEtiqueter()
    un('#etiquette').value = '#lu'
    ACTIONS.selEtiqueterOk()
    expect(toast()).toBe('Étiquette #lu ajoutée à 1 note  ·  1 note verrouillée laissée telle quelle')
  })

  test('verrouiller la sélection : la fenêtre nomme ce qui sera verrouillé', () => {
    ouvrir('fr')
    choisir(ALPHA)
    ACTIONS.selVerrouiller()
    expect(un('#overlay h2').textContent).toBe('Protéger par code')
    expect(un('#overlay p').textContent).toBe('Choisis quatre chiffres pour cette note. Sans ce code, le contenu chiffré ne pourra pas être récupéré. Les anciennes copies restent inchangées.')
    expect(un('#overlay small').textContent).toBe('Confirme ton code')
    expect(un('#overlay [data-a=selVerrouillerOk]').textContent).toBe('Enregistrer et verrouiller')
    ACTIONS.selVerrouillerOk()
    expect(un('#overlay .bad').textContent).toBe('Saisis exactement quatre chiffres.')
    un('#pin').value = '1234'
    un('#again').value = '4321'
    ACTIONS.selVerrouillerOk()
    expect(un('#overlay .bad').textContent).toBe('Les codes diffèrent.')
    choisir(ALPHA, BETA, SCELLEE)
    ACTIONS.selVerrouiller()
    expect(un('#overlay p').textContent).toMatch(/^Choisis quatre chiffres pour ces 2 notes\. Sans ce code, /)
    fenetre.fermerFenetre()
    choisir(SCELLEE)
    ACTIONS.selVerrouiller()
    expect(toast()).toBe('Déjà verrouillé')

    ouvrir('fr', 'chats')
    ACTIONS.selMode()
    choisir(FIL)
    ACTIONS.selVerrouiller()
    expect(un('#overlay p').textContent).toMatch(/^Choisis quatre chiffres pour cette conversation\. /)
    choisir(FIL, FIL2)
    ACTIONS.selVerrouiller()
    expect(un('#overlay p').textContent).toMatch(/^Choisis quatre chiffres pour ces 2 conversations\. /)
    ACTIONS.selVider()
  })

  test('exporter, restaurer, supprimer définitivement', async () => {
    ouvrir('fr')
    choisir(SCELLEE)
    ACTIONS.selExporter()
    expect(toast()).toBe('Une note verrouillée ne s’exporte pas')
    choisir(ALPHA, SCELLEE)
    ACTIONS.selExporter()
    await attendre()
    expect(toast()).toBe('1 note exportée  ·  1 note verrouillée laissée telle quelle')

    ouvrir('fr', 'trash')
    choisir(JETEE)
    ACTIONS.selPurger()
    expect(un('#overlay h2').textContent).toBe('Suppression définitive')
    expect(un('#overlay p').textContent).toBe('Cet élément sera supprimé. Cette action est irréversible.')
    expect(un('#overlay [data-a=accept]').textContent).toBe('Supprimer')
    fenetre.actionConfirmee()
    expect(toast()).toBe('1 élément supprimé définitivement')
    choisir(JETEE2)
    ACTIONS.selRestaurer()
    expect(toast()).toBe('1 élément restauré')

    ouvrir('fr', 'trash')
    choisir(JETEE, JETEE2)
    ACTIONS.selPurger()
    expect(un('#overlay p').textContent).toBe('Ces 2 éléments seront supprimés. Cette action est irréversible.')
    fenetre.actionConfirmee()
    expect(toast()).toBe('2 éléments supprimés définitivement')
    ouvrir('fr', 'trash')
    choisir(JETEE, JETEE2)
    ACTIONS.selRestaurer()
    expect(toast()).toBe('2 éléments restaurés')
  })

  test('fenêtres de code d’une note', () => {
    ouvrir('fr')
    verrou.demanderCode(noteDe(ALPHA), 'lock')
    expect(un('#overlay h2').textContent).toBe('Protéger par code')
    expect(un('#overlay p').textContent).toBe('Choisis quatre chiffres. Sans ce code, le contenu chiffré ne pourra pas être récupéré. Les anciennes copies restent inchangées.')
    expect(un('#overlay small').textContent).toBe('Confirme ton code')
    expect(un('#overlay [data-a=validate]').textContent).toBe('Enregistrer et verrouiller')
    verrou.demanderCode(noteDe(ALPHA), 'change')
    expect(un('#overlay h2').textContent).toBe('Changer le code')
    verrou.demanderCode(noteDe(SCELLEE), 'unlock')
    expect(un('#overlay h2').textContent).toBe('Déverrouiller')
    expect(un('#overlay p').textContent).toBe('Saisis le code à quatre chiffres de cet élément.')
    expect(un('#overlay [data-a=validate]').textContent).toBe('Déverrouiller')
  })

  test('pendant l’attente du cadenas, une note déjà déverrouillée reste modifiable et se rechiffre ; choisir un code reste possible', async () => {
    ouvrir('fr')
    const saisir = async (code, encore) => {
      un('#pin').value = code
      if (encore !== undefined) un('#again').value = encore
      await verrou.validerCode()
    }
    verrou.demanderCode(noteDe(ALPHA), 'lock')
    await saisir('1234', '1234')
    note.ouvrirNote(noteDe(ALPHA))
    await saisir('1234')
    expect(etat.note.title).toBe('Alpha')
    // L'attente commence alors que la note est ouverte, déverrouillée.
    Object.assign(etat.prefs, { pinEchecs: 3, pinJusqua: Date.now() + 30 * 60e3 })
    const avant = noteDe(ALPHA).box
    etat.note.body = '<p>Suite écrite pendant l’attente</p>'
    const { noteModifiee } = await import('../../interface/src/donnees/enregistrement.js')
    noteModifiee()
    expect(noteDe(ALPHA).box).toBeTruthy()
    expect(noteDe(ALPHA).box).not.toBe(avant)
    expect(JSON.stringify(noteDe(ALPHA))).not.toContain('Suite écrite')
    // Protéger une autre note : la fenêtre « Protéger par code » n'est pas bloquée.
    verrou.demanderCode(noteDe(BETA), 'lock')
    expect(un('#pin').disabled).toBe(false)
    expect(un('#overlay .bad').textContent).toBe('')
    await saisir('5678', '5678')
    expect(noteDe(BETA).box).toBeTruthy()
    expect(etat.prefs.pinEchecs).toBe(3)
  })

  test('verrouiller une note par code, se tromper, la rouvrir', async () => {
    const message = () => un('#overlay .bad').textContent
    const saisir = async (code, encore) => {
      un('#pin').value = code
      if (encore !== undefined) un('#again').value = encore
      const fait = verrou.validerCode()
      const pendant = message()
      await fait
      return pendant
    }
    ouvrir('fr')
    verrou.demanderCode(noteDe(ALPHA), 'lock')
    await saisir('12', '12')
    expect(message()).toBe('Saisis exactement quatre chiffres.')
    await saisir('1234', '4321')
    expect(message()).toBe('Les codes diffèrent.')
    expect(await saisir('1234', '1234')).toBe('Vérification…')
    expect(toast()).toBe('Contenu chiffré et verrouillé')
    expect(noteDe(ALPHA).box).toBeTruthy()

    note.ouvrirNote(noteDe(ALPHA))
    expect(un('#overlay h2').textContent).toBe('Déverrouiller')
    // Trois codes faux, puis trente minutes d'attente : le compte est dans les réglages de l'espace.
    await saisir('0000')
    expect(message()).toBe('Code incorrect ou fichier illisible. Encore 2 essais avant 30 min d’attente.')
    await saisir('0000')
    expect(message()).toBe('Code incorrect ou fichier illisible. Encore 1 essai avant 30 min d’attente.')
    expect(etat.prefs.pinEchecs).toBe(2)
    await saisir('0000')
    expect(message()).toBe('Trop d’essais. Réessaie dans 30 min.')
    expect(un('#pin').disabled).toBe(true)
    expect(un('[data-a=validate]').disabled).toBe(true)
    expect(etat.prefs.pinJusqua).toBeGreaterThan(Date.now() + 29 * 60e3)
    // Même le bon code ne passe plus, fenêtre rouverte comprise.
    un('#pin').value = '1234'
    await verrou.validerCode()
    expect(message()).toBe('Trop d’essais. Réessaie dans 30 min.')
    expect(etat.note?.title).not.toBe('Alpha')
    note.ouvrirNote(noteDe(ALPHA))
    expect(message()).toBe('Trop d’essais. Réessaie dans 30 min.')
    expect(un('#pin').disabled).toBe(true)
    // Vingt-neuf minutes plus tard : une minute encore. Puis le délai passe : trois nouveaux essais.
    etat.prefs.pinJusqua = Date.now() + 40e3
    note.ouvrirNote(noteDe(ALPHA))
    expect(message()).toBe('Trop d’essais. Réessaie dans 1 min.')
    etat.prefs.pinJusqua = Date.now() - 1
    note.ouvrirNote(noteDe(ALPHA))
    expect(message()).toBe('')
    expect(un('#pin').disabled).toBe(false)
    expect(etat.prefs.pinEchecs).toBeUndefined()
    await saisir('0000')
    expect(message()).toBe('Code incorrect ou fichier illisible. Encore 2 essais avant 30 min d’attente.')
    // Un code juste remet le compte à zéro.
    await saisir('1234')
    expect(etat.prefs.pinEchecs).toBeUndefined()
    expect(etat.note.title).toBe('Alpha')
    expect(un('.bar .cut').textContent).toBe('Espace privé')
    verrou.verrouillerNoteOuverte()
    expect(toast()).toBe('Verrouillage effectué')
  })

  test('note ouverte : conversation, note déverrouillée par son code, compteur et liens entrants', () => {
    ouvrir('fr')
    note.ouvrirNote(noteDe(FIL))
    expect(html('main')).toMatchInlineSnapshot(`"<div class="bar"><button type="button" class="ib " data-a="back" aria-label="Retour" title="Retour"></button><span class="cut">Conversations</span><small class="push" id="saved">Enregistré sur ce Mac</small><button type="button" class="ib " data-a="fav" aria-label="Favori" title="Favori"></button><button type="button" class="ib " data-a="secure" aria-label="Protéger par code" title="Protéger par code"></button><button type="button" class="ib " data-a="focus" aria-label="Mode concentration" title="Mode concentration"></button><button type="button" class="ib " data-a="more" aria-label="Options" title="Options"></button></div><section class="page chat"><input id="title" placeholder="Nouvelle conversation" value="Fil" autocomplete="off" maxlength="160"><small>Fil personnel sur ce Mac</small><div class="messages"><section class="empty"><h2>Un fil pour tes pensées</h2><p>Les messages restent sur cet appareil.</p><button type="button" class="soft" data-a="secure">Protéger ce fil</button></section></div><form id="send"><textarea placeholder="Écrire un message…   ⇧ Entrée pour une nouvelle ligne" rows="2"></textarea><button type="button" class="ib primary" data-a="send" aria-label="Envoyer" title="Envoyer"></button></form></section>"`)
    note.ouvrirOptions()
    expect(html('#overlay')).toMatchInlineSnapshot(`"<section class="veil"><section role="dialog" aria-modal="true" class="modal "><header><h2>Options</h2><button type="button" class="ib push" data-a="close" aria-label="Fermer" title="Fermer"></button></header><button type="button" class="nav" data-a="secure">Verrouiller avec un code</button><button type="button" class="nav" data-a="duplicate">Dupliquer</button><button type="button" class="nav" data-a="delete">Déplacer dans la corbeille</button><label class="pref horsia-choix" title="Chiffré sur ce Mac : un autre programme, Claude compris, ne peut pas le lire dans le fichier."><span class="grow">Hors IA</span><input type="checkbox" data-horsia=""></label></section></section>"`)
    // Une note ouverte avec son code : elle vit dans l'« Espace privé ».
    note.ouvrirNote(noteDe(BETA), { key: new Uint8Array(32), salt: 'c2Vs' })
    expect(html('.bar')).toMatchInlineSnapshot(`"<button type="button" class="ib " data-a="back" aria-label="Retour" title="Retour"></button><span class="cut">Espace privé</span><small class="push" id="saved">Enregistré sur ce Mac</small><button type="button" class="soft" data-a="relock">Verrouiller</button><button type="button" class="ib " data-a="focus" aria-label="Mode concentration" title="Mode concentration"></button><button type="button" class="ib " data-a="more" aria-label="Options" title="Options"></button>"`)
    expect(un('#stats').textContent).toBe('1 mot   ·   1 min de lecture')
    note.ouvrirOptions()
    expect(html('#overlay')).toMatchInlineSnapshot(`"<section class="veil"><section role="dialog" aria-modal="true" class="modal "><header><h2>Options</h2><button type="button" class="ib push" data-a="close" aria-label="Fermer" title="Fermer"></button></header><button type="button" class="nav" data-a="removePin">Retirer le code</button><button type="button" class="nav" data-a="changePin">Changer le code</button><button type="button" class="nav" data-a="templates">Ajouter un modèle</button><button type="button" class="nav" data-a="export">Exporter en Markdown</button><button type="button" class="nav" data-a="iaDeplacer">Déplacer vers un projet…</button><button type="button" class="nav" data-a="delete">Déplacer dans la corbeille</button><label class="pref horsia-choix" title="Chiffré sur ce Mac : un autre programme, Claude compris, ne peut pas le lire dans le fichier."><span class="grow">Hors IA</span><input type="checkbox" data-horsia=""></label></section></section>"`)
    note.ouvrirNote(noteDe(ALPHA))
    expect(un('#stats').textContent).toBe('3 mots   ·   1 min de lecture')
    expect(un('#links h5').textContent).toBe('Liens entrants · 1')
    note.ouvrirNote(noteDe(GAMMA))
    expect(un('.bar .cut').textContent).toBe('Toutes les notes')
    expect(un('#stats').textContent).toBe('0 mot   ·   1 min de lecture')
    expect(un('.tiptap p').dataset.placeholder).toBe('Écris ici ou tape / pour insérer un bloc…')
    un('#category').value = ATLAS
    un('#category').dispatchEvent(new Event('change', { bubbles: true }))
    expect(un('.bar .cut').textContent).toBe('Atlas')
    un('#category').value = ''
    un('#category').dispatchEvent(new Event('change', { bubbles: true }))
    expect(un('.bar .cut').textContent).toBe('Toutes les notes')
  })

  test('modèles et note du jour', () => {
    ouvrir('fr')
    expect(note.MODELES.map((m) => [...m])).toMatchInlineSnapshot(`
      [
        [
          "Page vide",
          "FileText",
          "",
        ],
        [
          "Réunion",
          "MessagesSquare",
          "<h2>Participants</h2><p></p><h2>Points abordés</h2><ul><li><p></p></li></ul><h2>Décisions</h2><p></p><h2>Prochaines étapes</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><label><input type="checkbox" ><span></span></label><div><p></p></div></li></ul>",
        ],
        [
          "Projet",
          "Compass",
          "<h2>Objectif</h2><p></p><h2>Ressources</h2><p></p><h2>Étapes</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><label><input type="checkbox" ><span></span></label><div><p>Définir les priorités</p></div></li><li data-type="taskItem" data-checked="false"><label><input type="checkbox" ><span></span></label><div><p>Fixer une échéance</p></div></li><li data-type="taskItem" data-checked="false"><label><input type="checkbox" ><span></span></label><div><p>Préparer le bilan</p></div></li></ul>",
        ],
        [
          "Liste de tâches",
          "SquareCheckBig",
          "<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><label><input type="checkbox" ><span></span></label><div><p></p></div></li></ul>",
        ],
        [
          "Lecture",
          "BookOpen",
          "<h2>Auteur</h2><p></p><h2>Idées clés</h2><p></p><h2>Extrait</h2><blockquote><p></p></blockquote><h2>Liens avec mes notes</h2><p></p>",
        ],
        [
          "Journal",
          "NotebookPen",
          "<h2>Mon intention</h2><p></p><h2>Moments forts</h2><p></p><h2>Ce que je retiens</h2><p></p>",
        ],
      ]
    `)
    un('main').insertAdjacentHTML('beforeend', '<input type="date" id="day" value="2026-12-13">')
    note.ouvrirJour()
    expect(etat.note.title).toBe('dimanche 13 décembre 2026')
    expect(etat.note.body).toBe(note.MODELES[5][2])
  })

  test('éditeur : menu « / », lien vers une note, tableau, images', () => {
    ouvrir('fr', 'notes', [{ id: ID(20), title: 'Grille', body: '<table><tbody><tr><th><p>a</p></th></tr><tr><td><p>b</p></td></tr></tbody></table>', tags: [], folder: '', edited: 1 }])
    note.ouvrirNote(noteDe(GAMMA))
    un('.tiptap').dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }))
    expect(un('#overlay h2').textContent).toBe('Insérer un bloc')
    expect(libelles('#overlay').slice(1)).toEqual(['Titre', 'Sous-titre', 'Liste à puces', 'Liste numérotée', 'Liste de tâches', 'Citation', 'Bloc de code', 'Tableau', 'Lier une note', 'Image locale', 'Séparateur'])
    editeur.executerCommande('link')
    expect(html('#overlay')).toMatchInlineSnapshot(`"<section class="veil"><section role="dialog" aria-modal="true" class="modal "><header><h2>Lier une note</h2><button type="button" class="ib push" data-a="close" aria-label="Fermer" title="Fermer"></button></header><input id="word" placeholder="Rechercher ou créer…" value="" autocomplete="off"><div class="results"><button type="button" class="nav" data-a="insert:000000000000000000000001">Alpha</button><button type="button" class="nav" data-a="insert:000000000000000000000002">Bêta</button><button type="button" class="nav" data-a="insert:00000000000000000000000a">Delta</button><button type="button" class="nav" data-a="insert:000000000000000000000014">Grille</button><button type="button" class="nav" data-a="insert:">Insérer le titre saisi</button></div></section></section>"`)
    note.ouvrirNote(noteDe(ID(20)))
    etat.editeur.commands.focus('start')
    editeur.executerCommande('table')
    expect(un('#overlay h2').textContent).toBe('Tableau')
    expect(libelles('#overlay').slice(1)).toEqual(['Ajouter une ligne', 'Ajouter une colonne', 'Retirer la ligne', 'Retirer la colonne', 'Supprimer le tableau'])
    editeur.insererImage({ type: 'application/pdf', size: 10 })
    expect(toast()).toBe('Image PNG, JPEG, GIF ou WebP de 3 Mo maximum')
    expect(un('.tiptap').getAttribute('aria-label')).toBe('Contenu de la note')
  })

  test('fichiers déposés depuis le Finder', async () => {
    ouvrir('fr')
    await glisser.recevoirFichiers([{ name: 'a.pdf' }])
    expect(toast()).toBe('Seuls les fichiers .md et .txt peuvent être importés')
    const fichier = (nom) => new File(['# Titre\n\ntexte'], nom, { type: 'text/markdown' })
    await glisser.recevoirFichiers([fichier('un.md'), fichier('deux.md'), fichier('a.pdf'), fichier('b.pdf')])
    expect(toast()).toBe('2 notes importées  ·  2 fichiers ignorés (ni .md ni .txt)')
    await glisser.recevoirFichiers([fichier('trois.md'), fichier('c.pdf')])
    expect(toast()).toBe('1 note importée  ·  1 fichier ignoré (ni .md ni .txt)')
  })
})

// Ce qui se lit dans des zones de l'écran : textes, infobulles, textes d'invite. `sauf` : ce qu'on ne regarde pas
// (ce que l'utilisateur a écrit, ou un morceau dessiné par un module d'un autre domaine).
function lus(zones, sauf = '') {
  const textes = []
  for (const zone of document.querySelectorAll(zones)) {
    for (const element of [zone, ...zone.querySelectorAll('*')]) {
      if (sauf && element.closest(sauf)) continue
      for (const attribut of ['aria-label', 'title', 'placeholder', 'data-placeholder']) element.getAttribute(attribut) && textes.push(element.getAttribute(attribut))
      for (const noeud of element.childNodes) noeud.nodeType === 3 && noeud.textContent.trim() && textes.push(noeud.textContent.trim())
    }
  }
  return [...new Set(textes)]
}
// Un texte de l'interface resté en français : une clé du dictionnaire (dont la traduction diffère), une lettre
// accentuée, des guillemets français ou un petit mot français. Les noms du jeu d'essai sont mis de côté.
const NOMS_DU_JEU = /Bêta|Boréal|Jetée|Marquée/g
const CLES_FRANCAISES = new Set(Object.entries(EN).filter(([cle, valeur]) => cle.split('|').pop() !== valeur).map(([cle]) => cle.split('|').pop()))
const MOT_FRANCAIS = /[àâçéèêëîïôùûœ«»]|(^|[^\p{L}])(le|la|les|un|une|des|du|de|et|ou|dans|sur|sans|avec|par|pour|ce|cette|ces|ton|tes|est|sont|ne|pas|sera|vers)(?=$|[^\p{L}])/iu
const restesFrancais = (zones, sauf) => lus(zones, sauf).filter((texte) => CLES_FRANCAISES.has(texte) || MOT_FRANCAIS.test(texte.replace(NOMS_DU_JEU, '')))
// Dans une fenêtre, la croix « Fermer » et le « Annuler » d'une confirmation sont dessinés par vues/fenetre.js (autre domaine).
const CADRE_FENETRE = 'header [data-a=close], .actions [data-a=close]'

describe('en anglais', () => {
  test('le détecteur de français reconnaît l’interface française, pas l’anglaise', () => {
    ouvrir('fr')
    note.ouvrirNote(noteDe(GAMMA))
    expect(restesFrancais('.bar, .toolbar, .meta > input, #title, #stats, .tiptap').length).toBeGreaterThan(20)
    expect(MOT_FRANCAIS.test('Move to Trash — Undo (⌘ Z)')).toBe(false)
    expect(MOT_FRANCAIS.test('Create “Atlas” in your unlocked space?')).toBe(false)
  })

  test('barre de sélection', () => {
    ouvrir('en')
    choisir(ALPHA, BETA)
    expect(un('#selection b').textContent).toBe('2 notes selected')
    expect(un('#selection [role=toolbar]').getAttribute('aria-label')).toBe('Selection actions')
    expect(libelles('#selection button:not([data-a^=ia])')).toEqual(['Collection', 'Tag', 'Favorite', 'Lock', 'Export', 'Delete', 'Deselect (Esc)'])
    expect(un('#selection [data-a=selSupprimer] span').textContent).toBe('Delete')
    expect(libelles('.tools').slice(0, 2)).toEqual(['Select notes', 'Select all'])
    expect(restesFrancais('#selection, .tools [data-a^=sel]', '[data-a^=ia]')).toEqual([])
    ACTIONS.selMode()
    expect(toast()).toBe('Click the notes you want to select. Press Esc to finish.')
    choisir(ALPHA)
    expect(un('#selection b').textContent).toBe('1 note selected')
    ACTIONS.selVider()

    ouvrir('en', 'chats')
    ACTIONS.selMode()
    choisir(FIL)
    expect(un('#selection b').textContent).toBe('1 conversation selected')
    expect(libelles('#selection')).toEqual(['Favorite', 'Lock', 'Delete', 'Deselect (Esc)'])
    choisir(FIL, FIL2)
    expect(un('#selection b').textContent).toBe('2 conversations selected')
    ACTIONS.selVider()

    ouvrir('en', 'trash')
    choisir(JETEE, JETEE2)
    expect(un('#selection b').textContent).toBe('2 items selected')
    expect(libelles('#selection')).toEqual(['Restore', 'Delete permanently', 'Deselect (Esc)'])
    expect(restesFrancais('#selection')).toEqual([])
    ACTIONS.selMode()
    choisir(JETEE)
    expect(un('#selection b').textContent).toBe('1 item selected')
    ACTIONS.selVider()
  })

  test('chaque libellé de la barre de sélection a sa traduction', () => {
    const libellesDeBarre = Object.values(gestion.ACTIONS_DE_LA_BARRE).flat().filter(([action]) => action.startsWith('sel')).map(([, , libelle]) => libelle)
    expect(libellesDeBarre.length).toBeGreaterThan(8)
    expect(libellesDeBarre.filter((libelle) => EN[libelle] === undefined)).toEqual([])
  })

  test('favoris, corbeille, annulation', () => {
    ouvrir('en')
    choisir(ALPHA, BETA)
    ACTIONS.selFavori()
    expect(toast()).toBe('2 notes added to favorites')
    ACTIONS.selFavori()
    expect(toast()).toBe('2 notes removed from favorites')
    choisir(ALPHA, SCELLEE)
    ACTIONS.selFavori()
    expect(toast()).toBe('1 note added to favorites  ·  1 locked note left as it is')
    choisir(SCELLEE, SCELLEE2)
    ACTIONS.selFavori()
    expect(toast()).toBe('2 locked notes left as they are')

    gestion.jeterNotes([ALPHA])
    expect(toast()).toBe('1 note moved to Trash — Undo (⌘ Z)')
    touche('z', { metaKey: true })
    expect(toast()).toBe('1 note restored')
    gestion.jeterNotes([ALPHA, FIL])
    expect(toast()).toBe('2 items moved to Trash — Undo (⌘ Z)')
    touche('z', { metaKey: true })
    expect(toast()).toBe('2 items restored')
    gestion.jeterNotes([FIL, FIL2])
    expect(toast()).toBe('2 conversations moved to Trash — Undo (⌘ Z)')
    touche('z', { metaKey: true })
    expect(toast()).toBe('2 conversations restored')
  })

  test('déplacer vers une collection, en sortir, remettre en place', () => {
    ouvrir('en')
    gestion.deplacerNotes([ALPHA, BETA], BOREAL)
    expect(toast()).toBe('2 notes moved to “Boréal” — Undo (⌘ Z)')
    gestion.deplacerNotes([ALPHA, BETA], BOREAL)
    expect(toast()).toBe('Already in this collection')
    gestion.deplacerNotes([ALPHA], ATLAS)
    expect(toast()).toBe('1 note moved to “Atlas” — Undo (⌘ Z)')
    touche('z', { metaKey: true })
    expect(toast()).toBe('1 note put back in place')
    gestion.deplacerNotes([ALPHA, BETA], '')
    expect(toast()).toBe('2 notes removed from their collection — Undo (⌘ Z)')
    touche('z', { metaKey: true })
    expect(toast()).toBe('2 notes put back in place')
    gestion.deplacerNotes([ALPHA, SCELLEE], '')
    expect(toast()).toBe('1 note removed from its collection  ·  1 locked note left as it is — Undo (⌘ Z)')

    choisir(ALPHA)
    ACTIONS.selCollection()
    expect(un('#overlay h2').textContent).toBe('Move to a collection')
    expect(libelles('#overlay').slice(1)).toEqual(['Atlas', 'Boréal', 'No collection'])
  })

  test('dupliquer : le double porte « · copy », une note sans titre s’appelle « Untitled »', () => {
    ouvrir('en')
    choisir(ALPHA, GAMMA)
    touche('d', { metaKey: true })
    expect(toast()).toBe('2 notes duplicated')
    expect(etat.espace.notes.slice(0, 2).map((n) => n.title)).toEqual(['Alpha · copy', 'Untitled · copy'])
    choisir(SCELLEE)
    touche('d', { metaKey: true })
    expect(toast()).toBe('A locked note can’t be duplicated')
  })

  test('étiqueter', () => {
    ouvrir('en')
    choisir(ALPHA, BETA)
    ACTIONS.selEtiqueter()
    expect(un('#overlay h2').textContent).toBe('Tag')
    expect(un('#etiquette').placeholder).toBe('Add tags…')
    expect(un('#etiquette').title).toBe('Separate with commas')
    expect(libelles('#overlay').slice(1)).toEqual(['Cancel', 'Add'])
    expect(restesFrancais('#overlay', 'header [data-a=close]')).toEqual([])
    ACTIONS.selEtiqueterOk()
    expect(toast()).toBe('Enter a tag')
    un('#etiquette').value = 'relire, hiver'
    ACTIONS.selEtiqueterOk()
    expect(toast()).toBe('Tags #relire #hiver added to 2 notes')
    choisir(ALPHA, SCELLEE)
    ACTIONS.selEtiqueter()
    un('#etiquette').value = '#lu'
    ACTIONS.selEtiqueterOk()
    expect(toast()).toBe('Tag #lu added to 1 note  ·  1 locked note left as it is')
  })

  test('verrouiller la sélection', async () => {
    ouvrir('en')
    choisir(ALPHA)
    ACTIONS.selVerrouiller()
    expect(un('#overlay h2').textContent).toBe('Protect with a passcode')
    expect(un('#overlay p').textContent).toBe('Choose four digits for this note. Without this passcode, the encrypted content can’t be recovered. Older copies stay unchanged.')
    expect(un('#overlay small').textContent).toBe('Confirm your passcode')
    expect(un('#overlay [data-a=selVerrouillerOk]').textContent).toBe('Save and lock')
    expect(restesFrancais('#overlay', 'header [data-a=close]')).toEqual([])
    ACTIONS.selVerrouillerOk()
    expect(un('#overlay .bad').textContent).toBe('Enter exactly four digits.')
    un('#pin').value = '1234'
    un('#again').value = '4321'
    ACTIONS.selVerrouillerOk()
    expect(un('#overlay .bad').textContent).toBe('The passcodes don’t match.')
    choisir(ALPHA, BETA, SCELLEE)
    ACTIONS.selVerrouiller()
    expect(un('#overlay p').textContent).toMatch(/^Choose four digits for these 2 notes\. Without this passcode, /)
    un('#pin').value = un('#again').value = '1234'
    const fait = ACTIONS.selVerrouillerOk()
    expect(un('#overlay .bad').textContent).toBe('Encrypting… 1 / 2')
    await fait
    expect(toast()).toBe('2 notes encrypted and locked')
    choisir(SCELLEE)
    ACTIONS.selVerrouiller()
    expect(toast()).toBe('Already locked')

    ouvrir('en', 'chats')
    ACTIONS.selMode()
    choisir(FIL)
    ACTIONS.selVerrouiller()
    expect(un('#overlay p').textContent).toMatch(/^Choose four digits for this conversation\. /)
    choisir(FIL, FIL2)
    ACTIONS.selVerrouiller()
    expect(un('#overlay p').textContent).toMatch(/^Choose four digits for these 2 conversations\. /)
    ACTIONS.selVider()
  })

  test('exporter, restaurer, supprimer définitivement', async () => {
    ouvrir('en')
    choisir(SCELLEE)
    ACTIONS.selExporter()
    expect(toast()).toBe('A locked note can’t be exported')
    choisir(ALPHA, SCELLEE)
    ACTIONS.selExporter()
    await attendre()
    expect(toast()).toBe('1 note exported  ·  1 locked note left as it is')
    choisir(ALPHA, GAMMA)
    coque.exports = []
    ACTIONS.selExporter()
    await attendre()
    expect(toast()).toBe('2 notes exported to a single Markdown file')
    expect(coque.exports[0].contenu).toContain('# Untitled\n')

    ouvrir('en', 'trash')
    choisir(JETEE)
    ACTIONS.selPurger()
    expect(un('#overlay h2').textContent).toBe('Delete permanently')
    expect(un('#overlay p').textContent).toBe('This item will be deleted. This can’t be undone.')
    expect(un('#overlay [data-a=accept]').textContent).toBe('Delete')
    fenetre.actionConfirmee()
    expect(toast()).toBe('1 item permanently deleted')
    choisir(JETEE2)
    ACTIONS.selRestaurer()
    expect(toast()).toBe('1 item restored')

    ouvrir('en', 'trash')
    choisir(JETEE, JETEE2)
    ACTIONS.selPurger()
    expect(un('#overlay p').textContent).toBe('These 2 items will be deleted. This can’t be undone.')
    expect(restesFrancais('#overlay', CADRE_FENETRE)).toEqual([])
    fenetre.actionConfirmee()
    expect(toast()).toBe('2 items permanently deleted')
  })

  test('verrouiller une note par code, se tromper, la rouvrir', async () => {
    const message = () => un('#overlay .bad').textContent
    const saisir = async (code, encore) => {
      un('#pin').value = code
      if (encore !== undefined) un('#again').value = encore
      const fait = verrou.validerCode()
      const pendant = message()
      await fait
      return pendant
    }
    ouvrir('en')
    verrou.demanderCode(noteDe(ALPHA), 'change')
    expect(un('#overlay h2').textContent).toBe('Change passcode')
    verrou.demanderCode(noteDe(ALPHA), 'lock')
    expect(un('#overlay h2').textContent).toBe('Protect with a passcode')
    expect(un('#overlay p').textContent).toBe('Choose four digits. Without this passcode, the encrypted content can’t be recovered. Older copies stay unchanged.')
    expect(un('#overlay small').textContent).toBe('Confirm your passcode')
    expect(un('#overlay [data-a=validate]').textContent).toBe('Save and lock')
    expect(restesFrancais('#overlay', 'header [data-a=close]')).toEqual([])
    await saisir('12', '12')
    expect(message()).toBe('Enter exactly four digits.')
    await saisir('1234', '4321')
    expect(message()).toBe('The passcodes don’t match.')
    expect(await saisir('1234', '1234')).toBe('Checking…')
    expect(toast()).toBe('Content encrypted and locked')

    note.ouvrirNote(noteDe(ALPHA))
    expect(un('#overlay h2').textContent).toBe('Unlock')
    expect(un('#overlay p').textContent).toBe('Enter the four-digit passcode for this item.')
    expect(un('#overlay [data-a=validate]').textContent).toBe('Unlock')
    expect(restesFrancais('#overlay', 'header [data-a=close]')).toEqual([])
    await saisir('0000')
    expect(message()).toBe('Wrong passcode or unreadable file. 2 tries left before a 30-minute wait.')
    await saisir('0000')
    expect(message()).toBe('Wrong passcode or unreadable file. 1 try left before a 30-minute wait.')
    await saisir('0000')
    expect(message()).toBe('Too many tries. Try again in 30 min.')
    expect(un('#pin').disabled).toBe(true)
    etat.prefs.pinJusqua = Date.now() - 1
    note.ouvrirNote(noteDe(ALPHA))
    expect(un('#pin').disabled).toBe(false)
    await saisir('1234')
    expect(etat.note.title).toBe('Alpha')
    expect(un('.bar .cut').textContent).toBe('Private space')
    expect(un('.bar [data-a=relock]').textContent).toBe('Lock')
    note.ouvrirOptions()
    expect(libelles('#overlay').slice(1)).toEqual(['Remove passcode', 'Change passcode', 'Add a template', 'Export as Markdown', 'Move to a project…', 'Move to Trash'])
    verrou.verrouillerNoteOuverte()
    expect(toast()).toBe('Locked')
  })

  test('note ouverte : barre, champs, barre d’outils, options, compteur, liens entrants', () => {
    ouvrir('en')
    note.ouvrirNote(noteDe(GAMMA))
    expect(libelles('.bar')).toEqual(['Back', 'Favorite', 'Protect with a passcode', 'Focus mode', 'Options'])
    expect(un('.bar .cut').textContent).toBe('All notes')
    expect(un('#saved').textContent).toBe('Saved on this Mac')
    expect(un('#title').placeholder).toBe('Untitled')
    expect(un('#tags').placeholder).toBe('Add tags…')
    expect(un('#tags').title).toBe('Separate with commas')
    expect(libelles('.toolbar')).toEqual(['Bold · ⌘ B', 'Italic · ⌘ I', 'Strikethrough', 'Highlight', 'Heading', 'Subheading', 'Bulleted list', 'Numbered list', 'Task list', 'Quote', 'Code block', 'Table', 'Link a note', 'Local image', 'Divider', 'Undo', 'Redo'])
    expect(un('.tiptap').getAttribute('aria-label')).toBe('Note content')
    expect(un('.tiptap p').dataset.placeholder).toBe('Write here, or type / to insert a block…')
    expect(un('#stats').textContent).toBe('0 words   ·   1 min read')
    expect(restesFrancais('.bar, .toolbar, .meta > input, #title, #stats, .tiptap')).toEqual([])
    un('#category').value = ATLAS
    un('#category').dispatchEvent(new Event('change', { bubbles: true }))
    expect(un('.bar .cut').textContent).toBe('Atlas')
    un('#category').value = ''
    un('#category').dispatchEvent(new Event('change', { bubbles: true }))
    expect(un('.bar .cut').textContent).toBe('All notes')

    note.ouvrirOptions()
    expect(un('#overlay h2').textContent).toBe('Options')
    expect(libelles('#overlay').slice(1)).toEqual(['Lock with a passcode', 'Duplicate', 'Add a template', 'Export as Markdown', 'Move to a project…', 'Move to Trash'])
    expect(un('#overlay .horsia-choix .grow').textContent).toBe('Off AI')
    expect(un('#overlay .horsia-choix').title).toBe('Encrypted on this Mac: another program, Claude included, can’t read it in the file.')
    expect(restesFrancais('#overlay', 'header [data-a=close]')).toEqual([])

    note.ouvrirNote(noteDe(ALPHA))
    expect(un('#stats').textContent).toBe('3 words   ·   1 min read')
    expect(un('#links h5').textContent).toBe('Backlinks · 1')
    note.ouvrirNote(noteDe(DELTA))
    expect(un('#stats').textContent).toBe('1 word   ·   1 min read')

    note.ouvrirNote(noteDe(FIL))
    expect(un('.bar .cut').textContent).toBe('Conversations')
    expect(un('#title').placeholder).toBe('New conversation')
    expect(un('.page > small').textContent).toBe('Personal thread on this Mac')
    expect(un('#send textarea').placeholder).toBe('Write a message…   ⇧ Return for a new line')
    expect(un('#send button').getAttribute('aria-label')).toBe('Send')
    note.ouvrirOptions()
    expect(libelles('#overlay').slice(1)).toEqual(['Lock with a passcode', 'Duplicate', 'Move to Trash'])
    note.ouvrirNote(noteDe(FIL), { key: new Uint8Array(32), salt: 'c2Vs' })
    expect(un('.page > small').textContent).toBe('Encrypted on this Mac')
  })

  test('modèles et note du jour', () => {
    ouvrir('en')
    expect(note.MODELES.map(([nom]) => nom)).toEqual(['Blank page', 'Meeting', 'Project', 'Task list', 'Reading', 'Journal'])
    const titres = (corps) => [...corps.matchAll(/<h2>(.*?)<\/h2>/g)].map((m) => m[1])
    expect(titres(note.MODELES[1][2])).toEqual(['Attendees', 'Topics discussed', 'Decisions', 'Next steps'])
    expect(titres(note.MODELES[2][2])).toEqual(['Goal', 'Resources', 'Steps'])
    expect(note.MODELES[2][2]).toContain('<p>Set priorities</p>')
    expect(titres(note.MODELES[4][2])).toEqual(['Author', 'Key ideas', 'Excerpt', 'Links to my notes'])
    expect(titres(note.MODELES[5][2])).toEqual(['My intention', 'Highlights', 'What I’ll remember'])
    // La mise en page d'un modèle ne dépend pas de la langue : seuls les textes changent.
    etat.prefs.lang = 'fr'
    const squelettes = note.MODELES.map((m) => m[2].replace(/>[^<]+</g, '><'))
    etat.prefs.lang = 'en'
    expect(note.MODELES.map((m) => m[2].replace(/>[^<]+</g, '><'))).toEqual(squelettes)
    expect(MOT_FRANCAIS.test(note.MODELES.map((m) => m[2].replace(/<[^>]+>/g, ' ')).join(' '))).toBe(false)

    un('main').insertAdjacentHTML('beforeend', '<input type="date" id="day" value="2026-12-13">')
    note.ouvrirJour()
    expect(etat.note.title).toBe('Sunday, December 13, 2026')
    expect(etat.note.day).toBe('2026-12-13')
    expect(etat.note.body).toContain('<h2>My intention</h2>')
  })

  test('éditeur : le menu « / » propose les blocs par leur nom anglais, et les insère', () => {
    ouvrir('en', 'notes', [{ id: ID(20), title: 'Grille', body: '<table><tbody><tr><th><p>a</p></th></tr><tr><td><p>b</p></td></tr></tbody></table>', tags: [], folder: '', edited: 1 }])
    note.ouvrirNote(noteDe(GAMMA))
    const menu = () => un('.tiptap').dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }))
    menu()
    expect(un('#overlay h2').textContent).toBe('Insert a block')
    expect(libelles('#overlay').slice(1)).toEqual(['Heading', 'Subheading', 'Bulleted list', 'Numbered list', 'Task list', 'Quote', 'Code block', 'Table', 'Link a note', 'Local image', 'Divider'])
    expect(restesFrancais('#overlay', 'header [data-a=close]')).toEqual([])
    // On trouve une commande par son nom anglais : le bouton « Heading » pose un titre, « Table » un tableau.
    const commande = (nom) => [...document.querySelectorAll('#overlay button.nav')].find((b) => b.textContent === nom).dataset.a.split(':')
    executer(...commande('Heading'))
    expect(etat.note.body).toMatch(/^<h1>/)
    menu()
    executer(...commande('Table'))
    expect(etat.note.body).toContain('<table')

    note.ouvrirNote(noteDe(ID(20)))
    etat.editeur.commands.focus('start')
    editeur.executerCommande('table')
    expect(un('#overlay h2').textContent).toBe('Table')
    expect(libelles('#overlay').slice(1)).toEqual(['Add row', 'Add column', 'Delete row', 'Delete column', 'Delete table'])
    editeur.executerCommande('link')
    expect(un('#overlay h2').textContent).toBe('Link a note')
    expect(un('#word').placeholder).toBe('Search or create…')
    expect(un('#overlay .results').lastChild.textContent).toBe('Insert the typed title')
    editeur.insererImage({ type: 'application/pdf', size: 10 })
    expect(toast()).toBe('PNG, JPEG, GIF or WebP image, 3 MB maximum')
  })

  test('fichiers déposés depuis le Finder', async () => {
    ouvrir('en')
    await glisser.recevoirFichiers([{ name: 'a.pdf' }])
    expect(toast()).toBe('Only .md and .txt files can be imported')
    const fichier = (nom) => new File(['# Titre\n\ntexte'], nom, { type: 'text/markdown' })
    await glisser.recevoirFichiers([fichier('un.md'), fichier('deux.md'), fichier('a.pdf'), fichier('b.pdf')])
    expect(toast()).toBe('2 notes imported  ·  2 files ignored (neither .md nor .txt)')
    await glisser.recevoirFichiers([fichier('trois.md'), fichier('c.pdf')])
    expect(toast()).toBe('1 note imported  ·  1 file ignored (neither .md nor .txt)')
  })

  test('les fonctions de lots restent en français par défaut, et prennent les textes qu’on leur donne', () => {
    const espace = { folders: [], notes: [{ id: 'a', title: '', tags: [], body: '', folder: '', edited: 1 }] }
    lots.dupliquer(espace, ['a'], { nouvelId: () => 'b' })
    expect(espace.notes[0].title).toBe('Sans titre · copie')
    lots.dupliquer(espace, ['a'], { nouvelId: () => 'c', sansTitre: 'Untitled', titreCopie: (titre) => titre + ' · copy' })
    expect(espace.notes[0].title).toBe('Untitled · copy')
    const versMarkdown = (html) => html
    expect(lots.enMarkdown([espace.notes[2]], versMarkdown, '2026-12-13')).toEqual({ nom: 'Sans titre.md', contenu: '# Sans titre\n\n' })
    expect(lots.enMarkdown([espace.notes[2]], versMarkdown, '2026-12-13', 'Untitled')).toEqual({ nom: 'Untitled.md', contenu: '# Untitled\n\n' })
  })
})

// « Hors IA ». L'ordre compte : la clé d'appareil, une fois donnée, reste connue jusqu'à la fin du fichier.
// D'abord sans clé (hors de l'app, puis refus), ensuite avec.
describe('« Hors IA », en français (rien ne bouge) puis en anglais', () => {
  const basculer = async (coche) => {
    note.ouvrirOptions()
    const interrupteur = un('#overlay input[data-horsia]')
    interrupteur.checked = coche
    interrupteur.dispatchEvent(new Event('change', { bubbles: true }))
    await attendre()
  }
  const scellee = { id: ID(30), edited: 20, chat: false, noai: true, iv: 'aXZpdml2aXZpdml2', boxa: 'Ym9pdGVib2l0ZWJvaXRlYm9pdGU=', title: '', body: '', tags: [] }

  test('sans clé : refus propre, pastille « en attente », note indisponible', async () => {
    ouvrir('fr', 'notes', [scellee, { id: ID(31), title: 'Marquée', body: '', tags: [], folder: '', edited: 10, noai: true }])
    note.ouvrirNote(noteDe(ALPHA))
    coque.cle = 'absente'
    await basculer(true)
    expect(html('#overlay')).toMatchInlineSnapshot(`"<section class="veil"><section role="dialog" aria-modal="true" class="modal "><header><h2>Hors IA indisponible</h2><button type="button" class="ib push" data-a="close" aria-label="Fermer" title="Fermer"></button></header><p>Hors IA n’est disponible que dans l’app Lyra.</p><p>Rien n’a été modifié.</p><div class="actions"><button type="button" class="primary" data-a="close">Fermer</button></div></section></section>"`)
    coque.cle = 'refus'
    await basculer(true)
    expect(html('#overlay')).toMatchInlineSnapshot(`"<section class="veil"><section role="dialog" aria-modal="true" class="modal "><header><h2>Hors IA indisponible</h2><button type="button" class="ib push" data-a="close" aria-label="Fermer" title="Fermer"></button></header><p>Refus simulé de la clé.</p><p>Rien n’a été modifié.</p><div class="actions"><button type="button" class="primary" data-a="close">Fermer</button></div></section></section>"`)
    expect(horsia.pastilleHorsIA(noteDe(ID(31))).replace(/<svg.*?<\/svg>/g, '')).toMatchInlineSnapshot(`"<small class="horsia" title="Clé indisponible : cette note est enregistrée en clair pour l’instant.">Hors IA en attente</small>"`)
    note.ouvrirNote(noteDe(ID(30)))
    expect(html('#overlay')).toMatchInlineSnapshot(`"<section class="veil"><section role="dialog" aria-modal="true" class="modal "><header><h2>Note Hors IA — indisponible</h2><button type="button" class="ib push" data-a="close" aria-label="Fermer" title="Fermer"></button></header><p>Ce contenu est chiffré avec la clé de cet appareil, et Lyra n’a pas pu l’obtenir.</p><p class="bad">Refus simulé de la clé.</p><p>Il reste intact dans ton espace, tel quel, et se rouvrira quand sa clé sera disponible.</p><div class="actions"><button type="button" class="soft" data-a="close">Fermer</button><button type="button" class="primary" data-a="horsiaReessayer">Réessayer</button></div></section></section>"`)
    ACTIONS.horsiaReessayer()
    await attendre()
    expect(toast()).toBe('Refus simulé de la clé.')
  })

  test('en anglais, sans clé : refus propre, pastille « pending », note indisponible', async () => {
    ouvrir('en', 'notes', [scellee, { id: ID(31), title: 'Marquée', body: '', tags: [], folder: '', edited: 10, noai: true }])
    note.ouvrirNote(noteDe(ALPHA))
    coque.cle = 'absente'
    await basculer(true)
    expect(un('#overlay h2').textContent).toBe('Off AI unavailable')
    expect([...document.querySelectorAll('#overlay p')].map((p) => p.textContent)).toEqual(['Off AI is only available in the Lyra app.', 'Nothing was changed.'])
    expect(un('#overlay .actions button').textContent).toBe('Close')
    expect(restesFrancais('#overlay', 'header [data-a=close]')).toEqual([])
    coque.cle = 'refus'
    await basculer(true)
    expect(un('#overlay p').textContent).toBe('Refus simulé de la clé.') // le message de la coque est rendu tel quel
    const pastille = document.createElement('div')
    pastille.innerHTML = horsia.pastilleHorsIA(noteDe(ID(31)))
    expect(pastille.textContent).toBe('Off AI pending')
    expect(pastille.firstChild.title).toBe('Key unavailable: this note is saved unencrypted for now.')
    note.ouvrirNote(noteDe(ID(30)))
    expect([...document.querySelectorAll('#overlay p')].map((p) => p.textContent)).toEqual([
      'This content is encrypted with this device’s key, and Lyra couldn’t get it.',
      'Refus simulé de la clé.',
      'It stays intact in your space, as is, and will open again when its key is available.',
    ])
    expect(libelles('#overlay .actions')).toEqual(['Close', 'Try again'])
    expect(restesFrancais('#overlay', 'header, .bad')).toEqual([])
  })

  test('avec la clé : activation sur une note, bilan des sauvegardes, retrait', async () => {
    coque.cle = 'donnee'
    const copie = (avecAlpha) => JSON.stringify({ version: 2, folders: [], notes: avecAlpha ? [{ id: ALPHA, title: 'Alpha', body: '<p>un deux trois</p>', tags: [], edited: 1 }] : [] })
    const activer = async (sauvegardes) => {
      coque.sauvegardes = sauvegardes
      liberer(ALPHA) // sinon la note, Hors IA à l'essai précédent, le resterait d'office
      ouvrir('fr')
      await enregistrer(true)
      note.ouvrirNote(noteDe(ALPHA))
      await basculer(true)
      await attendre()
      return [...document.querySelectorAll('#overlay p')].slice(1, -1).map((p) => p.outerHTML)
    }
    await activer({ a: copie(true), b: copie(false) })
    // La limite est dite : la protection tient tant qu'on refuse de donner la clé à un autre programme.
    expect(un('#overlay').textContent).toContain('Si une fenêtre du Trousseau demande cette clé pour un autre programme, refuse : il pourrait alors lire ces notes.')
    expect(html('#overlay')).toMatchInlineSnapshot(`"<section class="veil"><section role="dialog" aria-modal="true" class="modal "><header><h2>Hors IA activé</h2><button type="button" class="ib push" data-a="close" aria-label="Fermer" title="Fermer"></button></header><p>Cette note est maintenant chiffrée sur ce Mac. Lyra l’ouvre comme avant, sans code ; un autre programme, Claude compris, ne peut plus la lire dans le fichier.</p><p>Dans le dossier de sauvegardes de Lyra, 1 copie sur 2 contenait ce texte en clair : elle a été réécrite, chiffrée.</p><h5>Ce que Lyra ne peut pas traiter</h5><ul class="horsia-limites"><li>Tes exports Notion et tes exports en Markdown : si ce texte y figure, il y reste en clair.</li><li>Les sauvegardes rangées ailleurs que dans le dossier de Lyra : fichiers créés par «&nbsp;Sauvegarder tout l’espace&nbsp;», copies dans Documents ou sur un autre disque, Time Machine.</li></ul><p>La clé reste sur ce Mac, dans le Trousseau. Sans elle, ce contenu ne peut être relu nulle part ailleurs. Si une fenêtre du Trousseau demande cette clé pour un autre programme, refuse : il pourrait alors lire ces notes.</p><div class="actions"><button type="button" class="primary" data-a="close">Compris</button></div></section></section>"`)
    expect(html('.bar .horsia')).toBe('Hors IA')
    expect(un('.bar .horsia').title).toBe('Chiffré sur ce Mac : un autre programme, Claude compris, ne peut pas le lire dans le fichier.')
    expect(await activer({ a: copie(true), b: copie(true), c: copie(false), 'echec-1': '', 'illisible-1': '{}' })).toMatchInlineSnapshot(`
      [
        "<p>Dans le dossier de sauvegardes de Lyra, 2 copies sur 5 contenaient ce texte en clair : elles ont été réécrites, chiffrées.</p>",
        "<p class="bad">1 copie n’a pas pu être réécrite (echec-1). Lyra réessaiera au prochain lancement.</p>",
        "<p class="bad">1 copie illisible, non vérifiée (illisible-1).</p>",
      ]
    `)
    expect(await activer({ c: copie(false), 'echec-1': '', 'echec-2': '', 'illisible-1': '{}', 'illisible-2': 'pas un espace' })).toMatchInlineSnapshot(`
      [
        "<p>Le dossier de sauvegardes de Lyra a été vérifié (5 copies) : ce texte n’y figure nulle part en clair.</p>",
        "<p class="bad">2 copies n’ont pas pu être réécrites (echec-1, echec-2). Lyra réessaiera au prochain lancement.</p>",
        "<p class="bad">2 copies illisibles, non vérifiées (illisible-1, illisible-2).</p>",
      ]
    `)
    expect(await activer({ c: copie(false) })).toMatchInlineSnapshot(`
      [
        "<p>Le dossier de sauvegardes de Lyra a été vérifié (1 copie) : ce texte n’y figure nulle part en clair.</p>",
      ]
    `)
    expect(await activer({})).toMatchInlineSnapshot(`
      [
        "<p>Le dossier de sauvegardes de Lyra ne contient encore aucune copie.</p>",
      ]
    `)

    // Retirer : confirmation, puis message.
    await basculer(false)
    expect(html('#overlay')).toMatchInlineSnapshot(`"<section class="veil"><section role="dialog" aria-modal="true" class="modal "><header><h2>Retirer «&nbsp;Hors IA&nbsp;»</h2><button type="button" class="ib push" data-a="close" aria-label="Fermer" title="Fermer"></button></header><p>La note sera enregistrée en clair : les autres programmes, Claude compris, pourront de nouveau la lire.</p><div class="actions"><button type="button" class="soft" data-a="close">Annuler</button><button type="button" class="primary" data-a="accept">Retirer</button></div></section></section>"`)
    fenetre.actionConfirmee()
    expect(toast()).toBe('Hors IA retiré')
  })

  test('avec la clé : collection Hors IA (aucune note, une, plusieurs), note protégée par sa collection', async () => {
    coque.sauvegardes = {}
    const activerCollection = async (id) => {
      un('#overlay').innerHTML = '<input type="checkbox" id="fnoai" checked>'
      horsia.collectionEnregistree(etat.espace.folders.find((c) => c.id === id))
      await attendre()
      await attendre()
      return un('#overlay p').outerHTML
    }
    ouvrir('fr')
    expect(horsia.interrupteurCollection(etat.espace.folders[0]).replace(/<svg.*?<\/svg>/g, '')).toMatchInlineSnapshot(`"<label class="pref horsia-choix" title="Chiffré sur ce Mac : un autre programme, Claude compris, ne peut pas le lire dans le fichier."><span class="grow">Hors IA<small>Toutes ses notes, présentes et futures</small></span><input type="checkbox" id="fnoai"></label>"`)
    expect(await activerCollection(BOREAL)).toMatchInlineSnapshot(`"<p>La collection «&nbsp;Boréal&nbsp;» est maintenant Hors IA : les notes que tu y ajouteras seront chiffrées sur ce Mac. Lyra les ouvrira comme les autres, sans code ; un autre programme, Claude compris, ne pourra pas les lire dans le fichier.</p>"`)
    expect(await activerCollection(ATLAS)).toMatchInlineSnapshot(`"<p>Les 2 notes de «&nbsp;Atlas&nbsp;» sont maintenant chiffrées sur ce Mac, et celles que tu y ajouteras le seront aussi. Lyra les ouvre comme avant, sans code ; un autre programme, Claude compris, ne peut plus les lire dans le fichier.</p>"`)
    ouvrir('fr')
    noteDe(BETA).folder = ''
    expect(await activerCollection(ATLAS)).toMatchInlineSnapshot(`"<p>La note de «&nbsp;Atlas&nbsp;» est maintenant chiffrée sur ce Mac, et celles que tu y ajouteras le seront aussi. Lyra les ouvre comme avant, sans code ; un autre programme, Claude compris, ne peut plus les lire dans le fichier.</p>"`)

    // Une note de la collection : l'interrupteur renvoie à la collection, et retirer la marque ne suffit pas.
    expect(horsia.interrupteurHorsIA(noteDe(ALPHA)).replace(/<svg.*?<\/svg>/g, '')).toMatchInlineSnapshot(`"<label class="pref horsia-choix" title="Chiffré sur ce Mac : un autre programme, Claude compris, ne peut pas le lire dans le fichier."><span class="grow">Hors IA<small>Par la collection « Atlas »</small></span><input type="checkbox" data-horsia checked disabled></label>"`)
    noteDe(ALPHA).noai = true
    note.ouvrirNote(noteDe(ALPHA))
    await basculer(false)
    fenetre.actionConfirmee()
    expect(toast()).toBe('Toujours Hors IA par sa collection')
    un('#overlay').innerHTML = '<input type="checkbox" id="fnoai">'
    horsia.collectionEnregistree(etat.espace.folders[0])
    expect(toast()).toBe('Hors IA retiré de la collection')

    // Une note chiffrée que la clé de cet appareil n'ouvre pas.
    ouvrir('fr', 'notes', [scellee])
    note.ouvrirNote(noteDe(ID(30)))
    expect(html('#overlay')).toMatchInlineSnapshot(`"<section class="veil"><section role="dialog" aria-modal="true" class="modal "><header><h2>Note Hors IA — indisponible</h2><button type="button" class="ib push" data-a="close" aria-label="Fermer" title="Fermer"></button></header><p>La clé de cet appareil n’ouvre pas ce contenu : il a été chiffré avec une autre clé.</p><p>Il reste intact dans ton espace, tel quel, et se rouvrira quand sa clé sera disponible.</p><div class="actions"><button type="button" class="soft" data-a="close">Fermer</button></div></section></section>"`)
    fenetre.fermerFenetre()
    document.dispatchEvent(new CustomEvent('lyra:horsia-ouvertes'))
    expect(toast()).toBe('Notes Hors IA disponibles')
  })

  test('en anglais, avec la clé : activation sur une note, bilan des sauvegardes, retrait', async () => {
    const copie = (avecAlpha) => JSON.stringify({ version: 2, folders: [], notes: avecAlpha ? [{ id: ALPHA, title: 'Alpha', body: '<p>un deux trois</p>', tags: [], edited: 1 }] : [] })
    const activer = async (sauvegardes) => {
      coque.sauvegardes = sauvegardes
      liberer(ALPHA)
      ouvrir('en')
      await enregistrer(true)
      note.ouvrirNote(noteDe(ALPHA))
      await basculer(true)
      await attendre()
      return [...document.querySelectorAll('#overlay p')].slice(1, -1).map((p) => p.textContent)
    }
    expect(await activer({ a: copie(true), b: copie(false) })).toEqual(['In Lyra’s backup folder, 1 copy out of 2 contained this text unencrypted: it was rewritten, encrypted.'])
    expect(un('#overlay h2').textContent).toBe('Off AI enabled')
    expect(un('#overlay p').textContent).toBe('This note is now encrypted on this Mac. Lyra opens it as before, with no passcode; another program, Claude included, can no longer read it in the file.')
    expect(un('#overlay h5').textContent).toBe('What Lyra can’t handle')
    expect([...document.querySelectorAll('#overlay li')].map((li) => li.textContent)).toEqual([
      'Your Notion exports and your Markdown exports: if this text is in them, it stays unencrypted there.',
      'Backups kept outside Lyra’s folder: files created by “Back up the whole space”, copies in Documents or on another disk, Time Machine.',
    ])
    // L'explication reste exacte : la clé est dans le Trousseau de macOS, et ne quitte pas ce Mac.
    expect(un('#overlay p:last-of-type').textContent).toBe('The key stays on this Mac, in the macOS Keychain. Without it, this content can’t be read anywhere else. If a Keychain prompt asks for this key on behalf of another program, refuse: that program could then read these notes.')
    expect(un('#overlay .actions button').textContent).toBe('Got it')
    expect(restesFrancais('#overlay', 'header [data-a=close]')).toEqual([])
    expect(un('.bar .horsia').textContent).toBe('Off AI')
    expect(un('.bar .horsia').title).toBe('Encrypted on this Mac: another program, Claude included, can’t read it in the file.')
    expect(await activer({ a: copie(true), b: copie(true), c: copie(false), 'echec-1': '', 'illisible-1': '{}' })).toEqual([
      'In Lyra’s backup folder, 2 copies out of 5 contained this text unencrypted: they were rewritten, encrypted.',
      '1 copy couldn’t be rewritten (echec-1). Lyra will try again the next time it opens.',
      '1 unreadable copy, not checked (illisible-1).',
    ])
    expect(await activer({ c: copie(false), 'echec-1': '', 'echec-2': '', 'illisible-1': '{}', 'illisible-2': 'pas un espace' })).toEqual([
      'Lyra’s backup folder was checked (5 copies): this text isn’t stored unencrypted anywhere in it.',
      '2 copies couldn’t be rewritten (echec-1, echec-2). Lyra will try again the next time it opens.',
      '2 unreadable copies, not checked (illisible-1, illisible-2).',
    ])
    expect(await activer({ c: copie(false) })).toEqual(['Lyra’s backup folder was checked (1 copy): this text isn’t stored unencrypted anywhere in it.'])
    expect(await activer({})).toEqual(['Lyra’s backup folder doesn’t contain any copy yet.'])

    await basculer(false)
    expect(un('#overlay h2').textContent).toBe('Remove “Off AI”')
    expect(un('#overlay p').textContent).toBe('The note will be saved unencrypted: other programs, Claude included, will be able to read it again.')
    expect(un('#overlay [data-a=accept]').textContent).toBe('Remove')
    expect(restesFrancais('#overlay', CADRE_FENETRE)).toEqual([])
    fenetre.actionConfirmee()
    expect(toast()).toBe('Off AI removed')
  })

  test('en anglais, avec la clé : collection Hors IA, note protégée par sa collection', async () => {
    coque.sauvegardes = {}
    liberer(ALPHA, BETA)
    const activerCollection = async (id) => {
      un('#overlay').innerHTML = '<input type="checkbox" id="fnoai" checked>'
      horsia.collectionEnregistree(etat.espace.folders.find((c) => c.id === id))
      await attendre()
      await attendre()
      return un('#overlay p').textContent
    }
    const lire = (html) => Object.assign(document.createElement('div'), { innerHTML: html })
    ouvrir('en')
    const choix = lire(horsia.interrupteurCollection(etat.espace.folders[0]))
    expect(choix.querySelector('.grow').firstChild.textContent).toBe('Off AI')
    expect(choix.querySelector('small').textContent).toBe('All its notes, now and later')
    expect(await activerCollection(BOREAL)).toBe('The collection “Boréal” is now Off AI: notes you add to it will be encrypted on this Mac. Lyra will open them like any other, with no passcode; another program, Claude included, won’t be able to read them in the file.')
    expect(await activerCollection(ATLAS)).toBe('The 2 notes in “Atlas” are now encrypted on this Mac, and those you add to it will be too. Lyra opens them as before, with no passcode; another program, Claude included, can no longer read them in the file.')
    expect(restesFrancais('#overlay', 'header [data-a=close]')).toEqual([])
    ouvrir('en')
    noteDe(BETA).folder = ''
    expect(await activerCollection(ATLAS)).toBe('The note in “Atlas” is now encrypted on this Mac, and those you add to it will be too. Lyra opens them as before, with no passcode; another program, Claude included, can no longer read them in the file.')

    expect(lire(horsia.interrupteurHorsIA(noteDe(ALPHA))).querySelector('small').textContent).toBe('From the collection “Atlas”')
    noteDe(ALPHA).noai = true
    note.ouvrirNote(noteDe(ALPHA))
    await basculer(false)
    fenetre.actionConfirmee()
    expect(toast()).toBe('Still Off AI through its collection')
    un('#overlay').innerHTML = '<input type="checkbox" id="fnoai">'
    horsia.collectionEnregistree(etat.espace.folders[0])
    expect(toast()).toBe('Off AI removed from the collection')

    ouvrir('en', 'notes', [scellee])
    note.ouvrirNote(noteDe(ID(30)))
    expect([...document.querySelectorAll('#overlay p')].map((p) => p.textContent)).toEqual([
      'This device’s key doesn’t open this content: it was encrypted with another key.',
      'It stays intact in your space, as is, and will open again when its key is available.',
    ])
    expect(libelles('#overlay .actions')).toEqual(['Close'])
    fenetre.fermerFenetre()
    document.dispatchEvent(new CustomEvent('lyra:horsia-ouvertes'))
    expect(toast()).toBe('Off AI notes available')
  })
})
