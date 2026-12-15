// node outils/i18n-reste.mjs <fichier ou dossier>…
// Liste les textes écrits en dur qui ne passent pas par tr() / trv() et qui ressemblent à du texte affiché.
// C'est une aide, pas une preuve : elle signale aussi des valeurs qui ne s'affichent pas (à laisser telles quelles),
// et ne voit pas un mot isolé en minuscules sans accent. Relis toujours le fichier.
import fs from 'node:fs'
import path from 'node:path'
import { parse } from 'acorn'

const fichiers = (c) => (fs.statSync(c).isDirectory() ? fs.readdirSync(c).flatMap((f) => (f === 'i18n' ? [] : fichiers(path.join(c, f)))) : c.endsWith('.js') ? [c] : [])
const ressembleAduTexte = (brut) => {
  const s = brut.replace(/<[^>]*>/g, ' ').replace(/&\w+;/g, ' ').trim()
  if (s.length < 3 || /^[#.\[]|^[a-z0-9:_\-/.]+$|^[a-z-]+( [a-z-]+)*$|^[A-Za-z0-9+/=_-]{20,}$/.test(s) && !/[À-ÿ’]/.test(s)) return false
  return /[À-ÿ’…]/.test(s) || /(^|[\s>(])[A-ZÀ-Ý][a-zà-ÿ]{2,}/.test(s) || /[a-zà-ÿ]{3,} [a-zà-ÿ]{2,} [a-zà-ÿ]{2,}/.test(s)
}
let total = 0
for (const f of process.argv.slice(2).flatMap(fichiers)) {
  const trouves = []
  const visiter = (n, traduit) => {
    if (!n || typeof n.type !== 'string') return
    if (n.type === 'ImportDeclaration' || n.type === 'ExportAllDeclaration') return
    const estTr = n.type === 'CallExpression' && n.callee.type === 'Identifier' && ['tr', 'trv'].includes(n.callee.name)
    if (!traduit && n.type === 'Literal' && typeof n.value === 'string' && ressembleAduTexte(n.value)) trouves.push([n.loc.start.line, n.value])
    if (!traduit && n.type === 'TemplateElement' && ressembleAduTexte(n.value.cooked ?? '')) trouves.push([n.loc.start.line, n.value.cooked])
    for (const k in n) {
      const v = n[k]
      if (k === 'loc') continue
      if (Array.isArray(v)) v.forEach((x, i) => visiter(x, traduit || (estTr && k === 'arguments' && i === 0)))
      else if (v && typeof v === 'object') visiter(v, traduit)
    }
  }
  visiter(parse(fs.readFileSync(f, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module', locations: true }), false)
  for (const [ligne, texte] of trouves) console.log(`${f}:${ligne}  ${JSON.stringify(texte.length > 110 ? texte.slice(0, 110) + '…' : texte)}`)
  total += trouves.length
}
console.log(`${total} texte(s) à regarder`)
