// Une clé de signature jetable pour les essais qui lancent la vraie app : les paquets d'essai sont signés avec elle
// (LYRA_CLE_SIGNATURE, lue par outils/paquet.mjs) et l'app la reconnaît (LYRA_CLE_PUBLIQUE, que la coque n'écoute
// que sur un dossier d'essai). Les essais ne dépendent donc pas de la vraie clé, absente d'un dépôt cloné.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { creerCle } from '../../outils/cle-signature.mjs'

export function cleDEssai() {
  const fichier = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-cle-')), 'cle.pem')
  return { LYRA_CLE_SIGNATURE: fichier, LYRA_CLE_PUBLIQUE: creerCle(fichier) }
}
