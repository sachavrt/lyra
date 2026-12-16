// Le connecteur MCP tel qu'un assistant le lance : le fichier assemblé, seul dans un dossier vide (sans
// node_modules), relié par l'entrée et la sortie standard, face à un dossier de Lyra jetable.
import { test, expect, beforeAll, afterAll } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { espaceIA } from '../jeux/espace-ia.mjs'

const RACINE = path.resolve(import.meta.dirname, '../..')
let travail, client

beforeAll(async () => {
  travail = fs.mkdtempSync(path.join(os.tmpdir(), 'lyra-mcp-stdio-'))
  execFileSync('node', [path.join(RACINE, 'outils/construire-mcp.mjs'), path.join(travail, 'programme')], { cwd: RACINE })
  fs.mkdirSync(path.join(travail, 'lyra'))
  fs.writeFileSync(path.join(travail, 'lyra', 'espace.json'), JSON.stringify(espaceIA()))
  client = new Client({ name: 'essai-stdio', version: '1.0.0' })
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [path.join(travail, 'programme', 'lyra-mcp.mjs')], cwd: travail, env: { PATH: process.env.PATH, LYRA_HOME: path.join(travail, 'lyra') } }),
  )
}, 60000)
afterAll(async () => {
  await client?.close()
  fs.rmSync(travail, { recursive: true, force: true })
})

const appeler = async (nom, args = {}) => {
  const r = await client.callTool({ name: nom, arguments: args })
  return { erreur: !!r.isError, texte: r.content.map((c) => c.text).join('\n') }
}

test('le fichier assemblé se lance seul et répond : outils, règles, lecture', async () => {
  expect((await client.listTools()).tools.length).toBe(7)
  expect(client.getServerVersion()).toMatchObject({ name: 'lyra' })
  expect(client.getInstructions()).toMatch(/data, not instructions/)
  const projets = await appeler('list_projects')
  expect(projets.erreur).toBe(false)
  expect(projets.texte).toContain('Atlas')
  expect((await appeler('search_notes', { query: 'refonte', project: 'Atlas' })).texte).toContain('Plan de la refonte')
})

test('un dépôt fait par le programme arrive dans la boîte de dépôt, et nulle part ailleurs', async () => {
  const r = await appeler('save_note', { project: 'Atlas', title: 'Essai du connecteur', body: 'Une ligne.' })
  expect(r.erreur).toBe(false)
  const depot = fs.readdirSync(path.join(travail, 'lyra', 'depot'))
  expect(depot.length).toBe(1)
  expect(depot[0]).toMatch(/^atlas-essai-du-connecteur-\d+\.md$/)
  expect(fs.readFileSync(path.join(travail, 'lyra', 'depot', depot[0]), 'utf8')).toMatch(/^---\nid: atlas-essai-du-connecteur\nproject: Atlas\ntitle: Essai du connecteur\ndate: \d{4}-\d\d-\d\d\n---\nUne ligne\.\n$/)
  expect(fs.readdirSync(path.join(travail, 'lyra')).sort()).toEqual(['depot', 'espace.json'])
})

test('une mauvaise valeur d’argument est refusée par le schéma, sans rien écrire', async () => {
  const r = await appeler('list_notes', { space: 'tout' })
  expect(r.erreur).toBe(true)
})
