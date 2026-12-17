// La clé qui signe les mises à jour de l'interface (Ed25519).
//
//   node outils/cle-signature.mjs            crée la clé si elle n'existe pas, et affiche la clé publique
//
// La clé privée est écrite dans prive/cles/maj-ed25519.pem (dossier ignoré par git), lisible par son propriétaire
// seul. Elle n'est jamais remplacée : la perdre ou la changer, c'est ne plus pouvoir mettre à jour les apps déjà
// installées autrement qu'en les remplaçant. La clé publique affichée va dans coque/Sources/LyraCore/Coque.swift.
//
// LYRA_CLE_SIGNATURE donne un autre fichier (les essais s'en servent avec une clé jetable).
import { generateKeyPairSync, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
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

// La clé publique que l'app reconnaît : la constante de coque/Sources/LyraCore/Coque.swift.
export function clePubliqueDeLaCoque() {
  const source = fs.readFileSync(path.join(RACINE, 'coque/Sources/LyraCore/Coque.swift'), 'utf8')
  const trouvee = source.match(/static let clePublique = "([A-Za-z0-9+/=]+)"/)
  if (!trouvee) throw new Error('clé publique introuvable dans Coque.swift')
  return trouvee[1]
}

// Vrai si `signature` (base64) est celle de `octets` pour cette clé publique (32 octets en base64).
export function reconnait(clePubliqueBase64, octets, signature) {
  // Une clé Ed25519 brute, remise dans son enveloppe (SubjectPublicKeyInfo) pour que Node la lise.
  const enveloppe = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(clePubliqueBase64, 'base64')])
  try {
    return verify(null, octets, createPublicKey({ key: enveloppe, format: 'der', type: 'spki' }), Buffer.from(signature, 'base64'))
  } catch {
    return false
  }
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
