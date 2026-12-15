// @vitest-environment jsdom
// Traduction de l'interface : le français est la langue d'écriture (les clés), l'anglais se lit dans un dictionnaire.
import { test, expect, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'acorn'
import { etat } from '../../interface/src/etat.js'
import { tr, langue, LANGUES, localeDates } from '../../interface/src/i18n.js'
import EN from '../../interface/src/i18n/en/index.js'
import { FRAGMENTS } from '../../interface/src/i18n/en/index.js'
import { pluriel, dateCourte } from '../../interface/src/outils.js'
import { lireEspace } from '../../interface/src/donnees/format.js'
import { espaceVide, REGLAGES_DEFAUT } from '../../interface/src/donnees/exemples.js'

const SRC = path.resolve(import.meta.dirname, '../../interface/src')
beforeEach(() => { etat.prefs = undefined })
const en = () => (etat.prefs = { lang: 'en' })
const fr = () => (etat.prefs = { lang: 'fr' })

test('en français, tr rend le texte tel quel', () => {
  fr()
  expect(tr('Toutes les collections')).toBe('Toutes les collections')
})

test('en anglais, tr rend la traduction du dictionnaire, et le français si elle manque', () => {
  en()
  EN['__essai'] = 'Trial'
  expect(tr('__essai')).toBe('Trial')
  expect(tr('__absent du dictionnaire')).toBe('__absent du dictionnaire')
  delete EN['__essai']
})

test('tr remplace les valeurs entre accolades, dans les deux langues', () => {
  EN['__{n} sur {total}'] = '{n} of {total}'
  fr(); expect(tr('__{n} sur {total}', { n: 2, total: 5 })).toBe('__2 sur 5')
  en(); expect(tr('__{n} sur {total}', { n: 2, total: 5 })).toBe('2 of 5')
  delete EN['__{n} sur {total}']
})

test('un contexte distingue deux traductions du même texte, et retombe sur la traduction sans contexte', () => {
  en()
  Object.assign(EN, { '__Ouvrir': 'Open', 'menu|__Ouvrir': 'Open…' })
  expect(tr('__Ouvrir', null, 'menu')).toBe('Open…')
  expect(tr('__Ouvrir', null, 'autre')).toBe('Open')
  delete EN['__Ouvrir']; delete EN['menu|__Ouvrir']
})

test('avant qu’un espace soit ouvert, la langue est l’anglais', () => {
  expect(langue()).toBe('en')
  expect(LANGUES.map((l) => l[0])).toEqual(['en', 'fr'])
})

test('des réglages sans langue (espace d’avant la traduction, test qui pose ses réglages à la main) sont en français', () => {
  etat.prefs = { sort: 'date' }
  expect(langue()).toBe('fr')
  etat.prefs = { lang: 'xx' }
  expect(langue()).toBe('en')
})

test('pluriel suit la langue : « 0 note » en français, « 0 notes » en anglais', () => {
  fr()
  expect([0, 1, 2].map((n) => pluriel(n, 'note'))).toEqual(['0 note', '1 note', '2 notes'])
  expect(pluriel(3, 'lien')).toBe('3 liens')
  en()
  expect([0, 1, 2].map((n) => pluriel(n, 'note'))).toEqual(['0 notes', '1 note', '2 notes'])
  expect(pluriel(3, 'lien')).toBe('3 links')
  expect(pluriel(1, 'lien')).toBe('1 link')
})

test('les dates suivent la langue', () => {
  const jour = new Date(2026, 2, 5).getTime()
  fr(); expect(localeDates()).toBe('fr-FR'); expect(dateCourte(jour)).toMatch(/5 mars/)
  en(); expect(localeDates()).toBe('en-US'); expect(dateCourte(jour)).toMatch(/Mar 5/)
})

const ID = (n) => n.toString(16).padStart(24, '0')
const espaceMinimal = (prefs) => JSON.stringify({ version: 2, folders: [], projects: [], notes: [{ id: ID(1), title: 'a', body: '', tags: [], edited: 1 }], prefs })

test('un espace qui existait avant la traduction reste en français', () => {
  const { lang, ...sansLangue } = REGLAGES_DEFAUT
  expect(lireEspace(espaceMinimal(sansLangue)).prefs.lang).toBe('fr')
})

test('la langue choisie est gardée ; une langue inconnue revient à l’anglais', () => {
  expect(lireEspace(espaceMinimal({ ...REGLAGES_DEFAUT, lang: 'en' })).prefs.lang).toBe('en')
  expect(lireEspace(espaceMinimal({ ...REGLAGES_DEFAUT, lang: 'fr' })).prefs.lang).toBe('fr')
  expect(lireEspace(espaceMinimal({ ...REGLAGES_DEFAUT, lang: 'de' })).prefs.lang).toBe('en')
})

test('un espace neuf est en anglais', () => {
  expect(espaceVide().prefs.lang).toBe('en')
})

// --- Garde-fous sur le code : toute clé passée à tr() a sa traduction, et deux fragments ne se contredisent pas.
const fichiers = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? (f.name === 'i18n' ? [] : fichiers(path.join(d, f.name))) : f.name.endsWith('.js') ? [path.join(d, f.name)] : []))

function clesUtilisees() {
  const cles = [], nonLitteraux = []
  const visiter = (n, fichier) => {
    if (!n || typeof n.type !== 'string') return
    if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'tr') {
      const [a, , c] = n.arguments
      const texte = a?.type === 'Literal' && typeof a.value === 'string' ? a.value : a?.type === 'TemplateLiteral' && !a.expressions.length ? a.quasis[0].value.cooked : undefined
      if (texte === undefined) nonLitteraux.push(path.relative(SRC, fichier) + ':' + n.loc.start.line)
      else cles.push({ cle: (c?.type === 'Literal' ? c.value + '|' : '') + texte, nue: texte, ou: path.relative(SRC, fichier) + ':' + n.loc.start.line })
    }
    for (const k in n) { const v = n[k]; if (Array.isArray(v)) v.forEach((x) => visiter(x, fichier)); else if (v && typeof v === 'object' && k !== 'loc') visiter(v, fichier) }
  }
  for (const f of fichiers(SRC)) visiter(parse(fs.readFileSync(f, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module', locations: true }), f)
  return { cles, nonLitteraux }
}

test('chaque texte passé à tr() a sa traduction anglaise', () => {
  const { cles } = clesUtilisees()
  const manquantes = cles.filter((c) => EN[c.cle] === undefined && EN[c.nue] === undefined).map((c) => `${c.ou}  ${JSON.stringify(c.nue)}`)
  expect(manquantes).toEqual([])
})

test('tr() reçoit toujours un texte écrit en dur (sinon le garde-fou ci-dessus ne le voit pas) ; le reste passe par trv()', () => {
  expect(clesUtilisees().nonLitteraux).toEqual([])
})

test('deux fragments du dictionnaire ne traduisent pas le même texte différemment', () => {
  const vus = new Map(), conflits = []
  for (const [nom, fragment] of Object.entries(FRAGMENTS))
    for (const [cle, valeur] of Object.entries(fragment)) {
      if (vus.has(cle) && vus.get(cle)[1] !== valeur) conflits.push(`${JSON.stringify(cle)} : ${vus.get(cle)[0]} dit ${JSON.stringify(vus.get(cle)[1])}, ${nom} dit ${JSON.stringify(valeur)}`)
      vus.set(cle, [nom, valeur])
    }
  expect(conflits).toEqual([])
})
