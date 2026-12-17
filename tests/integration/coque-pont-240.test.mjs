// Les actes du pont ajoutés par la coque 2.4.0 (dossier de secours, recherche en ligne), dans la vraie app, sur un
// dossier de données jetable. Le scénario est celui de outils/essai-pont-240.sh, qui se lance aussi seul.
import { test, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import path from 'node:path'

const RACINE = path.resolve(__dirname, '../..')

test('la coque 2.4.0 répond aux actes du dossier de secours et de la recherche en ligne', () => {
  let sortie
  try {
    sortie = execFileSync('bash', ['outils/essai-pont-240.sh'], { cwd: RACINE, encoding: 'utf8', stdio: 'pipe' })
  } catch (e) {
    sortie = String(e.stdout) + String(e.stderr)
  }
  expect(sortie).toMatch(/^OK pont 2\.4\.0/m)
}, 300000)
