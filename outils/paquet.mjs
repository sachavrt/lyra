// Fabrique un paquet de mise à jour : <destination>/<version>/ avec l'interface et son manifeste.
//
//   npm run paquet -- <version> ["<nouveauté>" …] [--en "<what's new>" …] [--vers <dossier>] [--depuis <dossier d'interface>]
//                     [--coque-min <x.y.z>] [--nouveautes <fichier.json>]
//
// Les nouveautés existent en deux langues. Sans texte sur la ligne de commande, elles viennent de
// interface/nouveautes.json pour cette version (ou du fichier donné par --nouveautes), français et anglais.
// Écrites sur la ligne de commande, elles sont en français, et chaque --en donne l'anglais du texte de même rang ;
// sans --en, le paquet n'a que le français, que la coque montre alors dans les deux langues.
//
// Destination : --vers, sinon $LYRA_HOME/mises-a-jour. Sans l'un ni l'autre, on s'arrête : cet outil n'écrit
// jamais de lui-même dans le vrai dossier de Lyra. --depuis emballe un dossier tel quel au lieu de construire les sources.
import fs from 'node:fs'
import path from 'node:path'
import { construire, ecrireManifeste, lireNouveautes } from './construire-interface.mjs'

const USAGE =
  'usage : npm run paquet -- <version x.y.z> ["<nouveauté>" …] [--en "<what\'s new>" …] [--vers <dossier>] [--depuis <dossier>] [--coque-min <x.y.z>] [--nouveautes <fichier.json>]'
const arreter = (message) => {
  console.error(message)
  process.exit(2)
}

const args = process.argv.slice(2)
// Une option prend la valeur qui la suit. Sans valeur (fin de ligne, ou une autre option juste après), on s'arrête :
// sinon l'option disparaîtrait sans rien dire.
const option = nom => {
  const i = args.indexOf(nom)
  if (i < 0) return undefined
  const valeur = args[i + 1]
  if (valeur === undefined || valeur.startsWith('--')) arreter(`${nom} : valeur manquante.\n` + USAGE)
  args.splice(i, 2)
  return valeur
}
const vers = option('--vers'), depuis = option('--depuis'), coqueMin = option('--coque-min') ?? '2.0.0', fichierNouveautes = option('--nouveautes')
// Une version incomplète (« 2.1 ») donnerait un manifeste qu'aucune coque ne sait lire : le paquet ne serait jamais proposé.
if (!/^\d+\.\d+\.\d+$/.test(coqueMin)) arreter(`--coque-min : « ${coqueMin} » n'est pas une version x.y.z.\n` + USAGE)
const anglais = []
for (let texte; (texte = option('--en')) !== undefined; ) anglais.push(texte)
const [version, ...nouveautes] = args
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) arreter(USAGE)

let nouveautesEn
if (nouveautes.length) {
  // Écrites sur la ligne de commande : le français, et l'anglais s'il est donné.
  if (anglais.length && anglais.length !== nouveautes.length)
    arreter(`Il faut autant de --en que de nouveautés (${anglais.length} contre ${nouveautes.length}).`)
  if (anglais.length) nouveautesEn = anglais
} else {
  if (anglais.length) arreter('--en donne l\'anglais d\'une nouveauté écrite sur la ligne de commande : il n\'y en a aucune.\n' + USAGE)
  try {
    const connues = fichierNouveautes ? lireNouveautes(version, path.resolve(fichierNouveautes)) : lireNouveautes(version)
    nouveautes.push(...connues.fr)
    nouveautesEn = connues.en
  } catch (erreur) {
    arreter(erreur.message + '\n' + USAGE)
  }
}
const destination = vers ?? (process.env.LYRA_HOME && path.join(process.env.LYRA_HOME, 'mises-a-jour'))
if (!destination) arreter('Destination manquante : donne --vers <dossier> ou définis LYRA_HOME.')

const sortie = path.join(path.resolve(destination), version)
if (depuis) {
  fs.rmSync(sortie, { recursive: true, force: true })
  fs.cpSync(path.resolve(depuis), sortie, { recursive: true })
  ecrireManifeste(sortie, { version, nouveautes, nouveautesEn, coqueMin })
} else {
  await construire({ version, nouveautes, nouveautesEn, sortie, coqueMin })
}
console.log('paquet', version, '→', sortie)
