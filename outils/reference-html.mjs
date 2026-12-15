// node outils/reference-html.mjs <scénario>[,<scénario>…]
// Réenregistre seulement le HTML de référence (tests/parite/reference-2.0/<scénario>.html) de scénarios propres
// à la 2.0, sans toucher à leurs images. Sert quand une étape ajoute volontairement un élément à un écran de la 2.0 ;
// relire ensuite le diff git du fichier pour vérifier que seul cet ajout a changé.
import fs from 'node:fs'
import { capturer, cheminReference } from '../tests/parite/capturer.mjs'

const seulement = (process.argv[2] || '').split(',').filter(Boolean)
if (!seulement.length) {
  console.error('usage : reference-html.mjs <scénario>[,<scénario>…]')
  process.exit(2)
}
const captures = await capturer('interface/dist', 'tests/jeux/espace-exemples.json', { seulement })
for (const [id, { html, erreurs }] of Object.entries(captures)) {
  const fichier = cheminReference(id, 'html', 'tests/parite/reference-2.0')
  if (erreurs.length || !fs.existsSync(fichier)) {
    console.error(id, erreurs.length ? 'erreurs de page : ' + erreurs.join(' | ') : 'pas de référence 2.0 existante')
    process.exit(1)
  }
  fs.writeFileSync(fichier, html)
  console.log('HTML réenregistré :', id)
}
