// Saisie du code d'une note verrouillée.
import { un, tous, bouton, champ, toast } from '../outils.js'
import { ouvrirFenetre } from './fenetre.js'
import { etat } from '../etat.js'
import { tr } from '../i18n.js'
import { deriverCle, chiffrerNote, dechiffrerNote } from '../chiffrement.js'
import { enregistrer } from '../donnees/enregistrement.js'
import { attenteRestante, essaisRestants, codeFaux, codeJuste } from '../donnees/cadenas.js'
import { marquerAvantVerrou } from '../donnees/horsia.js'
import { allerA } from './navigation.js'
import { ouvrirNote } from './note.js'

let modeCode

// Trois codes faux, puis trente minutes d'attente (donnees/cadenas.js). Le compte vit dans les réglages de l'espace :
// chaque changement est écrit aussitôt, pour que quitter Lyra ne le remette pas à zéro.
let minuterieAttente = 0
const compte = () => etat.prefs.pinEchecs + '/' + etat.prefs.pinJusqua

// Le temps d'attente qui reste avant de pouvoir déverrouiller. Si le délai vient de passer (ou si l'horloge a
// reculé), les réglages ont changé : ils sont écrits.
function attente() {
  let avant = compte(),
    reste = attenteRestante(etat.prefs)
  avant !== compte() && enregistrer(!0)
  return reste
}

// Met la fenêtre de déverrouillage dans l'état voulu : bloquée, avec le temps restant, tant que l'attente dure ;
// de nouveau utilisable ensuite. Rien d'autre n'est bloqué : ni les autres notes, ni la note déjà ouverte.
function montrerAttente() {
  let champ = un('#pin'),
    valider = un('[data-a=validate]')
  clearTimeout(minuterieAttente)
  if (!champ || etat.genreFenetre !== 'pin' || modeCode !== 'unlock') return !1
  let reste = attente(),
    bloquee = reste > 0
  if (bloquee) {
    un('.bad').textContent = tr('Trop d’essais. Réessaie dans {n} min.', { n: Math.ceil(reste / 6e4) })
    // Le temps restant se met à jour tant que la fenêtre est ouverte, et elle se débloque d'elle-même.
    minuterieAttente = setTimeout(montrerAttente, Math.min(reste, 2e4))
  } else if (champ.disabled) ((un('.bad').textContent = ''), (champ.disabled = valider.disabled = !1), champ.focus())
  bloquee && (champ.disabled = valider.disabled = !0)
  return bloquee
}

export function demanderCode(t, e) {
  ;((etat.cibleCode = t), (modeCode = e))
  let n = e !== 'unlock'
  ouvrirFenetre(
    e === 'change' ? tr('Changer le code') : n ? tr('Prot\xE9ger par code') : tr('D\xE9verrouiller'),
    '<p>' +
      (n
        ? tr('Choisis quatre chiffres.') +
          ' ' +
          tr(
            'Sans ce code, le contenu chiffr\xE9 ne pourra pas \xEAtre r\xE9cup\xE9r\xE9. Les anciennes copies restent inchang\xE9es.',
          )
        : tr('Saisis le code \xE0 quatre chiffres de cet \xE9l\xE9ment.')) +
      '</p>' +
      champ('pin', '\u2022\u2022\u2022\u2022', '', 'class="pin" type="password" maxlength="4" inputmode="numeric"') +
      (n
        ? '<small>' +
          tr('Confirme ton code') +
          '</small>' +
          champ(
            'again',
            '\u2022\u2022\u2022\u2022',
            '',
            'class="pin" type="password" maxlength="4" inputmode="numeric"',
          )
        : '') +
      '<p class="bad"></p>' +
      bouton(
        'validate',
        'LockKeyhole',
        n ? tr('Enregistrer et verrouiller') : tr('D\xE9verrouiller'),
        'primary widebtn',
      ),
    '',
    'pin',
  )
  for (let r of tous('.pin'))
    r.oninput = () => {
      ;((r.value = r.value.replace(/\D/g, '')), r.id === 'pin' && r.value.length === 4 && un('#again')?.focus())
    }
  montrerAttente()
}

export async function validerCode() {
  let t = un('#pin'),
    e = un('.bad'),
    n = etat.cibleCode,
    r = n.id,
    s = modeCode,
    o = un('[data-a=validate]')
  if (!o.disabled) {
    if (montrerAttente()) return
    if (!/^\d{4}$/.test(t.value)) return (e.textContent = tr('Saisis exactement quatre chiffres.'))
    if (un('#again') && t.value !== un('#again').value) return (e.textContent = tr('Les codes diff\xE8rent.'))
    ;((o.disabled = !0), (e.textContent = tr('V\xE9rification\u2026')))
    try {
      let l = await deriverCle(t.value, n.salt)
      if (!t.isConnected) return l.key.fill(0)
      if (s === 'unlock') {
        let a = dechiffrerNote(n, l)
        // Code juste : le compte des codes faux repart à zéro.
        ;(etat.prefs.pinEchecs || etat.prefs.pinJusqua) && (codeJuste(etat.prefs), enregistrer())
        ouvrirNote(a, l)
      } else
        ((etat.espace.notes[etat.espace.notes.findIndex((a) => a.id === r)] = chiffrerNote(marquerAvantVerrou(n), l)),
          l.key.fill(0),
          enregistrer(!0),
          allerA(n.chat ? 'chats' : 'notes'),
          toast(tr('Contenu chiffr\xE9 et verrouill\xE9')))
    } catch {
      ;((t.value = ''), (o.disabled = !1))
      if (s !== 'unlock') return ((e.textContent = tr('Chiffrement impossible.')), t.focus())
      // Un code faux de plus, écrit aussitôt. Au troisième, la fenêtre se bloque pour trente minutes.
      ;(codeFaux(etat.prefs), enregistrer(!0))
      if (montrerAttente()) return
      let reste = essaisRestants(etat.prefs)
      e.textContent =
        tr('Code incorrect ou fichier illisible.') +
        ' ' +
        (reste > 1
          ? tr('Encore {n} essais avant 30 min d’attente.', { n: reste })
          : tr('Encore 1 essai avant 30 min d’attente.'))
      t.focus()
    }
  }
}

export function verrouillerNoteOuverte() {
  if (etat.cleNote) {
    let t = etat.note.chat
    ;(allerA(t ? 'chats' : 'notes'), toast(tr('Verrouillage effectu\xE9')))
  }
}
