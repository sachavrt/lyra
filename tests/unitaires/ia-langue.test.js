// L'espace IA et la langue, hors écran : l'en-tête d'un dépôt accepte les clés et les valeurs anglaises, la raison
// d'un refus est écrite dans la langue de l'espace, et `outils/lyra-lire.mjs` comprend les commandes anglaises.
// Le français, lui, est couvert par depot.test.js et lyra-lire.test.js, qui ne changent pas.
import { test, expect, describe, beforeAll, afterAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { analyserDepot, appliquerDepot } from '../../interface/src/ia/depot.js'
import { notes, lire } from '../../outils/lyra-lire.mjs'
import { espaceIA, PROJETS } from '../jeux/espace-ia.mjs'

const ID = (n) => n.toString(16).padStart(24, '0')
const versHtml = (md) => md.split('\n').filter(Boolean).map((l) => '<p>' + l + '</p>').join('')
const MAINTENANT = Date.parse('2026-12-13T10:00:00+01:00')
const FRANCAIS = /[àâçéèêëîïôùûœ«»]/i

function banc(lang) {
  const espace = { version: 2, folders: [], notes: [], prefs: lang ? { lang } : {}, projects: [] }
  let n = 0
  const deposer = (texte, options = {}) => appliquerDepot(espace, texte, { versHtml, maintenant: MAINTENANT, nouvelId: () => ID(++n), ...options })
  return { espace, deposer }
}

const depot = (lignes, corps = 'Contenu.') => '---\n' + lignes.join('\n') + '\n---\n' + corps + '\n'

// --- L'en-tête d'un dépôt ---

const NOTE_FR = ['id: atlas-cr-1', 'projet: Atlas', 'type: compte-rendu', 'titre: Point du 13 décembre', 'date: 2026-12-13', 'etiquettes: [tuiles, cache]']
const FICHE_FR = [
  'projet: Atlas',
  'type: projet',
  'statut: en pause',
  'resume: Cartes hors ligne.',
  'chemin: ~/projets/atlas',
  'couleur: "#5EC8FF"',
  'liens:',
  '  - Suivi | https://exemple.test/suivi',
  '  - https://exemple.test/docs',
  'racines:',
  '  instructions: [~/projets/atlas]',
  '  skills: [~/projets/atlas/.claude/skills]',
  '  agents: [~/projets/atlas/.claude/agents]',
  '  memoire: [~/projets/atlas/memoire]',
  '  documents: [~/projets/atlas/docs]',
]
const NOTE_EN = ['id: atlas-cr-1', 'project: Atlas', 'type: report', 'title: Point du 13 décembre', 'date: 2026-12-13', 'tags: [tuiles, cache]']
const FICHE_EN = [
  'project: Atlas',
  'type: project',
  'status: paused',
  'summary: Cartes hors ligne.',
  'path: ~/projets/atlas',
  'color: "#5EC8FF"',
  'links:',
  '  - Suivi | https://exemple.test/suivi',
  '  - https://exemple.test/docs',
  'roots:',
  '  instructions: [~/projets/atlas]',
  '  skills: [~/projets/atlas/.claude/skills]',
  '  agents: [~/projets/atlas/.claude/agents]',
  '  memory: [~/projets/atlas/memoire]',
  '  documents: [~/projets/atlas/docs]',
]
const remplacer = (lignes, avant, apres) => {
  expect(lignes.some((l) => l.startsWith(avant))).toBe(true)
  return lignes.map((l) => (l.startsWith(avant) ? apres + l.slice(avant.length) : l))
}

describe('en-tête d’un dépôt : chaque clé et chaque valeur anglaise vaut son équivalent français', () => {
  test.each([
    ['project', 'projet: ', 'project: '],
    ['title', 'titre: ', 'title: '],
    ['tags', 'etiquettes: ', 'tags: '],
    ['type: report', 'type: compte-rendu', 'type: report'],
    ['les majuscules ne comptent pas', 'type: compte-rendu', 'Type: Report'],
  ])('note : %s', (nom, francais, anglais) => {
    const attendu = analyserDepot(depot(NOTE_FR))
    expect(attendu.ok).toBe(true)
    expect(analyserDepot(depot(remplacer(NOTE_FR, francais, anglais)))).toEqual(attendu)
  })

  test('type: note et type absent donnent une note, dans les deux langues', () => {
    const attendu = analyserDepot(depot(remplacer(NOTE_FR, 'type: compte-rendu', 'type: note')))
    expect(attendu.entete.type).toBe('note')
    expect(analyserDepot(depot(['id: atlas-cr-1', 'project: Atlas', 'title: Point du 13 décembre', 'date: 2026-12-13', 'tags: [tuiles, cache]']))).toEqual(attendu)
  })

  test.each([
    ['type: project', 'type: projet', 'type: project'],
    ['project', 'projet: ', 'project: '],
    ['status', 'statut: ', 'status: '],
    ['summary', 'resume: ', 'summary: '],
    ['path', 'chemin: ', 'path: '],
    ['color', 'couleur: ', 'color: '],
    ['links', 'liens:', 'links:'],
    ['roots', 'racines:', 'roots:'],
    ['roots → memory', '  memoire: ', '  memory: '],
  ])('fiche de projet : %s', (nom, francais, anglais) => {
    const attendu = analyserDepot(depot(FICHE_FR))
    expect(attendu.ok).toBe(true)
    expect(Object.keys(attendu.entete).sort()).toEqual(['chemin', 'couleur', 'liens', 'projet', 'racines', 'resume', 'statut', 'type'])
    expect(Object.values(attendu.entete.racines).map((r) => r.length)).toEqual([1, 1, 1, 1, 1])
    expect(analyserDepot(depot(remplacer(FICHE_FR, francais, anglais)))).toEqual(attendu)
  })

  test.each([
    ['active', 'en cours', 'en-cours'],
    ['paused', 'en pause', 'en-pause'],
    ['done', 'terminé', 'termine'],
    ['Active', 'En cours', 'en-cours'],
  ])('statut : %s vaut « %s »', (anglais, francais, range) => {
    const fiche = (cle, valeur) => analyserDepot(depot(['projet: Atlas', 'type: projet', cle + ': ' + valeur]))
    expect(fiche('statut', francais).entete.statut).toBe(range)
    expect(fiche('status', anglais)).toEqual(fiche('statut', francais))
    expect(fiche('statut', anglais)).toEqual(fiche('statut', francais))
  })

  test('un en-tête tout en anglais donne le même en-tête qu’en français, note comme fiche', () => {
    expect(analyserDepot(depot(NOTE_EN))).toEqual(analyserDepot(depot(NOTE_FR)))
    expect(analyserDepot(depot(FICHE_EN))).toEqual(analyserDepot(depot(FICHE_FR)))
  })

  test('déposés, un dépôt anglais et son équivalent français laissent exactement le même espace : une seule forme y est rangée', () => {
    const fr = banc(), en = banc()
    fr.deposer(depot(FICHE_FR))
    fr.deposer(depot(NOTE_FR))
    en.deposer(depot(FICHE_EN))
    en.deposer(depot(NOTE_EN))
    expect(en.espace).toEqual(fr.espace)
    expect(en.espace.notes[0]).toMatchObject({ kind: 'compte-rendu', tags: ['tuiles', 'cache'] })
    expect(en.espace.projects[0]).toMatchObject({ status: 'en-pause', summary: 'Cartes hors ligne.', path: '~/projets/atlas', color: '#5ec8ff' })
    expect(en.espace.projects[0].roots.memory).toEqual(['~/projets/atlas/memoire'])
    // Un second dépôt, dans l'autre langue, met à jour la même note.
    en.deposer(depot(NOTE_FR, 'Suite.'))
    expect(en.espace.notes.length).toBe(1)
    expect(en.espace.notes[0].body).toBe('<p>Suite.</p>')
  })
})

// --- La raison d'un refus ---

const REFUS = [
  ['fichier vide', () => '', /vide/, /empty/i],
  ['pas d’en-tête', () => 'Juste du texte.\n', /en-tête/, /header/],
  ['en-tête jamais refermé', () => '---\nid: a\nproject: Atlas\nTexte\n', /referm/, /closed/],
  ['ligne illisible', () => '---\nid: a\nproject Atlas\n---\nTexte\n', /ligne 3/, /line 3/],
  ['type inconnu', () => depot(['id: a', 'project: Atlas', 'title: T', 'type: skill']), /« skill »/, /"skill".*note, report or project/],
  ['projet manquant', () => depot(['id: a', 'title: T']), /« projet »/, /"project"/],
  ['identifiant manquant', () => depot(['project: Atlas', 'title: T']), /« id »/, /"id"/],
  ['identifiant trop long', () => depot(['id: ' + 'a'.repeat(201), 'project: Atlas', 'title: T']), /trop long/, /too long/],
  ['titre manquant', () => depot(['id: a', 'project: Atlas']), /« titre »/, /"title"/],
]

describe('la raison d’un refus est écrite dans la langue de l’espace', () => {
  test.each(REFUS)('%s', (nom, fichier, francais, anglais) => {
    for (const lang of [undefined, 'fr']) {
      const r = banc(lang).deposer(fichier())
      expect(r.issue).toBe('refuse')
      expect(r.raison).toMatch(francais)
    }
    const r = banc('en').deposer(fichier())
    expect(r.issue).toBe('refuse')
    expect(r.raison).toMatch(anglais)
    expect(r.raison).not.toMatch(FRANCAIS)
  })

  test('note supprimée définitivement, verrouillée ou « Hors IA » : la raison suit la langue, la règle ne change pas', () => {
    const CR = ['id: atlas-cr-1', 'project: Atlas', 'type: report', 'title: Point']
    for (const [lang, raisons] of [['fr', [/supprimée définitivement/, /verrouillée/, /Hors IA/]], ['en', [/permanently deleted/, /locked with a passcode/, /"Off AI"/]]]) {
      const supprimee = banc(lang)
      supprimee.deposer(depot(CR))
      supprimee.espace.notes = []
      const verrouillee = banc(lang)
      verrouillee.deposer(depot(CR))
      const { id, edited, space, project, author, kind, seen, source } = verrouillee.espace.notes[0]
      verrouillee.espace.notes[0] = { id, edited, chat: false, salt: 's', iv: 'i', box: 'chiffré', space, project, author, kind, seen, source }
      const horsIA = banc(lang)
      horsIA.deposer(depot(CR))
      horsIA.espace.notes[0].noai = true
      ;[supprimee, verrouillee, horsIA].forEach((b, i) => {
        const avant = structuredClone(b.espace.notes)
        const r = b.deposer(depot(CR, 'Version 2.'))
        expect(r.issue).toBe('refuse')
        expect(r.raison).toMatch(raisons[i])
        if (lang === 'en') expect(r.raison).not.toMatch(FRANCAIS)
        expect(b.espace.notes).toEqual(avant)
      })
    }
  })

  test('analyserDepot seul parle français, sauf si on lui donne la langue', () => {
    expect(analyserDepot('').raison).toBe('Fichier vide.')
    expect(analyserDepot('', { langue: 'en' }).raison).toBe('Empty file.')
  })
})

// --- outils/lyra-lire.mjs ---

const COLLECTION_PRIVEE = ID(0xf2)

// Le jeu synthétique, plus tout ce que l'outil doit sauter (les mêmes cas que lyra-lire.test.js).
function espace(lang) {
  const e = espaceIA()
  if (lang) e.prefs.lang = lang
  e.folders.push({ id: COLLECTION_PRIVEE, name: 'Privé', color: '#ff8876', noai: true })
  e.notes.push(
    { id: ID(0x900), edited: 1, chat: false, salt: 's', iv: 'i', box: 'CHIFFRE-VERROU', space: 'ia', project: PROJETS.atlas, author: 'moi' },
    { id: ID(0x901), edited: 1, noai: true, salt: 's', iv: 'i', box: 'CHIFFRE-HORSIA', space: 'ia', project: PROJETS.atlas },
    { id: ID(0x902), title: 'Titre hors IA en clair', tags: ['secret'], body: '<p>Contenu secret hors IA, plan de table.</p>', folder: '', edited: 1, noai: true, space: 'ia', project: PROJETS.atlas },
    { id: ID(0x903), title: 'Dans la collection privée', tags: [], body: '<p>Contenu de la collection privée, plan secret.</p>', folder: COLLECTION_PRIVEE, edited: 1 },
    { id: ID(0x904), title: '', tags: [], body: '<p>Une note sans titre, avec le mot plan.</p>', folder: '', edited: 1 },
  )
  return e
}

const INTERDITS = ['CHIFFRE-VERROU', 'CHIFFRE-HORSIA', 'Titre hors IA en clair', 'Contenu secret hors IA', 'Dans la collection privée', 'Contenu de la collection privée']
const sansInterdit = (texte) => {
  for (const interdit of INTERDITS) expect(texte).not.toContain(interdit)
}

let dossier
const fichiers = {}
beforeAll(() => {
  dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-lire-langue-'))
  for (const lang of ['fr', 'en']) {
    fichiers[lang] = path.join(dossier, lang + '.json')
    fs.writeFileSync(fichiers[lang], JSON.stringify(espace(lang)))
  }
  // Un espace d'avant la traduction, sans langue : il est en français.
  fichiers.ancien = path.join(dossier, 'ancien.json')
  fs.writeFileSync(fichiers.ancien, JSON.stringify(espace()))
})
afterAll(() => fs.rmSync(dossier, { recursive: true, force: true }))

const OUTIL = path.resolve(__dirname, '../../outils/lyra-lire.mjs')
// Rend {code, sortie, erreur} sans jamais lever.
function lancer(...args) {
  try {
    return { code: 0, sortie: execFileSync('node', [OUTIL, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, LYRA_HOME: dossier } }), erreur: '' }
  } catch (e) {
    return { code: e.status, sortie: String(e.stdout), erreur: String(e.stderr) }
  }
}

describe('lyra-lire.mjs : les commandes et les options anglaises valent les françaises', () => {
  test.each([
    [['projects'], ['projets']],
    [['notes', '--project', 'Atlas'], ['notes', '--projet', 'Atlas']],
    [['notes', '--space', 'notes'], ['notes', '--espace', 'notes']],
    [['notes', '--space', 'ia'], ['notes', '--espace', 'ia']],
    [['notes', '--space', 'ai'], ['notes', '--espace', 'ia']],
    [['notes', '--project', 'Atlas', '--trash'], ['notes', '--projet', 'Atlas', '--corbeille']],
    [['search', 'tuiles'], ['chercher', 'tuiles']],
    [['search', 'plan', '--project', 'atlas', '--space', 'ia'], ['chercher', 'plan', '--projet', 'atlas', '--espace', 'ia']],
    [['read', 'Plan de la refonte du moteur'], ['lire', 'Plan de la refonte du moteur']],
    [['read', ID(0x101)], ['lire', ID(0x101)]],
  ])('%j = %j', (anglais, francais) => {
    for (const lang of ['fr', 'en', 'ancien'])
      for (const json of [[], ['--json']]) {
        const attendu = lancer('--fichier', fichiers[lang], ...json, ...francais)
        const obtenu = lancer('--file', fichiers[lang], ...json, ...anglais)
        expect(attendu.code).toBe(0)
        expect(attendu.sortie.length).toBeGreaterThan(10)
        expect(obtenu).toEqual(attendu)
        sansInterdit(obtenu.sortie)
      }
  })

  test('--json rend les mêmes données quelle que soit la langue de l’espace', () => {
    for (const commande of [['projects'], ['notes', '--project', 'Atlas'], ['search', 'tuiles'], ['read', 'Plan de la refonte du moteur']])
    {
      const fr = lancer('--file', fichiers.fr, '--json', ...commande)
      expect(fr.code).toBe(0)
      expect(Object.keys(JSON.parse(fr.sortie)).length).toBeGreaterThan(0)
      expect(lancer('--file', fichiers.en, '--json', ...commande).sortie).toBe(fr.sortie)
    }
  })
})

describe('lyra-lire.mjs : les messages sont dans la langue de l’espace', () => {
  test('espace en français, ou sans langue : comme avant, même avec des commandes anglaises', () => {
    for (const f of [fichiers.fr, fichiers.ancien]) {
      expect(lancer('--file', f, 'projects').sortie).toContain('Atlas — en cours — 5 notes')
      const liste = lancer('--file', f, 'notes', '--project', 'Atlas').sortie
      expect(liste).toContain('(Atlas, Claude, compte-rendu, 2026-12-13)')
      expect(liste).toContain('4 notes verrouillées ou « Hors IA » ignorées.')
      expect(lancer('--file', f, 'notes', '--space', 'notes').sortie).toContain('Sans titre  (Notes, Moi, note, 1970-01-01)')
      expect(lancer('--file', f, 'search', 'rien de tel').sortie).toContain('Aucune note.')
    }
  })

  test('espace en anglais : projets, listes, pied, note sans titre, rien de français', () => {
    const f = fichiers.en
    const projets = lancer('--file', f, 'projects').sortie
    expect(projets).toContain('Atlas — active — 5 notes')
    expect(projets).toContain('Boréal — paused — 2 notes')
    expect(projets).toContain('Comète — done — 1 note\n')
    const liste = lancer('--file', f, 'notes', '--project', 'Atlas', '--trash').sortie
    expect(liste).toContain('Compte-rendu du 13 décembre  (Atlas, Claude, report, 2026-12-13)')
    expect(liste).toContain('(Atlas, Me, note, 2026-12-12)')
    expect(liste).toContain('[trash]')
    expect(liste).toMatch(/\n4 notes skipped: locked or "Off AI"\.\n$/)
    expect(liste).not.toMatch(/Moi|compte-rendu,|corbeille|ignorée|verrouillée/)
    expect(lancer('--file', f, 'notes', '--space', 'notes').sortie).toContain('Untitled  (Notes, Me, note, 1970-01-01)')
    expect(lancer('--file', f, 'search', 'rien de tel').sortie).toMatch(/^No notes\.\n/)
    expect(lancer('--fichier', f, 'projets').sortie).toBe(projets)
    const lue = lancer('--file', f, 'read', 'Plan de la refonte du moteur').sortie
    expect(lue).toContain('# Plan de la refonte du moteur\n')
    expect(lue).toContain('(Atlas, Claude, note, 2026-12-13)')
    expect(lue).toContain('Trois étapes : cache, rendu, recherche.')
  })

  test('une seule note sautée s’écrit au singulier, dans les deux langues', () => {
    for (const [lang, pied] of [['fr', '1 note verrouillée ou « Hors IA » ignorée.'], ['en', '1 note skipped: locked or "Off AI".']]) {
      const e = espaceIA()
      e.prefs.lang = lang
      e.notes.push({ id: ID(0x900), edited: 1, chat: false, salt: 's', iv: 'i', box: 'CHIFFRE-VERROU' })
      const f = path.join(dossier, 'une-' + lang + '.json')
      fs.writeFileSync(f, JSON.stringify(e))
      expect(lancer('--file', f, 'notes').sortie).toContain('\n' + pied + '\n')
    }
  })

  test('sans espace à lire, l’erreur est dite dans les deux langues', () => {
    const absent = lancer('--file', path.join(dossier, 'absent.json'), 'projects')
    expect(absent.code).toBe(1)
    expect(absent.erreur).toMatch(/Espace introuvable/)
    expect(absent.erreur).toMatch(/Space not found/)
    const autre = path.join(dossier, 'autre.json')
    fs.writeFileSync(autre, '{"notes":"non"}')
    const refuse = lancer('--file', autre, 'projects')
    expect(refuse.code).toBe(1)
    expect(refuse.erreur).toMatch(/espace Lyra/)
    expect(refuse.erreur).toMatch(/not a Lyra space/)
    fs.rmSync(autre)
  })
})

describe('lyra-lire.mjs : la garantie ne dépend ni de la langue ni des commandes', () => {
  test('en anglais, une note verrouillée ou « Hors IA » n’apparaît dans aucune sortie', () => {
    for (const f of [fichiers.en, fichiers.fr])
      for (const commande of [['projects'], ['notes'], ['notes', '--trash'], ['notes', '--space', 'ai'], ['notes', '--space', 'notes'], ['notes', '--project', 'Atlas'], ['search', 'plan'], ['search', 'secret'], ['search', 'CHIFFRE'], ['search', 'hors ia']])
        for (const json of [[], ['--json']]) {
          const r = lancer('--file', f, ...json, ...commande)
          expect(r.code).toBe(0)
          sansInterdit(r.sortie + r.erreur)
        }
    const trouvees = JSON.parse(lancer('--file', fichiers.en, '--json', 'search', 'plan').sortie)
    expect(trouvees.notes.map((n) => n.titre).sort()).toEqual(['Plan de la refonte du moteur', 'Untitled'])
    expect(trouvees.ignorees).toBe(4)
  })

  test('read sur une note interdite échoue sans rien afficher d’elle, en anglais comme en français', () => {
    for (const cle of [ID(0x900), ID(0x901), ID(0x902), 'Titre hors IA en clair', 'Dans la collection privée']) {
      const en = lancer('--file', fichiers.en, 'read', cle)
      expect(en.code).toBe(1)
      expect(en.sortie).toBe('')
      // Par identifiant, l'outil dit que la note ne se lit pas ; par titre, il répond comme pour un titre inconnu
      // (il ne confirme pas qu'une note protégée porte ce titre).
      const parTitre = !/^[a-f0-9]{24}$/.test(cle)
      expect(en.erreur).toBe(parTitre ? 'Note not found.\n' : 'This note is locked or "Off AI": it cannot be read here.\n')
      const fr = lancer('--file', fichiers.fr, 'read', cle)
      expect(fr.code).toBe(1)
      expect(fr.sortie).toBe('')
      expect(fr.erreur).toBe(parTitre ? 'Note introuvable.\n' : 'Cette note est verrouillée ou « Hors IA » : elle ne se lit pas ici.\n')
      const json = lancer('--file', fichiers.en, '--json', 'read', cle)
      expect(json.code).toBe(1)
      sansInterdit(json.sortie + json.erreur)
    }
    expect(lancer('--file', fichiers.en, 'read', 'unknown title').erreur).toBe('Note not found.\n')
    expect(lancer('--file', fichiers.fr, 'read', 'titre inconnu').erreur).toBe('Note introuvable.\n')
    // Les fonctions elles-mêmes, sans la ligne de commande.
    const e = espace('en')
    expect(lire(e, ID(0x902))).toEqual({ erreur: 'This note is locked or "Off AI": it cannot be read here.' })
    expect(JSON.stringify(notes(e))).not.toContain('secret')
  })

  test('rien n’est écrit dans le dossier de l’espace', () => {
    const avant = fs.readFileSync(fichiers.en, 'utf8')
    const present = fs.readdirSync(dossier).sort()
    lancer('--file', fichiers.en, 'notes')
    lancer('--file', fichiers.en, 'search', 'plan')
    lancer('--file', fichiers.en, 'read', 'Plan de la refonte du moteur')
    expect(fs.readFileSync(fichiers.en, 'utf8')).toBe(avant)
    expect(fs.readdirSync(dossier).sort()).toEqual(present)
  })
})

describe('lyra-lire.mjs : l’aide montre les deux langues', () => {
  const DEUX = ['projets', 'projects', 'chercher', 'search', 'lire', 'read', '--projet', '--project', '--espace', '--space', '--corbeille', '--trash', '--fichier', '--file', '--json']

  test('--help : sur la sortie normale, code 0', () => {
    const aide = lancer('--help')
    expect(aide.code).toBe(0)
    for (const mot of DEUX) expect(aide.sortie).toContain(mot)
    expect(lancer('--aide').sortie).toBe(aide.sortie)
    expect(lancer('-h').sortie).toBe(aide.sortie)
  })

  test('aucune commande, ou une commande inconnue : la même aide sur la sortie d’erreur, code 2, sans lire d’espace', () => {
    const aide = lancer('--help').sortie
    for (const args of [[], ['--json'], ['lister']]) {
      const r = lancer(...args)
      expect(r.code).toBe(2)
      expect(r.sortie).toBe('')
      expect(r.erreur).toBe(aide)
    }
  })
})

// --- Le skill public ---

describe('le skill « lyra » est en anglais et vaut pour n’importe quel utilisateur', () => {
  const skill = fs.readFileSync(path.resolve(__dirname, '../../claude/skills/lyra/SKILL.md'), 'utf8')
  const section = (titre) => skill.split(/^## /m).find((s) => s.startsWith(titre)) || ''

  test('en-tête YAML : le nom, et une description en anglais qui dit quand s’en servir', () => {
    const entete = skill.match(/^---\nname: lyra\ndescription: (.+)\n---\n/)
    expect(entete).not.toBeNull()
    const description = entete[1]
    expect(description).not.toMatch(FRANCAIS)
    expect(description).not.toMatch(/: /) // une valeur YAML sans guillemets ne contient pas « : »
    for (const mot of ['Lyra', 'the user', 'project', 'report', 'on your own', '"put this in Lyra"']) expect(description).toContain(mot)
  })

  test('ni texte français, ni prénom, ni chemin personnel, ni date de demande', () => {
    expect(skill.split('\n').filter((ligne) => FRANCAIS.test(ligne))).toEqual([])
    expect(skill).not.toMatch(/\/Users\/|~\/Lyra\b|~\/repos\b/)
    expect(skill).not.toMatch(/\(20\d\d-\d\d-\d\d\)/)
    expect(skill.match(/\b(he|his|him)\b/gi)).toBeNull()
    expect(skill).toContain('the user')
    expect(skill).toContain('~/Library/Application Support/Lyra/depot/')
  })

  test('les sept interdits y sont tous', () => {
    const interdits = section('What you must never do').match(/^\d\. .+$/gm)
    expect(interdits.map((i) => i[0])).toEqual(['1', '2', '3', '4', '5', '6', '7'])
    const dit = (rang, ...mots) => mots.forEach((mot) => expect(interdits[rang - 1]).toContain(mot))
    dit(1, 'Never write to `espace.json`', '`depot/`')
    dit(2, '`box`', '`boxa`', '`noai`', 'encrypted', 'backups', 'collection')
    dit(3, 'Never ask the user for a passcode')
    dit(4, 'Keychain', '`security`')
    dit(5, 'Never capture', 'screenshot', 'explicitly asks')
    dit(6, '`cat`', '`Read`', '`grep`', '`jq`', '`lyra-lire.mjs`')
    dit(7, 'only the notes of the project you are working on', 'only if they ask')
  })

  test('lire le moins possible, ne déposer que ce qui compte, ce que Lyra fait d’un dépôt', () => {
    expect(skill).toContain('Read as little as possible')
    expect(section('Lyra is the memory')).toContain('must not fill up with noise')
    expect(section('Lyra is the memory')).toContain('If you hesitate, do not drop')
    const devenir = skill.split(/^### /m).find((s) => s.startsWith('What Lyra does with a drop'))
    for (const mot of ['"new"', '"new version"', 'permanently deleted', '"Off AI"', '`depot/traite/`', '`depot/refuse/`', '.raison.txt']) expect(devenir).toContain(mot)
  })

  test('le format : les clés et les valeurs anglaises, toutes acceptées par le lecteur de dépôts', () => {
    const format = skill.split(/^### /m).find((s) => s.startsWith('The exact format'))
    for (const cle of ['id', 'project', 'type', 'title', 'date', 'tags', 'status', 'summary', 'path', 'color', 'links', 'roots']) expect(format).toContain('`' + cle + '`')
    for (const valeur of ['note', 'report', 'project', 'active', 'paused', 'done']) expect(format).toContain('`' + valeur + '`')
    const exemples = [...skill.matchAll(/```markdown\n([\s\S]*?)```/g)].map((m) => m[1])
    expect(exemples.length).toBe(3)
    const cles = new Set()
    for (const exemple of exemples) {
      expect(analyserDepot(exemple, { langue: 'en' }).ok).toBe(true)
      for (const ligne of exemple.split('---')[1].split('\n')) if (/^\s*[a-z]+:/.test(ligne)) cles.add(ligne.trim().split(':')[0])
    }
    expect([...cles].sort()).toEqual(['agents', 'color', 'date', 'documents', 'id', 'instructions', 'links', 'memory', 'path', 'project', 'roots', 'skills', 'status', 'summary', 'tags', 'title', 'type'])
    expect(exemples.map((e) => analyserDepot(e).entete.type)).toEqual(['note', 'compte-rendu', 'projet'])
  })

  test('les commandes de l’outil sont données en anglais, avec le chemin du dépôt à remplir, et elles marchent', () => {
    const commandes = [...section('Reading the Lyra space').matchAll(/^node <path to the Lyra repository>\/outils\/lyra-lire\.mjs (.+?)(?:\s+#.*)?$/gm)].map((m) => m[1])
    expect(commandes.map((c) => c.split(' ')[0])).toEqual(['projects', 'notes', 'notes', 'search', 'read', 'read'])
    expect(commandes.join('\n')).toContain('notes --project Atlas')
    expect(commandes.join('\n')).toContain('notes --space notes')
    for (const option of ['`--json`', '`--trash`']) expect(section('Reading the Lyra space')).toContain(option)
    expect(skill).not.toMatch(/lyra-lire\.mjs (projets|chercher|lire)\b|--projet\b|--espace\b|--corbeille\b/)
    for (const commande of commandes) {
      const args = commande.match(/"[^"]*"|\S+/g).map((a) => a.replace(/^"|"$/g, ''))
      const r = lancer('--file', fichiers.en, ...args)
      expect([0, 1]).toContain(r.code) // 1 : la note de l'exemple n'existe pas dans le jeu ; 2 serait une commande inconnue
      expect(r.erreur).not.toContain('lyra-lire.mjs —')
    }
  })
})
