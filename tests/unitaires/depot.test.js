// La boîte de dépôt, côté interface : lecture de l'en-tête d'un fichier déposé par Claude, puis application
// à l'espace. Une règle de la structure (5.8) = un test.
import { test, expect, describe } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { analyserDepot, appliquerDepot, empreinteDe, estModifiee } from '../../interface/src/ia/depot.js'

const ID = (n) => String(n).padStart(24, '0')
// Convertisseur d'essai : un paragraphe par ligne. (Dans l'app, c'est l'éditeur qui convertit le Markdown.)
const versHtml = (md) => md.split('\n').filter(Boolean).map((l) => '<p>' + l + '</p>').join('')
const MAINTENANT = Date.parse('2026-12-13T10:00:00+01:00')

function banc(espace = { version: 2, folders: [], notes: [], prefs: {}, projects: [] }) {
  let n = 0
  const deposer = (texte, options = {}) => appliquerDepot(espace, texte, { versHtml, maintenant: MAINTENANT, nouvelId: () => ID(++n), ...options })
  return { espace, deposer }
}

const depot = (entete, corps = 'Contenu.') => '---\n' + Object.entries(entete).map(([c, v]) => c + ': ' + v).join('\n') + '\n---\n' + corps + '\n'
const CR = { id: 'atlas-cr-1', projet: 'Atlas', type: 'compte-rendu', titre: 'Compte-rendu du 13 décembre', date: '2026-12-13', etiquettes: '[tuiles, cache]' }

describe('lecture de l’en-tête', () => {
  test('l’exemple de la structure : identifiant, projet, type, titre, date, étiquettes, commentaire ignoré', () => {
    const r = analyserDepot(
      '---\nid: atlas-compte-rendu-2026-12-13\nprojet: Atlas\ntype: compte-rendu            # note | compte-rendu | projet\ntitre: Compte-rendu du 13 décembre\ndate: 2026-12-13\netiquettes: [ios, spm]\n---\nContenu en Markdown…\n',
    )
    expect(r.ok).toBe(true)
    expect(r.entete).toEqual({
      id: 'atlas-compte-rendu-2026-12-13',
      projet: 'Atlas',
      type: 'compte-rendu',
      titre: 'Compte-rendu du 13 décembre',
      date: '2026-12-13',
      etiquettes: ['ios', 'spm'],
    })
    expect(r.corps).toBe('Contenu en Markdown…\n')
  })

  test('guillemets, deux-points dans la valeur, liste en bloc, clés accentuées, fins de ligne Windows', () => {
    const r = analyserDepot('---\r\nid: "a: b"\r\nprojet: \'Atlas # 2\'\r\ntitre: Note : la suite\r\nétiquettes:\r\n  - "#un"\r\n  - deux mots\r\n---\r\nCorps\r\n')
    expect(r.entete).toMatchObject({ id: 'a: b', projet: 'Atlas # 2', titre: 'Note : la suite', etiquettes: ['un', 'deux mots'], type: 'note' })
    expect(r.corps).toBe('Corps\n')
  })

  test('fiche de projet : statut, résumé, chemin, liens, couleur, racines', () => {
    const r = analyserDepot(
      '---\nprojet: Atlas\ntype: projet\nstatut: En pause\nresume: Cartes hors ligne.\nchemin: ~/projets/atlas\ncouleur: "#5EC8FF"\nliens:\n  - Suivi | https://exemple.test/suivi\n  - https://exemple.test/docs\nracines:\n  instructions: [~/projets/atlas]\n  skills: [~/projets/atlas/.claude/skills, ~/.claude/skills]\n  memoire:\n    - ~/.claude/projects/-atlas/memory\n  documents: [~/projets/atlas/docs]\n---\n',
    )
    expect(r.ok).toBe(true)
    expect(r.entete).toEqual({
      projet: 'Atlas',
      type: 'projet',
      statut: 'en-pause',
      resume: 'Cartes hors ligne.',
      chemin: '~/projets/atlas',
      couleur: '#5ec8ff',
      liens: [{ label: 'Suivi', url: 'https://exemple.test/suivi' }, { label: '', url: 'https://exemple.test/docs' }],
      racines: {
        instructions: ['~/projets/atlas'],
        skills: ['~/projets/atlas/.claude/skills', '~/.claude/skills'],
        agents: [],
        memory: ['~/.claude/projects/-atlas/memory'],
        docs: ['~/projets/atlas/docs'],
      },
    })
  })

  test('sans titre, le premier titre du texte sert de titre et quitte le corps', () => {
    const r = analyserDepot('---\nid: a\nprojet: Atlas\n---\n# Le plan\n\nTexte.\n')
    expect(r.entete.titre).toBe('Le plan')
    expect(r.corps).toBe('\nTexte.\n')
  })

  test.each([
    ['pas d’en-tête', 'Juste du texte.\n', /en-tête/],
    ['en-tête jamais refermé', '---\nid: a\nprojet: Atlas\nTexte\n', /en-tête/],
    ['identifiant manquant', depot({ projet: 'Atlas', titre: 'T' }), /« id »/],
    ['projet manquant', depot({ id: 'a', titre: 'T' }), /« projet »/],
    ['titre manquant', depot({ id: 'a', projet: 'Atlas' }), /« titre »/],
    ['type inconnu', depot({ id: 'a', projet: 'Atlas', titre: 'T', type: 'skill' }), /type/],
    ['ligne illisible', '---\nid: a\nprojet Atlas\n---\nTexte\n', /ligne 3/],
    ['fichier vide', '', /vide/],
  ])('fichier illisible refusé avec la raison : %s', (nom, texte, raison) => {
    const r = analyserDepot(texte)
    expect(r.ok).toBe(false)
    expect(r.raison).toMatch(raison)
  })
})

describe('le skill « lyra » et le lecteur de dépôts disent la même chose', () => {
  const skill = fs.readFileSync(path.resolve(__dirname, '../../claude/skills/lyra/SKILL.md'), 'utf8')
  const exemples = [...skill.matchAll(/```markdown\n([\s\S]*?)```/g)].map((m) => m[1])

  // Le skill public est écrit en anglais : ses exemples utilisent les clés anglaises, lues comme les françaises.
  test('les trois exemples du skill sont des dépôts valides : une note, un compte-rendu, une fiche de projet', () => {
    expect(exemples.length).toBe(3)
    const lus = exemples.map(analyserDepot)
    expect(lus.map((l) => l.ok)).toEqual([true, true, true])
    expect(lus.map((l) => l.entete.type)).toEqual(['note', 'compte-rendu', 'projet'])
    expect(lus[0].entete).toMatchObject({ id: 'atlas-engine-plan', projet: 'Atlas', titre: 'Engine rework plan', date: '2026-12-13', etiquettes: ['tiles', 'plan'] })
    expect(lus[2].entete).toMatchObject({ statut: 'en-cours', chemin: '~/projects/atlas', couleur: '#5ec8ff' })
    expect(lus[2].entete.liens).toEqual([{ label: 'Tracking board', url: 'https://example.test/atlas/board' }, { label: '', url: 'https://example.test/atlas/docs' }])
    expect(Object.values(lus[2].entete.racines).map((r) => r.length)).toEqual([1, 1, 1, 1, 1])
  })

  test('déposés dans un espace vide, ils donnent un projet et deux notes', () => {
    const { espace, deposer } = banc()
    expect(exemples.map((e) => deposer(e).issue)).toEqual(['traite', 'traite', 'traite'])
    expect(espace.projects.map((p) => [p.name, p.status, p.path])).toEqual([['Atlas', 'en-cours', '~/projects/atlas']])
    expect(espace.notes.map((n) => n.kind).sort()).toEqual(['compte-rendu', 'note'])
  })

  test('une couleur sans guillemets est lue quand même', () => {
    expect(analyserDepot('---\nprojet: Atlas\ntype: projet\ncouleur: #5EC8FF\n---\n').entete.couleur).toBe('#5ec8ff')
  })
})

describe('application à l’espace', () => {
  test('un dépôt crée une note de Claude, non vue, dans le projet, avec l’empreinte de son titre et de son texte', () => {
    const { espace, deposer } = banc()
    espace.projects.push({ id: ID(900), name: 'Atlas', color: '#5ec8ff', status: 'en-cours', summary: '', links: [], roots: {}, editedFields: [] })
    const r = deposer(depot(CR))
    expect(r).toMatchObject({ issue: 'traite', effet: 'creee' })
    expect(espace.notes).toEqual([
      {
        id: ID(1),
        title: 'Compte-rendu du 13 décembre',
        tags: ['tuiles', 'cache'],
        body: '<p>Contenu.</p>',
        folder: '',
        edited: Date.parse('2026-12-13T12:00:00'),
        space: 'ia',
        project: ID(900),
        author: 'claude',
        kind: 'compte-rendu',
        seen: false,
        source: { type: 'depot', id: 'atlas-cr-1', empreinte: empreinteDe('Compte-rendu du 13 décembre', '<p>Contenu.</p>') },
      },
    ])
    expect(espace.projects.length).toBe(1)
  })

  test('sans date, la note porte l’heure du dépôt ; le projet est retrouvé sans tenir compte de la casse ni des accents', () => {
    const { espace, deposer } = banc()
    espace.projects.push({ id: ID(900), name: 'Boréal', editedFields: [] })
    deposer(depot({ id: 'b-1', projet: 'boreal', titre: 'T' }))
    expect(espace.notes[0]).toMatchObject({ edited: MAINTENANT, project: ID(900), kind: 'note' })
    expect(espace.projects.length).toBe(1)
  })

  test('projet inconnu : il est créé, avec son seul nom', () => {
    const { espace, deposer } = banc()
    deposer(depot({ ...CR, projet: 'Comète' }))
    expect(espace.projects.length).toBe(1)
    expect(espace.projects[0]).toMatchObject({ name: 'Comète', status: 'en-cours', summary: '', links: [], editedFields: [] })
    expect(espace.projects[0].id).toBe(ID(1))
    expect(espace.notes[0].project).toBe(ID(1))
  })

  test('même id, note non modifiée : elle est mise à jour sur place et redevient « non vue »', () => {
    const { espace, deposer } = banc()
    deposer(depot(CR))
    const note = espace.notes[0]
    note.seen = true
    const r = deposer(depot({ ...CR, titre: 'Compte-rendu complété', etiquettes: '[tuiles, mesure]' }, 'Nouveau contenu.'))
    expect(r).toMatchObject({ issue: 'traite', effet: 'mise-a-jour' })
    expect(espace.notes.length).toBe(1)
    expect(espace.notes[0]).toBe(note)
    expect(note).toMatchObject({ title: 'Compte-rendu complété', body: '<p>Nouveau contenu.</p>', seen: false, tags: ['tuiles', 'cache', 'mesure'] })
    expect(estModifiee(note)).toBe(false)
  })

  test('mettre en favori, étiqueter ou déplacer ne compte pas comme une modification', () => {
    const { espace, deposer } = banc()
    deposer(depot(CR))
    const note = espace.notes[0]
    Object.assign(note, { fav: true, tags: ['à-moi'], project: ID(777), seen: true })
    deposer(depot(CR, 'Version 2.'))
    expect(espace.notes.length).toBe(1)
    // Le texte suit le dépôt ; le favori, les étiquettes de l’utilisateur et la place qu'il a choisie restent.
    expect(note).toMatchObject({ body: '<p>Version 2.</p>', fav: true, project: ID(777), tags: ['à-moi', 'tuiles', 'cache'] })
  })

  test('une note renvoyée dans l’espace Notes reste reliée à son dépôt et y reste', () => {
    const { espace, deposer } = banc()
    deposer(depot(CR))
    Object.assign(espace.notes[0], { space: 'notes', folder: ID(55) })
    delete espace.notes[0].project
    deposer(depot(CR, 'Version 2.'))
    expect(espace.notes.length).toBe(1)
    expect(espace.notes[0]).toMatchObject({ space: 'notes', folder: ID(55), body: '<p>Version 2.</p>' })
    expect(espace.notes[0].project).toBeUndefined()
  })

  test('même dépôt redéposé à l’identique : rien ne change, la note reste vue', () => {
    const { espace, deposer } = banc()
    deposer(depot(CR))
    espace.notes[0].seen = true
    const avant = JSON.stringify(espace)
    expect(deposer(depot(CR))).toMatchObject({ issue: 'traite', effet: 'inchangee' })
    expect(JSON.stringify(espace)).toBe(avant)
  })

  test.each([
    ['son texte', (n) => (n.body = '<p>Contenu, corrigé par l’utilisateur.</p>')],
    ['son titre', (n) => (n.title = 'Mon titre')],
  ])('même id mais l’utilisateur a modifié %s : sa version reste intacte et se détache, celle de Claude arrive à côté', (quoi, modifier) => {
    const { espace, deposer } = banc()
    deposer(depot(CR))
    const sienne = espace.notes[0]
    sienne.seen = true
    sienne.fav = true
    modifier(sienne)
    const copie = structuredClone(sienne)
    const r = deposer(depot(CR, 'Version 2 de Claude.'))
    expect(r).toMatchObject({ issue: 'traite', effet: 'nouvelle-version' })
    expect(espace.notes.length).toBe(2)
    // La version de l’utilisateur : titre, texte, favori inchangés ; elle ne suit plus le dépôt.
    expect(sienne).toEqual({ ...copie, source: { ...copie.source, detache: true } })
    const nouvelle = espace.notes.find((n) => n !== sienne)
    expect(nouvelle).toMatchObject({
      title: CR.titre,
      body: '<p>Version 2 de Claude.</p>',
      project: sienne.project,
      space: 'ia',
      author: 'claude',
      seen: false,
      source: { type: 'depot', id: 'atlas-cr-1', nouvelleVersion: true },
    })
    expect(nouvelle.fav).toBeUndefined()
    // Les dépôts suivants mettent à jour la nouvelle version, jamais celle de l’utilisateur.
    deposer(depot(CR, 'Version 3 de Claude.'))
    expect(espace.notes.length).toBe(2)
    expect(nouvelle.body).toBe('<p>Version 3 de Claude.</p>')
    expect(sienne.body).toBe(copie.body)
  })

  test('note visée dans la corbeille : mise à jour sur place, elle y reste', () => {
    const { espace, deposer } = banc()
    deposer(depot(CR))
    espace.notes[0].deleted = true
    const r = deposer(depot(CR, 'Version 2.'))
    expect(r).toMatchObject({ issue: 'traite', effet: 'mise-a-jour' })
    expect(espace.notes.length).toBe(1)
    expect(espace.notes[0]).toMatchObject({ deleted: true, body: '<p>Version 2.</p>' })
  })

  test('note modifiée par l’utilisateur puis mise à la corbeille : rien n’est écrasé, la nouvelle version la rejoint dans la corbeille', () => {
    const { espace, deposer } = banc()
    deposer(depot(CR))
    Object.assign(espace.notes[0], { body: '<p>À moi.</p>', deleted: true })
    deposer(depot(CR, 'Version 2.'))
    expect(espace.notes.length).toBe(2)
    expect(espace.notes.every((n) => n.deleted)).toBe(true)
    expect(espace.notes.map((n) => n.body).sort()).toEqual(['<p>Version 2.</p>', '<p>À moi.</p>'])
  })

  test('note supprimée définitivement : elle n’est jamais recréée, son id rejoint la liste des dépôts refusés', () => {
    const { espace, deposer } = banc()
    deposer(depot(CR))
    espace.notes = [] // suppression définitive depuis la corbeille
    const r = deposer(depot(CR, 'Version 2.'))
    expect(r.issue).toBe('refuse')
    expect(r.raison).toMatch(/supprimée définitivement/)
    expect(espace.notes).toEqual([])
    expect(espace.depots.refuses).toEqual(['atlas-cr-1'])
    // Et les fois suivantes non plus.
    expect(deposer(depot(CR, 'Version 3.')).issue).toBe('refuse')
    expect(espace.notes).toEqual([])
    // Un autre identifiant passe normalement.
    expect(deposer(depot({ ...CR, id: 'atlas-cr-2' })).issue).toBe('traite')
  })

  test('note verrouillée par code : jamais modifiée, dépôt refusé, pas de doublon', () => {
    const { espace, deposer } = banc()
    deposer(depot(CR))
    const { id, edited, space, project, author, kind, seen, source } = espace.notes[0]
    // Verrouillée : tout est dans `box`, sauf les champs en clair (5.5), dont `source`.
    const verrouillee = { id, edited, chat: false, salt: 's', iv: 'i', box: 'chiffré', space, project, author, kind, seen, source }
    espace.notes[0] = verrouillee
    const copie = structuredClone(verrouillee)
    const r = deposer(depot(CR, 'Version 2.'))
    expect(r.issue).toBe('refuse')
    expect(r.raison).toMatch(/verrouillée/)
    expect(espace.notes).toEqual([copie])
  })

  test('note « Hors IA » : même règle que pour une note verrouillée', () => {
    const { espace, deposer } = banc()
    deposer(depot(CR))
    espace.notes[0].noai = true
    const copie = structuredClone(espace.notes[0])
    const r = deposer(depot(CR, 'Version 2.'))
    expect(r.issue).toBe('refuse')
    expect(r.raison).toMatch(/Hors IA/)
    expect(espace.notes).toEqual([copie])
  })

  test('note ouverte dans l’éditeur : le dépôt attend, rien n’est touché', () => {
    const { espace, deposer } = banc()
    deposer(depot(CR))
    const avant = JSON.stringify(espace)
    expect(deposer(depot(CR, 'Version 2.'), { noteOuverte: espace.notes[0].id })).toEqual({ issue: 'attente' })
    expect(JSON.stringify(espace)).toBe(avant)
  })

  test('type projet : crée la fiche avec statut, résumé, chemin, liens, couleur et racines', () => {
    const { espace, deposer } = banc()
    const r = deposer(
      '---\nprojet: Atlas\ntype: projet\nstatut: en pause\nresume: Cartes hors ligne.\nchemin: ~/projets/atlas\ncouleur: "#56dfbc"\nliens: [Suivi | https://exemple.test/suivi]\nracines:\n  skills: [~/projets/atlas/.claude/skills]\n---\n',
    )
    expect(r).toMatchObject({ issue: 'traite', effet: 'projet' })
    expect(espace.projects).toEqual([
      {
        id: ID(1),
        name: 'Atlas',
        color: '#56dfbc',
        status: 'en-pause',
        summary: 'Cartes hors ligne.',
        path: '~/projets/atlas',
        links: [{ label: 'Suivi', url: 'https://exemple.test/suivi' }],
        roots: { instructions: [], skills: ['~/projets/atlas/.claude/skills'], agents: [], memory: [], docs: [] },
        editedFields: [],
      },
    ])
    expect(espace.notes).toEqual([])
  })

  test('type projet : ne remplace jamais un champ que l’utilisateur a modifié à la main (editedFields)', () => {
    const { espace, deposer } = banc()
    espace.projects.push({
      id: ID(900), name: 'Atlas', color: '#ab8aff', status: 'termine', summary: 'Résumé de l’utilisateur.', links: [],
      roots: { instructions: [], skills: [], agents: [], memory: [], docs: [] }, editedFields: ['status', 'summary'],
    })
    const r = deposer('---\nprojet: atlas\ntype: projet\nstatut: en cours\nresume: Résumé de Claude.\nchemin: ~/projets/atlas\ncouleur: "#56dfbc"\n---\n')
    expect(r).toMatchObject({ issue: 'traite', effet: 'projet', ignores: ['status', 'summary'] })
    expect(espace.projects[0]).toMatchObject({ status: 'termine', summary: 'Résumé de l’utilisateur.', path: '~/projets/atlas', color: '#56dfbc', name: 'Atlas' })
    // Un dépôt ne compte pas comme une modification à la main.
    expect(espace.projects[0].editedFields).toEqual(['status', 'summary'])
  })

  test('type projet : seuls les champs présents dans le dépôt sont appliqués', () => {
    const { espace, deposer } = banc()
    deposer('---\nprojet: Atlas\ntype: projet\nresume: Un.\nchemin: ~/a\n---\n')
    deposer('---\nprojet: Atlas\ntype: projet\nstatut: terminé\n---\n')
    expect(espace.projects[0]).toMatchObject({ summary: 'Un.', path: '~/a', status: 'termine' })
  })

  test('fichier illisible : refusé avec la raison, rien n’est créé', () => {
    const { espace, deposer } = banc()
    const r = deposer('Bonjour, pas d’en-tête ici.\n')
    expect(r.issue).toBe('refuse')
    expect(r.raison).toMatch(/en-tête/)
    expect(espace).toEqual({ version: 2, folders: [], notes: [], prefs: {}, projects: [] })
  })

  test('le titre repris en tête du texte n’est pas répété dans la note', () => {
    const { espace, deposer } = banc()
    deposer(depot({ id: 'a', projet: 'Atlas', titre: 'Le plan' }, '# Le plan\n\nTexte.'))
    expect(espace.notes[0].body).toBe('<p>Texte.</p>')
  })
})
