// Construit l'interface : un seul app.js (esbuild), les fichiers statiques et le manifeste.
// `npm run build` écrit interface/dist. outils/paquet.mjs réutilise ces fonctions pour une mise à jour.
import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { signer } from './cle-signature.mjs'

export const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const src = path.join(RACINE, 'interface')
const STATIQUES = ['index.html', 'style.css', 'inter.woff2', 'Licences.txt']

// La version vient de LYRA_VERSION (construction d'une livraison) ou, par défaut, de package.json (développement et tests).
export const versionCourante = () => process.env.LYRA_VERSION ?? JSON.parse(fs.readFileSync(path.join(RACINE, 'package.json'), 'utf8')).version

const listeDeTextes = (liste) => Array.isArray(liste) && liste.length > 0 && liste.every((t) => typeof t === 'string' && t.trim())

// Les nouveautés d'une version, lues dans interface/nouveautes.json :
//   { "<version>": { "fr": ["…"], "en": ["…"] } }
// Les deux langues sont obligatoires, avec autant de textes dans l'une que dans l'autre. Rend { fr, en }.
export function lireNouveautes(version, fichier = path.join(src, 'nouveautes.json')) {
  const nom = path.relative(RACINE, fichier).startsWith('..') ? path.basename(fichier) : path.relative(RACINE, fichier)
  const entree = JSON.parse(fs.readFileSync(fichier, 'utf8'))[version]
  if (entree === undefined) throw new Error(`aucune nouveauté pour la version ${version} (${nom})`)
  const attendu = `Écris { "fr": ["…"], "en": ["…"] }.`
  if (Array.isArray(entree))
    throw new Error(`${nom}, version ${version} : l'ancien format (un tableau de textes) n'est plus accepté. ${attendu}`)
  if (!entree || typeof entree !== 'object') throw new Error(`${nom}, version ${version} : format inconnu. ${attendu}`)
  for (const langue of ['fr', 'en'])
    if (!listeDeTextes(entree[langue]))
      throw new Error(`${nom}, version ${version} : il manque les nouveautés "${langue}" (une liste de textes, non vide). ${attendu}`)
  if (entree.fr.length !== entree.en.length)
    throw new Error(`${nom}, version ${version} : il faut autant de textes en anglais qu'en français (${entree.en.length} contre ${entree.fr.length}).`)
  return { fr: entree.fr, en: entree.en }
}

// Le manifeste : version, nouveautés, empreinte de chaque fichier. La coque refuse tout dossier qui ne lui correspond pas.
// Il est signé (manifeste.sig) quand la clé de signature est là : voir outils/cle-signature.mjs.
// `nouveautes` est la liste française : c'est la seule que lit la coque 2.1.0, déjà installée chez les utilisateurs.
// `nouveautesEn` est la même liste en anglais ; sans elle, la coque montre le français dans les deux langues.
export function ecrireManifeste(dossier, { version, nouveautes, nouveautesEn, coqueMin = '2.0.0' }) {
  if (!listeDeTextes(nouveautes)) throw new Error('nouveautes : une liste de textes en français, non vide')
  if (nouveautesEn !== undefined) {
    if (!listeDeTextes(nouveautesEn)) throw new Error('nouveautesEn : une liste de textes en anglais, non vide')
    if (nouveautesEn.length !== nouveautes.length)
      throw new Error(`nouveautesEn : il faut autant de textes en anglais qu'en français (${nouveautesEn.length} contre ${nouveautes.length})`)
  }
  const fichiers = {}
  const parcourir = (d, prefixe = '') => {
    for (const f of fs.readdirSync(d).sort()) {
      const complet = path.join(d, f)
      if (fs.statSync(complet).isDirectory()) parcourir(complet, prefixe + f + '/')
      else if (prefixe + f !== 'manifeste.json' && prefixe + f !== 'manifeste.sig') fichiers[prefixe + f] = createHash('sha256').update(fs.readFileSync(complet)).digest('hex')
    }
  }
  parcourir(dossier)
  const manifeste = { version, date: new Date().toISOString().slice(0, 10), nouveautes, ...(nouveautesEn ? { nouveautesEn } : {}), coqueMin, format: 2, fichiers }
  const texte = JSON.stringify(manifeste, null, 2)
  fs.writeFileSync(path.join(dossier, 'manifeste.json'), texte)
  // La signature du manifeste (manifeste.sig) : la coque n'installe une mise à jour que si elle est signée par la clé
  // de Lyra. Sans clé privée sur cette machine (dépôt cloné), le paquet n'est pas signé : il ne peut servir que
  // d'interface embarquée dans une app construite ici.
  const signature = signer(Buffer.from(texte))
  if (signature) fs.writeFileSync(path.join(dossier, 'manifeste.sig'), signature)
  else fs.rmSync(path.join(dossier, 'manifeste.sig'), { force: true })
  return manifeste
}

// Sans `nouveautes`, les deux langues viennent de interface/nouveautes.json pour cette version.
export async function construire({ version = versionCourante(), nouveautes, nouveautesEn, sortie = path.join(src, 'dist'), coqueMin = process.env.LYRA_COQUE_MIN ?? '2.0.0' } = {}) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`version invalide : ${version}`)
  if (nouveautes === undefined) ({ fr: nouveautes, en: nouveautesEn } = lireNouveautes(version))
  if (!listeDeTextes(nouveautes)) throw new Error(`aucune nouveauté pour la version ${version}`)
  fs.rmSync(sortie, { recursive: true, force: true })
  fs.mkdirSync(sortie, { recursive: true })
  await build({
    entryPoints: [path.join(src, 'src/principal.js')],
    outfile: path.join(sortie, 'app.js'),
    bundle: true, format: 'iife', minify: true, target: 'safari16', legalComments: 'none',
    define: { VERSION_INTERFACE: JSON.stringify(version) },
  })
  for (const f of STATIQUES) fs.copyFileSync(path.join(src, f), path.join(sortie, f))
  // Chaque fonction ajoutée en 2.0 a sa feuille dans interface/styles/ ; elles sont mises à la suite de style.css.
  const styles = path.join(src, 'styles')
  if (fs.existsSync(styles))
    for (const f of fs.readdirSync(styles).filter(f => f.endsWith('.css')).sort())
      fs.appendFileSync(path.join(sortie, 'style.css'), `\n/* ${f} */\n` + fs.readFileSync(path.join(styles, f), 'utf8'))
  return ecrireManifeste(sortie, { version, nouveautes, nouveautesEn, coqueMin })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const m = await construire()
  console.log('interface/dist construit, version', m.version, '—', Math.round(fs.statSync(path.join(src, 'dist/app.js')).size / 1024), 'Ko')
}
