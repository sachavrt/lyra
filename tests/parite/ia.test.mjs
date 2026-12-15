// L'espace IA à l'écran, face à une coque simulée (tests/parite/coque-ia.mjs) et à un jeu synthétique.
import { test, expect } from 'vitest'
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from './capturer.mjs'
import { fausseCoqueIA } from './coque-ia.mjs'
import { espaceIA, PROJETS } from '../jeux/espace-ia.mjs'

const EXEMPLES = fs.readFileSync(path.join(RACINE, 'tests/jeux/espace-exemples.json'), 'utf8')

async function avecLyra(jeu, fn) {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    const { page, erreurs } = await ouvrir(navigateur, url, jeu, { avant: fausseCoqueIA })
    const attendre = async (ms = 500) => {
      await page.waitForTimeout(60)
      await page.clock.runFor(ms)
    }
    const clic = async (a) => {
      await page.locator(`[data-a="${a}"]`).first().click()
      await attendre()
    }
    const espace = () => page.evaluate(() => JSON.parse(localStorage.lyra))
    const actes = (nom) => page.evaluate((n) => window.__actes.filter((a) => a.act === n), nom)
    await fn({ page, clic, attendre, espace, actes })
    expect(erreurs).toEqual([])
  } finally {
    await navigateur.close()
    fermer()
  }
}

const SYNTHETIQUE = JSON.stringify(espaceIA())
const texte = (page, selecteur) => page.locator(selecteur).first().innerText()

test('bascule Notes ↔ IA : la barre latérale change, la position est mémorisée', async () => {
  await avecLyra(SYNTHETIQUE, async ({ page, clic, espace }) => {
    expect(await page.locator('aside [data-a="space"]').count()).toBe(1)
    expect(await page.locator('aside [data-a="ia"]').count()).toBe(0)
    await clic('espace:ia')
    expect(await page.locator('aside .espaces .chosen').getAttribute('data-a')).toBe('espace:ia')
    expect(await page.locator('aside [data-a="space"]').count()).toBe(0)
    expect(await texte(page, 'main h1')).toBe('Espace IA')
    expect(await page.locator('main article').count()).toBe(3)
    expect((await espace()).prefs.espaceActif).toBe('ia')
    await clic('espace:notes')
    expect(await page.locator('aside [data-a="space"]').count()).toBe(1)
    expect(await texte(page, 'main h1')).toBe('Mon univers')
    expect((await espace()).prefs.espaceActif).toBe('notes')
    // L'espace Notes ne montre que ses notes.
    await clic('notes')
    expect(await page.locator('main article').count()).toBe(2)
  })
})

test('au lancement, Lyra reprend la position « IA » mémorisée', async () => {
  const jeu = espaceIA()
  jeu.prefs.espaceActif = 'ia'
  await avecLyra(JSON.stringify(jeu), async ({ page }) => {
    expect(await texte(page, 'main h1')).toBe('Espace IA')
    expect(await page.locator('aside .espaces .chosen').getAttribute('data-a')).toBe('espace:ia')
  })
})

test('création d’un projet, puis d’une note dans ce projet', async () => {
  await avecLyra(EXEMPLES, async ({ page, clic, attendre, espace }) => {
    await clic('espace:ia')
    expect(await texte(page, 'main .empty h2')).toBe('Aucun projet pour le moment')
    await clic('iaProjetNouveau')
    await page.locator('#pname').fill('Projet d’essai')
    await page.locator('#psummary').fill('Un résumé en une phrase.')
    await page.locator('#pstatus').selectOption('en-pause')
    await clic('iaProjetEnregistrer')
    expect(await texte(page, 'main h1')).toBe('Projet d’essai')
    let e = await espace()
    expect(e.projects.length).toBe(1)
    expect(e.projects[0]).toMatchObject({ name: 'Projet d’essai', status: 'en-pause', summary: 'Un résumé en une phrase.', editedFields: [] })
    expect(e.projects[0].id).toMatch(/^[a-f0-9]{24}$/)

    await clic('iaNote')
    await page.locator('#title').fill('Première note du projet')
    await attendre(800)
    expect(await texte(page, '.meta .auteur')).toBe('Moi')
    e = await espace()
    const note = e.notes.find((n) => n.title === 'Première note du projet')
    expect(note).toMatchObject({ space: 'ia', project: e.projects[0].id, author: 'moi', kind: 'note', folder: '' })
    await clic('back')
    expect(await texte(page, 'main h1')).toBe('Projet d’essai')
    expect(await texte(page, 'main article h3')).toBe('Première note du projet')
    // La note n'apparaît pas dans l'espace Notes.
    await clic('espace:notes')
    await clic('notes')
    expect(await page.locator('main article h3', { hasText: 'Première note du projet' }).count()).toBe(0)
    expect(await texte(page, 'main .top small')).toBe('35 notes')
  })
})

test('modifier un projet à la main inscrit les champs changés dans editedFields', async () => {
  await avecLyra(SYNTHETIQUE, async ({ page, clic, espace }) => {
    await clic('espace:ia')
    await clic('iaProjet:' + PROJETS.comete)
    await page.locator('#iaStatut').selectOption('en-cours')
    await clic('iaProjetModifier:' + PROJETS.comete)
    await page.locator('#psummary').fill('Nouveau résumé écrit à la main.')
    await clic('iaProjetEnregistrer')
    const projet = (await espace()).projects.find((p) => p.id === PROJETS.comete)
    expect(projet).toMatchObject({ status: 'en-cours', summary: 'Nouveau résumé écrit à la main.' })
    expect(projet.editedFields.sort()).toEqual(['status', 'summary'])
    expect(await texte(page, 'main .top small')).toBe('Nouveau résumé écrit à la main.')
  })
})

test('ouvrir une note de Claude la marque vue ; la pastille dit « Claude »', async () => {
  await avecLyra(SYNTHETIQUE, async ({ page, clic, espace }) => {
    await clic('espace:ia')
    expect(await texte(page, '#nouveautes h5')).toContain('3')
    expect(await texte(page, 'aside .espaces [data-a="espace:ia"] small')).toBe('3')
    await page.locator('#nouveautes button', { hasText: 'Compte-rendu du 13 décembre' }).click()
    await page.clock.runFor(800)
    expect(await texte(page, '.meta .auteur')).toBe('Claude')
    expect((await espace()).notes.find((n) => n.title === 'Compte-rendu du 13 décembre').seen).toBe(true)
    await clic('back')
    expect(await texte(page, '#nouveautes h5')).toContain('2')
  })
})

test('page d’un projet : onglets Notes, Comptes-rendus, Liens', async () => {
  await avecLyra(SYNTHETIQUE, async ({ page, clic }) => {
    await clic('espace:ia')
    await clic('iaProjet:' + PROJETS.atlas)
    expect(await page.locator('main article h3').allInnerTexts()).toEqual(['Plan de la refonte du moteur', 'Idées pour l’écran d’accueil', 'Questions à trancher'])
    expect(await page.locator('main article .auteur').allInnerTexts()).toEqual(['Claude', 'Moi', 'Moi'])
    await clic('iaOnglet:comptes-rendus')
    expect(await page.locator('main article h3').allInnerTexts()).toEqual(['Compte-rendu du 13 décembre', 'Compte-rendu du 9 décembre'])
    await clic('iaOnglet:liens')
    expect(await page.locator('main .iaLigne b').allInnerTexts()).toEqual(['Tableau de suivi', 'Documentation du moteur'])
  })
})

test('« Déplacer vers un projet… » puis « Renvoyer dans Notes » sur une note', async () => {
  await avecLyra(SYNTHETIQUE, async ({ page, clic, espace }) => {
    await clic('notes')
    await page.locator('main article', { hasText: 'Liste de courses' }).click()
    await page.clock.runFor(600)
    await clic('more')
    await clic('iaDeplacer')
    await clic('iaDeplacerVers:' + PROJETS.boreal)
    let note = (await espace()).notes.find((n) => n.title === 'Liste de courses')
    expect(note).toMatchObject({ space: 'ia', project: PROJETS.boreal, folder: '' })
    expect(await page.locator('aside .espaces .chosen').getAttribute('data-a')).toBe('espace:ia')
    expect(await texte(page, '.meta .auteur')).toBe('Moi')
    await clic('more')
    await clic('iaRenvoyer')
    note = (await espace()).notes.find((n) => n.title === 'Liste de courses')
    expect(note.space).toBe('notes')
    expect(note.project).toBeUndefined()
    expect(await page.locator('aside .espaces .chosen').getAttribute('data-a')).toBe('espace:notes')
  })
})

test('« Déplacer vers un projet… » sur une collection entière', async () => {
  await avecLyra(EXEMPLES, async ({ page, clic, espace }) => {
    const avant = await espace()
    const collection = avant.folders.find((f) => f.name === 'Idées')
    const nombre = avant.notes.filter((n) => n.folder === collection.id).length
    expect(nombre).toBeGreaterThan(1)
    await page.locator('aside .folder', { hasText: 'Idées' }).hover() // le bouton « … » n'apparaît qu'au survol
    await clic('editfolder:' + collection.id)
    await clic('iaCollectionVersProjet')
    await clic('iaProjetNouveau')
    await page.locator('#pname').fill('Idées en vrac')
    await clic('iaProjetEnregistrer')
    const apres = await espace()
    const projet = apres.projects[0]
    expect(apres.notes.filter((n) => n.space === 'ia' && n.project === projet.id).length).toBe(nombre)
    expect(apres.notes.filter((n) => n.folder === collection.id).length).toBe(0)
    expect(await texte(page, 'main h1')).toBe('Idées en vrac')
    expect(await page.locator('main article').count()).toBe(nombre)
  })
})

test('mettre une note de projet à la corbeille ramène à la page du projet', async () => {
  await avecLyra(SYNTHETIQUE, async ({ page, clic, espace }) => {
    await clic('espace:ia')
    await clic('iaProjet:' + PROJETS.boreal)
    await page.locator('main article', { hasText: 'Textes à demander' }).click()
    await page.clock.runFor(600)
    await clic('more')
    await clic('delete')
    expect(await texte(page, 'main h1')).toBe('Boréal')
    expect(await page.locator('main article').count()).toBe(1)
    expect((await espace()).notes.find((n) => n.title === 'Textes à demander').deleted).toBe(true)
    // La corbeille est commune et porte la mention « IA ».
    await clic('trash')
    expect(await page.locator('main article .mentionIA').count()).toBe(2)
  })
})

// --- Boîte de dépôt ---

const DEPOT = `---
id: atlas-compte-rendu-2026-12-14
projet: Atlas
type: compte-rendu
titre: Compte-rendu du 14 décembre
date: 2026-12-14
etiquettes: [recherche]
---
## Ce qui a été fait

- Écran de recherche branché sur le **nouveau cache**.

## Prochaines étapes

Mesurer sur un vrai téléphone.
`

const deposer = (page, fichiers) =>
  page.evaluate(async (f) => {
    Object.assign(window.__depot, f)
    await window.onLyraActive() // la coque appelle ceci quand l'app revient au premier plan
  }, fichiers)

test('un dépôt simulé apparaît dans « Nouveautés de Claude », converti en HTML, puis est rangé', async () => {
  await avecLyra(SYNTHETIQUE, async ({ page, clic, attendre, espace, actes }) => {
    await clic('espace:ia')
    expect(await page.locator('#nouveautes button').count()).toBe(3)
    await deposer(page, { 'compte-rendu.md': DEPOT, 'illisible.md': 'Pas d’en-tête.\n' })
    await attendre(800)
    expect(await page.locator('#nouveautes button').count()).toBe(4)
    expect(await texte(page, '#nouveautes button')).toContain('Atlas — Compte-rendu du 14 décembre')
    expect(await texte(page, '#toast')).toBe('Claude a déposé 1 note · 1 dépôt refusé')
    const note = (await espace()).notes.find((n) => n.title === 'Compte-rendu du 14 décembre')
    expect(note).toMatchObject({ space: 'ia', project: PROJETS.atlas, author: 'claude', kind: 'compte-rendu', seen: false, tags: ['recherche'] })
    expect(note.source).toMatchObject({ type: 'depot', id: 'atlas-compte-rendu-2026-12-14' })
    expect(note.body).toContain('<h2>Ce qui a été fait</h2>')
    expect(note.body).toContain('<strong>nouveau cache</strong>')
    // Les fichiers sont rangés après l'écriture de l'espace : traité pour l'un, refusé avec la raison pour l'autre.
    const tous = await page.evaluate(() => window.__actes.map((a) => a.act))
    expect(tous.lastIndexOf('write')).toBeGreaterThan(-1)
    expect(tous.indexOf('depotRanger')).toBeGreaterThan(tous.indexOf('write'))
    const ranges = await page.evaluate(() => window.__ranges)
    expect(ranges.map((r) => [r.nom, r.issue])).toEqual([['compte-rendu.md', 'traite'], ['illisible.md', 'refuse']])
    expect(ranges[1].raison).toMatch(/en-tête/)

    expect((await actes('depotLire')).map((a) => a.name)).toEqual(['compte-rendu.md', 'illisible.md'])
    // Ouvrir la note la marque vue.
    await page.locator('#nouveautes button', { hasText: 'Compte-rendu du 14 décembre' }).click()
    await page.clock.runFor(800)
    expect(await texte(page, '.meta .auteur')).toBe('Claude')
    expect(await texte(page, '.tiptap h2')).toBe('Ce qui a été fait')
    expect((await espace()).notes.find((n) => n.title === 'Compte-rendu du 14 décembre').seen).toBe(true)
  })
})

test('un dépôt présent au lancement est lu sans attendre', async () => {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    const avant = `(${fausseCoqueIA.toString()})(); window.__depot['a.md'] = ${JSON.stringify(DEPOT)}`
    const { page, erreurs } = await ouvrir(navigateur, url, SYNTHETIQUE, { avant })
    await page.waitForTimeout(100)
    await page.clock.runFor(800)
    const e = JSON.parse(await page.evaluate(() => localStorage.lyra))
    expect(e.notes.some((n) => n.title === 'Compte-rendu du 14 décembre')).toBe(true)
    expect(await page.locator('aside .espaces [data-a="espace:ia"] small').innerText()).toBe('4')
    expect(await page.evaluate(() => window.__ranges.length)).toBe(1)
    expect(erreurs).toEqual([])
  } finally {
    await navigateur.close()
    fermer()
  }
})

test('redéposer une note que l’utilisateur a modifiée ne l’écrase pas : la nouvelle version arrive à côté', async () => {
  await avecLyra(SYNTHETIQUE, async ({ page, clic, attendre, espace }) => {
    await clic('espace:ia')
    await deposer(page, { 'a.md': DEPOT })
    await attendre(800)
    await page.locator('#nouveautes button', { hasText: 'Compte-rendu du 14 décembre' }).click()
    await page.clock.runFor(800)
    await page.locator('.ProseMirror').click()
    await page.keyboard.press('Meta+ArrowDown')
    await page.keyboard.type(' Ajout fait à la main.')
    await attendre(800)
    await clic('back')
    await deposer(page, { 'a2.md': DEPOT.replace('Mesurer sur un vrai téléphone.', 'Mesurer sur deux téléphones.') })
    await attendre(800)
    const notes = (await espace()).notes.filter((n) => n.title === 'Compte-rendu du 14 décembre')
    expect(notes.length).toBe(2)
    const sienne = notes.find((n) => n.source.detache)
    const nouvelle = notes.find((n) => !n.source.detache)
    expect(sienne.body).toContain('Ajout fait à la main.')
    expect(sienne.body).toContain('un vrai téléphone')
    expect(nouvelle.body).toContain('deux téléphones')
    expect(nouvelle.source.nouvelleVersion).toBe(true)
    expect(await texte(page, '#nouveautes .nouveau')).toBe('nouvelle version')
  })
})

// --- Onglet Structure : les vrais fichiers (coque simulée) ---

const SKILL = '/Users/essai/projets/atlas/.claude/skills/mesurer-tuiles/SKILL.md'
const ouvrirSkill = async ({ page, clic, attendre }) => {
  await clic('espace:ia')
  await clic('iaProjet:' + PROJETS.atlas)
  await clic('iaOnglet:structure')
  await page.locator('.iaFichiers button', { hasText: 'mesurer-tuiles' }).click()
  await attendre()
}

test('Structure : liste par catégorie, ouverture d’un fichier et enregistrement dans le vrai fichier', async () => {
  await avecLyra(SYNTHETIQUE, async (lyra) => {
    const { page, clic, attendre, espace, actes } = lyra
    await clic('espace:ia')
    await clic('iaProjet:' + PROJETS.atlas)
    await clic('iaOnglet:structure')
    expect(await page.locator('.iaFichiers h5').allInnerTexts()).toEqual(['INSTRUCTIONS', 'SKILLS', 'AGENTS', 'MÉMOIRE', 'DOCUMENTS'])
    expect(await page.locator('.iaFichiers .row b').allInnerTexts()).toEqual([
      'AGENTS.md', 'CLAUDE.md', 'relecture', 'mesurer-tuiles', 'publier-carte', 'relecteur.md', 'MEMORY.md', 'passation.md', 'plan.md',
    ])
    expect(await texte(page, '.iaFichiers .row .mentionIA')).toBe('lecture seule')
    await page.locator('.iaFichiers button', { hasText: 'mesurer-tuiles' }).click()
    await attendre()
    const zone = page.locator('#iaTexte')
    expect(await zone.evaluate((z) => z.tagName)).toBe('TEXTAREA') // un simple champ de texte, pas l'éditeur de notes
    expect(await zone.inputValue()).toContain('# Mesurer les tuiles')
    expect(await texte(page, '#saved')).toBe('Enregistré dans le vrai fichier')
    await zone.fill((await zone.inputValue()) + '\n4. Ranger la mesure.\n')
    expect(await texte(page, '#saved')).toBe('Modifié, pas encore enregistré')
    await clic('iaFichierEnregistrer')
    expect(await page.evaluate((c) => window.__disque[c], SKILL)).toContain('4. Ranger la mesure.')
    expect(await texte(page, '#saved')).toBe('Enregistré dans le vrai fichier')
    const ecritures = (await actes('projetFichierEcrire')).map((a) => JSON.parse(a.data))
    expect(ecritures.length).toBe(1)
    expect(ecritures[0].chemin).toBe(SKILL)
    expect(ecritures[0].empreinte).toBeTruthy()
    // La coque ne reçoit que les emplacements déclarés par la fiche du projet.
    expect(ecritures[0].racines).toEqual(espaceIA().projects[0].roots)
    // Le fichier n'est jamais copié dans l'espace.
    expect(JSON.stringify(await espace())).not.toContain('Ranger la mesure')
    expect(JSON.stringify(await espace())).not.toContain('Mesurer les tuiles')
    // Versions précédentes : l'ancienne version est là, et se restaure.
    await clic('iaFichierVersions')
    await page.locator('#overlay .results button').first().click()
    await attendre()
    expect(await page.locator('#iaVersion').inputValue()).not.toContain('4. Ranger la mesure.')
    await clic('iaFichierRestaurer')
    expect(await page.evaluate((c) => window.__disque[c], SKILL)).not.toContain('4. Ranger la mesure.')
    expect(await page.locator('#iaTexte').inputValue()).not.toContain('4. Ranger la mesure.')
    await clic('iaFichierFermer')
    expect(await page.locator('.iaFichiers h5').count()).toBe(5)
  })
})

test('Structure : conflit affiché si le fichier a changé sur le disque, avec les deux versions et le choix', async () => {
  await avecLyra(SYNTHETIQUE, async (lyra) => {
    const { page, clic } = lyra
    await ouvrirSkill(lyra)
    await page.evaluate((c) => { window.__disque[c] += '\nLigne ajoutée par Claude.\n' }, SKILL)
    await page.locator('#iaTexte').fill((await page.locator('#iaTexte').inputValue()) + '\nLigne ajoutée dans Lyra.\n')
    await clic('iaFichierEnregistrer')
    // Rien n'a été écrasé ; les deux versions sont montrées.
    expect(await page.evaluate((c) => window.__disque[c], SKILL)).not.toContain('dans Lyra')
    expect(await page.locator('#iaMienne').inputValue()).toContain('Ligne ajoutée dans Lyra.')
    expect(await page.locator('#iaDisque').inputValue()).toContain('Ligne ajoutée par Claude.')
    expect(await page.locator('[data-a="iaConflit:mienne"]').innerText()).toBe('Garder ma version')
    expect(await page.locator('[data-a="iaConflit:disque"]').innerText()).toBe('Garder celle du disque')
    await clic('iaConflit:mienne')
    const disque = await page.evaluate((c) => window.__disque[c], SKILL)
    expect(disque).toContain('Ligne ajoutée dans Lyra.')
    expect(disque).not.toContain('Ligne ajoutée par Claude.')
    // La version du disque n'est pas perdue : elle est dans les versions précédentes.
    expect(await page.evaluate((c) => window.__versions[c][0].texte, SKILL)).toContain('Ligne ajoutée par Claude.')
    expect(await page.locator('#iaTexte').inputValue()).toContain('Ligne ajoutée dans Lyra.')
  })
})

test('Structure : « Garder celle du disque » recharge le fichier sans rien écrire', async () => {
  await avecLyra(SYNTHETIQUE, async (lyra) => {
    const { page, clic, actes } = lyra
    await ouvrirSkill(lyra)
    await page.evaluate((c) => { window.__disque[c] += '\nLigne ajoutée par Claude.\n' }, SKILL)
    await page.locator('#iaTexte').fill('Tout remplacé dans Lyra.')
    await clic('iaFichierEnregistrer')
    await clic('iaConflit:disque')
    expect(await page.locator('#iaTexte').inputValue()).toContain('Ligne ajoutée par Claude.')
    expect(await page.evaluate((c) => window.__disque[c], SKILL)).toContain('Ligne ajoutée par Claude.')
    expect((await actes('projetFichierEcrire')).length).toBe(1) // la seule tentative, refusée
  })
})

test('Structure : un fichier de plugin s’ouvre en lecture seule', async () => {
  await avecLyra(SYNTHETIQUE, async ({ page, clic, attendre }) => {
    await clic('espace:ia')
    await clic('iaProjet:' + PROJETS.atlas)
    await clic('iaOnglet:structure')
    await page.locator('.iaFichiers button', { hasText: 'relecture' }).click()
    await attendre()
    expect(await page.locator('#iaTexte').getAttribute('readonly')).not.toBeNull()
    expect(await page.locator('[data-a="iaFichierEnregistrer"]').count()).toBe(0)
    expect(await texte(page, '#saved')).toBe('Lecture seule : fourni par un plugin')
  })
})

test('Structure : créer un skill depuis un modèle crée le vrai fichier et l’ouvre', async () => {
  await avecLyra(SYNTHETIQUE, async ({ page, clic, actes }) => {
    await clic('espace:ia')
    await clic('iaProjet:' + PROJETS.atlas)
    await clic('iaOnglet:structure')
    await clic('iaFichierCreer:skills')
    await page.locator('#fnom').fill('Nom Invalide')
    await clic('iaFichierCreerValider')
    expect((await actes('projetFichierCreer')).length).toBe(0)
    await page.locator('#fnom').fill('tracer-itineraire')
    await clic('iaFichierCreerValider')
    const demande = JSON.parse((await actes('projetFichierCreer'))[0].data)
    // Le seul emplacement proposé est celui du projet : pas celui du plugin.
    expect(demande).toMatchObject({ categorie: 'skills', nom: 'tracer-itineraire', racine: '/Users/essai/projets/atlas/.claude/skills' })
    expect(await page.locator('#iaTexte').inputValue()).toContain('name: tracer-itineraire')
    expect(await texte(page, 'main h1')).toBe('tracer-itineraire')
    await clic('iaFichierFermer')
    expect(await page.locator('.iaFichiers .row b', { hasText: 'tracer-itineraire' }).count()).toBe(1)
  })
})

test('Structure : les emplacements se modifient à la main et s’inscrivent dans editedFields', async () => {
  await avecLyra(SYNTHETIQUE, async ({ page, clic, espace }) => {
    await clic('espace:ia')
    await clic('iaProjet:' + PROJETS.boreal)
    await clic('iaOnglet:structure')
    expect(await texte(page, '.iaFichiers .empty h2')).toBe('Aucun emplacement déclaré')
    await clic('iaEmplacements')
    await page.locator('#racines-docs').fill('/Users/essai/projets/atlas/docs\n')
    await clic('iaEmplacementsEnregistrer')
    const projet = (await espace()).projects.find((p) => p.id === PROJETS.boreal)
    expect(projet.roots.docs).toEqual(['/Users/essai/projets/atlas/docs'])
    expect(projet.editedFields).toContain('roots')
    expect(await page.locator('.iaFichiers .row b').allInnerTexts()).toEqual(['passation.md', 'plan.md'])
  })
})

test('une fiche de projet déposée avec son dossier reçoit ses emplacements habituels ; un champ modifié à la main est gardé', async () => {
  await avecLyra(SYNTHETIQUE, async ({ page, clic, attendre, espace }) => {
    await clic('espace:ia')
    await deposer(page, {
      'fiche-nova.md': '---\nprojet: Nova\ntype: projet\nstatut: en pause\nresume: Projet créé par une fiche.\nchemin: /Users/essai/projets/atlas\n---\n',
      'fiche-boreal.md': '---\nprojet: Boréal\ntype: projet\nstatut: terminé\nresume: Résumé venu de Claude.\n---\n',
    })
    await attendre(800)
    const e = await espace()
    const nova = e.projects.find((p) => p.name === 'Nova')
    expect(nova).toMatchObject({ status: 'en-pause', summary: 'Projet créé par une fiche.', path: '/Users/essai/projets/atlas', editedFields: [] })
    expect(nova.roots.skills).toEqual(['/Users/essai/projets/atlas/.claude/skills'])
    expect(nova.roots.instructions).toEqual(['/Users/essai/projets/atlas'])
    // Boréal : son statut a été changé à la main (editedFields), le dépôt ne le remplace pas ; le résumé, si.
    const boreal = e.projects.find((p) => p.id === PROJETS.boreal)
    expect(boreal).toMatchObject({ status: 'en-pause', summary: 'Résumé venu de Claude.' })
    expect(await page.locator('main article h3').allInnerTexts()).toEqual(['Atlas', 'Boréal', 'Comète', 'Nova'])
    expect(await texte(page, '#toast')).toBe('2 fiches de projet mises à jour')
  })
})

test('un déplacement abandonné (Échap) ne se déclenche pas à la création d’un projet plus tard', async () => {
  await avecLyra(SYNTHETIQUE, async ({ page, clic, espace }) => {
    await clic('notes')
    await page.locator('main article', { hasText: 'Liste de courses' }).click()
    await page.clock.runFor(600)
    await clic('more')
    await clic('iaDeplacer')
    await page.keyboard.press('Escape')
    await page.clock.runFor(300)
    await clic('back')
    await clic('espace:ia')
    await clic('iaProjetNouveau')
    await page.locator('#pname').fill('Projet sans rapport')
    await clic('iaProjetEnregistrer')
    const e = await espace()
    expect(e.notes.find((n) => n.title === 'Liste de courses').space).toBeUndefined()
    expect(e.notes.filter((n) => n.project === e.projects.find((p) => p.name === 'Projet sans rapport').id)).toEqual([])
  })
})

// --- Avec la sélection multiple (étape 3) ---

const selectionner = async (page, ...titres) => {
  for (const titre of titres) await page.locator('#items article', { hasText: titre }).click({ modifiers: ['Meta'] })
  await page.clock.runFor(400)
}

test('une sélection de l’espace Notes se déplace vers un projet par la barre flottante', async () => {
  await avecLyra(SYNTHETIQUE, async ({ page, clic, espace }) => {
    await clic('notes')
    await selectionner(page, 'Liste de courses', 'Lecture du moment')
    expect(await texte(page, '#selection b')).toBe('2 notes sélectionnées')
    await clic('iaSelProjet')
    await clic('iaDeplacerVers:' + PROJETS.comete)
    const notes = (await espace()).notes.filter((n) => ['Liste de courses', 'Lecture du moment'].includes(n.title))
    expect(notes.map((n) => [n.space, n.project, n.folder])).toEqual([['ia', PROJETS.comete, ''], ['ia', PROJETS.comete, '']])
    // On reste sur « Toutes les notes », qui ne les montre plus.
    expect(await texte(page, 'main h1')).toBe('Toutes les notes')
    expect(await page.locator('#items article').count()).toBe(0)
    expect(await texte(page, '#toast')).toBe('2 notes déplacées vers Comète')
  })
})

test('dans un projet, une sélection se renvoie dans Notes ; la liste du projet est redessinée à sa place', async () => {
  await avecLyra(SYNTHETIQUE, async ({ page, clic, espace }) => {
    await clic('espace:ia')
    await clic('iaProjet:' + PROJETS.atlas)
    await selectionner(page, 'Idées pour l’écran d’accueil', 'Questions à trancher')
    expect(await page.locator('#selection button span').allInnerTexts()).toEqual(['Projet', 'Notes', 'Étiqueter', 'Favori', 'Verrouiller', 'Exporter', 'Supprimer'])
    await clic('iaSelRenvoyer')
    const notes = (await espace()).notes.filter((n) => ['Idées pour l’écran d’accueil', 'Questions à trancher'].includes(n.title))
    expect(notes.map((n) => [n.space, n.project])).toEqual([['notes', undefined], ['notes', undefined]])
    // La page du projet est toujours là (en-tête, onglets), avec la note restante.
    expect(await texte(page, 'main h1')).toBe('Atlas')
    expect(await page.locator('main .onglets .chosen').innerText()).toBe('Notes')
    expect(await page.locator('#items article h3').allInnerTexts()).toEqual(['Plan de la refonte du moteur'])
    // Une action de groupe ordinaire (favori) garde elle aussi la page du projet.
    await clic('iaOnglet:comptes-rendus')
    await selectionner(page, 'Compte-rendu du 13 décembre', 'Compte-rendu du 9 décembre')
    await clic('selFavori')
    expect(await texte(page, 'main h1')).toBe('Atlas')
    expect(await page.locator('main .onglets .chosen').innerText()).toBe('Comptes-rendus')
    expect(await page.locator('#items article').count()).toBe(2)
  })
})

test('changer de présentation dans un projet garde la page du projet', async () => {
  await avecLyra(SYNTHETIQUE, async ({ page, clic }) => {
    await clic('espace:ia')
    await clic('iaProjet:' + PROJETS.atlas)
    await clic('view')
    expect(await texte(page, 'main h1')).toBe('Atlas')
    expect(await page.locator('#items.rows .row').count()).toBe(3)
    expect(await page.locator('#items .row .auteur').allInnerTexts()).toEqual(['Claude', 'Moi', 'Moi'])
  })
})

test('déplacer une note qui a des sous-pages propose de les emmener', async () => {
  const jeu = espaceIA()
  const mere = jeu.notes.find((n) => n.title === 'Lecture du moment')
  const sousPage = (rang, titre) => ({ id: (0x700 + rang).toString(16).padStart(24, '0'), title: titre, tags: [], body: '<p>x</p>', folder: '', edited: mere.edited - rang, parent: mere.id })
  jeu.notes.push(sousPage(1, 'Chapitre un'), sousPage(2, 'Chapitre deux'))
  await avecLyra(JSON.stringify(jeu), async ({ page, clic, espace }) => {
    await clic('notes')
    await page.locator('main article', { has: page.locator('h3', { hasText: /^Lecture du moment$/ }) }).click()
    await page.clock.runFor(600)
    await clic('more')
    await clic('iaDeplacer')
    await clic('iaDeplacerVers:' + PROJETS.boreal)
    expect(await texte(page, '#overlay h2')).toBe('Déplacer aussi ses 2 sous-pages ?')
    await clic('iaDeplacerAvec:1')
    const deplacees = (await espace()).notes.filter((n) => n.project === PROJETS.boreal && ['Lecture du moment', 'Chapitre un', 'Chapitre deux'].includes(n.title))
    expect(deplacees.length).toBe(3)
    expect(deplacees.find((n) => n.title === 'Chapitre un').parent).toBe(mere.id)
    // Retour dans Notes, cette fois sans les sous-pages.
    await clic('more')
    await clic('iaRenvoyer')
    await clic('iaDeplacerAvec:0')
    const apres = (await espace()).notes
    expect(apres.find((n) => n.title === 'Lecture du moment').space).toBe('notes')
    expect(apres.filter((n) => n.project === PROJETS.boreal && n.title.startsWith('Chapitre')).length).toBe(2)
  })
})
