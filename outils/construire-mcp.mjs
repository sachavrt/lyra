// Assemble le connecteur MCP en un seul fichier autonome, mcp/dist/lyra-mcp.mjs : il se lance avec `node`,
// sans node_modules à côté. C'est ce fichier que l'on déclare à l'assistant.
//   node outils/construire-mcp.mjs [dossier de sortie]
import { build } from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sortie = path.resolve(process.argv[2] || path.join(RACINE, 'mcp/dist'))
fs.mkdirSync(sortie, { recursive: true })
const fichier = path.join(sortie, 'lyra-mcp.mjs')
await build({
  entryPoints: [path.join(RACINE, 'mcp/lyra-mcp.mjs')],
  outfile: fichier,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node18',
  legalComments: 'none',
  // Quelques dépendances appellent encore require() : en module ES, il faut le leur fournir.
  banner: { js: "import { createRequire as __creerRequire } from 'node:module'; const require = __creerRequire(import.meta.url);" },
})
fs.chmodSync(fichier, 0o755)
console.log(`${path.relative(RACINE, fichier)} construit — ${Math.round(fs.statSync(fichier).size / 1024)} Ko`)
