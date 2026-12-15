// outils/lyra-lire.mjs : ce que Claude utilise pour lire l'espace de Lyra quand l’utilisateur le lui demande.
// Il ne doit jamais rien rendre d'une note verrouillée (`box`) ni d'une note « Hors IA » (`noai`).
import { test, expect, beforeAll, afterAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ouvrir, projets, notes, chercher, lire, texteDuHtml, estInterdite } from '../../outils/lyra-lire.mjs'
import { espaceIA, PROJETS } from '../jeux/espace-ia.mjs'

const ID = (n) => n.toString(16).padStart(24, '0')
const COLLECTION_PRIVEE = ID(0xf2)

// Le jeu synthétique, plus tout ce que l'outil doit sauter.
function espace() {
  const e = espaceIA()
  e.folders.push({ id: COLLECTION_PRIVEE, name: 'Privé', color: '#ff8876', noai: true })
  e.notes.push(
    // Verrouillée par code : tout est dans `box`.
    { id: ID(0x900), edited: 1, chat: false, salt: 's', iv: 'i', box: 'CHIFFRE-VERROU', space: 'ia', project: PROJETS.atlas, author: 'moi' },
    // Hors IA : chiffrée avec la clé d'appareil.
    { id: ID(0x901), edited: 1, noai: true, salt: 's', iv: 'i', box: 'CHIFFRE-HORSIA', space: 'ia', project: PROJETS.atlas },
    // Hors IA dont le texte serait encore en clair (cas qui ne doit pas arriver) : sautée quand même.
    { id: ID(0x902), title: 'Titre hors IA en clair', tags: ['secret'], body: '<p>Contenu secret hors IA, plan de table.</p>', folder: '', edited: 1, noai: true, space: 'ia', project: PROJETS.atlas },
    // Dans une collection Hors IA, sans marqueur sur la note elle-même : sautée aussi.
    { id: ID(0x903), title: 'Dans la collection privée', tags: [], body: '<p>Contenu de la collection privée, plan secret.</p>', folder: COLLECTION_PRIVEE, edited: 1 },
    { id: ID(0x904), title: 'Fil personnel', tags: [], body: '', folder: '', edited: 1, chat: true, msgs: [{ text: 'Un message du fil, avec le mot plan.', time: 1 }] },
  )
  return e
}

const INTERDITS = ['CHIFFRE-VERROU', 'CHIFFRE-HORSIA', 'Titre hors IA en clair', 'Contenu secret hors IA', 'Dans la collection privée', 'Contenu de la collection privée']
const sansInterdit = (valeur) => {
  const texte = typeof valeur == 'string' ? valeur : JSON.stringify(valeur)
  for (const interdit of INTERDITS) expect(texte).not.toContain(interdit)
}

test('une note verrouillée, Hors IA, ou rangée dans une collection Hors IA est interdite', () => {
  const e = espace()
  const interdites = e.notes.filter((n) => estInterdite(e, n)).map((n) => n.id)
  expect(interdites).toEqual([ID(0x900), ID(0x901), ID(0x902), ID(0x903)])
})

test('projets : nom, statut, résumé, nombre de notes lisibles', () => {
  const liste = projets(espace())
  expect(liste.map((p) => [p.nom, p.statut, p.notes])).toEqual([
    ['Atlas', 'en-cours', 5],
    ['Boréal', 'en-pause', 2],
    ['Comète', 'termine', 1],
  ])
  expect(liste[0].resume).toContain('cartes hors ligne')
  sansInterdit(liste)
})

test('notes : tout l’espace sauf la corbeille et les notes interdites, avec le compte de ce qui a été sauté', () => {
  const r = notes(espace())
  expect(r.notes.length).toBe(11)
  expect(r.ignorees).toBe(4)
  expect(r.notes.every((n) => typeof n.titre == 'string' && /^[a-f0-9]{24}$/.test(n.id))).toBe(true)
  expect(r.notes.find((n) => n.titre === 'Plan de la refonte du moteur')).toMatchObject({ espace: 'ia', projet: 'Atlas', auteur: 'claude', type: 'note' })
  expect(r.notes.find((n) => n.titre === 'Liste de courses')).toMatchObject({ espace: 'notes', collection: 'Carnet', auteur: 'moi' })
  sansInterdit(r)
})

test('notes : filtre par projet, par espace, corbeille sur demande', () => {
  const e = espace()
  expect(notes(e, { projet: 'atlas' }).notes.length).toBe(5)
  expect(notes(e, { projet: 'boréal' }).notes.map((n) => n.titre).sort()).toEqual(['Arborescence du site', 'Textes à demander'])
  expect(notes(e, { espace: 'ia' }).notes.length).toBe(8)
  expect(notes(e, { espace: 'notes' }).notes.map((n) => n.titre).sort()).toEqual(['Fil personnel', 'Lecture du moment', 'Liste de courses'])
  expect(notes(e, { projet: 'atlas', corbeille: true }).notes.length).toBe(6)
  expect(notes(e, { projet: 'inconnu' }).notes).toEqual([])
})

test('chercher : dans le titre, le texte et les étiquettes, sans casse ni accents, avec un extrait', () => {
  const r = chercher(espace(), 'TUILES')
  expect(r.notes.map((n) => n.titre).sort()).toEqual(['Compte-rendu du 13 décembre', 'Compte-rendu du 9 décembre', 'Questions à trancher'])
  expect(r.notes.find((n) => n.titre === 'Questions à trancher').extrait).toContain('Format des tuiles')
  expect(chercher(espace(), 'idees').notes.map((n) => n.titre)).toEqual(['Idées pour l’écran d’accueil'])
  expect(chercher(espace(), 'rien de tel').notes).toEqual([])
})

test('chercher ne trouve jamais rien dans une note interdite', () => {
  for (const mot of ['plan', 'secret', 'privée', 'hors ia', 'CHIFFRE']) sansInterdit(chercher(espace(), mot))
  // « plan » existe dans des notes lisibles et dans des notes interdites : seules les premières reviennent.
  const titres = chercher(espace(), 'plan').notes.map((n) => n.titre).sort()
  expect(titres).toEqual(['Fil personnel', 'Plan de la refonte du moteur'])
})

test('lire : par identifiant ou par titre, en texte ; une note interdite est refusée sans rien révéler', () => {
  const e = espace()
  const note = lire(e, 'compte-rendu du 13 decembre')
  expect(note.titre).toBe('Compte-rendu du 13 décembre')
  expect(note.texte).toBe('## Ce qui a été fait\n\n- Cache des tuiles réécrit, tests verts.\n- Chargement deux fois plus rapide sur le jeu d’essai.\n\n## Prochaines étapes\n\nBrancher le nouveau cache sur l’écran de recherche.')
  expect(lire(e, note.id).titre).toBe('Compte-rendu du 13 décembre')
  for (const cle of [ID(0x900), ID(0x901), ID(0x902), 'Titre hors IA en clair', 'Dans la collection privée']) {
    const refus = lire(e, cle)
    expect(refus.texte).toBeUndefined()
    expect(refus.titre).toBeUndefined()
    sansInterdit(refus)
  }
  expect(lire(e, ID(0x900)).erreur).toMatch(/verrouillée ou « Hors IA »/)
  expect(lire(e, 'titre inconnu').erreur).toMatch(/introuvable/i)
  // Par son titre, une note interdite répond comme un titre inconnu : l'outil ne confirme pas qu'elle existe.
  expect(lire(e, 'Titre hors IA en clair').erreur).toBe(lire(e, 'titre inconnu').erreur)
  expect(lire(e, 'Dans la collection privée').erreur).toBe(lire(e, 'titre inconnu').erreur)
})

test('texteDuHtml : titres, listes, tâches, entités', () => {
  expect(texteDuHtml('<h2>Titre</h2><p>Un &amp; deux&nbsp;!</p><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked><span></span></label><div><p>Fait</p></div></li><li data-type="taskItem" data-checked="false"><div><p>À faire</p></div></li></ul><ol><li><p>Premier</p></li></ol><pre><code>a &lt; b</code></pre>'))
    .toBe('## Titre\n\nUn & deux !\n\n- [x] Fait\n- [ ] À faire\n\n- Premier\n\na < b')
  expect(texteDuHtml('<p><img src="data:image/png;base64,AAAA" alt="schéma">Après</p>')).toBe('[image : schéma]Après')
})

test('ouvrir refuse un fichier qui n’est pas un espace', () => {
  expect(() => ouvrir('{"notes":"non"}')).toThrow(/espace Lyra/)
  expect(ouvrir(JSON.stringify(espace())).notes.length).toBe(16)
})

// --- En ligne de commande, comme Claude l'appellera ---

let dossier, fichier
beforeAll(() => {
  dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-lire-'))
  fichier = path.join(dossier, 'espace.json')
  fs.writeFileSync(fichier, JSON.stringify(espace()))
})
afterAll(() => fs.rmSync(dossier, { recursive: true, force: true }))

const lancer = (...args) => execFileSync('node', [path.resolve(__dirname, '../../outils/lyra-lire.mjs'), '--fichier', fichier, ...args], { encoding: 'utf8' })

test('ligne de commande : projets, notes, chercher, lire', () => {
  expect(lancer('projets')).toContain('Atlas — en cours — 5 notes')
  const liste = lancer('notes', '--projet', 'Atlas')
  expect(liste).toContain('Plan de la refonte du moteur')
  expect(liste).toContain('4 notes verrouillées ou « Hors IA » ignorées')
  expect(lancer('chercher', 'tuiles')).toContain('Questions à trancher')
  expect(lancer('lire', 'Plan de la refonte du moteur')).toContain('Trois étapes : cache, rendu, recherche.')
  for (const sortie of [lancer('projets'), liste, lancer('notes'), lancer('notes', '--corbeille'), lancer('chercher', 'plan'), lancer('chercher', 'secret'), lancer('--json', 'notes')])
    sansInterdit(sortie)
  expect(JSON.parse(lancer('--json', 'notes')).notes.length).toBe(11)
})

test('ligne de commande : lire une note interdite échoue sans rien afficher d’elle', () => {
  let sortie = '', code = 0
  try {
    lancer('lire', 'Titre hors IA en clair')
  } catch (erreur) {
    code = erreur.status
    sortie = String(erreur.stdout) + String(erreur.stderr)
  }
  expect(code).toBe(1)
  expect(sortie).toMatch(/introuvable/i) // comme pour un titre inconnu
  expect(sortie).not.toContain('Contenu secret')
})

test('ligne de commande : rien n’est écrit dans le fichier de l’espace', () => {
  const avant = fs.readFileSync(fichier, 'utf8')
  lancer('notes')
  lancer('chercher', 'plan')
  expect(fs.readFileSync(fichier, 'utf8')).toBe(avant)
  expect(fs.readdirSync(dossier)).toEqual(['espace.json'])
})

// --- Arguments piégeux ---

const OUTIL = path.resolve(__dirname, '../../outils/lyra-lire.mjs')
// Sans --fichier, l'outil lirait l'espace par défaut : ces essais le font pointer sur un dossier vide, jamais sur le vrai.
const lancerSeul = (...args) => {
  try {
    return { code: 0, sortie: execFileSync('node', [OUTIL, ...args], { encoding: 'utf8', env: { ...process.env, LYRA_HOME: path.join(dossier, 'vide') }, stdio: 'pipe' }) }
  } catch (erreur) {
    return { code: erreur.status, sortie: String(erreur.stdout) + String(erreur.stderr) }
  }
}

test('un mot qui est aussi un nom interne de JavaScript se cherche et se lit comme un autre', () => {
  const e = espace()
  e.notes.push({ id: ID(0x950), title: 'toString', tags: [], body: '<p>Le constructor de la classe.</p>', folder: '', edited: 5 })
  const f = path.join(dossier, 'mots.json')
  fs.writeFileSync(f, JSON.stringify(e))
  for (const [chercher, lire] of [['chercher', 'lire'], ['search', 'read']]) {
    expect(lancerSeul('--fichier', f, chercher, 'constructor').sortie).toContain('toString')
    expect(lancerSeul('--fichier', f, lire, 'toString').sortie).toContain('constructor de la classe')
    expect(lancerSeul('--fichier', f, chercher, '__proto__').code).toBe(0)
  }
})

test('une option sans valeur est refusée : l’outil ne va pas lire un autre espace à la place', () => {
  for (const args of [['notes', '--projet', '--fichier', fichier], ['notes', '--project', '--file', fichier], ['notes', '--fichier'], ['notes', '--espace']]) {
    const r = lancerSeul(...args)
    expect([args.join(' '), r.code]).toEqual([args.join(' '), 2])
    expect(r.sortie).toMatch(/valeur|value/)
    sansInterdit(r.sortie)
  }
})

test('--espace n’accepte que ia, ai ou notes', () => {
  expect(lancerSeul('--fichier', fichier, 'notes', '--espace', 'AI').code).toBe(2)
  expect(lancerSeul('--fichier', fichier, 'notes', '--space', 'tout').code).toBe(2)
  expect(lancerSeul('--fichier', fichier, 'notes', '--space', 'ai').code).toBe(0)
  expect(lancerSeul('--fichier', fichier, 'notes', '--espace', 'notes').code).toBe(0)
})
