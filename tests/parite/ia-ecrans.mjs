// Les écrans de l'espace IA, joués un par un sur une coque simulée (coque-ia.mjs) et un jeu synthétique, en français
// ou en anglais. Ils servent à ia-langue.test.mjs (en anglais, aucun texte français de l'interface ne reste) et aux
// captures de docs/captures/2.3/ia/.
import { webkit } from 'playwright'
import { servir, ouvrir } from './capturer.mjs'
import { fausseCoqueIA } from './coque-ia.mjs'
import { espaceIA, PROJETS, DOSSIER_ATLAS } from '../jeux/espace-ia.mjs'

// Le jeu synthétique réécrit en anglais : tout mot français qui reste à l'écran vient alors de l'interface.
const EN_ANGLAIS = {
  'Compte-rendu du 13 décembre': ['Report for December 13', '<h2>What was done</h2><ul><li><p>Tile cache rewritten, tests green.</p></li><li><p>Loading twice as fast on the test set.</p></li></ul><h2>Next steps</h2><p>Plug the new cache into the search screen.</p>'],
  'Plan de la refonte du moteur': ['Engine rework plan', '<p>Three steps: cache, rendering, search. Each step ends with a measurement.</p>'],
  'Idées pour l’écran d’accueil': ['Ideas for the home screen', '<p>Show the last opened map, then recent trips. Keep a single action button.</p>'],
  'Questions à trancher': ['Open questions', '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Tile format: vector or image?</p></div></li></ul>'],
  'Compte-rendu du 9 décembre': ['Report for December 9', '<p>Measurement bench set up. Decision: we keep the current tile format.</p>'],
  'Arborescence du site': ['Site map', '<p>Home, program, venues, tickets, contact.</p>'],
  'Textes à demander': ['Copy to request', '<p>Festival introduction, biographies, legal notice.</p>'],
  'Bilan de livraison': ['Delivery review', '<p>Sync running on all three calendars. No duplicates over a trial week.</p>'],
  'Liste de courses': ['Shopping list', '<p>Bread, coffee, lemons.</p>'],
  'Lecture du moment': ['Current read', '<p>One chapter a night.</p>'],
  'Ancienne note de projet': ['Old project note', '<p>In the trash.</p>'],
  'Chapitre un': ['Chapter one', '<p>x</p>'],
  'Chapitre deux': ['Chapter two', '<p>x</p>'],
}
const PROJETS_EN_ANGLAIS = {
  Atlas: ['Atlas', 'Offline maps app: tile engine rework.'],
  Boréal: ['Boreal', 'Festival showcase site, waiting for copy.'],
  Comète: ['Comet', 'Calendar sync tool, shipped in November.'],
}
const ETIQUETTES_EN_ANGLAIS = { tuiles: 'tiles', idées: 'ideas' }

function enAnglais(espace) {
  espace.prefs.lang = 'en'
  espace.prefs.name = 'My universe'
  for (const collection of espace.folders) collection.name = 'Notebook'
  for (const projet of espace.projects) {
    ;[projet.name, projet.summary] = PROJETS_EN_ANGLAIS[projet.name]
    projet.links = projet.links.map((lien, i) => ({ ...lien, label: ['Tracking board', 'Engine documentation'][i] }))
  }
  for (const note of espace.notes) {
    ;[note.title, note.body] = EN_ANGLAIS[note.title]
    note.tags = note.tags.map((e) => ETIQUETTES_EN_ANGLAIS[e] || e)
  }
  return espace
}

// Les jeux : le jeu complet, un espace sans projet, et le jeu complet avec une note qui a deux sous-pages.
const JEUX = {
  plein: () => espaceIA(),
  vide: () => {
    const espace = espaceIA()
    espace.projects = []
    espace.notes = espace.notes.filter((n) => n.space !== 'ia')
    return espace
  },
  sousPages: () => {
    const espace = espaceIA()
    const mere = espace.notes.find((n) => n.title === 'Lecture du moment')
    const sousPage = (rang, titre) => ({ id: (0x700 + rang).toString(16).padStart(24, '0'), title: titre, tags: [], body: '<p>x</p>', folder: '', edited: mere.edited - rang, parent: mere.id })
    espace.notes.push(sousPage(1, 'Chapitre un'), sousPage(2, 'Chapitre deux'))
    return espace
  },
}

export const jeuIA = (nom = 'plein', langue = 'fr') => (langue === 'en' ? enAnglais(JEUX[nom]()) : JEUX[nom]())

// Le titre d'une note du jeu, dans la langue du jeu.
const titreEn = (langue) => (titre) => (langue === 'en' ? EN_ANGLAIS[titre][0] : titre)

const SKILL = 'mesurer-tuiles'

const projet = (id, onglet) => async ({ clic }) => {
  await clic('espace:ia')
  await clic('iaProjet:' + id)
  if (onglet) await clic('iaOnglet:' + onglet)
}
const fichier = (nom) => async (lyra) => {
  await projet(PROJETS.atlas, 'structure')(lyra)
  await lyra.page.locator('.iaFichiers button', { hasText: nom }).click()
  await lyra.attendre()
}
const modifierLeFichier = async ({ page, clic }) => {
  await page.locator('#iaTexte').fill((await page.locator('#iaTexte').inputValue()) + '\n4. Ranger la mesure.\n')
  await clic('iaFichierEnregistrer')
}
const ouvrirNote = async ({ page, clic, titre }, nom) => {
  await clic('notes')
  await page.locator('main article', { has: page.locator('h3', { hasText: new RegExp('^' + titre(nom) + '$') }) }).click()
  await page.clock.runFor(600)
}
const selectionner = async ({ page, titre }, ...noms) => {
  for (const nom of noms) await page.locator('#items article', { hasText: titre(nom) }).click({ modifiers: ['Meta'] })
  await page.clock.runFor(400)
}

// Ce qui, à l'écran, appartient à l'espace IA : la zone principale, la fenêtre, le toast, et dans la barre latérale
// le sélecteur « Notes | IA », les vues et la liste des projets. (Le reste de la barre latérale est commun.)
const ZONES = ['main', '#overlay', '#toast.show', 'aside .espaces', 'aside .scrollNav [data-a^="ia"]', 'aside .scrollNav h5:has([data-a="iaProjetNouveau"])']
// Par-dessus une note ou une liste de l'espace Notes, seule la fenêtre appartient à l'espace IA.
const FENETRE = ['#overlay']

// `en` : des libellés que l'écran doit montrer en anglais (la casse ne compte pas : les intertitres s'affichent en
// capitales). `zones` : où regarder (par défaut, ZONES).
export const ECRANS = [
  {
    nom: 'vue-ensemble',
    etapes: ({ clic }) => clic('espace:ia'),
    en: ['AI space', '3 projects', '8 notes', 'New from Claude · 3', 'Active', 'Paused', 'Done', '5 notes', '· 3 skills', 'today', '3d ago', 'Overview', 'All AI notes', 'Skills and agents', 'Projects', 'Create a project', 'Edit project'],
  },
  {
    nom: 'vue-ensemble-vide',
    jeu: 'vide',
    etapes: ({ clic }) => clic('espace:ia'),
    en: ['AI space', '0 projects', '0 notes', 'No projects yet', 'Create a project, or ask Claude to drop one.'],
  },
  {
    nom: 'toutes-les-notes-ia',
    etapes: async ({ clic }) => {
      await clic('espace:ia')
      await clic('iaNotes')
    },
    en: ['All AI notes', 'New note', '8 notes', 'Filter…', 'All tags', 'Last modified', 'Title A–Z', 'Change layout', 'Claude', 'Me', 'new'],
  },
  {
    nom: 'projet-notes',
    etapes: projet(PROJETS.atlas),
    en: ['Atlas', 'Project status', 'Active', 'Paused', 'Done', 'Open folder', 'Edit project', 'Notes', 'Reports', 'Structure', 'Links', 'Note', 'Filter…', 'All tags', 'Last modified', 'Claude', 'Me', 'new'],
  },
  { nom: 'projet-comptes-rendus', etapes: projet(PROJETS.atlas, 'comptes-rendus'), en: ['Reports', 'Report for December 13', 'new'] },
  { nom: 'projet-liens', etapes: projet(PROJETS.atlas, 'liens'), en: ['Tracking board', 'Open in browser', 'Remove link', 'Add a link'] },
  { nom: 'projet-liens-vide', etapes: projet(PROJETS.boreal, 'liens'), en: ['No links for this project.', 'Add a link'] },
  {
    nom: 'lien-ajouter',
    etapes: async (lyra) => {
      await projet(PROJETS.atlas, 'liens')(lyra)
      await lyra.clic('iaLienAjouter')
    },
    en: ['Add a link', 'Link name', 'Add'],
  },
  {
    nom: 'projet-structure',
    etapes: projet(PROJETS.atlas, 'structure'),
    en: ['Instructions', 'Skills', 'Agents', 'Memory', 'Documents', 'read-only', 'New skill', 'New agent', 'Locations…'],
  },
  {
    nom: 'projet-structure-vide',
    etapes: projet(PROJETS.boreal, 'structure'),
    en: ['No locations declared', 'Say where this project keeps its instructions, skills, agents, memory and documents.', 'Locations…'],
  },
  {
    nom: 'projet-structure-categories-vides',
    // Un seul emplacement déclaré (les documents) : les autres catégories disent ce qu'elles attendent.
    etapes: async (lyra) => {
      await projet(PROJETS.boreal, 'structure')(lyra)
      await lyra.clic('iaEmplacements')
      await lyra.page.locator('#racines-docs').fill(DOSSIER_ATLAS + '/docs\n')
      await lyra.page.locator('#racines-agents').fill(DOSSIER_ATLAS + '/agents-a-venir\n')
      await lyra.clic('iaEmplacementsEnregistrer')
    },
    en: ['No locations declared. CLAUDE.md and AGENTS.md in the project folder.', 'No locations declared. One per skill folder (SKILL.md).', 'No files. One per agent file.', 'No locations declared. What Claude remembers about this project.', 'passation.md'],
  },
  {
    nom: 'structure-emplacements',
    etapes: async (lyra) => {
      await projet(PROJETS.atlas, 'structure')(lyra)
      await lyra.clic('iaEmplacements')
    },
    en: ['Structure locations', 'Lyra only reads and writes in these folders. One path per line.', 'Memory', 'Handoffs, plans, project status', 'Suggest from the folder', 'Save'],
  },
  {
    nom: 'structure-nouveau-skill',
    etapes: async (lyra) => {
      await projet(PROJETS.atlas, 'structure')(lyra)
      await lyra.clic('iaFichierCreer:skills')
    },
    en: ['New skill', 'Lyra creates the real skill folder and its SKILL.md file, from a template.', 'lowercase-name-with-hyphens', 'Create'],
  },
  {
    nom: 'structure-nouvel-agent',
    etapes: async (lyra) => {
      await projet(PROJETS.atlas, 'structure')(lyra)
      await lyra.clic('iaFichierCreer:agents')
    },
    en: ['New agent', 'Lyra creates the real agent file, from a template.', 'Create'],
  },
  {
    nom: 'structure-fichier',
    etapes: fichier(SKILL),
    en: ['Atlas › Structure › Skills', 'Saved to the real file', 'Previous versions', 'Save', 'Back', 'File contents'],
  },
  {
    nom: 'structure-fichier-modifie',
    etapes: async (lyra) => {
      await fichier(SKILL)(lyra)
      await lyra.page.locator('#iaTexte').fill('Autre texte.')
    },
    en: ['Edited, not saved yet'],
  },
  { nom: 'structure-lecture-seule', etapes: fichier('relecture'), en: ['Read-only: provided by a plugin', 'Previous versions'] },
  {
    nom: 'structure-enregistre',
    etapes: async (lyra) => {
      await fichier(SKILL)(lyra)
      await modifierLeFichier(lyra)
    },
    en: ['Saved to the real file'],
  },
  {
    nom: 'structure-versions',
    etapes: async (lyra) => {
      await fichier(SKILL)(lyra)
      await modifierLeFichier(lyra)
      await lyra.clic('iaFichierVersions')
    },
    en: ['Previous versions', 'Before each save, Lyra keeps a copy of the old version. The last 30 are kept.', 'December 13, 2026', '1 KB'],
  },
  {
    nom: 'structure-versions-vide',
    etapes: async (lyra) => {
      await fichier(SKILL)(lyra)
      await lyra.clic('iaFichierVersions')
    },
    en: ['No previous versions: this file has not been changed from Lyra yet.'],
  },
  {
    nom: 'structure-version',
    etapes: async (lyra) => {
      await fichier(SKILL)(lyra)
      await modifierLeFichier(lyra)
      await lyra.clic('iaFichierVersions')
      await lyra.page.locator('#overlay .results button').first().click()
      await lyra.attendre()
    },
    en: ['Version from December 13, 2026', 'Other versions', 'Restore this version'],
  },
  {
    nom: 'structure-conflit',
    etapes: async (lyra) => {
      await fichier(SKILL)(lyra)
      // Pendant que le fichier est ouvert dans Lyra, il change sur le disque.
      await lyra.page.evaluate((nom) => {
        const chemin = Object.keys(window.__disque).find((c) => c.includes(nom))
        window.__disque[chemin] += '\n4. Publier la mesure.\n'
      }, SKILL)
      await modifierLeFichier(lyra)
    },
    en: ['Nothing was overwritten', 'This file changed on the Mac since you opened it in Lyra', 'Your version, in Lyra', 'The version on disk', 'Keep my version', 'Keep the one on disk'],
  },
  {
    nom: 'skills-et-agents',
    etapes: async ({ clic }) => {
      await clic('espace:ia')
      await clic('iaSkills')
    },
    en: ['Skills and agents', '3 skills', '1 agent', 'Atlas', 'Personal', 'No skills or agents.', 'read-only'],
  },
  {
    nom: 'projet-nouveau',
    etapes: async ({ clic }) => {
      await clic('espace:ia')
      await clic('iaProjetNouveau')
    },
    en: ['New project', 'Project name', 'Status', 'Active', 'One-sentence summary', 'Folder on this Mac, for example ~/repos/MyProject', 'Save'],
  },
  {
    nom: 'projet-modifier',
    etapes: async (lyra) => {
      await projet(PROJETS.atlas)(lyra)
      await lyra.clic('iaProjetModifier:' + PROJETS.atlas)
    },
    en: ['Edit project', 'Remove project', 'Save'],
  },
  {
    nom: 'projet-retirer',
    etapes: async (lyra) => {
      await projet(PROJETS.atlas)(lyra)
      await lyra.clic('iaProjetModifier:' + PROJETS.atlas)
      await lyra.clic('iaProjetRetirer')
    },
    en: ['Remove project', 'Its notes will go back to the Notes space. Nothing is deleted, in Lyra or in the project folder.', 'Remove'],
  },
  {
    nom: 'nouvelle-note-dans',
    etapes: async ({ clic }) => {
      await clic('espace:ia')
      await clic('iaNotes')
      await clic('iaNote')
    },
    en: ['New note in…', 'Atlas', 'New project'],
  },
  {
    nom: 'deplacer-vers-un-projet',
    zones: FENETRE,
    etapes: async (lyra) => {
      await ouvrirNote(lyra, 'Liste de courses')
      await lyra.clic('more')
      await lyra.clic('iaDeplacer')
    },
    en: ['Move to a project', 'Atlas', 'New project'],
  },
  {
    nom: 'deplacer-sans-projet',
    jeu: 'vide',
    zones: FENETRE,
    etapes: async (lyra) => {
      await ouvrirNote(lyra, 'Liste de courses')
      await lyra.clic('more')
      await lyra.clic('iaDeplacer')
    },
    en: ['Move to a project', 'No projects yet.', 'New project'],
  },
  {
    nom: 'deplacer-sous-pages',
    jeu: 'sousPages',
    zones: FENETRE,
    etapes: async (lyra) => {
      await ouvrirNote(lyra, 'Lecture du moment')
      await lyra.clic('more')
      await lyra.clic('iaDeplacer')
      await lyra.clic('iaDeplacerVers:' + PROJETS.boreal)
    },
    en: ['Also move its 2 subpages?', 'Yes, with its subpages', 'No, only this note'],
  },
  {
    nom: 'selection-vers-un-projet',
    zones: FENETRE,
    etapes: async (lyra) => {
      await lyra.clic('notes')
      await selectionner(lyra, 'Liste de courses', 'Lecture du moment')
      await lyra.clic('iaSelProjet')
    },
    en: ['Move 2 notes to a project'],
  },
]

// Le texte d'une zone tel qu'on le lit à l'écran, plus les infobulles, libellés d'accessibilité, textes d'attente
// et options de liste des éléments de l'espace IA qui s'y trouvent.
export const texteDesZones = (page, zones = ZONES) =>
  page.evaluate((zones) => {
    const morceaux = []
    for (const zone of zones)
      for (const racine of document.querySelectorAll(zone)) {
        morceaux.push(racine.innerText)
        for (const element of [racine, ...racine.querySelectorAll('*')]) {
          if (!element.matches('[data-a^="ia"], [data-a^="espace:"], [data-a="view"], input, select, textarea, option')) continue
          for (const attribut of ['aria-label', 'title', 'placeholder']) if (element.getAttribute(attribut)) morceaux.push(element.getAttribute(attribut))
          if (element.tagName === 'OPTION') morceaux.push(element.textContent)
        }
      }
    return morceaux.join('\n')
  }, zones)

// Joue chaque écran dans une page neuve, puis appelle `voir(ecran, page, {erreurs, texte})`.
export async function jouerLesEcrans(langue, voir, { seulement } = {}) {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    for (const ecran of ECRANS) {
      if (seulement?.length && !seulement.includes(ecran.nom)) continue
      const { page, erreurs } = await ouvrir(navigateur, url, JSON.stringify(jeuIA(ecran.jeu, langue)), { avant: fausseCoqueIA })
      const attendre = async (ms = 500) => {
        await page.waitForTimeout(60)
        await page.clock.runFor(ms)
      }
      const clic = async (action) => {
        await page.locator(`[data-a="${action}"]`).first().click()
        await attendre()
      }
      await ecran.etapes({ page, clic, attendre, titre: titreEn(langue) })
      await attendre(400)
      await voir(ecran, page, { erreurs, texte: await texteDesZones(page, ecran.zones) })
      await page.close()
    }
  } finally {
    await navigateur.close()
    fermer()
  }
}
