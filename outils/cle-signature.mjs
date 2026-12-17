// La clé qui signe les mises à jour de l'interface (Ed25519).
//
//   node outils/cle-signature.mjs            crée la clé si elle n'existe pas, et affiche la clé publique
//
// La clé privée est écrite dans prive/cles/maj-ed25519.pem (dossier ignoré par git), lisible par son propriétaire
// seul. Elle n'est jamais remplacée : la perdre ou la changer, c'est ne plus pouvoir mettre à jour les apps déjà
// installées autrement qu'en les remplaçant. La clé publique affichée va dans coque/Sources/LyraCore/Coque.swift.
//
// LYRA_CLE_SIGNATURE donne un autre fichier (les essais s'en servent avec une clé jetable).
import { generateKeyPairSync, createPrivateKey, createPublicKey, sign } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const fichierCle = () => process.env.LYRA_CLE_SIGNATURE || path.join(RACINE, 'prive/cles/maj-ed25519.pem')

// La clé privée, ou null s'il n'y en a pas sur cette machine (dépôt cloné : les paquets ne sont alors pas signés).
export function clePrivee() {
  const fichier = fichierCle()
  return fs.existsSync(fichier) ? createPrivateKey(fs.readFileSync(fichier)) : null
}

// La clé publique telle que la coque l'attend : 32 octets en base64.
export const clePublique = (privee) => createPublicKey(privee).export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64')

// La signature d'un manifeste (ses octets exacts), en base64. null sans clé.
export function signer(octets) {
  const privee = clePrivee()
  return privee ? sign(null, octets, privee).toString('base64') : null
}

// Crée une clé dans `fichier` s'il n'existe pas. Rend la clé publique.
export function creerCle(fichier = fichierCle()) {
  if (!fs.existsSync(fichier)) {
    fs.mkdirSync(path.dirname(fichier), { recursive: true, mode: 0o700 })
    const { privateKey } = generateKeyPairSync('ed25519')
    fs.writeFileSync(fichier, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600, flag: 'wx' })
  }
  return clePublique(createPrivateKey(fs.readFileSync(fichier)))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(creerCle())
