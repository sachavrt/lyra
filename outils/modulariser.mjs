// Transforme le code de Lyra extrait du bundle 1.0 en modules nommés, d'après docs/recuperation/glossaire.json.
// Le renommage suit les portées (eslint-scope) : seules les références aux déclarations de premier niveau changent.
// Une variable de premier niveau modifiée depuis un autre module que le sien devient une propriété de `etat`
// (un import ES ne peut pas être réaffecté). La logique des fonctions n'est pas touchée.
// Outil à usage unique (tâche 4 du socle) : son résultat, interface/src/, est ensuite la source de vérité.
import * as acorn from 'acorn'
import { analyze } from 'eslint-scope'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import prettier from 'prettier'
import { extraire } from './extraire.mjs'

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const lire = f => JSON.parse(fs.readFileSync(path.join(RACINE, f), 'utf8'))
const { modules: DESCRIPTIONS, noms: NOMS } = lire('docs/recuperation/glossaire.json')
const SYMBOLES = lire('docs/recuperation/symboles.json')
const NOM_BIBLIO = { default: 'DOMPurify' }

const code = extraire().segments.filter(s => s.origine === 'lyra').map(s => s.texte).join('\n')
const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'script', ranges: true })
const portees = analyze(ast, { ecmaVersion: 2022, sourceType: 'script' })
const globale = portees.globalScope

// 1. Unités de premier niveau
const unites = []
for (const n of ast.body) {
  if (n.type === 'VariableDeclaration') for (const d of n.declarations) {
    if (d.id.type !== 'Identifier') throw new Error('déclaration par motif au premier niveau')
    unites.push({ genre: 'var', nom: d.id.name, noeud: d, debut: d.start, fin: d.end })
  }
  else if (n.type === 'FunctionDeclaration') unites.push({ genre: 'fn', nom: n.id.name, noeud: n, debut: n.start, fin: n.end })
  else unites.push({ genre: 'instr', noeud: n, debut: n.start, fin: n.end })
}
const sansNom = unites.filter(u => u.nom && !NOMS[u.nom]).map(u => u.nom)
if (sansNom.length) throw new Error('absents du glossaire : ' + sansNom.join(' '))
for (const u of unites) { u.module = u.nom ? NOMS[u.nom][1] : 'principal'; u.nouveau = u.nom && NOMS[u.nom][0] }
const parNom = new Map(unites.filter(u => u.nom).map(u => [u.nom, u]))
const uniteA = pos => unites.find(u => pos >= u.debut && pos < u.fin)

// 2. Garde-fou : aucun nom local ne doit masquer un nouveau nom
const nouveaux = new Set([...Object.values(NOMS).map(v => v[0]), 'etat', ...Object.values(SYMBOLES).map(s => NOM_BIBLIO[s.export] ?? s.export)])
const voir = p => { if (p !== globale) for (const v of p.variables) if (nouveaux.has(v.name)) throw new Error(`nom local en conflit : ${v.name}`); p.childScopes.forEach(voir) }
voir(globale)

// 3. Variables écrites depuis un autre module → etat
const variables = new Map(globale.variables.filter(v => parNom.has(v.name)).map(v => [v.name, v]))
for (const u of unites.filter(u => u.genre === 'var')) {
  const v = variables.get(u.nom)
  const ecritures = v.references.filter(r => r.isWrite() && !r.init)
  u.reaffectee = ecritures.length > 0
  u.dansEtat = u.module === 'etat' || ecritures.some(r => uniteA(r.identifier.start).module !== u.module)
  if (u.dansEtat) u.module = 'etat'
}

// 4. Remplacements de texte
const raccourcis = new Set()
const marcher = n => { if (!n || typeof n.type !== 'string') return
  if (n.type === 'Property' && n.shorthand) raccourcis.add(n.value.start)
  for (const k in n) { const v = n[k]; if (Array.isArray(v)) v.forEach(marcher); else if (v && typeof v.type === 'string') marcher(v) } }
marcher(ast)
const editions = [], dependances = new Map(unites.map(u => [u, new Set()])), bibliotheques = new Map(unites.map(u => [u, new Set()]))
const remplacer = (id, texte) => editions.push({ debut: id.start, fin: id.end, texte: raccourcis.has(id.start) ? `${id.name}: ${texte}` : texte })
for (const [nom, v] of variables) {
  const cible = parNom.get(nom), texte = cible.dansEtat ? `etat.${cible.nouveau}` : cible.nouveau
  for (const id of v.identifiers) if (!cible.dansEtat || cible.genre !== 'var') editions.push({ debut: id.start, fin: id.end, texte: cible.nouveau })
  for (const r of v.references) {
    const u = uniteA(r.identifier.start)
    if (u === cible && r.init) continue
    remplacer(r.identifier, texte)
    if (u !== cible) dependances.get(u).add(cible)
  }
}
for (const r of globale.through) {
  const s = SYMBOLES[r.identifier.name]
  if (!s) continue
  remplacer(r.identifier, NOM_BIBLIO[s.export] ?? s.export)
  bibliotheques.get(uniteA(r.identifier.start)).add(r.identifier.name)
}
editions.sort((a, b) => a.debut - b.debut)
const rendu = (debut, fin) => {
  let sortie = '', pos = debut
  for (const e of editions) { if (e.debut < debut || e.fin > fin) continue; sortie += code.slice(pos, e.debut) + e.texte; pos = e.fin }
  return sortie + code.slice(pos, fin)
}

// 5. Écriture des modules
const exportes = new Set()
for (const [u, deps] of dependances) for (const d of deps) if (d.module !== u.module && !d.dansEtat) exportes.add(d)
const chemin = (de, vers) => { const r = path.posix.relative(path.posix.dirname(de), vers); return (r.startsWith('.') ? r : './' + r) + '.js' }
const dossier = path.join(RACINE, 'interface/src')
const modules = [...new Set(unites.map(u => u.module))]
for (const m of modules) {
  const siennes = unites.filter(u => u.module === m)
  const imports = new Map(), libs = new Map()
  for (const u of siennes) {
    for (const d of dependances.get(u)) if (d.module !== m) (imports.get(d.module) ?? imports.set(d.module, new Set()).get(d.module)).add(d.dansEtat ? 'etat' : d.nouveau)
    for (const b of bibliotheques.get(u)) { const s = SYMBOLES[b]; (libs.get(s.paquet) ?? libs.set(s.paquet, new Set()).get(s.paquet)).add(s.export) }
  }
  let texte = `// ${DESCRIPTIONS[m] ?? ''}\n`
  for (const [paquet, exps] of libs) texte += exps.has('default') ? `import DOMPurify from '${paquet}'\n` : `import { ${[...exps].join(', ')} } from '${paquet}'\n`
  for (const [mod, nomsImportes] of imports) texte += `import { ${[...nomsImportes].join(', ')} } from '${chemin(m, mod)}'\n`
  texte += '\n'
  if (m === 'etat') {
    texte += 'export const etat = {\n' + siennes.map(u => `  ${u.nouveau}: ${u.noeud.init ? rendu(u.noeud.init.start, u.noeud.init.end) : 'undefined'},`).join('\n') + '\n}\n'
  } else for (const u of siennes) {
    const exp = exportes.has(u) ? 'export ' : ''
    if (u.genre === 'var') texte += `${exp}${u.reaffectee || !u.noeud.init ? 'let' : 'const'} ${u.nouveau}${u.noeud.init ? ' = ' + rendu(u.noeud.init.start, u.noeud.init.end) : ''}\n\n`
    else if (u.genre === 'fn') texte += exp + rendu(u.debut, u.fin) + '\n\n'
    else texte += rendu(u.debut, u.fin) + '\n\n'
  }
  const fichier = path.join(dossier, m + '.js')
  fs.mkdirSync(path.dirname(fichier), { recursive: true })
  fs.writeFileSync(fichier, await prettier.format(texte, { parser: 'babel', printWidth: 120, semi: false, singleQuote: true }))
}

// 6. Glossaire lisible
const lignes = unites.filter(u => u.nom).map(u => `| \`${u.nom}\` | \`${u.dansEtat ? 'etat.' : ''}${u.nouveau}\` | \`${u.module}.js\` |`)
fs.writeFileSync(path.join(RACINE, 'docs/recuperation/glossaire.md'),
  `# Glossaire : noms de la 1.0 → noms de la 2.0\n\nGénéré par \`outils/modulariser.mjs\`. ${lignes.length} déclarations de premier niveau.\n\n| 1.0 (minifié) | 2.0 | Module |\n|---|---|---|\n${lignes.join('\n')}\n`)
for (const m of modules) console.log(m.padEnd(26), String(fs.readFileSync(path.join(dossier, m + '.js'), 'utf8').split('\n').length).padStart(5), 'lignes')
