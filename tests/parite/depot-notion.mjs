// Pour le banc : dépose l'export synthétique (tests/jeux/notion) dans la page, comme le ferait un glisser
// depuis le Finder. On émet l'événement `lyra:depot-fichiers` avec de fausses entrées de dossier.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { lireArborescence } from '../../outils/importer-notion.mjs'

export const EXPORT_NOTION = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../jeux/notion')
export const fichiersExport = () => lireArborescence(EXPORT_NOTION)

// Dans la page : fabrique l'arbre d'entrées (FileSystemEntry) d'un dossier et émet l'événement.
// Rend vrai si quelqu'un a pris le dépôt (preventDefault).
function emettre({ nom, fichiers }) {
  const dossier = (name) => {
    const enfants = new Map()
    return {
      name,
      isDirectory: true,
      isFile: false,
      enfants,
      createReader() {
        let lu = false
        return { readEntries: (ok) => { ok(lu ? [] : [...enfants.values()]); lu = true } }
      },
    }
  }
  const racine = dossier(nom)
  for (const f of fichiers) {
    const segments = f.chemin.split('/')
    let courant = racine
    for (const segment of segments.slice(0, -1)) {
      if (!courant.enfants.has(segment)) courant.enfants.set(segment, dossier(segment))
      courant = courant.enfants.get(segment)
    }
    const name = segments.at(-1)
    const contenu = f.texte ?? (f.base64 ? Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0)) : 'x'.repeat(f.taille ?? 1))
    courant.enfants.set(name, { name, isFile: true, isDirectory: false, file: (ok) => ok(new File([contenu], name)) })
  }
  const evenement = new CustomEvent('lyra:depot-fichiers', { cancelable: true, detail: { fichiers: [], entrees: [racine] } })
  document.dispatchEvent(evenement)
  return evenement.defaultPrevented
}

// Dépose l'export et attend l'aperçu d'import.
export async function deposerExport(page, fichiers = fichiersExport(), nom = 'Export Notion') {
  const pris = await page.evaluate(emettre, { nom, fichiers })
  if (pris) {
    await page.locator('#overlay .importe').waitFor()
    await page.clock.runFor(400)
  }
  return pris
}

// Clique « Importer » et attend le rapport.
export async function validerImport(page) {
  await page.locator('[data-a="importNotionValider"]').click()
  await page.locator('#overlay h2', { hasText: 'Import terminé' }).waitFor()
  await page.clock.runFor(400)
}
