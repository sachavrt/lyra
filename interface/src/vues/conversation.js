// Fil de messages d'une conversation privée.
import { un, dateHeure, echapper, icone, bouton, boutonIcone } from '../outils.js'
import { etat } from '../etat.js'
import { ecrireMaintenant, noteModifiee } from '../donnees/enregistrement.js'
import { tr } from '../i18n.js'

export function envoyerMessage() {
  let t = un('textarea'),
    e = t.value.trim()
  e &&
    (etat.note.title || (un('#title').value = etat.note.title = tr('Conversation du {date}', { date: dateHeure(Date.now()) })),
    etat.note.msgs.push({ text: e, time: Date.now() }),
    noteModifiee(),
    ecrireMaintenant(),
    (t.value = ''),
    dessinerMessages(),
    t.focus())
}

export function dessinerMessages() {
  let t = un('.messages')
  ;((t.innerHTML =
    etat.note.msgs
      .map(
        (e, n) =>
          '<div class="bubble"><div>' +
          echapper(e.text) +
          '</div><small>' +
          dateHeure(e.time) +
          boutonIcone('delmsg:' + n, 'Trash2', tr('Supprimer le message')) +
          '</small></div>',
      )
      .join('') ||
    '<section class="empty">' +
      icone('MessagesSquare', 32) +
      '<h2>' +
      tr('Un fil pour tes pensées') +
      '</h2><p>' +
      tr('Les messages restent sur cet appareil.') +
      '</p>' +
      (etat.cleNote ? '' : bouton('secure', 'LockKeyhole', tr('Protéger ce fil'), 'soft')) +
      '</section>'),
    (t.scrollTop = t.scrollHeight))
}
