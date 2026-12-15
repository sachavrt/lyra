// La langue de la coque dans la vraie app, sur un dossier de données jetable : l'acte « lang » change les textes
// rendus à l'interface, les nouveautés et la barre des menus, et la langue est retenue d'un lancement à l'autre.
// Le scénario est celui de outils/essai-langue.sh, qui se lance aussi seul.
import { test, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import path from 'node:path'

const RACINE = path.resolve(__dirname, '../..')

test('l’acte « lang » change la langue retenue et les textes que la coque rend à l’interface', () => {
  let sortie
  try {
    sortie = execFileSync('bash', ['outils/essai-langue.sh'], { cwd: RACINE, encoding: 'utf8', stdio: 'pipe' })
  } catch (e) {
    sortie = String(e.stdout) + String(e.stderr)
  }
  expect(sortie).toMatch(/^OK langue/m)
}, 300000)
