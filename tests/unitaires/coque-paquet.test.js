// Les nouveautés d'une mise à jour dans les deux langues : interface/nouveautes.json, le manifeste, et l'outil qui fabrique un paquet.
import { test, expect, afterAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { construire, ecrireManifeste, lireNouveautes, RACINE } from '../../outils/construire-interface.mjs'

const travail = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-paquet-'))
afterAll(() => fs.rmSync(travail, { recursive: true, force: true }))

let rang = 0
const dossier = () => {
  const d = path.join(travail, 'd' + ++rang)
  fs.mkdirSync(d, { recursive: true })
  return d
}
const fichierJson = (contenu) => {
  const f = path.join(dossier(), 'nouveautes.json')
  fs.writeFileSync(f, JSON.stringify(contenu))
  return f
}
// Une interface minuscule, pour emballer sans construire les sources.
const interfaceMinimale = () => {
  const d = dossier()
  fs.writeFileSync(path.join(d, 'index.html'), '<!doctype html><title>Lyra</title>')
  fs.writeFileSync(path.join(d, 'app.js'), '//')
  return d
}
const lireManifeste = (d) => JSON.parse(fs.readFileSync(path.join(d, 'manifeste.json'), 'utf8'))

// Lance outils/paquet.mjs. Rend { code, sortie, erreur, manifeste }.
function paquet(version, ...args) {
  const vers = dossier()
  const env = { ...process.env }
  delete env.LYRA_HOME
  let code = 0, sortie = '', erreur = ''
  try {
    sortie = execFileSync('node', ['outils/paquet.mjs', version, ...args, '--vers', vers], { cwd: RACINE, env, encoding: 'utf8', stdio: 'pipe' })
  } catch (e) {
    code = e.status
    erreur = String(e.stderr)
  }
  const fichier = path.join(vers, version, 'manifeste.json')
  return { code, sortie, erreur, manifeste: fs.existsSync(fichier) ? JSON.parse(fs.readFileSync(fichier, 'utf8')) : null }
}

// Ce que la coque 2.1.0, déjà installée chez les utilisateurs, exige d'un manifeste : ces six champs, de ces types.
function lisibleParLaCoque210(m) {
  expect(m.version).toMatch(/^\d+\.\d+\.\d+$/)
  expect(m.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  expect(Array.isArray(m.nouveautes) && m.nouveautes.length > 0 && m.nouveautes.every((n) => typeof n === 'string')).toBe(true)
  expect(m.coqueMin).toMatch(/^\d+\.\d+\.\d+$/)
  expect(m.format).toBe(2)
  expect(typeof m.fichiers['index.html']).toBe('string')
}

test('interface/nouveautes.json : chaque version a ses nouveautés en français et en anglais', () => {
  const connues = JSON.parse(fs.readFileSync(path.join(RACINE, 'interface/nouveautes.json'), 'utf8'))
  const versions = Object.keys(connues)
  expect(versions).toEqual(expect.arrayContaining(['2.0.0', '2.1.0', '2.2.0', '2.2.1', '2.2.2', '2.2.3']))
  for (const version of versions) {
    expect(version).toMatch(/^\d+\.\d+\.\d+$/)
    const { fr, en } = lireNouveautes(version)
    expect(Object.keys(connues[version]).sort(), version).toEqual(['en', 'fr'])
    expect(fr.length, version).toBeGreaterThan(0)
    expect(en.length, version + ' : autant de textes en anglais qu’en français').toBe(fr.length)
    for (const texte of [...fr, ...en]) expect(typeof texte === 'string' && texte.trim().length > 20, version + ' : ' + texte).toBe(true)
    for (const [i, texte] of en.entries()) expect(texte, version).not.toBe(fr[i])
  }
})

test('le français des versions passées n’a pas changé', () => {
  expect(lireNouveautes('2.0.0').fr).toEqual([
    'Lyra se met à jour depuis le menu « Lyra → Rechercher une mise à jour… », sans rien retélécharger.',
    'Tes notes sont sauvegardées automatiquement chaque jour et avant chaque mise à jour.',
    'Retour possible à la version précédente, sans toucher aux notes.',
  ])
  expect(lireNouveautes('2.2.1').fr).toEqual([
    'Un bouton « Sélectionner » (double coche, à droite du tri) dans toutes les listes de notes : clique dessus, puis clique sur les notes à sélectionner. La barre d\'actions apparaît dès la première note. Échap pour terminer.',
  ])
  expect(lireNouveautes('2.2.0').fr).toHaveLength(6)
})

test('lireNouveautes rend { fr, en } pour une version connue', () => {
  const f = fichierJson({ '2.4.0': { fr: ['Une nouveauté.'], en: ['Something new.'] } })
  expect(lireNouveautes('2.4.0', f)).toEqual({ fr: ['Une nouveauté.'], en: ['Something new.'] })
  expect(() => lireNouveautes('2.5.0', f)).toThrow(/aucune nouveauté pour la version 2\.5\.0/)
})

test('l’ancien format de nouveautes.json (un tableau) est refusé avec un message clair', () => {
  const f = fichierJson({ '2.4.0': ['Une nouveauté.'] })
  expect(() => lireNouveautes('2.4.0', f)).toThrow(/2\.4\.0.*ancien format.*"fr".*"en"/s)
})

test('une version sans anglais, sans français, ou mal traduite est refusée', () => {
  const refuse = (entree, motif) => expect(() => lireNouveautes('2.4.0', fichierJson({ '2.4.0': entree })), JSON.stringify(entree)).toThrow(motif)
  refuse({ fr: ['Une nouveauté.'] }, /2\.4\.0.*"en"/s)
  refuse({ en: ['Something new.'] }, /2\.4\.0.*"fr"/s)
  refuse({ fr: ['Une nouveauté.'], en: [] }, /2\.4\.0.*"en"/s)
  refuse({ fr: ['Une nouveauté.'], en: [''] }, /2\.4\.0.*"en"/s)
  refuse({ fr: ['Une nouveauté.'], en: 'Something new.' }, /2\.4\.0.*"en"/s)
  refuse({ fr: ['Une.', 'Deux.'], en: ['One.'] }, /2\.4\.0.*autant/s)
  refuse('Une nouveauté.', /2\.4\.0.*"fr".*"en"/s)
})

test('le manifeste garde nouveautes (français) et gagne nouveautesEn', () => {
  const d = interfaceMinimale()
  const m = ecrireManifeste(d, { version: '2.4.0', nouveautes: ['Une nouveauté.'], nouveautesEn: ['Something new.'], coqueMin: '2.1.0' })
  expect(m).toEqual(lireManifeste(d))
  expect(m.nouveautes).toEqual(['Une nouveauté.'])
  expect(m.nouveautesEn).toEqual(['Something new.'])
  expect(m.coqueMin).toBe('2.1.0')
  expect(Object.keys(m.fichiers).sort()).toEqual(['app.js', 'index.html'])
  lisibleParLaCoque210(m)
})

test('sans anglais, le manifeste n’a pas de nouveautesEn (la coque retombe sur le français)', () => {
  const m = ecrireManifeste(interfaceMinimale(), { version: '2.4.0', nouveautes: ['Une nouveauté.'] })
  expect('nouveautesEn' in m).toBe(false)
  expect(m.coqueMin).toBe('2.0.0')
  lisibleParLaCoque210(m)
})

test('le manifeste refuse des nouveautés qui ne sont pas des listes de textes', () => {
  const d = interfaceMinimale()
  expect(() => ecrireManifeste(d, { version: '2.4.0', nouveautes: { fr: ['a'], en: ['b'] } })).toThrow(/nouveautes/)
  expect(() => ecrireManifeste(d, { version: '2.4.0', nouveautes: [] })).toThrow(/nouveautes/)
  expect(() => ecrireManifeste(d, { version: '2.4.0', nouveautes: ['Une.'], nouveautesEn: 'One.' })).toThrow(/nouveautesEn/)
  expect(() => ecrireManifeste(d, { version: '2.4.0', nouveautes: ['Une.', 'Deux.'], nouveautesEn: ['One.'] })).toThrow(/autant/)
})

test('construire écrit les deux langues de interface/nouveautes.json dans le manifeste', async () => {
  const sortie = path.join(dossier(), 'dist')
  const m = await construire({ version: '2.0.0', sortie })
  const { fr, en } = lireNouveautes('2.0.0')
  expect(m.nouveautes).toEqual(fr)
  expect(m.nouveautesEn).toEqual(en)
  expect(lireManifeste(sortie)).toEqual(m)
  lisibleParLaCoque210(m)
})

test('construire accepte toujours des nouveautés données en français seulement', async () => {
  const sortie = path.join(dossier(), 'dist')
  const m = await construire({ version: '2.0.1', nouveautes: ['essai'], sortie })
  expect(m.nouveautes).toEqual(['essai'])
  expect('nouveautesEn' in m).toBe(false)
})

test('paquet : sans texte sur la ligne de commande, les deux langues viennent de nouveautes.json', () => {
  const { code, manifeste } = paquet('2.2.3', '--depuis', interfaceMinimale())
  expect(code).toBe(0)
  expect(manifeste.nouveautes).toEqual(lireNouveautes('2.2.3').fr)
  expect(manifeste.nouveautesEn).toEqual(lireNouveautes('2.2.3').en)
  lisibleParLaCoque210(manifeste)
})

test('paquet : --en donne l’anglais des nouveautés écrites sur la ligne de commande', () => {
  const { code, manifeste } = paquet('2.0.1', 'Premier essai', 'Second essai', '--en', 'First trial', '--en', 'Second trial', '--coque-min', '2.1.0', '--depuis', interfaceMinimale())
  expect(code).toBe(0)
  expect(manifeste.nouveautes).toEqual(['Premier essai', 'Second essai'])
  expect(manifeste.nouveautesEn).toEqual(['First trial', 'Second trial'])
  expect(manifeste.coqueMin).toBe('2.1.0')
  lisibleParLaCoque210(manifeste)
})

test('paquet : des nouveautés en français seulement donnent un paquet sans anglais', () => {
  const { code, manifeste } = paquet('2.0.1', 'Essai', '--depuis', interfaceMinimale())
  expect(code).toBe(0)
  expect(manifeste.nouveautes).toEqual(['Essai'])
  expect('nouveautesEn' in manifeste).toBe(false)
})

test('paquet : autant de --en que de nouveautés, sinon rien n’est fabriqué', () => {
  const trop = paquet('2.0.1', 'Essai', '--en', 'Trial', '--en', 'Another', '--depuis', interfaceMinimale())
  expect(trop.code).toBe(2)
  expect(trop.erreur).toMatch(/autant/)
  expect(trop.manifeste).toBe(null)
  const seul = paquet('2.2.3', '--en', 'Trial', '--depuis', interfaceMinimale())
  expect(seul.code).toBe(2)
  expect(seul.erreur).toMatch(/--en/)
  expect(seul.manifeste).toBe(null)
})

test('paquet : une option sans valeur est refusée, rien n’est fabriqué', () => {
  const sansAnglais = paquet('2.9.1', 'Correctif', '--en', '--depuis', interfaceMinimale())
  expect(sansAnglais.code).toBe(2)
  expect(sansAnglais.erreur).toMatch(/--en/)
  expect(sansAnglais.manifeste).toBe(null)
})

test('paquet : --coque-min doit être une version complète, sinon aucune coque ne proposerait le paquet', () => {
  const court = paquet('2.9.1', 'Correctif', '--coque-min', '2.1', '--depuis', interfaceMinimale())
  expect(court.code).toBe(2)
  expect(court.erreur).toMatch(/--coque-min/)
  expect(court.manifeste).toBe(null)
})

test('paquet : un nouveautes.json à l’ancien format est refusé, avec un message clair et sans rien fabriquer', () => {
  const ancien = fichierJson({ '2.4.0': ['Une nouveauté.'] })
  const { code, erreur, manifeste } = paquet('2.4.0', '--nouveautes', ancien, '--depuis', interfaceMinimale())
  expect(code).toBe(2)
  expect(erreur).toMatch(/ancien format/)
  expect(erreur).toMatch(/"fr".*"en"/)
  expect(erreur).not.toMatch(/\n\s+at /) // un message, pas une trace d'exécution
  expect(manifeste).toBe(null)
})

test('paquet : --nouveautes lit un autre fichier que interface/nouveautes.json', () => {
  const autre = fichierJson({ '2.4.0': { fr: ['Une nouveauté.'], en: ['Something new.'] } })
  const { code, manifeste } = paquet('2.4.0', '--nouveautes', autre, '--depuis', interfaceMinimale())
  expect(code).toBe(0)
  expect(manifeste.nouveautes).toEqual(['Une nouveauté.'])
  expect(manifeste.nouveautesEn).toEqual(['Something new.'])
})

test('paquet : une version inconnue de nouveautes.json, sans texte donné, est refusée', () => {
  const { code, erreur, manifeste } = paquet('9.9.9', '--depuis', interfaceMinimale())
  expect(code).toBe(2)
  expect(erreur).toMatch(/aucune nouveauté pour la version 9\.9\.9/)
  expect(manifeste).toBe(null)
})
