// « Hors IA » : une note en clair dans Lyra, chiffrée avec la clé d'appareil dans tout ce qui va sur le disque
// (espace.json et sauvegardes). Aucun autre programme, Claude compris, ne peut la lire sans cette clé.
// Module pur : ni écran, ni coque. La clé (32 octets) est fournie par l'appelant ; sans clé, rien n'est chiffré
// ni déchiffré, et une note déjà chiffrée est rendue telle quelle : on ne perd jamais une note parce que la clé manque.
//
// Forme sur le disque : {id, edited, chat, noai: true, iv, boxa, …champs en clair}. `boxa` contient tout le reste.
// Ce n'est pas `box`, qui désigne une note verrouillée par code : une note verrouillée et Hors IA garde son `box`
// à l'intérieur de `boxa`.
import { gcm } from '@noble/ciphers/aes'
import { CHAMPS_CLAIRS } from './donnees/version.js'
import { encodeur, octetsAleatoires, versBase64, depuisBase64 } from './chiffrement.js'

export const TAILLE_CLE = 32

// Les champs qui restent lisibles à côté du chiffré. `noai` n'en fait pas partie : dehors il vaut toujours vrai
// (c'est la marque de la forme chiffrée), dedans il dit si la note porte elle-même la marque ou la tient de sa collection.
const CLAIRS = CHAMPS_CLAIRS.filter((champ) => champ !== 'noai')
// Champs propres à la forme chiffrée ; tout autre champ posé à côté du chiffré est un champ en clair.
const CHAMPS_FORME = ['id', 'edited', 'chat', 'noai', 'iv', 'boxa']
// Le contenu d'une note : toujours dans le chiffré, jamais repris de ce qui traînerait à côté.
const CHAMPS_CONTENU = ['title', 'tags', 'body', 'msgs', 'folder', 'fav', 'deleted', 'day', 'journal', 'demo', 'props']
// Pour chaque note déchiffrée, les champs en clair de sa forme chiffrée que cette version ne connaît pas (ajoutés
// par une version plus récente) : ils doivent ressortir en clair à la réécriture, tels quels. Même règle que pour
// les notes verrouillées (chiffrement.js).
const clairsInconnus = new WeakMap()

// La clé telle que la coque la donne (base64). `null` si ce n'en est pas une : hors de l'app, le pont répond « ok ».
export function cleDepuisBase64(texte) {
  try {
    const cle = depuisBase64(texte)
    return cle.length === TAILLE_CLE ? cle : null
  } catch {
    return null
  }
}

const memeCle = (a, b) => a === b || (a.length === b.length && a.every((octet, i) => octet === b[i]))

// Une note est Hors IA si elle porte la marque, si sa collection la porte, ou si elle est sous sa forme chiffrée.
// La boîte de dépôt ne modifie jamais une note pour laquelle ceci répond vrai.
export function estHorsIA(note, espace) {
  return !!(note.noai || note.boxa || (note.folder && espace.folders.find((c) => c.id === note.folder)?.noai))
}

// Une note Hors IA le reste tant que l'utilisateur ne retire pas la marque lui-même. Si elle n'était protégée que par sa
// collection et qu'elle en sort (déplacement, glisser, action groupée, départ vers un projet, sous-page qui suit
// sa mère), elle prend la marque à son compte : sans cela elle repartirait en clair vers le disque sans prévenir.
// `protegees` : les identifiants des notes qui étaient Hors IA au passage précédent. Rend le nouvel ensemble.
export function conserverProtection(espace, protegees) {
  for (const note of espace.notes) if (protegees.has(note.id) && !estHorsIA(note, espace)) note.noai = true
  return new Set(espace.notes.filter((note) => estHorsIA(note, espace)).map((note) => note.id))
}

// Le dernier chiffré de chaque note en mémoire. Une note qui n'a pas changé est réécrite à l'identique :
// le fichier ne bouge pas pour rien, et on ne rechiffre pas toutes les notes à chaque frappe.
const dejaChiffre = new WeakMap()

function sceller(note, cle, retenir = true) {
  const clairs = {},
    secrets = { ...note }
  for (const champ of [...CLAIRS, ...(clairsInconnus.get(note) ?? [])])
    if (champ in note) {
      clairs[champ] = note[champ]
      delete secrets[champ]
    }
  const texte = JSON.stringify(secrets)
  let chiffre = dejaChiffre.get(note)
  if (!chiffre || chiffre.texte !== texte || !memeCle(chiffre.cle, cle)) {
    const nonce = octetsAleatoires(12)
    chiffre = {
      texte,
      cle,
      iv: versBase64(nonce),
      boxa: versBase64(gcm(cle, nonce, encodeur.encode(note.id)).encrypt(encodeur.encode(texte))),
    }
    if (retenir) dejaChiffre.set(note, chiffre)
  }
  return {
    id: note.id,
    edited: note.edited,
    chat: !!note.chat,
    noai: true,
    iv: chiffre.iv,
    boxa: chiffre.boxa,
    // Titre, texte et étiquettes vides : une interface d'avant « Hors IA » (retour à la version précédente) exige ces
    // champs pour ouvrir l'espace. Ils ne disent rien de la note et ne sont jamais relus : le chiffré fait foi.
    title: '',
    body: '',
    tags: [],
    ...clairs,
  }
}

// Rend la note en clair, ou `null` si la clé n'est pas la bonne ou si le chiffré est abîmé.
function desceller(scellee, cle) {
  try {
    const texte = new TextDecoder().decode(
      gcm(cle, depuisBase64(scellee.iv), encodeur.encode(scellee.id)).decrypt(depuisBase64(scellee.boxa)),
    )
    const note = JSON.parse(texte)
    if (note?.id !== scellee.id) return null
    // Les champs en clair du fichier priment : ils ont pu changer pendant que la note était chiffrée.
    // Un champ inconnu posé à côté du chiffré est repris. Mais le contenu (titre, texte, collection, corbeille…)
    // n'est jamais pris de ce qui traîne dehors, ni rien de ce que le chiffré contient déjà : le chiffré fait foi.
    const inconnus = []
    for (const champ of Object.keys(scellee)) {
      if (CHAMPS_FORME.includes(champ) || CHAMPS_CONTENU.includes(champ)) continue
      if (CLAIRS.includes(champ)) note[champ] = scellee[champ]
      else if (!(champ in note)) {
        note[champ] = scellee[champ]
        inconnus.push(champ)
      }
    }
    if (inconnus.length) clairsInconnus.set(note, inconnus)
    dejaChiffre.set(note, { texte, cle, iv: scellee.iv, boxa: scellee.boxa })
    return note
  } catch {
    return null
  }
}

// L'espace tel qu'il doit être écrit : chaque note Hors IA remplacée par sa forme chiffrée.
// Une note déjà chiffrée (clé indisponible à la lecture) est réécrite telle quelle. Sans clé, rien n'est chiffré.
// Une note dont on a retiré « Hors IA » n'est plus concernée : elle part en clair. L'espace reçu n'est pas modifié.
export function chiffrerPourDisque(espace, cle) {
  if (!cle) return espace
  return {
    ...espace,
    notes: espace.notes.map((note) => (!note.boxa && estHorsIA(note, espace) ? sceller(note, cle) : note)),
  }
}

// L'espace tel que Lyra le garde en mémoire : chaque note chiffrée rendue en clair. Celles que la clé n'ouvre pas
// restent sous leur forme chiffrée, à leur place.
// Une note chiffrée sur le disque reste protégée tant que personne n'en décide autrement : si elle l'était par sa
// collection et que celle-ci n'est plus Hors IA (ou a disparu pendant que la clé manquait), elle prend la marque elle-même.
export function dechiffrerDepuisDisque(espace, cle) {
  if (!cle) return espace
  const notes = espace.notes.map((scellee) => {
    const note = scellee.boxa && desceller(scellee, cle)
    if (!note) return scellee
    if (!estHorsIA(note, espace)) note.noai = true
    return note
  })
  return { ...espace, notes }
}

// Une copie de sauvegarde (son texte) dans laquelle les notes aujourd'hui Hors IA de `espace` sont chiffrées,
// avec le contenu qu'elles avaient dans cette copie. Sont concernées : les notes Hors IA de l'espace ouvert
// (reconnues par leur identifiant) et celles qui, dans la copie, sont rangées dans une collection Hors IA.
// Rend `null` s'il n'y a rien à changer, sinon {texte, notes: nombre de notes chiffrées}.
// Lève une erreur si la clé manque ou si le texte n'est pas un espace : l'appelant ne réécrit alors rien.
export function chiffrerSauvegarde(texte, espace, cle) {
  if (!cle) throw Error('clé indisponible')
  const copie = JSON.parse(texte)
  if (!Array.isArray(copie?.notes)) throw Error('ce fichier n’est pas un espace Lyra')
  const horsIA = new Set(espace.notes.filter((note) => estHorsIA(note, espace)).map((note) => note.id))
  const collections = new Set(
    [...espace.folders, ...(Array.isArray(copie.folders) ? copie.folders : [])].filter((c) => c?.noai).map((c) => c.id),
  )
  let notes = 0
  copie.notes = copie.notes.map((note) => {
    if (!note || note.boxa || typeof note.id != 'string') return note
    if (!horsIA.has(note.id) && !note.noai && !collections.has(note.folder)) return note
    notes++
    return sceller(note, cle, false)
  })
  return notes ? { texte: JSON.stringify(copie), notes } : null
}
