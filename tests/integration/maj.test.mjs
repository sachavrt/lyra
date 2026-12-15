// Le cycle complet d'une mise à jour, dans la vraie app, sur un dossier de données jetable.
import { test, expect, beforeAll, afterEach } from 'vitest'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const RACINE = path.resolve(__dirname, '../..')
const BINAIRE = path.join(RACINE, 'coque/.build/Lyra.app/Contents/MacOS/Lyra')
const enCours = []

beforeAll(() => { execFileSync('bash', ['outils/construire-coque.sh'], { cwd: RACINE, stdio: 'ignore' }) }, 300000)
afterEach(() => { for (const p of enCours.splice(0)) p.kill('SIGKILL') })

const journal = home => { try { return fs.readFileSync(path.join(home, 'journal.log'), 'utf8') } catch { return '' } }
const empreinte = f => createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const attendre = ms => new Promise(ok => setTimeout(ok, ms))

// Lance l'app et attend qu'une ligne du journal (au-delà de `depuis` caractères) corresponde au motif.
async function lancer(home, motif, { action, delai = 20000 } = {}) {
  const depuis = journal(home).length
  const env = { ...process.env, LYRA_HOME: home, LYRA_ESSAI: '1' }
  if (action) env.LYRA_ESSAI_ACTION = action
  const p = spawn(BINAIRE, [], { env, stdio: 'ignore' })
  enCours.push(p)
  const fin = Date.now() + delai
  while (Date.now() < fin) {
    const nouveau = journal(home).slice(depuis)
    if (motif.test(nouveau)) { await attendre(300); p.kill('SIGKILL'); await attendre(200); return journal(home).slice(depuis) }
    await attendre(150)
  }
  p.kill('SIGKILL')
  throw new Error(`motif ${motif} absent du journal :\n${journal(home).slice(depuis)}`)
}

const paquet = (home, version, ...args) =>
  execFileSync('node', ['outils/paquet.mjs', version, ...args], { cwd: RACINE, env: { ...process.env, LYRA_HOME: home }, encoding: 'utf8' })

async function espaceInstalle() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-maj-'))
  await lancer(home, /pret 2\.0\.0/)
  expect(fs.existsSync(path.join(home, 'espace.json'))).toBe(true)
  return home
}
const enService = home => JSON.parse(fs.readFileSync(path.join(home, 'interface/actuelle.json'), 'utf8'))

test('le paquet refuse d’écrire dans le vrai dossier de Lyra par défaut', () => {
  const env = { ...process.env }; delete env.LYRA_HOME
  expect(() => execFileSync('node', ['outils/paquet.mjs', '2.0.1', 'Essai'], { cwd: RACINE, env, stdio: 'pipe' })).toThrow(/Destination manquante/)
})

test('installe 2.0.1 puis revient à 2.0.0, sans toucher aux notes', async () => {
  const home = await espaceInstalle()
  const avant = empreinte(path.join(home, 'espace.json'))
  paquet(home, '2.0.1', 'Essai du système de mise à jour')
  const installation = await lancer(home, /pret 2\.0\.1/, { action: 'majInstaller' })
  expect(installation).toMatch(/maj-installee 2\.0\.1/)
  expect(enService(home)).toEqual({ version: '2.0.1', precedente: '2.0.0' })
  expect(fs.readdirSync(path.join(home, 'sauvegardes')).some(f => f.includes('avant-maj-2.0.1'))).toBe(true)
  const retour = await lancer(home, /retour 2\.0\.0[\s\S]*pret 2\.0\.0/, { action: 'majRevenir' })
  expect(retour).toMatch(/pret 2\.0\.1[\s\S]*retour 2\.0\.0/)
  expect(enService(home)).toEqual({ version: '2.0.0', precedente: '2.0.1' })
  expect(empreinte(path.join(home, 'espace.json'))).toBe(avant)
}, 90000)

test('une mise à jour cassée déclenche le retour automatique', async () => {
  const home = await espaceInstalle()
  paquet(home, '2.0.2', 'Version cassée', '--depuis', 'tests/jeux/interface-cassee')
  const debut = Date.now()
  const suite = await lancer(home, /retour 2\.0\.0[\s\S]*pret 2\.0\.0/, { action: 'majInstaller', delai: 25000 })
  expect(Date.now() - debut).toBeLessThan(15000)
  // Un espace neuf est en anglais, et la coque parle anglais tant qu'on ne lui a rien dit d'autre.
  expect(suite).toMatch(/alerte Update 2\.0\.2 didn't start\./)
  expect(enService(home).version).toBe('2.0.0')
  // La version qui n'a pas démarré est mise de côté : elle n'est plus proposée.
  expect(fs.existsSync(path.join(home, 'mises-a-jour/2.0.2'))).toBe(false)
  expect(fs.existsSync(path.join(home, 'mises-a-jour/2.0.2.echec'))).toBe(true)
}, 90000)

test('dans un espace en français, la coque annonce le retour automatique en français', async () => {
  const home = await espaceInstalle()
  // La langue de l'espace, et celle que la coque a retenue au lancement précédent.
  const espace = JSON.parse(fs.readFileSync(path.join(home, 'espace.json'), 'utf8'))
  espace.prefs.lang = 'fr'
  fs.writeFileSync(path.join(home, 'espace.json'), JSON.stringify(espace))
  fs.writeFileSync(path.join(home, 'langue.txt'), 'fr')
  paquet(home, '2.0.2', 'Version cassée', '--depuis', 'tests/jeux/interface-cassee')
  const suite = await lancer(home, /retour 2\.0\.0[\s\S]*pret 2\.0\.0/, { action: 'majInstaller', delai: 25000 })
  expect(suite).toMatch(/langue fr/)
  expect(suite).toMatch(/alerte La mise à jour 2\.0\.2 n'a pas démarré\./)
  expect(suite).not.toMatch(/didn't start/)
  expect(enService(home).version).toBe('2.0.0')
}, 90000)

test('le journal note le refus d’un paquet avec les mêmes mots dans les deux langues', async () => {
  for (const langue of ['en', 'fr']) {
    const home = await espaceInstalle()
    const espace = JSON.parse(fs.readFileSync(path.join(home, 'espace.json'), 'utf8'))
    espace.prefs.lang = langue
    fs.writeFileSync(path.join(home, 'espace.json'), JSON.stringify(espace))
    fs.writeFileSync(path.join(home, 'langue.txt'), langue)
    paquet(home, '2.0.1', 'Essai')
    fs.appendFileSync(path.join(home, 'mises-a-jour/2.0.1/app.js'), ' ')
    const suite = await lancer(home, /erreur empreinte/, { action: 'majInstaller' })
    expect(suite).toMatch(new RegExp('langue ' + langue))
    expect(suite).toMatch(/erreur empreinte : le fichier app\.js ne correspond pas au manifeste/)
  }
}, 120000)

test('l’interface d’usine embarquée dans l’app a ses nouveautés dans les deux langues, et la coque est en 2.2.0', async () => {
  const usine = JSON.parse(fs.readFileSync(path.join(RACINE, 'coque/.build/Lyra.app/Contents/Resources/interface/manifeste.json'), 'utf8'))
  expect(usine.nouveautes[0]).toMatch(/^Lyra se met à jour/)
  expect(usine.nouveautesEn[0]).toMatch(/^Lyra updates itself/)
  expect(usine.nouveautesEn).toHaveLength(usine.nouveautes.length)
  const plist = fs.readFileSync(path.join(RACINE, 'coque/.build/Lyra.app/Contents/Info.plist'), 'utf8')
  expect(plist).toMatch(/<key>CFBundleShortVersionString<\/key>\s*<string>2\.2\.0<\/string>/)
  expect(plist).toMatch(/<key>CFBundleVersion<\/key>\s*<string>2\.2\.0<\/string>/)
  const home = await espaceInstalle()
  expect(journal(home)).toMatch(/lancement coque 2\.2\.0/)
}, 90000)

test('une interface fabriquée avec --coque-min 2.1.0 s’installe, une interface qui demande une coque plus récente non', async () => {
  const home = await espaceInstalle()
  paquet(home, '2.0.1', 'Pour la coque 2.1.0', '--coque-min', '2.1.0')
  paquet(home, '2.0.9', 'Pour une coque à venir', '--coque-min', '2.3.0')
  const suite = await lancer(home, /pret 2\.0\.1/, { action: 'majInstaller' })
  expect(suite).toMatch(/maj-installee 2\.0\.1/)
  expect(enService(home)).toEqual({ version: '2.0.1', precedente: '2.0.0' })
}, 90000)

test('un paquet altéré est refusé', async () => {
  const home = await espaceInstalle()
  paquet(home, '2.0.1', 'Essai')
  const cible = path.join(home, 'mises-a-jour/2.0.1/app.js')
  fs.writeFileSync(cible, fs.readFileSync(cible, 'utf8') + ' ')
  const suite = await lancer(home, /erreur empreinte/, { action: 'majInstaller' })
  expect(suite).toMatch(/erreur empreinte : le fichier app\.js/)
  expect(enService(home)).toEqual({ version: '2.0.0' })
  expect(fs.existsSync(path.join(home, 'interface/2.0.1'))).toBe(false)
}, 90000)

test('un paquet sans index.html est refusé', async () => {
  const home = await espaceInstalle()
  fs.mkdirSync(path.join(home, 'vide'))
  fs.writeFileSync(path.join(home, 'vide/app.js'), '//')
  paquet(home, '2.0.1', 'Sans page', '--depuis', path.join(home, 'vide'))
  const suite = await lancer(home, /erreur incomplet/, { action: 'majInstaller' })
  expect(suite).toMatch(/erreur incomplet : index\.html/)
  expect(enService(home)).toEqual({ version: '2.0.0' })
}, 90000)

test('après un repli sur l’interface d’usine, une mise à jour saine s’installe vraiment', async () => {
  const home = await espaceInstalle()
  // La version en service est abîmée : sa page ne charge plus de script.
  const actif = path.join(home, 'interface/2.0.0')
  fs.writeFileSync(path.join(actif, 'index.html'), '<!doctype html><html><body></body></html>')
  paquet(home, '2.0.1', 'Version saine')
  const suite = await lancer(home, /pret 2\.0\.1/, { action: 'majInstaller', delai: 30000 })
  expect(suite).toMatch(/usine-forcee[\s\S]*pret 2\.0\.0[\s\S]*maj-installee 2\.0\.1/)
  expect(enService(home).version).toBe('2.0.1')
}, 90000)

test('quitter aboutit même si l’interface ne répond jamais', async () => {
  const home = await espaceInstalle()
  paquet(home, '2.0.1', 'Interface muette à la fermeture', '--depuis', 'tests/jeux/interface-muette-fermeture')
  await lancer(home, /pret 2\.0\.1/, { action: 'majInstaller' })
  const depuis = journal(home).length
  const p = spawn(BINAIRE, [], { env: { ...process.env, LYRA_HOME: home, LYRA_ESSAI: '1', LYRA_ESSAI_ACTION: 'quitter' }, stdio: 'ignore' })
  enCours.push(p)
  const sortie = await new Promise(ok => { p.on('exit', () => ok(true)); setTimeout(() => ok(false), 15000) })
  expect(sortie).toBe(true)
  expect(journal(home).slice(depuis)).toMatch(/fermeture/)
}, 90000)
