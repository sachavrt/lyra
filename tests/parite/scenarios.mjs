// Les écrans comparés entre la 1.0 et la 2.0. L'interface se pilote par ses attributs data-a.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { deposerExport, validerImport } from './depot-notion.mjs'

const jeu = JSON.parse(fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../jeux/espace-exemples.json'), 'utf8'))
const NOTE = jeu.notes.find(n => n.title === 'Jardin numérique').id
const COLLECTION = jeu.folders.find(f => f.name === 'Idées').id

const clic = async (page, a) => { await page.locator(`[data-a="${a}"]`).first().click(); await page.clock.runFor(400) }
const reglages = onglet => async page => { await clic(page, 'prefs'); await clic(page, `tab:${onglet}`) }
// Étape 3 : ⌘ + clic sur les cartes de la liste qui portent ces titres.
const selectionner = async (page, ...titres) => {
  for (const titre of titres) await page.locator(`#items [data-a="open:${jeu.notes.find(n => n.title === titre).id}"]`).click({ modifiers: ['Meta'] })
  await page.clock.runFor(400)
}

// Importe l'export synthétique puis montre « Toutes les notes ».
const importerExport = async page => {
  await clic(page, 'notes')
  await deposerExport(page)
  await validerImport(page)
  await page.locator('#overlay [data-a="notes"]').click()
  await page.clock.runFor(400)
}
const ouvrirTitre = async (page, titre) => {
  await page.locator('#items article', { has: page.locator('h3', { hasText: new RegExp('^' + titre + '$') }) }).first().click()
  await page.clock.runFor(400)
}
const creerProjet = async page => {
  await clic(page, 'espace:ia')
  await clic(page, 'iaProjetNouveau')
  await page.locator('#pname').fill('Projet d’essai')
  await page.locator('#psummary').fill('Un projet créé pour le banc de parité.')
  await clic(page, 'iaProjetEnregistrer')
}

export const SCENARIOS = [
  { id: 'univers-galaxie', etapes: async () => {} },
  { id: 'univers-sphere', etapes: page => clic(page, 'shape:1') },
  { id: 'univers-reseau', etapes: page => clic(page, 'shape:2') },
  { id: 'univers-palette-emeraude', etapes: async page => {
      await clic(page, 'custom')
      await page.locator('#panel select[data-pref="palette"]').selectOption('Émeraude')
      await page.clock.runFor(400)
    } },
  { id: 'notes-liste', etapes: page => clic(page, 'notes') },
  { id: 'note-ouverte', etapes: page => clic(page, `open:${NOTE}`) },
  { id: 'note-menu-slash', etapes: async page => {
      await clic(page, `open:${NOTE}`)
      await page.locator('.ProseMirror').click()
      await page.keyboard.press('Meta+ArrowDown')
      await page.keyboard.press('Enter')
      await page.keyboard.type('/')
      await page.clock.runFor(400)
    } },
  { id: 'journal', etapes: page => clic(page, 'daily') },
  { id: 'taches', etapes: page => clic(page, 'tasks') },
  { id: 'conversations', etapes: page => clic(page, 'chats') },
  { id: 'corbeille', etapes: page => clic(page, 'trash') },
  { id: 'recherche', etapes: async page => {
      await clic(page, 'search')
      await page.locator('#query').fill('carte')
      await page.clock.runFor(400)
    } },
  { id: 'reglages-apparence', etapes: reglages('Apparence') },
  { id: 'reglages-ecriture', etapes: reglages('Écriture') },
  { id: 'reglages-confidentialite', etapes: reglages('Confidentialité') },
  { id: 'reglages-donnees', etapes: reglages('Données') },
  // Écran propre à la 2.0 : absent de la référence 1.0.
  { id: 'reglages-misesajour', depuis: '2.0', etapes: reglages('Mises à jour') },
  // Écrans de l'import Notion (étape 2) : l'export synthétique tests/jeux/notion est déposé dans la fenêtre.
  { id: 'import-apercu', depuis: '2.0', etapes: async page => { await clic(page, 'notes'); await deposerExport(page) } },
  { id: 'import-rapport', depuis: '2.0', etapes: async page => { await clic(page, 'notes'); await deposerExport(page); await validerImport(page) } },
  // Second passage sur le même export, après avoir jeté une des notes importées : tout est reconnu, la page jetée est décochable.
  { id: 'import-second-passage', depuis: '2.0', etapes: async page => {
      await importerExport(page)
      await ouvrirTitre(page, 'Brouillon')
      await clic(page, 'more')
      await clic(page, 'delete')
      await deposerExport(page)
    } },
  { id: 'import-liste-sous-pages', depuis: '2.0', etapes: async page => { await importerExport(page) } },
  { id: 'import-note-proprietes', depuis: '2.0', etapes: async page => { await importerExport(page); await ouvrirTitre(page, 'Le Phare des brumes') } },
  { id: 'import-note-sous-page', depuis: '2.0', etapes: async page => { await importerExport(page); await ouvrirTitre(page, 'Tarte aux pommes') } },
  // Espace IA (étape 4), écrans propres à la 2.0 : vue d'ensemble vide, page d'un projet créé à l'écran, note de projet.
  { id: 'ia-vue-ensemble', depuis: '2.0', etapes: page => clic(page, 'espace:ia') },
  { id: 'ia-projet', depuis: '2.0', etapes: page => creerProjet(page) },
  { id: 'ia-note', depuis: '2.0', etapes: async page => {
      await creerProjet(page)
      await clic(page, 'iaNote')
      await page.locator('#title').fill('Première note du projet')
      await page.clock.runFor(800)
    } },
  { id: 'collection-ouverte', etapes: page => clic(page, `folder:${COLLECTION}`) },
  // Étape 3 — gestion des notes : trois notes sélectionnées et la barre flottante, en grille puis en lignes.
  { id: 'selection-grille', depuis: '2.0', etapes: async page => {
      await clic(page, 'notes')
      await selectionner(page, 'Boîte à idées', 'Penser par analogie', 'Studio Atlas')
    } },
  { id: 'selection-lignes', depuis: '2.0', etapes: async page => {
      await clic(page, 'notes')
      await clic(page, 'view')
      await selectionner(page, 'Boîte à idées', 'Penser par analogie', 'Studio Atlas')
    } },
  // Deux notes glissées au-dessus de la collection « Lectures » (événements synthétiques, sans lâcher).
  { id: 'glisser-collection', depuis: '2.0', etapes: async page => {
      await clic(page, 'notes')
      await selectionner(page, 'Boîte à idées', 'Penser par analogie')
      const transfert = await page.evaluateHandle(() => new DataTransfer())
      await page.locator('#items [aria-selected="true"]').first().dispatchEvent('dragstart', { dataTransfer: transfert })
      await page.locator(`aside [data-a="folder:${jeu.folders.find(f => f.name === 'Lectures').id}"]`).dispatchEvent('dragover', { dataTransfer: transfert })
      await page.clock.runFor(400)
    } },
  // Saisie : gras au clavier, lien [[…]] vers une note, liste à puces par raccourci Markdown.
  { id: 'note-saisie', etapes: async page => {
      await clic(page, `open:${NOTE}`)
      await page.locator('.ProseMirror').click()
      await page.keyboard.press('Meta+ArrowDown')
      await page.keyboard.press('Enter')
      await page.keyboard.type('Une phrase ')
      await page.keyboard.press('Meta+b')
      await page.keyboard.type('en gras')
      await page.keyboard.press('Meta+b')
      await page.keyboard.type(' et [[Boîte à idées]]')
      await page.keyboard.press('Enter')
      await page.keyboard.type('- puce')
      await page.clock.runFor(800)
    } },
  // Verrouillage par code puis réouverture avec le même code : le chiffrement fait l'aller-retour.
  { id: 'note-verrouillee-rouverte', etapes: async page => {
      const saisirCode = async () => {
        for (const champ of await page.locator('#overlay input').all()) await champ.fill('1234')
        await page.locator('#overlay .primary').click()
        await page.waitForTimeout(1500)            // PBKDF2, 600 000 itérations, en temps réel
        await page.clock.runFor(600)
      }
      await clic(page, `open:${NOTE}`)
      await clic(page, 'secure')
      await saisirCode()
      await clic(page, 'notes')
      await clic(page, `open:${NOTE}`)
      await saisirCode()
    } },
  // Étape 5 — « Hors IA » : l'interrupteur dans le menu « Options » d'une note et dans « Modifier la collection ».
  // (Pastille, message et note indisponible demandent une coque : voir tests/parite/horsia.test.mjs.)
  { id: 'note-options', depuis: '2.0', etapes: async page => { await clic(page, `open:${NOTE}`); await clic(page, 'more') } },
  { id: 'collection-modifier', depuis: '2.0', etapes: async page => {
      await clic(page, 'notes')
      // Le bouton n'apparaît qu'au survol : on le déclenche sans déplacer la souris.
      await page.locator(`[data-a="editfolder:${COLLECTION}"]`).dispatchEvent('click')
      await page.clock.runFor(400)
    } },
]
