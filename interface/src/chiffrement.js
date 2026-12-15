// Verrouillage par code : dérivation de clé (PBKDF2) et chiffrement AES-GCM d'une note.
import { pbkdf2Async } from '@noble/hashes/pbkdf2'
import { sha256 } from '@noble/hashes/sha2'
import { gcm } from '@noble/ciphers/aes'
import { CHAMPS_CLAIRS } from './donnees/version.js'

export const encodeur = new TextEncoder()

export const octetsAleatoires = (t) => crypto.getRandomValues(new Uint8Array(t))

export const versBase64 = (t) =>
  Array.from({ length: Math.ceil(t.length / 24576) }, (e, n) =>
    btoa(String.fromCharCode(...t.subarray(n * 24576, n * 24576 + 24576))),
  ).join('')

export const depuisBase64 = (t) => Uint8Array.from(atob(t), (e) => e.charCodeAt(0))

export async function deriverCle(t, e) {
  let n = e ? depuisBase64(e) : octetsAleatoires(16),
    r = encodeur.encode(t),
    s = crypto.subtle
      ? new Uint8Array(
          await crypto.subtle.deriveBits(
            { name: 'PBKDF2', salt: n, iterations: 6e5, hash: 'SHA-256' },
            await crypto.subtle.importKey('raw', r, 'PBKDF2', !1, ['deriveBits']),
            256,
          ),
        )
      : await pbkdf2Async(sha256, r, n, { c: 6e5, dkLen: 32 })
  return { salt: versBase64(n), key: s }
}

// Champs propres à l'enveloppe chiffrée ; tout autre champ de l'enveloppe est un champ en clair.
const CHAMPS_ENVELOPPE = ['id', 'edited', 'chat', 'salt', 'iv', 'box']
// Pour chaque note déchiffrée, les champs en clair de son enveloppe que cette version ne connaît pas
// (ajoutés par une version plus récente) : ils doivent ressortir en clair au rechiffrement, tels quels.
const clairsInconnus = new WeakMap()

// Chiffre la note entière dans `box`. Les CHAMPS_CLAIRS restent lisibles à côté, hors du chiffré.
export function chiffrerNote(note, { key, salt }) {
  const nonce = octetsAleatoires(12)
  const { id, edited, chat } = note
  const clairs = {},
    secrets = { ...note }
  for (const champ of [...CHAMPS_CLAIRS, ...(clairsInconnus.get(note) ?? [])])
    if (champ in note) {
      clairs[champ] = note[champ]
      delete secrets[champ]
    }
  return {
    id,
    edited,
    chat: !!chat,
    salt,
    iv: versBase64(nonce),
    box: versBase64(gcm(key, nonce, encodeur.encode(id)).encrypt(encodeur.encode(JSON.stringify(secrets)))),
    ...clairs,
  }
}

// Rend la note en clair. Les champs en clair du fichier priment : ils ont pu changer pendant que la note était verrouillée.
export function dechiffrerNote(noteVerrouillee, { key }) {
  const note = JSON.parse(
    new TextDecoder().decode(
      gcm(key, depuisBase64(noteVerrouillee.iv), encodeur.encode(noteVerrouillee.id)).decrypt(
        depuisBase64(noteVerrouillee.box),
      ),
    ),
  )
  const inconnus = []
  for (const champ of Object.keys(noteVerrouillee)) {
    if (CHAMPS_ENVELOPPE.includes(champ)) continue
    note[champ] = noteVerrouillee[champ]
    if (!CHAMPS_CLAIRS.includes(champ)) inconnus.push(champ)
  }
  if (inconnus.length) clairsInconnus.set(note, inconnus)
  return note
}

// Verrouille une note avec un code : nouvelle clé, nouveau sel.
export async function verrouiller(note, code) {
  return chiffrerNote(note, await deriverCle(code))
}

// Rend la note en clair. Lève une erreur si le code est faux (l'étiquette AES-GCM ne correspond pas).
export async function deverrouiller(noteVerrouillee, code) {
  return dechiffrerNote(noteVerrouillee, await deriverCle(code, noteVerrouillee.salt))
}
