// Met un paquet de mise à jour sous la forme publiée : un seul fichier, plus l'annonce de la dernière version.
//
//   node outils/publier-paquet.mjs <dossier du paquet> <dossier de sortie>
//
// Écrit <sortie>/Lyra-interface-<version>.json (manifeste, signature et fichiers en base64) et
// <sortie>/lyra-update.json ({"version","coqueMin"}). Ce sont les deux fichiers que l'app va chercher quand
// l'utilisateur demande une recherche en ligne. Le paquet doit être signé par la clé que l'app reconnaît (celle de
// Coque.swift) : sans signature, ou signé par une autre clé, il est refusé ici, puisqu'aucune app ne l'accepterait.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { clePubliqueDeLaCoque, reconnait } from './cle-signature.mjs'

export function publier(dossier, sortie, { clePublique = clePubliqueDeLaCoque() } = {}) {
  const texte = fs.readFileSync(path.join(dossier, 'manifeste.json'), 'utf8')
  const manifeste = JSON.parse(texte)
  const fichierSignature = path.join(dossier, 'manifeste.sig')
  if (!fs.existsSync(fichierSignature)) throw new Error('paquet non signé : pas de manifeste.sig (voir outils/cle-signature.mjs)')
  if (!reconnait(clePublique, Buffer.from(texte), fs.readFileSync(fichierSignature, 'utf8').trim()))
    throw new Error('paquet signé par une autre clé que celle que l\'app reconnaît (Coque.swift) : aucune app ne l\'installerait')
  const fichiers = {}
  for (const nom of Object.keys(manifeste.fichiers)) fichiers[nom] = fs.readFileSync(path.join(dossier, nom)).toString('base64')
  fs.mkdirSync(sortie, { recursive: true })
  const paquet = path.join(sortie, `Lyra-interface-${manifeste.version}.json`)
  fs.writeFileSync(paquet, JSON.stringify({ format: 1, manifeste: texte, signature: fs.readFileSync(fichierSignature, 'utf8').trim(), fichiers }))
  const annonce = path.join(sortie, 'lyra-update.json')
  fs.writeFileSync(annonce, JSON.stringify({ version: manifeste.version, coqueMin: manifeste.coqueMin }) + '\n')
  return { paquet, annonce, version: manifeste.version }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dossier, sortie] = process.argv.slice(2)
  if (!dossier || !sortie) {
    console.error('usage : node outils/publier-paquet.mjs <dossier du paquet> <dossier de sortie>')
    process.exit(2)
  }
  const r = publier(path.resolve(dossier), path.resolve(sortie))
  console.log('publication', r.version, '→', r.paquet)
}
