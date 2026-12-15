// Saisie du code d'une note verrouillée.
import { un, tous, bouton, champ, toast } from '../outils.js'
import { ouvrirFenetre } from './fenetre.js'
import { etat } from '../etat.js'
import { tr } from '../i18n.js'
import { deriverCle, chiffrerNote, dechiffrerNote } from '../chiffrement.js'
import { enregistrer } from '../donnees/enregistrement.js'
import { marquerAvantVerrou } from '../donnees/horsia.js'
import { allerA } from './navigation.js'
import { ouvrirNote } from './note.js'

let modeCode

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
}

export async function validerCode() {
  let t = un('#pin'),
    e = un('.bad'),
    n = etat.cibleCode,
    r = n.id,
    s = modeCode,
    o = un('[data-a=validate]'),
    i = etat.essaisCode[r] || { count: 0, until: 0 }
  if (!o.disabled) {
    if (i.until > Date.now())
      return (e.textContent = tr('R\xE9essaie dans {n} s.', { n: Math.ceil((i.until - Date.now()) / 1e3) }))
    if (!/^\d{4}$/.test(t.value)) return (e.textContent = tr('Saisis exactement quatre chiffres.'))
    if (un('#again') && t.value !== un('#again').value) return (e.textContent = tr('Les codes diff\xE8rent.'))
    ;((o.disabled = !0), (e.textContent = tr('V\xE9rification\u2026')))
    try {
      let l = await deriverCle(t.value, n.salt)
      if (!t.isConnected) return l.key.fill(0)
      if (s === 'unlock') {
        let a = dechiffrerNote(n, l)
        ;(delete etat.essaisCode[r], ouvrirNote(a, l))
      } else
        ((etat.espace.notes[etat.espace.notes.findIndex((a) => a.id === r)] = chiffrerNote(marquerAvantVerrou(n), l)),
          l.key.fill(0),
          enregistrer(!0),
          allerA(n.chat ? 'chats' : 'notes'),
          toast(tr('Contenu chiffr\xE9 et verrouill\xE9')))
    } catch {
      ;(i.count++,
        (i.until = Date.now() + (i.count >= 4 ? Math.min(6e4, 2e3 * 2 ** (i.count - 4)) : 0)),
        (etat.essaisCode[r] = i),
        (e.textContent = s === 'unlock' ? tr('Code incorrect ou fichier illisible.') : tr('Chiffrement impossible.')),
        (t.value = ''),
        t.focus(),
        (o.disabled = !1))
    }
  }
}

export function verrouillerNoteOuverte() {
  if (etat.cleNote) {
    let t = etat.note.chat
    ;(allerA(t ? 'chats' : 'notes'), toast(tr('Verrouillage effectu\xE9')))
  }
}
