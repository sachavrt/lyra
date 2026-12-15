// Aides de test pour la langue. Les jeux d'essai n'ont pas de langue : ils s'ouvrent en français, comme un espace
// d'avant la traduction. Pour un essai en anglais, passe le jeu par enAnglais().
import fs from 'node:fs'
import path from 'node:path'
import { RACINE } from './capturer.mjs'

export const avecLangue = (texteEspace, lang) => {
  const espace = JSON.parse(texteEspace)
  espace.prefs.lang = lang
  return JSON.stringify(espace)
}
export const enAnglais = (texteEspace) => avecLangue(texteEspace, 'en')
export const jeu = (nom = 'espace-exemples.json') => fs.readFileSync(path.join(RACINE, 'tests/jeux', nom), 'utf8')
export const jeuAnglais = (nom) => enAnglais(jeu(nom))
