// « Hors IA » dans la vraie app, sur un dossier de données jetable.
// LYRA_ESSAI=1 : la clé d'appareil est un fichier du dossier (FileKeyStore). Le Trousseau de macOS n'est jamais touché.
import { test, expect, beforeAll, afterEach } from 'vitest'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chiffrerPourDisque, dechiffrerDepuisDisque } from '../../interface/src/horsia.js'

const RACINE = path.resolve(__dirname, '../..')
const BINAIRE = path.join(RACINE, 'coque/.build/Lyra.app/Contents/MacOS/Lyra')
const FICHIER_CLE = 'cle-hors-ia-essai.key'
const enCours = []

beforeAll(() => { execFileSync('bash', ['outils/construire-coque.sh'], { cwd: RACINE, stdio: 'ignore' }) }, 300000)
afterEach(() => { for (const p of enCours.splice(0)) p.kill('SIGKILL') })

const attendre = ms => new Promise(ok => setTimeout(ok, ms))
const lire = (home, f) => { try { return fs.readFileSync(path.join(home, f), 'utf8') } catch { return '' } }
const espace = home => { try { return JSON.parse(lire(home, 'espace.json')) } catch { return null } }

// Lance l'app, attend « prête », puis que la condition soit vraie ; arrête l'app et rend le journal.
async function lancer(home, condition = () => true, delai = 25000) {
  const p = spawn(BINAIRE, [], { env: { ...process.env, LYRA_HOME: home, LYRA_ESSAI: '1' }, stdio: 'ignore' })
  enCours.push(p)
  const fin = Date.now() + delai
  while (Date.now() < fin) {
    if (/pret 2\.0\.0/.test(lire(home, 'journal.log')) && condition()) { await attendre(400); p.kill('SIGKILL'); await attendre(200); return lire(home, 'journal.log') }
    await attendre(150)
  }
  p.kill('SIGKILL')
  throw new Error(`condition non remplie. Journal :\n${lire(home, 'journal.log')}`)
}

const ID = n => String(n).padStart(24, '0')
const PREFS = { theme: 'Nuit', accent: '#ab8aff', size: 17, font: 'Inter', width: 740, leading: 1.75, spell: true, start: 'notes', automatic: false,
                dust: 85, lines: 65, labels: true, shape: 0, palette: 'Collections', blur: true, delay: 5, sidebar: true, stars: true, sort: 'date', name: 'Essai' }
const COFFRE = ID(10)
// Jeu synthétique : une note Hors IA, une note ordinaire, une note rangée dans une collection Hors IA.
const secrete = { id: ID(1), title: 'Pangolin cobalt', tags: ['tamanoir'], body: '<p>Le fennec joue aux échecs.</p>', folder: '', edited: 1700000000000, noai: true }
const ordinaire = { id: ID(2), title: 'Liste de courses', tags: [], body: '<p>Pain, lait.</p>', folder: '', edited: 1700000000001 }
const rangee = { id: ID(3), title: 'Axolotl vermillon', tags: [], body: '<p>Le tapir apprend le solfège.</p>', folder: COFFRE, edited: 1700000000002 }
// Depuis la 2.3, l'enregistrement date chaque note lisible : `created` reprend sa dernière modification (univers/filtres.js).
const datee = note => ({ ...note, created: note.edited })
const jeu = (...notes) => ({ version: 2, folders: [{ id: COFFRE, name: 'Coffre', color: '#ab8aff', noai: true }], notes, prefs: PREFS, projects: [] })

function dossier(cle) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-horsia-'))
  if (cle) fs.writeFileSync(path.join(home, FICHIER_CLE), cle)
  return home
}

test('l’app ouvre un espace qui contient une note `boxa` et ne l’abîme pas', async () => {
  const cle = randomBytes(32)
  const home = dossier(cle)
  const depart = JSON.stringify(chiffrerPourDisque(jeu(secrete, ordinaire), new Uint8Array(cle)))
  expect(depart).not.toContain('Pangolin')
  fs.writeFileSync(path.join(home, 'espace.json'), depart)

  const journal = await lancer(home, () => /cle-appareil fournie/.test(lire(home, 'journal.log')))
  expect(journal).toMatch(/pret 2\.0\.0/)
  expect(journal).not.toMatch(/erreur|usine-forcee/)
  // La clé n'apparaît nulle part dans le journal, sous aucune forme.
  for (const forme of [cle.toString('base64'), cle.toString('hex'), cle.toString('base64url')]) expect(journal).not.toContain(forme)
  expect(journal).not.toContain('Pangolin')
  // Rien n'avait changé : le fichier est resté exactement le même, toujours valide, toujours chiffré.
  expect(lire(home, 'espace.json')).toBe(depart)
  expect(dechiffrerDepuisDisque(espace(home), new Uint8Array(cle)).notes).toEqual([secrete, ordinaire])
}, 120000)

test('une note Hors IA restée en clair est chiffrée au lancement, dans l’espace et dans sa sauvegarde', async () => {
  const cle = randomBytes(32)
  const home = dossier(cle)
  // Une note déjà chiffrée, et une note en clair rangée dans une collection Hors IA (écrite pendant que la clé manquait).
  const depart = chiffrerPourDisque(jeu(secrete, ordinaire), new Uint8Array(cle))
  depart.notes.push(rangee)
  fs.writeFileSync(path.join(home, 'espace.json'), JSON.stringify(depart))
  const sauvegardes = () => { try { return fs.readdirSync(path.join(home, 'sauvegardes')).filter(f => f.endsWith('.json')) } catch { return [] } }

  const journal = await lancer(home, () => {
    const e = espace(home)
    return !!e && e.notes.every(n => n.id === ordinaire.id || n.boxa) && !e.noaiPending && (lire(home, 'journal.log').match(/sauvegarde-reecrite/g) || []).length >= 2
  })
  expect(journal).toMatch(/cle-appareil fournie/)
  expect(journal).not.toMatch(/erreur|usine-forcee/)
  for (const texte of [journal, lire(home, 'espace.json')]) { expect(texte).not.toContain('Axolotl'); expect(texte).not.toContain('solfège'); expect(texte).not.toContain(cle.toString('base64')) }

  // L'espace : valide, les deux notes Hors IA chiffrées, la note ordinaire intacte, rien de perdu.
  const apres = espace(home)
  expect(apres.version).toBe(2)
  // La note déjà chiffrée garde sa forme ; elle est rechiffrée une fois, sa date de création entrant dans le chiffré.
  expect(apres.notes.find(n => n.id === secrete.id)).toEqual({ ...depart.notes[0], iv: expect.any(String), boxa: expect.any(String) })
  expect(apres.notes.find(n => n.id === ordinaire.id)).toEqual(datee(ordinaire))
  expect(apres.notes.find(n => n.id === rangee.id)).toMatchObject({ id: rangee.id, noai: true })
  expect(dechiffrerDepuisDisque(apres, new Uint8Array(cle)).notes).toEqual([secrete, ordinaire, rangee].map(datee))

  // Deux copies contenaient la note en clair : celle d'avant l'installation de l'interface, et la copie du jour faite
  // avant la première écriture. Les deux ont été réécrites.
  expect(sauvegardes().length).toBe(2)
  for (const nom of sauvegardes()) {
    const copie = lire(home, path.join('sauvegardes', nom))
    expect(copie).not.toContain('Axolotl')
    expect(copie).not.toContain('Pangolin')
    expect(dechiffrerDepuisDisque(JSON.parse(copie), new Uint8Array(cle)).notes).toEqual([secrete, ordinaire, rangee])
    expect(journal).toContain('sauvegarde-reecrite ' + nom)
  }
  expect(fs.readdirSync(path.join(home, 'sauvegardes'))).toEqual(sauvegardes()) // aucun fichier provisoire oublié
}, 120000)

test('avec une autre clé que celle qui a chiffré la note, l’app démarre et laisse la note telle quelle', async () => {
  const home = dossier(null) // pas de fichier de clé : la coque en crée une, qui n'ouvre pas la note
  const depart = JSON.stringify({ ...chiffrerPourDisque(jeu(secrete, ordinaire), new Uint8Array(randomBytes(32))), version: 1 })
  fs.writeFileSync(path.join(home, 'espace.json'), depart)

  // L'espace est au format 1 : l'app le réécrit au format 2 dès le lancement.
  const journal = await lancer(home, () => espace(home)?.version === 2)
  expect(journal).toMatch(/pret 2\.0\.0/)
  expect(journal).not.toMatch(/usine-forcee/)
  expect(fs.readFileSync(path.join(home, FICHIER_CLE)).length).toBe(32)
  const apres = espace(home)
  // La note que la clé n'ouvre pas reste telle quelle (elle n'est pas datée) ; la note ordinaire reçoit sa date de création.
  expect(apres.notes).toEqual(JSON.parse(depart).notes.map(n => (n.boxa ? n : datee(n))))
  expect(lire(home, 'espace.json')).not.toContain('Pangolin')
}, 120000)
