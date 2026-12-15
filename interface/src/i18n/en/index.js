// Dictionnaire anglais : un fragment par domaine de l'interface, réunis ici.
// Clé = texte français exact (tel que l'écrit le code), valeur = texte anglais.
import commun from './commun.js'
import coeur from './coeur.js'
import notes from './notes.js'
import ia from './ia.js'
import imports from './import.js'
import exemples from './exemples.js'
import univers from './univers.js'
import exploration from './exploration.js'

export const FRAGMENTS = { commun, coeur, notes, ia, import: imports, exemples, univers, exploration }

export default Object.assign({}, ...Object.values(FRAGMENTS))
