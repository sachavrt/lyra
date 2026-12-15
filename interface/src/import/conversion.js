// Conversion Markdown → HTML pour l'import : la même que l'import de fichiers de la 1.0
// (éditeur TipTap + Marked, puis nettoyerHtml / DOMPurify).
import { Editor } from '@tiptap/core'
import { EXTENSIONS } from '../editeur.js'
import { nettoyerHtml } from '../donnees/format.js'

// Rend une fonction convertir(markdown) → html. Un seul éditeur sert à toutes les pages ; `fermer()` le libère.
export function creerConvertisseur() {
  const editeur = new Editor({ extensions: EXTENSIONS, content: '' })
  const dejaFaits = new Map()
  const convertir = (markdown) => {
    if (!dejaFaits.has(markdown)) {
      editeur.commands.setContent(markdown, { contentType: 'markdown' })
      dejaFaits.set(markdown, nettoyerHtml(editeur.getHTML()))
    }
    return dejaFaits.get(markdown)
  }
  // Vide la mémoire des conversions (les pages d'un export peuvent peser lourd).
  convertir.oublier = () => dejaFaits.clear()
  convertir.fermer = () => editeur.destroy()
  return convertir
}
