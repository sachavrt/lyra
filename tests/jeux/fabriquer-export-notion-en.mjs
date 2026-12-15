// Fabrique tests/jeux/notion-en : le même faux export Notion que tests/jeux/notion, tel que le rendrait
// un compte en anglais. Entièrement inventé.
//   node tests/jeux/fabriquer-export-notion-en.mjs
// Même arborescence que le jeu français, page pour page (sous-pages sur deux niveaux, deux bases dont une rangée
// dans une page, titres en double, liens internes dont un ambigu et un cassé, une image, un fichier non pris en
// charge), avec ce qui change d'une langue à l'autre : noms de colonnes en anglais, dates à l'américaine
// (« March 5, 2026 », heure « 9:30 AM », période « → »), cases à cocher « Yes » / « No ».
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'

export const DOSSIER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'notion-en')

// Identifiant Notion d'une page du jeu : 32 caractères hexadécimaux, toujours les mêmes pour un même nom.
export const idNotion = (nom) => createHash('sha256').update('lyra-jeu-notion-en:' + nom).digest('hex').slice(0, 32)

const lien = (texte, ...segments) => `[${texte}](${segments.map(encodeURIComponent).join('/')})`
// Nom de fichier d'une page : « Titre <id>.md ». L'étiquette distingue deux pages de même titre.
const md = (etiquette, titre = etiquette.split('/').pop()) => `${titre} ${idNotion(etiquette)}.md`

function image() {
  const png = new PNG({ width: 48, height: 32 })
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 48; x++) png.data.set([255 - 2 * x, 171 - x, 138 + y, 255], (y * 48 + x) * 4)
  return PNG.sync.write(png)
}

const FICHIERS = {
  [md('Logbook')]: `# Logbook

Where the logbook starts. See ${lien('Recipes', md('Recipes'))} for cooking, ${lien('Soups', 'Recipes', md('Recipes/Soups'))} for winter and ${lien('🌱 Garden', md('🌱 Garden'))} for the vegetable patch.

The list of books is in ${lien('Reading list', `Reading list ${idNotion('Reading list')}.csv`)}. An ${lien('Old page', `Old page ${idNotion('missing')}.md`)} is gone, and the ${lien('club website', 'https://example.org/club')} is still useful.

## To do

- [ ] Tidy the shed
- [x] Order the seeds

| Season | Task |
| --- | --- |
| Spring | Sow |
| Autumn | Mulch |

\`\`\`
[not a link](Recipes%20${idNotion('Recipes')}.md)
\`\`\`
`,
  [md('Recipes')]: `# Recipes

The house recipes, sorted by craving.

${lien('Desserts', 'Recipes', md('Recipes/Desserts'))}
`,
  [`Recipes/${md('Recipes/Desserts')}`]: `# Desserts

Everything that ends a meal. The favorite: ${lien('Apple pie', 'Desserts', md('Recipes/Desserts/Apple pie'))}.
`,
  [`Recipes/Desserts/${md('Recipes/Desserts/Apple pie')}`]: `# Apple pie

![The pie fresh out of the oven](pie.png)

Shortcrust pastry, six apples, a knob of butter. Forty minutes at 350 °F.

![Lost photo](photos/missing.jpg)
`,
  'Recipes/Desserts/pie.png': image(),
  [`Recipes/${md('Recipes/Soups')}`]: `# Soups

Squash and chestnut, leek and potato.
`,
  [`Recipes/${md('Recipes/Untitled')}`]: `# Untitled

A recipe with no name yet, to be completed.
`,
  [md('Soups')]: `# Soups

Another page with the same name: cold soups for the summer.
`,
  [md('Untitled A', 'Untitled')]: `# Untitled

First untitled page.
`,
  [`Untitled ${idNotion('Untitled A').slice(0, 4)}/${md('Untitled A/Draft')}`]: `# Draft

A draft filed under an untitled page.
`,
  [md('Untitled B', 'Untitled')]: `# Untitled

Second untitled page, with different content.
`,
  [md('🌱 Garden')]: `# 🌱 Garden

The vegetable patch, row by row.
`,
  [`🌱 Garden/${md('🌱 Garden/Spring sowing')}`]: `# Spring sowing

Radishes, lettuce and peas, to sow from March. Back to the ${lien('🌱 Garden', '..', md('🌱 Garden'))}.
`,
  [`🌱 Garden/Seeds ${idNotion('Seeds')}_all.csv`]: `﻿Sown,Name,Exposure,Planted on,Perennial
March,Cherry tomato,Full sun,"March 14, 2026",No
April,Basil,Partial shade,"April 2, 2026",Yes
`,
  [`🌱 Garden/Seeds/${md('Seeds/Cherry tomato')}`]: `# Cherry tomato

Sown: March
Exposure: Full sun
Planted on: March 14, 2026
Perennial: No

Plant out once the frosts are over.
`,
  [`🌱 Garden/Seeds/${md('Seeds/Basil')}`]: `# Basil

Sown: April
Exposure: Partial shade
Planted on: April 2, 2026
Perennial: Yes
`,
  [`Reading list ${idNotion('Reading list')}_all.csv`]: `﻿Name,Author,Status,Rating,Finished,Created,Owned,Comment
The Fog Lighthouse,Maud Kervella,Read,5,"March 5, 2026","January 12, 2026 9:30 AM",Yes,"Beautiful, worth rereading"
Atlas of Tides,Ilan Roche,In progress,,,"February 3, 2026 6:05 PM",Yes,
Untitled,,To read,,,"February 20, 2026 8:00 AM",No,
The Blue Hours,Sofia Lindt,To read,,"March 1, 2026 → March 8, 2026","March 1, 2026 11:45 AM",No,"Recommended by ""the club""
one rainy evening"
`,
  [`Reading list ${idNotion('Reading list')}.csv`]: `﻿Name,Author,Status,Rating,Finished,Created,Owned,Comment
The Fog Lighthouse,Maud Kervella,Read,5,"March 5, 2026","January 12, 2026 9:30 AM",Yes,"Beautiful, worth rereading"
Atlas of Tides,Ilan Roche,In progress,,,"February 3, 2026 6:05 PM",Yes,
`,
  [`Reading list/${md('Reading list/The Fog Lighthouse')}`]: `# The Fog Lighthouse

Author: Maud Kervella
Status: Read
Rating: 5
Finished: March 5, 2026
Created: January 12, 2026 9:30 AM
Owned: Yes
Comment: Beautiful, worth rereading

A lighthouse keeper collects the letters the sea brings back.
`,
  [`Reading list/The Fog Lighthouse/${md('Reading list/The Fog Lighthouse/Quotes')}`]: `# Quotes

> The sea always returns what it is given.

Picked up along the way.
`,
  [`Reading list/${md('Reading list/Atlas of Tides')}`]: `# Atlas of Tides

Author: Ilan Roche
Status: In progress
Created: February 3, 2026 6:05 PM
Owned: Yes

A mapmaker's travel notebook.
`,
  [`Reading list/${md('Reading list/Untitled C', 'Untitled')}`]: `# Untitled

Status: To read
Created: February 20, 2026 8:00 AM
Owned: No
`,
  'garden-plan.pdf': '%PDF-1.4 fake document of the test set\n',
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.rmSync(DOSSIER, { recursive: true, force: true })
  for (const [chemin, contenu] of Object.entries(FICHIERS)) {
    const cible = path.join(DOSSIER, chemin)
    fs.mkdirSync(path.dirname(cible), { recursive: true })
    fs.writeFileSync(cible, contenu)
  }
  console.log(Object.keys(FICHIERS).length, 'fichiers écrits dans', path.relative(process.cwd(), DOSSIER))
}
