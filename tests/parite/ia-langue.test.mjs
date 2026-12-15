// L'espace IA en anglais, à l'écran : chaque écran (tests/parite/ia-ecrans.mjs) montre ses libellés en anglais et
// plus aucun texte français de l'interface ; les toasts, les fenêtres et la boîte de dépôt suivent la langue.
// Le français est couvert par ia.test.mjs et par le banc de parité, qui ne changent pas.
//
// LYRA_CAPTURES=1 npx vitest run tests/parite/ia-langue.test.mjs   enregistre au passage docs/captures/2.3/ia/*.png
import { test, expect } from 'vitest'
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from './capturer.mjs'
import { fausseCoqueIA } from './coque-ia.mjs'
import { PROJETS, DOSSIER_ATLAS } from '../jeux/espace-ia.mjs'
import { ECRANS, jeuIA, jouerLesEcrans, texteDesZones } from './ia-ecrans.mjs'
import IA from '../../interface/src/i18n/en/ia.js'
import COMMUN from '../../interface/src/i18n/en/commun.js'

const CAPTURES = process.env.LYRA_CAPTURES ? path.join(RACINE, 'docs/captures/2.3/ia') : ''

// Ce qui trahit un texte français resté à l'écran, le jeu étant écrit en anglais : une lettre accentuée ou un
// guillemet français, ou bien un texte français du dictionnaire de l'espace IA (ceux qui s'écrivent pareil dans les
// deux langues, comme « Notes », ne prouvent rien et sont laissés de côté).
const DICTIONNAIRE = Object.entries({ ...COMMUN, ...IA }).filter(([francais, anglais]) => francais !== anglais)
const motif = (francais) =>
  new RegExp('(?<![\\p{L}\\p{N}])' + francais.split(/\{\w+\}/).map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?') + '(?![\\p{L}\\p{N}])', 'iu')

// Les chemins de fichiers sont des données (le jeu range ses projets dans un dossier « projets ») : ils sont retirés.
function resteDeFrancais(affiche) {
  const texte = affiche.replace(/(^|\s)[~/]\S*\/\S*/g, ' ')
  const restes = (texte.match(/[^\n]*[àâçéèêëîïôùûœ«»][^\n]*/gi) || []).map((ligne) => ligne.trim().slice(0, 120))
  for (const [francais] of DICTIONNAIRE) if (motif(francais).test(texte)) restes.push(francais)
  return [...new Set(restes)]
}

test('le détecteur de français voit un accent, un guillemet, un texte du dictionnaire, et laisse passer l’anglais', () => {
  expect(DICTIONNAIRE.length).toBeGreaterThan(100)
  expect(resteDeFrancais('Atlas\nActive\n5 notes · 3 skills\ntoday\nAll AI notes\nMe\nnew')).toEqual([])
  expect(resteDeFrancais('Atlas\nTerminé')).toEqual(['Terminé'])
  expect(resteDeFrancais('The note is « Hors IA »')).toEqual(['The note is « Hors IA »', 'IA'])
  expect(resteDeFrancais('AGENTS.md\n' + DOSSIER_ATLAS + '/AGENTS.md\n~/projets/atlas')).toEqual([])
  expect(resteDeFrancais('Atlas\nProjets')).toEqual(['Projets'])
  expect(resteDeFrancais('3 PROJETS')).toEqual(['Projets'])
  expect(resteDeFrancais('Atlas\nhier')).toEqual(['hier'])
  expect(resteDeFrancais('il y a 3 j')).toEqual(['il y a {n} j'])
  expect(resteDeFrancais('Hierarchy of projects')).toEqual([])
})

test('en anglais, chaque écran de l’espace IA montre ses libellés en anglais et aucun texte français de l’interface', async () => {
  if (CAPTURES) fs.mkdirSync(CAPTURES, { recursive: true })
  const ecarts = []
  await jouerLesEcrans('en', async (ecran, page, { erreurs, texte }) => {
    for (const erreur of erreurs) ecarts.push(ecran.nom + ' : erreur de page ' + erreur)
    const affiche = texte.toLowerCase()
    for (const libelle of ecran.en) if (!affiche.includes(libelle.toLowerCase())) ecarts.push(ecran.nom + ' : « ' + libelle + ' » absent')
    for (const reste of resteDeFrancais(texte)) ecarts.push(ecran.nom + ' : reste du français, « ' + reste + ' »')
    if (CAPTURES) {
      await page.clock.runFor(1500)
      await page.waitForTimeout(250)
      fs.writeFileSync(path.join(CAPTURES, ecran.nom + '.png'), await page.screenshot())
    }
  })
  expect(ecarts).toEqual([])
  // La vue d'ensemble, la page d'un projet avec chacun de ses onglets, l'onglet Structure et ses fenêtres y sont.
  for (const nom of ['vue-ensemble', 'projet-notes', 'projet-comptes-rendus', 'projet-liens', 'projet-structure', 'structure-fichier', 'structure-conflit', 'structure-versions', 'skills-et-agents'])
    expect(ECRANS.map((e) => e.nom)).toContain(nom)
})

// --- Parcours en anglais : toasts, pastilles, boîte de dépôt ---

async function avecLyra(jeu, fn) {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    const { page, erreurs } = await ouvrir(navigateur, url, JSON.stringify(jeu), { avant: fausseCoqueIA })
    const attendre = async (ms = 500) => {
      await page.waitForTimeout(60)
      await page.clock.runFor(ms)
    }
    const clic = async (a) => {
      await page.locator(`[data-a="${a}"]`).first().click()
      await attendre()
    }
    const espace = () => page.evaluate(() => JSON.parse(localStorage.lyra))
    const toast = () => page.locator('#toast').innerText()
    await fn({ page, clic, attendre, espace, toast })
    expect(erreurs).toEqual([])
  } finally {
    await navigateur.close()
    fermer()
  }
}

const texte = (page, selecteur) => page.locator(selecteur).first().innerText()
const deposer = (page, fichiers) =>
  page.evaluate(async (f) => {
    Object.assign(window.__depot, f)
    await window.onLyraActive()
  }, fichiers)

test('en anglais : sélecteur, pastilles et dates de la vue d’ensemble ; les valeurs rangées ne changent pas', async () => {
  await avecLyra(jeuIA('plein', 'en'), async ({ page, clic, attendre, espace }) => {
    expect(await page.locator('aside .espaces button').allInnerTexts()).toEqual(['Notes', 'AI\n3'])
    await clic('espace:ia')
    expect(await texte(page, 'main h1')).toBe('AI space')
    expect(await page.locator('aside .scrollNav [data-a^="ia"].nav').allInnerTexts()).toEqual(['Overview', 'All AI notes', 'Skills and agents', 'Atlas\n5', 'Boreal\n2', 'Comet\n1'])
    expect(await page.locator('#projets article header small').allInnerTexts()).toEqual(['Active', 'Paused', 'Done'])
    expect((await page.locator('#projets article footer').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '))).toEqual(['5 notes · 3 skills today', '2 notes 3d ago', '1 note Nov 23'])
    expect(await page.locator('#nouveautes .nouveau').allInnerTexts()).toEqual(['new', 'new', 'new'])
    await clic('iaProjet:' + PROJETS.atlas)
    expect(await page.locator('main .onglets button').allInnerTexts()).toEqual(['Notes', 'Reports', 'Structure', 'Links', 'Note'])
    expect(await page.locator('#iaStatut option').allInnerTexts()).toEqual(['Active', 'Paused', 'Done'])
    expect(await page.locator('main article .auteur').allInnerTexts()).toEqual(['Claude', 'Me', 'Me'])
    // Le statut choisi en anglais est rangé sous sa valeur de toujours.
    await page.locator('#iaStatut').selectOption({ label: 'Done' })
    await attendre(800)
    expect((await espace()).projects[0].status).toBe('termine')
    expect((await espace()).prefs.lang).toBe('en')
    // Dans la corbeille, commune aux deux espaces, la mention se lit « AI ».
    await clic('trash')
    expect(await page.locator('main article .mentionIA').allInnerTexts()).toEqual(['AI'])
  })
})

test('en anglais : toasts des fenêtres de projet, de lien et de création de skill', async () => {
  await avecLyra(jeuIA('plein', 'en'), async ({ page, clic, toast }) => {
    await clic('espace:ia')
    await clic('iaProjetNouveau')
    await clic('iaProjetEnregistrer')
    expect(await toast()).toBe('Choose a name')
    await page.keyboard.press('Escape')
    await page.clock.runFor(300)
    await clic('iaProjet:' + PROJETS.atlas)
    await clic('iaOnglet:liens')
    await clic('iaLienAjouter')
    await page.locator('#lurl').fill('exemple.test')
    await clic('iaLienEnregistrer')
    expect(await toast()).toBe('The address must start with https://')
    await page.keyboard.press('Escape')
    await page.clock.runFor(300)
    await clic('iaOnglet:structure')
    await clic('iaFichierCreer:skills')
    await page.locator('#fnom').fill('Invalid Name')
    await clic('iaFichierCreerValider')
    expect(await toast()).toBe('Invalid name: lowercase letters, digits and hyphens only')
    await page.locator('#fnom').fill('trace-route')
    await clic('iaFichierCreerValider')
    expect(await toast()).toBe('Skill created')
    expect(await texte(page, '.bar .cut')).toBe('Atlas › Structure › Skills')
    // Boreal n'a aucun emplacement pour ses agents.
    await clic('iaFichierFermer')
    await clic('iaProjet:' + PROJETS.boreal)
    await clic('iaOnglet:structure')
    await clic('iaEmplacements')
    await page.locator('#racines-docs').fill(DOSSIER_ATLAS + '/docs\n')
    await clic('iaEmplacementsEnregistrer')
    await clic('iaFichierCreer:agents')
    expect(await toast()).toBe('Declare a location for agents first (Locations…)')
  })
})

test('en anglais : déplacer une note, puis une sélection, entre les deux espaces', async () => {
  await avecLyra(jeuIA('sousPages', 'en'), async ({ page, clic, toast, espace }) => {
    await clic('notes')
    await page.locator('main article', { has: page.locator('h3', { hasText: /^Shopping list$/ }) }).click()
    await page.clock.runFor(600)
    await clic('more')
    await clic('iaDeplacer')
    await clic('iaDeplacerVers:' + PROJETS.boreal)
    expect(await toast()).toBe('Moved to Boreal')
    expect(await texte(page, '.meta .auteur')).toBe('Me')
    await clic('more')
    await clic('iaRenvoyer')
    expect(await toast()).toBe('Sent back to Notes')
    await clic('back')
    await clic('notes')
    for (const titre of ['Shopping list', 'Chapter one']) await page.locator('#items article', { hasText: titre }).click({ modifiers: ['Meta'] })
    await page.clock.runFor(400)
    await clic('iaSelProjet')
    expect(await texte(page, '#overlay h2')).toBe('Move 2 notes to a project')
    await clic('iaDeplacerVers:' + PROJETS.comete)
    expect(await toast()).toBe('2 notes moved to Comet')
    await clic('espace:ia')
    await clic('iaProjet:' + PROJETS.comete)
    // Mode « Sélectionner » : un clic simple coche la note, la barre apparaît dès la première.
    await clic('selMode')
    await page.locator('#items article', { hasText: 'Shopping list' }).click()
    await page.clock.runFor(400)
    await clic('iaSelRenvoyer')
    expect(await toast()).toBe('1 note sent back to Notes')
    expect((await espace()).notes.find((n) => n.title === 'Shopping list').space).toBe('notes')
  })
})

const DEPOT_EN_ANGLAIS = `---
id: atlas-report-2026-12-14
project: Atlas
type: report
title: Report for December 14
date: 2026-12-14
tags: [search]
---
## What was done

- Search screen plugged into the **new cache**.

## Next steps

Measure on a real phone.
`

test('en anglais : un dépôt écrit en anglais est rangé sous les valeurs de toujours ; toast et raison du refus en anglais', async () => {
  await avecLyra(jeuIA('plein', 'en'), async ({ page, clic, attendre, espace, toast }) => {
    await clic('espace:ia')
    await deposer(page, { 'report.md': DEPOT_EN_ANGLAIS, 'unreadable.md': 'No header here.\n' })
    await attendre(800)
    expect(await toast()).toBe('Claude added 1 note · 1 dropped file rejected')
    expect(await texte(page, '#nouveautes h5')).toMatch(/^New from Claude · 4$/i)
    expect(await texte(page, '#nouveautes button')).toContain('Atlas — Report for December 14')
    const note = (await espace()).notes.find((n) => n.title === 'Report for December 14')
    expect(note).toMatchObject({ space: 'ia', project: PROJETS.atlas, author: 'claude', kind: 'compte-rendu', seen: false, tags: ['search'] })
    expect(note.source).toMatchObject({ type: 'depot', id: 'atlas-report-2026-12-14' })
    expect(note.body).toContain('<h2>What was done</h2>')
    const ranges = await page.evaluate(() => window.__ranges)
    expect(ranges.map((r) => [r.nom, r.issue])).toEqual([['report.md', 'traite'], ['unreadable.md', 'refuse']])
    expect(ranges[1].raison).toBe('No header: the file must start with a "---" line.')
    // La note est un compte-rendu : elle est dans l'onglet « Reports ».
    await clic('iaProjet:' + PROJETS.atlas)
    await clic('iaOnglet:comptes-rendus')
    expect(await page.locator('main article h3').allInnerTexts()).toContain('Report for December 14')

    // Une fiche de projet en anglais, et une note redéposée après une modification à la main.
    await clic('ia')
    await deposer(page, { 'nova.md': '---\nproject: Nova\ntype: project\nstatus: paused\nsummary: Created from a project file.\n---\n', 'comet.md': '---\nproject: Comet\ntype: project\nstatus: active\n---\n' })
    await attendre(800)
    expect(await toast()).toBe('2 projects updated')
    const e = await espace()
    expect(e.projects.find((p) => p.name === 'Nova')).toMatchObject({ status: 'en-pause', summary: 'Created from a project file.' })
    expect(e.projects.find((p) => p.name === 'Comet').status).toBe('en-cours')
    await page.locator('#nouveautes button', { hasText: 'Report for December 14' }).click()
    await page.clock.runFor(800)
    await page.locator('.ProseMirror').click()
    await page.keyboard.press('Meta+ArrowDown')
    await page.keyboard.type(' Added by hand.')
    await attendre(800)
    await clic('back')
    await deposer(page, { 'report-2.md': DEPOT_EN_ANGLAIS.replace('a real phone', 'two phones') })
    await attendre(800)
    expect(await toast()).toBe('Claude added 1 note')
    expect(await page.locator('#nouveautes .nouveau').allInnerTexts()).toContain('new version')
  })
})
