// Vérifie qu'un espace « après » contient tout ce que contenait l'espace « avant » :
// chaque note avec tous ses champs identiques, les mêmes collections, les mêmes réglages.
// « après » peut avoir des champs en plus. La sortie ne nomme que des identifiants et des noms de champ,
// jamais un contenu de note.
//
//   node outils/comparer-espaces.mjs <avant.json> <après.json>     → code 0 si aucun écart
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const pareil = (a, b) => JSON.stringify(a) === JSON.stringify(b)

export function comparerEspaces(avant, apres) {
  const ecarts = []
  const parId = new Map(apres.notes.map(n => [n.id, n]))
  for (const note of avant.notes) {
    const autre = parId.get(note.id)
    if (!autre) { ecarts.push(`note ${note.id} : absente`); continue }
    for (const champ of Object.keys(note)) if (!pareil(note[champ], autre[champ])) ecarts.push(`note ${note.id} : champ ${champ} différent`)
  }
  if (!pareil(avant.folders, apres.folders)) ecarts.push('collections différentes')
  for (const cle of Object.keys(avant.prefs)) if (!pareil(avant.prefs[cle], apres.prefs[cle])) ecarts.push(`réglage ${cle} différent`)
  return ecarts
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [avant, apres] = process.argv.slice(2).map(f => JSON.parse(fs.readFileSync(f, 'utf8')))
  const ecarts = comparerEspaces(avant, apres)
  console.log(`${avant.notes.length} notes avant, ${apres.notes.length} après, format ${avant.version} → ${apres.version}, ${ecarts.length} écart(s)`)
  if (ecarts.length) { console.log(ecarts.slice(0, 40).join('\n')); process.exit(1) }
}
