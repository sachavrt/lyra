// Découpe le bundle.js de la 1.0 : ce qui est le code de Lyra, ce qui vient des bibliothèques.
// Le bundle est une seule fonction (()=>{ … })() ; on classe ses instructions de premier niveau.
import * as acorn from 'acorn'
import { analyze } from 'eslint-scope'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const BUNDLE = path.join(RACINE, 'archive/interface-1.0/bundle.js')

// Repères relevés dans le bundle 1.0 : première déclaration de chaque zone.
const DEBUTS = [
  ['lyra', 'données et exemples', n => declare(n, 'tr')],
  ['bibliotheque', 'noble', n => n.type === 'FunctionDeclaration' && n.id.name === 'jh'],
  ['lyra', 'chiffrement, galaxie, icônes', n => declare(n, 'sl')],
  ['bibliotheque', 'prosemirror, tiptap, marked, dompurify', n => declare(n, 'pp')],
  ['lyra', 'interface', n => declare(n, 'I')],
]
const declare = (n, nom) => n.type === 'VariableDeclaration' && n.declarations[0].id.name === nom

export function analyser(source = fs.readFileSync(BUNDLE, 'utf8')) {
  const ast = acorn.parse(source, { ecmaVersion: 'latest', ranges: true })
  const corps = ast.body[0].expression.callee.body.body
  return { source, ast, corps }
}

export function extraire(source = fs.readFileSync(BUNDLE, 'utf8')) {
  const { corps } = analyser(source)
  const bornes = DEBUTS.map(([origine, nom, test]) => {
    const i = corps.findIndex(test)
    if (i < 0) throw new Error(`repère introuvable : ${nom}`)
    return { origine, nom, i }
  })
  for (let k = 1; k < bornes.length; k++) if (bornes[k].i <= bornes[k - 1].i) throw new Error('repères dans le désordre')
  const segments = bornes.map((b, k) => {
    const dernier = (bornes[k + 1]?.i ?? corps.length) - 1
    const debut = k === 0 ? corps[0].start : corps[b.i].start
    const fin = k + 1 < bornes.length ? corps[bornes[k + 1].i].start : corps[dernier].end
    return { origine: b.origine, nom: b.nom, premiere: b.i, derniere: dernier, debut, fin, texte: source.slice(debut, fin) }
  })
  return { prefixe: source.slice(0, segments[0].debut), segments, suffixe: source.slice(segments.at(-1).fin) }
}

// Noms déclarés au premier niveau du bundle, avec l'instruction qui les déclare.
function declarations(corps) {
  const noms = new Map()
  corps.forEach((n, i) => {
    if (n.type === 'VariableDeclaration') for (const d of n.declarations) for (const nom of nomsDe(d.id)) noms.set(nom, { i, noeud: d })
    else if (n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') noms.set(n.id.name, { i, noeud: n })
  })
  return noms
}
function nomsDe(motif) {
  if (motif.type === 'Identifier') return [motif.name]
  if (motif.type === 'ObjectPattern') return motif.properties.flatMap(p => nomsDe(p.value ?? p.argument))
  if (motif.type === 'ArrayPattern') return motif.elements.filter(Boolean).flatMap(nomsDe)
  if (motif.type === 'AssignmentPattern') return nomsDe(motif.left)
  if (motif.type === 'RestElement') return nomsDe(motif.argument)
  return []
}

// Identifiants que le code de Lyra utilise et qu'il ne déclare pas : soit une bibliothèque, soit le navigateur.
export function identifiantsLibres(source = fs.readFileSync(BUNDLE, 'utf8')) {
  const { ast, corps } = analyser(source)
  const { segments } = extraire(source)
  const estLyra = i => segments.some(s => s.origine === 'lyra' && i >= s.premiere && i <= s.derniere)
  const decl = declarations(corps)
  const portees = analyze(ast, { ecmaVersion: 2022, sourceType: 'script' })
  const fonction = portees.acquire(ast.body[0].expression.callee)
  const bibliotheque = new Map(), globaux = new Set()
  const dansLyra = pos => { const i = corps.findIndex(n => pos >= n.start && pos < n.end); return i >= 0 && estLyra(i) }
  const parcourir = portee => {
    for (const ref of portee.references) {
      if (!dansLyra(ref.identifier.start)) continue
      const nom = ref.identifier.name
      if (!ref.resolved) globaux.add(nom)
      else if (ref.resolved.scope === fonction && decl.has(nom) && !estLyra(decl.get(nom).i)) {
        const d = decl.get(nom)
        bibliotheque.set(nom, source.slice(d.noeud.start, Math.min(d.noeud.end, d.noeud.start + 160)))
      }
    }
    portee.childScopes.forEach(parcourir)
  }
  parcourir(fonction)
  return { bibliotheque, globaux }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { segments } = extraire()
  for (const s of segments) console.log(s.origine.padEnd(13), String(s.fin - s.debut).padStart(7), 'octets ', s.nom)
  const { bibliotheque, globaux } = identifiantsLibres()
  console.log('\nglobaux du navigateur :', [...globaux].sort().join(' '))
  console.log(`\n${bibliotheque.size} symboles de bibliothèque utilisés par Lyra :`)
  for (const [nom, def] of bibliotheque) console.log(nom.padEnd(5), def.replace(/\s+/g, ' ').slice(0, 130))
}
