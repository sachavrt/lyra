// Page Tâches.
import { tous, echapper, icone, bouton, pluriel, zonePrincipale, un } from '../outils.js'
import { notesDeNotes, titreDe, noteParId } from '../donnees/acces.js'
import { enTete } from './volet.js'
import { enregistrer } from '../donnees/enregistrement.js'
import { tr } from '../i18n.js'

export function dessinerTaches() {
  let t = []
  for (let e of notesDeNotes()) {
    let n = document.createElement('template')
    ;((n.innerHTML = e.body),
      tous('li[data-type=taskItem]', n.content).forEach((r, s) =>
        t.push({
          n: e,
          i: s,
          checked: r.dataset.checked === 'true',
          s: r.querySelector('p')?.textContent || tr('Tâche'),
        }),
      ))
  }
  zonePrincipale.innerHTML =
    enTete(
      tr('Tâches'),
      bouton('template:3', 'Plus', tr('Nouvelle liste'), 'primary'),
      tr('{taches} à faire', { taches: pluriel(t.filter((e) => !e.checked).length, 't\xE2che') }),
    ) +
    '<div class="tasklist">' +
    [!1, !0]
      .map(
        (e) =>
          '<h3>' +
          (e ? tr('Terminées') : tr('À faire')) +
          '</h3>' +
          (t
            .filter((n) => n.checked === e)
            .map(
              (n) =>
                '<div class="taskrow"><input type="checkbox" aria-label="' +
                tr('Terminer la tâche') +
                '" data-task="' +
                n.n.id +
                ':' +
                n.i +
                '" ' +
                (e ? 'checked' : '') +
                '>' +
                bouton(
                  'open:' + n.n.id,
                  '',
                  '<span class="cut">' +
                    echapper(n.s) +
                    '</span><small class="cut push">' +
                    echapper(titreDe(n.n)) +
                    '</small>' +
                    icone('ChevronRight'),
                  'grow',
                ) +
                '</div>',
            )
            .join('') || '<p>' + tr('Aucune tâche') + '</p>'),
      )
      .join('') +
    '</div>'
}

export function basculerTache(t) {
  let [e, n] = t.dataset.task.split(':'),
    r = noteParId(e),
    s = document.createElement('template')
  s.innerHTML = r.body
  let o = tous('li[data-type=taskItem]', s.content)[n]
  ;((o.dataset.checked = String(t.checked)),
    un('input', o)?.toggleAttribute('checked', t.checked),
    (r.body = s.innerHTML),
    (r.edited = Date.now()),
    delete r.demo,
    enregistrer(),
    dessinerTaches())
}
