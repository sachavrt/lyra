// Import de fichiers Markdown ou texte.
import { Editor } from '@tiptap/core'
import { nouvelId } from './exemples.js'
import { echapper, toast } from '../outils.js'
import { tr } from '../i18n.js'
import { accord } from '../import/accord.js'
import { etat } from '../etat.js'
import { enregistrer } from './enregistrement.js'
import { entreeRefusee, direRefus } from './horsia.js'
import { allerA } from '../vues/navigation.js'
import { EXTENSIONS } from '../editeur.js'
import { nettoyerHtml } from './format.js'

export async function importerFichiers(t) {
  // Les fichiers iraient dans la collection ouverte : si elle est Hors IA et que la clé manque, rien n'est importé.
  if (entreeRefusee(etat.collectionOuverte)) return direRefus(t.length)
  let e = [],
    n = new Editor({ extensions: EXTENSIONS, content: '' })
  for (let r of t) {
    let s = await r.text(),
      o = /\.md$/i.test(r.name),
      i = s.match(/^# (.+)\r?\n/)
    ;(n.commands.setContent(o ? s.replace(/^# .+\r?\n/, '') : echapper(s).replace(/\n/g, '<br>'), {
      contentType: o ? 'markdown' : 'html',
    }),
      e.push({
        id: nouvelId(),
        title: (o && i ? i[1] : r.name.replace(/\.[^.]+$/, '')).trim(),
        tags: [],
        body: nettoyerHtml(n.getHTML()),
        folder: etat.collectionOuverte,
        edited: Date.now(),
      }))
  }
  ;(n.destroy(),
    etat.espace.notes.unshift(...e),
    enregistrer(!0),
    allerA('notes', etat.collectionOuverte),
    toast(accord(e.length, tr('{n} note importée', { n: e.length }), tr('{n} notes importées', { n: e.length }))))
}
