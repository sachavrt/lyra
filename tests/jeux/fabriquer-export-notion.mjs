// Fabrique tests/jeux/notion : un faux export Notion « Markdown et CSV », entièrement inventé.
//   node tests/jeux/fabriquer-export-notion.mjs
// Il contient tout ce que l'import doit savoir traiter : pages simples, sous-pages sur deux niveaux,
// deux bases (CSV + dossier de lignes) dont une rangée dans une page, une ligne qui a sa propre sous-page,
// titres en double (quatre « Untitled »,
// deux « Soupes »), liens internes dont un ambigu et un cassé, une image, un fichier non pris en charge,
// un emoji dans un nom de dossier, un dossier de sous-pages à identifiant court.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'

export const DOSSIER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'notion')

// Identifiant Notion d'une page du jeu : 32 caractères hexadécimaux, toujours les mêmes pour un même nom.
export const idNotion = (nom) => createHash('sha256').update('lyra-jeu-notion:' + nom).digest('hex').slice(0, 32)

const lien = (texte, ...segments) => `[${texte}](${segments.map(encodeURIComponent).join('/')})`
// Nom de fichier d'une page : « Titre <id>.md ». L'étiquette distingue deux pages de même titre.
const md = (etiquette, titre = etiquette.split('/').pop()) => `${titre} ${idNotion(etiquette)}.md`

function image() {
  const png = new PNG({ width: 48, height: 32 })
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 48; x++) png.data.set([171 - x, 138 + y, 255 - 2 * x, 255], (y * 48 + x) * 4)
  return PNG.sync.write(png)
}

const FICHIERS = {
  [md('Carnet de bord')]: `# Carnet de bord

Point de départ du carnet. Voir ${lien('Recettes', md('Recettes'))} pour la cuisine, ${lien('Soupes', 'Recettes', md('Recettes/Soupes'))} pour l'hiver et ${lien('🌱 Jardin', md('🌱 Jardin'))} pour le potager.

La liste des livres est dans ${lien('Lectures', `Lectures ${idNotion('Lectures')}.csv`)}. Une ${lien('Ancienne page', `Ancienne page ${idNotion('absente')}.md`)} a disparu, et le ${lien('site du club', 'https://example.org/club')} reste utile.

## À faire

- [ ] Ranger la remise
- [x] Commander les graines

| Saison | Tâche |
| --- | --- |
| Printemps | Semer |
| Automne | Pailler |

\`\`\`
[pas un lien](Recettes%20${idNotion('Recettes')}.md)
\`\`\`
`,
  [md('Recettes')]: `# Recettes

Les recettes de la maison, rangées par envie.

${lien('Desserts', 'Recettes', md('Recettes/Desserts'))}
`,
  [`Recettes/${md('Recettes/Desserts')}`]: `# Desserts

Tout ce qui finit un repas. La préférée : ${lien('Tarte aux pommes', 'Desserts', md('Recettes/Desserts/Tarte aux pommes'))}.
`,
  [`Recettes/Desserts/${md('Recettes/Desserts/Tarte aux pommes')}`]: `# Tarte aux pommes

![La tarte à la sortie du four](tarte.png)

Pâte brisée, six pommes, une noix de beurre. Quarante minutes à 180 °C.

![Photo perdue](photos/absente.jpg)
`,
  'Recettes/Desserts/tarte.png': image(),
  [`Recettes/${md('Recettes/Soupes')}`]: `# Soupes

Potimarron et châtaignes, poireaux et pommes de terre.
`,
  [`Recettes/${md('Recettes/Untitled')}`]: `# Untitled

Une recette sans nom, à compléter.
`,
  [md('Soupes')]: `# Soupes

Une autre page du même nom : les soupes froides de l'été.
`,
  [md('Untitled A', 'Untitled')]: `# Untitled

Première page sans titre.
`,
  [`Untitled ${idNotion('Untitled A').slice(0, 4)}/${md('Untitled A/Brouillon')}`]: `# Brouillon

Un brouillon rangé sous une page sans titre.
`,
  [md('Untitled B', 'Untitled')]: `# Untitled

Deuxième page sans titre, au contenu différent.
`,
  [md('🌱 Jardin')]: `# 🌱 Jardin

Le potager, rang par rang.
`,
  [`🌱 Jardin/${md('🌱 Jardin/Semis de printemps')}`]: `# Semis de printemps

Radis, laitues et pois, à semer dès mars. Retour au ${lien('🌱 Jardin', '..', md('🌱 Jardin'))}.
`,
  [`🌱 Jardin/Semences ${idNotion('Semences')}_all.csv`]: `\uFEFFSemis,Nom,Exposition
Mars,Tomate cerise,Plein soleil
Avril,Basilic,Mi-ombre
`,
  [`🌱 Jardin/Semences/${md('Semences/Tomate cerise')}`]: `# Tomate cerise

Semis: Mars
Exposition: Plein soleil

À repiquer quand les gelées sont passées.
`,
  [`🌱 Jardin/Semences/${md('Semences/Basilic')}`]: `# Basilic

Semis: Avril
Exposition: Mi-ombre
`,
  [`Lectures ${idNotion('Lectures')}_all.csv`]: `\uFEFFTitre,Auteur,Statut,Note,Commentaire
Le Phare des brumes,Maud Kervella,Lu,5,"Très beau, à relire"
Atlas des marées,Ilan Roche,En cours,,
Untitled,,À lire,,
Les Heures bleues,Sofia Lindt,À lire,,"Conseillé par ""le club""
un soir de pluie"
`,
  [`Lectures ${idNotion('Lectures')}.csv`]: `\uFEFFTitre,Auteur,Statut,Note,Commentaire
Le Phare des brumes,Maud Kervella,Lu,5,"Très beau, à relire"
Atlas des marées,Ilan Roche,En cours,,
`,
  [`Lectures/${md('Lectures/Le Phare des brumes')}`]: `# Le Phare des brumes

Auteur: Maud Kervella
Statut: Lu
Note: 5
Commentaire: Très beau, à relire

Un gardien de phare recueille les lettres que la mer rapporte.
`,
  [`Lectures/Le Phare des brumes/${md('Lectures/Le Phare des brumes/Citations')}`]: `# Citations

> La mer rend toujours ce qu'on lui confie.

Relevées au fil de la lecture.
`,
  [`Lectures/${md('Lectures/Atlas des marées')}`]: `# Atlas des marées

Auteur: Ilan Roche
Statut: En cours

Carnet de voyage d'un cartographe.
`,
  [`Lectures/${md('Lectures/Untitled C', 'Untitled')}`]: `# Untitled

Statut: À lire
`,
  'plan-du-potager.pdf': '%PDF-1.4 faux document du jeu d’essai\n',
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
