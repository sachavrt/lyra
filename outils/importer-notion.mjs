// Import Notion en ligne de commande. Pour l'instant un seul mode, qui ne fait que compter :
//
//   node outils/importer-notion.mjs --compter <dossier d'export décompressé> [--lang fr]
//
// Il n'affiche QUE des nombres (pages, tableaux, sous-pages, liens…) : jamais un titre, un nom de fichier
// ni un morceau de contenu. C'est ce qui permet de le lancer sur de vrais exports sans rien en montrer.
// Il n'ouvre ni n'écrit jamais l'espace de Lyra.
// Les messages sont en anglais ; « --lang fr » les met en français. « --count » est l'autre nom de « --compter ».
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { construirePlan } from '../interface/src/import/notion.js'

const LIMITE_TEXTE = 8 * 1024 * 1024
const LIMITE_IMAGE = 3 * 1024 * 1024
const IMAGES = /\.(png|jpe?g|gif|webp)$/i
const TEXTES = /\.(md|markdown|csv)$/i

// Lit un dossier d'export : la même liste que celle que la coque rend à l'interface (ExportFolder.swift).
// Les liens symboliques ne sont pas suivis, les fichiers cachés sont sautés, un fichier trop lourd n'est que mentionné.
export function lireArborescence(racine) {
  const fichiers = []
  const parcourir = (dossier, prefixe) => {
    for (const entree of fs.readdirSync(dossier, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (entree.name.startsWith('.') || entree.name === '__MACOSX') continue
      const complet = path.join(dossier, entree.name)
      const chemin = prefixe + entree.name.normalize('NFC')
      if (entree.isSymbolicLink()) fichiers.push({ chemin, taille: 0, raison: 'lien' })
      else if (entree.isDirectory()) parcourir(complet, chemin + '/')
      else if (entree.isFile()) {
        const taille = fs.statSync(complet).size
        if (TEXTES.test(entree.name))
          fichiers.push(taille > LIMITE_TEXTE ? { chemin, taille, raison: 'trop-gros' } : { chemin, taille, texte: fs.readFileSync(complet, 'utf8') })
        else if (IMAGES.test(entree.name))
          fichiers.push(taille > LIMITE_IMAGE ? { chemin, taille, raison: 'trop-gros' } : { chemin, taille, base64: fs.readFileSync(complet).toString('base64') })
        else fichiers.push({ chemin, taille })
      }
    }
  }
  parcourir(racine, '')
  return fichiers
}

// Les nombres d'un export, comparé à un espace vide. Aucun texte de l'export n'en sort.
export function compter(dossier) {
  const { compte, imagesAbsentes } = construirePlan(lireArborescence(dossier), { folders: [], notes: [] })
  // Les raisons sont des libellés fixes du programme, pas du contenu de l'export.
  const images = (raison) => imagesAbsentes.filter((i) => i.raison.startsWith(raison)).length
  return {
    pages: compte.pages,
    tableaux: compte.tableaux,
    'fichiers CSV': compte.fichiersCsv,
    'pages réunies avec leur tableau dans une seule note': compte.pagesFondues,
    'sous-pages': compte.sousPages,
    'pages dans un dossier sans page mère retrouvée': compte.pagesSansMere,
    'niveaux de sous-pages': compte.niveaux,
    'lignes de tableau avec leur page': compte.lignes,
    'lignes de tableau sans page': compte.lignesSansPage,
    'liens internes': compte.liensInternes,
    'liens ambigus': compte.liensAmbigus,
    'liens internes sans cible': compte.liensCasses,
    'dont liens sans identifiant Notion': compte.liensCassesSansId,
    'images intégrées': compte.imagesIntegrees,
    'images non intégrées': compte.imagesAbsentes,
    'dont images en ligne': images('image en ligne'),
    'dont images absentes de l’export': images('absente'),
    'dont images de plus de 3 Mo': images('plus de 3'),
    ignorés: compte.ignores,
    'notes à créer dans un espace vide': compte.aCreer,
    'collections à créer': compte.collections,
  }
}

// Les libellés de compter() en anglais. Le français est la clé, comme dans l'interface.
const EN = {
  pages: 'pages',
  tableaux: 'tables',
  'fichiers CSV': 'CSV files',
  'pages réunies avec leur tableau dans une seule note': 'pages merged with their table into a single note',
  'sous-pages': 'subpages',
  'pages dans un dossier sans page mère retrouvée': 'pages in a folder whose parent page was not found',
  'niveaux de sous-pages': 'levels of subpages',
  'lignes de tableau avec leur page': 'table rows with their page',
  'lignes de tableau sans page': 'table rows without a page',
  'liens internes': 'internal links',
  'liens ambigus': 'ambiguous links',
  'liens internes sans cible': 'internal links without a target',
  'dont liens sans identifiant Notion': 'of which links without a Notion ID',
  'images intégrées': 'images embedded',
  'images non intégrées': 'images not embedded',
  'dont images en ligne': 'of which online images',
  'dont images absentes de l’export': 'of which images missing from the export',
  'dont images de plus de 3 Mo': 'of which images over 3 MB',
  ignorés: 'ignored',
  'notes à créer dans un espace vide': 'notes to create in an empty space',
  'collections à créer': 'collections to create',
}

const MESSAGES = {
  en: { usage: 'usage: node outils/importer-notion.mjs --count <folder> [--lang fr]', illisible: 'cannot read' },
  fr: { usage: 'usage : node outils/importer-notion.mjs --compter <dossier> [--lang en]', illisible: 'lecture impossible' },
}

// Les lignes à afficher : « libellé: nombre » en anglais, « libellé : nombre » en français. Rien d'autre que des
// libellés fixes et des nombres.
export function lignes(nombres, lang = 'en') {
  return Object.entries(nombres).map(([nom, nombre]) => (lang === 'fr' ? nom + ' : ' : (EN[nom] ?? nom) + ': ') + Number(nombre))
}

// « --compter <dossier> [--lang fr] », dans n'importe quel ordre. Rend undefined si la commande est mal écrite.
function lireArguments(args) {
  let dossier, lang = 'en', compte = false
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--compter' || args[i] === '--count') {
      compte = true
      dossier = args[++i]
    } else if (args[i] === '--lang') lang = args[++i]
    else return undefined
  }
  return compte && dossier && MESSAGES[lang] ? { dossier, lang } : undefined
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const demande = lireArguments(args)
  if (!demande) {
    // Même mal écrite, la commande répond dans la langue demandée quand elle est lisible.
    const lang = args[args.indexOf('--lang') + 1]
    console.error((args.includes('--lang') && MESSAGES[lang] ? MESSAGES[lang] : MESSAGES.en).usage)
    process.exit(2)
  }
  try {
    for (const ligne of lignes(compter(demande.dossier), demande.lang)) console.log(ligne)
  } catch (erreur) {
    // Le message d'une erreur peut contenir un nom de fichier : on n'en garde que le genre.
    console.error(MESSAGES[demande.lang].illisible + ' (' + (erreur?.code ?? erreur?.name ?? 'erreur') + ')')
    process.exit(1)
  }
}
