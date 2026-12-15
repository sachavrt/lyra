// npm run parite -- <dossier d'interface> [--html]
// Compare la 2.0 à la référence : HTML de la 1.0 (ajouts admis : tests/parite/admis.mjs) et images.
// --html : HTML seulement, sans les images.
import { comparer, reference20, sansAjouts } from './capturer.mjs'
const args = process.argv.slice(2), htmlSeul = args.includes('--html')
const dossier = args.find(a => !a.startsWith('--'))
if (!dossier) { console.error('usage : npm run parite -- <dossier> [--html]'); process.exit(2) }
const ecarts = await comparer(dossier, 'tests/jeux/espace-exemples.json', reference20, 0.005, { adapter: sansAjouts, htmlSeul })
if (ecarts.length) { console.error(ecarts.join('\n')); process.exit(1) }
console.log('parité : identique à la 1.0, aux ajouts admis près' + (htmlSeul ? ' (HTML seul)' : ''))
