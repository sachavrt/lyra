// Import d'un export Notion « Markdown et CSV » : le cœur, sans écran ni accès au disque.
//
//   construirePlan(fichiers, espace, options)  →  plan   (ne modifie rien)
//   appliquerPlan(espace, plan)                →  bilan  (écrit dans l'espace reçu)
//
// `fichiers` est l'arborescence de l'export, à plat : { chemin, texte } pour un .md ou un .csv,
// { chemin, base64, taille } pour une image, { chemin, taille, raison? } pour ce qui n'a pas été lu.
// Ce module ne touche ni au DOM ni à la coque : la conversion Markdown → HTML lui est donnée (`convertir`),
// pour qu'il serve aussi bien à l'écran d'import qu'à l'outil en ligne de commande.

import { COULEURS } from '../donnees/exemples.js'

export const LIMITE_IMAGE = 3 * 1024 * 1024

const TYPES_IMAGE = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }
const EXTENSIONS_IMAGE = /^(png|jpe?g|gif|webp|svg|heic|bmp|tiff?|avif)$/

// Pourquoi un fichier est ignoré ou une image absente. Ces textes sont des libellés fixes, en français, que le plan
// garde tels quels : c'est l'écran qui les traduit (trv), et l'outil en ligne de commande qui les compte.
// D'abord les raisons données par la lecture du dossier (la coque, l'outil), par leur code.
const RAISONS = {
  'trop-gros': 'fichier trop lourd',
  lien: 'lien symbolique',
  illisible: 'fichier illisible',
  limite: 'export trop volumineux',
}
// Puis celles que l'analyse trouve elle-même.
const RAISON = {
  enDouble: 'page en double dans l’export',
  format: 'format non pris en charge',
  enLigne: 'image en ligne, non téléchargée',
  absente: 'absente de l’export',
  formatImage: 'format d’image non pris en charge',
  tropLourde: 'plus de 3\xA0Mo',
  sansPage: 'image qui n’appartient à aucune page',
}
export const RAISONS_CONNUES = [...Object.values(RAISONS), ...Object.values(RAISON)]

// Une page sans titre : Notion l'appelle « Untitled », ou « Sans titre » selon la langue du compte.
const SANS_TITRE = /^(untitled|sans titre)$/i

// Même règle que la résolution des liens [[Titre]] de la 1.0 : ni accents, ni casse, ni espaces autour.
export const normaliser = (t) =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()

const echapper = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

const idAleatoire = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (o) => o.toString(16).padStart(2, '0')).join('')

// Sans DOM (outil en ligne de commande) : assez pour compter et comparer, pas pour afficher.
const conversionSimple = (markdown) =>
  markdown
    .split(/\n{2,}/)
    .filter((bloc) => bloc.trim())
    .map((bloc) => '<p>' + echapper(bloc.trim()) + '</p>')
    .join('')

const texteSimple = (html) =>
  String(html ?? '')
    .replace(/<(?:"[^"]*"|'[^']*'|[^'">])*>/g, ' ')
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" })[e])

// ---------------------------------------------------------------------------------------------------------
// Chemins et noms de fichiers

// Un chemin d'export, remis d'aplomb : séparateurs « / », pas de segment vide, Unicode composé (le Finder
// rend des noms décomposés, les liens de Notion sont composés).
const cheminPropre = (chemin) =>
  String(chemin ?? '')
    .normalize('NFC')
    .split('/')
    .filter((segment) => segment && segment !== '.')
    .join('/')

const dossierDe = (chemin) => (chemin.includes('/') ? chemin.slice(0, chemin.lastIndexOf('/')) : '')
const dernierSegment = (chemin) => chemin.slice(chemin.lastIndexOf('/') + 1)

// Résout un chemin relatif (« ../Page.md ») depuis un dossier de l'export. `null` s'il en sort.
function resoudre(dossier, relatif) {
  const segments = dossier ? dossier.split('/') : []
  for (const segment of relatif.split('/')) {
    if (!segment || segment === '.') continue
    if (segment === '..') {
      if (!segments.length) return null
      segments.pop()
    } else segments.push(segment)
  }
  return segments.join('/')
}

// « Titre 0123…cdef.md » → { nom: 'Titre', id: '0123…cdef', ext: 'md' }. Notion ajoute « _all » au CSV complet d'une base.
export function decouperNom(nomFichier) {
  const point = nomFichier.lastIndexOf('.')
  let brut = point > 0 ? nomFichier.slice(0, point) : nomFichier
  const ext = point > 0 ? nomFichier.slice(point + 1).toLowerCase() : ''
  let complet = false
  if (ext === 'csv' && /_all$/i.test(brut)) {
    complet = true
    brut = brut.slice(0, -4)
  }
  const trouve = /^(?:(.*?)[ _-])?([0-9a-f]{32})$/i.exec(brut)
  return trouve
    ? { nom: (trouve[1] ?? '').trim(), id: trouve[2].toLowerCase(), ext, complet, brut }
    : { nom: brut.trim(), id: '', ext, complet, brut }
}

// Vrai si ce nom de fichier porte un identifiant Notion (sert à reconnaître un dépôt depuis le Finder).
export const aUnIdNotion = (nomFichier) => !!decouperNom(dernierSegment(cheminPropre(nomFichier))).id

// ---------------------------------------------------------------------------------------------------------
// CSV

// Lit un CSV (guillemets doublés, retours à la ligne dans une cellule, BOM de Notion). Rend { colonnes, lignes }.
export function lireCsv(texte) {
  const source = String(texte ?? '').replace(/^\uFEFF/, '')
  const tableau = []
  let ligne = [],
    cellule = '',
    entreGuillemets = false
  for (let i = 0; i < source.length; i++) {
    const c = source[i]
    if (entreGuillemets) {
      if (c === '"' && source[i + 1] === '"') {
        cellule += '"'
        i++
      } else if (c === '"') entreGuillemets = false
      else cellule += c
    } else if (c === '"') entreGuillemets = true
    else if (c === ',') {
      ligne.push(cellule)
      cellule = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && source[i + 1] === '\n') i++
      ligne.push(cellule)
      tableau.push(ligne)
      ligne = []
      cellule = ''
    } else cellule += c
  }
  if (cellule || ligne.length) {
    ligne.push(cellule)
    tableau.push(ligne)
  }
  const [colonnes = [], ...lignes] = tableau.filter((l) => l.some((v) => v.trim()))
  return {
    colonnes: colonnes.map((c) => c.trim()),
    lignes: lignes.map((l) => colonnes.map((_, i) => (l[i] ?? '').trim())),
  }
}

// ---------------------------------------------------------------------------------------------------------
// Analyse de l'arborescence

// Sépare la ligne de titre (« # Titre ») du reste d'une page.
function separerTitre(texte) {
  const source = String(texte ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
  const trouve = /^\s*# +(.+?)\s*(?:\n|$)/.exec(source)
  return trouve ? { titre: trouve[1].trim(), reste: source.slice(trouve[0].length) } : { titre: '', reste: source }
}

// Un titre réduit à ses lettres et chiffres, pour rapprocher la ligne d'un CSV de sa page.
const compact = (t) => normaliser(t).replace(/[^\p{L}\p{N}]+/gu, '')

// En tête de la page d'une ligne de base, Notion répète les propriétés (« Statut: Lu »). On les retire du texte :
// elles vont dans `props`. Quand le titre tient sur plusieurs lignes, sa suite précède les propriétés : elle
// reste dans le texte (le titre de la note est la première ligne).
function separerProprietes(markdown, colonnes, titreComplet = '') {
  const lignes = markdown.split('\n')
  const props = {}
  const titre = compact(titreComplet)
  let i = 0
  while (i < lignes.length && (!lignes[i].trim() || (compact(lignes[i]) && titre.includes(compact(lignes[i]))))) i++
  const debut = i
  for (; i < lignes.length; i++) {
    const trouve = /^([^:]{1,120}):(?: (.*))?$/.exec(lignes[i])
    if (!trouve || !colonnes.includes(trouve[1].trim())) break
    props[trouve[1].trim()] = (trouve[2] ?? '').trim()
  }
  if (i === debut) return { props, reste: markdown }
  const suiteDuTitre = lignes.slice(0, debut).filter((l) => l.trim())
  return { props, reste: [...suiteDuTitre, '', ...lignes.slice(i)].join('\n') }
}

// Les façons de reconnaître la page d'une ligne de CSV, de la plus sûre à la plus souple. Le titre d'une page
// vient de sa première ligne « # … » : il peut être plus court que celui du CSV (titre sur plusieurs lignes,
// nom de fichier tronqué), et une ligne sans titre s'appelle « Untitled » (ou « Sans titre ») dans son fichier.
const RAPPROCHEMENTS = [
  (page, titre) => page.titre === titre,
  (page, titre) => normaliser(page.titre) === normaliser(titre),
  (page, titre) => !titre.trim() && (!page.titre || SANS_TITRE.test(page.titre.trim())),
  (page, titre) => normaliser(page.titre) === normaliser(titre.split('\n')[0]),
  (page, titre) => compact(page.titre).length >= 4 && compact(titre).startsWith(compact(page.titre)),
  (page, titre) => compact(page.nom).length >= 4 && compact(titre).startsWith(compact(page.nom)),
]

// À quel point un dossier « ressemble » au dossier des sous-pages d'une page (ou des lignes d'une base).
// Notion nomme ce dossier « Titre », « Titre <id> » (anciens exports) ou « Titre <début de l'id> » quand deux
// pages voisines portent le même titre.
function ressemblance(nomDossier, entite) {
  if (nomDossier === entite.brut) return 4
  if (entite.id && nomDossier.startsWith(entite.nom + ' ')) {
    const court = nomDossier.slice(entite.nom.length + 1).toLowerCase()
    if (/^[0-9a-f]{3,31}$/.test(court)) return entite.id.startsWith(court) || entite.id.endsWith(court) ? 3.5 : 1
  }
  if (nomDossier === entite.nom) return 3
  const souple = (t) => normaliser(t).replace(/[.\s]+$/, '')
  return souple(nomDossier) === souple(entite.nom) ? 2 : 0
}

// Lit l'arborescence : pages, bases, images, et ce qui ne sera pas importé.
export function analyserExport(fichiers) {
  const pages = [],
    bases = [],
    ignores = [],
    images = new Map(),
    fichiersCsv = [],
    idsVus = new Set()

  const entrees = fichiers
    .map((f) => ({ ...f, chemin: cheminPropre(f.chemin) }))
    .filter((f) => f.chemin && !f.chemin.split('/').some((s) => s.startsWith('.') || s === '__MACOSX'))
    .sort((a, b) => (a.chemin < b.chemin ? -1 : a.chemin > b.chemin ? 1 : 0))

  for (const f of entrees) {
    const decoupe = decouperNom(dernierSegment(f.chemin))
    const dossier = dossierDe(f.chemin)
    if (decoupe.ext === 'md' || decoupe.ext === 'markdown' || decoupe.ext === 'csv') {
      if (typeof f.texte !== 'string') {
        ignores.push({ chemin: f.chemin, raison: RAISONS[f.raison] ?? RAISONS.illisible })
        continue
      }
      if (decoupe.ext === 'csv') {
        fichiersCsv.push({ ...decoupe, chemin: f.chemin, dossier, texte: f.texte })
        continue
      }
      if (decoupe.id && idsVus.has(decoupe.id)) {
        ignores.push({ chemin: f.chemin, raison: RAISON.enDouble })
        continue
      }
      idsVus.add(decoupe.id)
      const { titre, reste } = separerTitre(f.texte)
      pages.push({
        genre: 'page',
        cle: f.chemin,
        chemin: f.chemin,
        dossier,
        nom: decoupe.nom,
        brut: decoupe.brut,
        id: decoupe.id,
        titre: titre || decoupe.nom,
        markdown: reste,
        markdownBrut: reste,
      })
    } else if (EXTENSIONS_IMAGE.test(decoupe.ext)) {
      images.set(f.chemin, { ...f, ext: decoupe.ext })
    } else {
      ignores.push({ chemin: f.chemin, raison: RAISONS[f.raison] ?? RAISON.format })
    }
  }

  // Une base = un CSV. Notion exporte parfois deux fichiers pour la même base : « Nom <id>_all.csv » (toutes les
  // lignes) et « Nom <id>.csv » (la vue affichée). On garde le plus complet.
  const parBase = new Map()
  for (const csv of fichiersCsv) {
    const cle = csv.dossier + '/' + (csv.id || csv.brut)
    const tableau = lireCsv(csv.texte)
    const connu = parBase.get(cle)
    if (connu && (connu.complet || (!csv.complet && connu.lignes.length >= tableau.lignes.length))) continue
    parBase.set(cle, {
      genre: 'tableau',
      cle: connu?.cle ?? csv.chemin,
      chemin: csv.chemin,
      dossier: csv.dossier,
      nom: csv.nom,
      brut: csv.brut,
      id: csv.id,
      complet: csv.complet,
      titre: csv.nom,
      colonnes: tableau.colonnes,
      lignes: tableau.lignes,
    })
  }
  bases.push(...parBase.values())

  // Une base exportée avec sa page (même identifiant Notion) : c'est le même objet dans Notion, la page ne fait
  // qu'afficher le tableau. On n'en fera qu'une note : le texte de la page, puis le tableau.
  for (const base of bases) {
    const page = base.id ? pages.find((p) => p.id === base.id) : undefined
    if (!page) continue
    base.page = page
    base.titre = page.titre || base.titre
    page.fusion = base
  }

  // À qui appartient chaque dossier : on essaie toutes les paires (dossier, page ou base voisine) et on garde
  // les plus ressemblantes d'abord. Une page ou une base n'a qu'un dossier.
  const entites = [...pages.filter((p) => !p.fusion), ...bases]
  const voisins = new Map()
  for (const e of entites) voisins.set(e.dossier, [...(voisins.get(e.dossier) ?? []), e])
  const dossiers = new Set()
  for (const e of entites) for (let d = e.dossier; d; d = dossierDe(d)) dossiers.add(d)
  const paires = []
  for (const d of dossiers) {
    const titresDirects = new Set(pages.filter((p) => p.dossier === d).map((p) => normaliser(p.titre)))
    for (const candidat of voisins.get(dossierDe(d)) ?? []) {
      let score = ressemblance(dernierSegment(d), candidat)
      if (!score) continue
      // Une page et une base voisines de même nom : le dossier est celui de la base si ses pages sont ses lignes.
      if (candidat.genre === 'tableau')
        score += candidat.lignes.some((l) => l.some((v) => v && titresDirects.has(normaliser(v)))) ? 0.2 : 0
      else score += 0.1
      paires.push({ d, candidat, score })
    }
  }
  paires.sort((a, b) => b.score - a.score || (a.d < b.d ? -1 : a.d > b.d ? 1 : 0))
  const proprietaire = new Map(),
    pourvus = new Set()
  for (const { d, candidat } of paires) {
    if (proprietaire.has(d) || pourvus.has(candidat)) continue
    proprietaire.set(d, candidat)
    pourvus.add(candidat)
  }

  for (const page of pages) {
    const parent = proprietaire.get(page.dossier)
    if (parent?.genre === 'page') page.mere = parent
    else if (parent?.genre === 'tableau') page.base = parent
  }
  for (const base of bases) {
    const parent = proprietaire.get(base.dossier)
    if (parent?.genre === 'page') base.mere = parent
  }

  // Lignes des bases : quelle colonne porte le titre, quelle page va avec quelle ligne.
  for (const base of bases) {
    const lignesPages = pages.filter((p) => p.base === base)
    const titres = new Set(lignesPages.map((p) => normaliser(p.titre)))
    let meilleure = 0,
      touches = 0
    base.colonnes.forEach((_, c) => {
      const n = base.lignes.filter((l) => l[c] && titres.has(normaliser(l[c]))).length
      if (n > touches) {
        touches = n
        meilleure = c
      }
    })
    base.colonneTitre = meilleure
    base.pages = base.lignes.map(() => undefined) // la page de chaque ligne du CSV, quand elle en a une
    const libres = new Set(lignesPages)
    for (const memePage of RAPPROCHEMENTS)
      base.lignes.forEach((ligne, rang) => {
        if (base.pages[rang]) return
        const page = [...libres].find((p) => memePage(p, ligne[meilleure] ?? ''))
        if (!page) return
        libres.delete(page)
        base.pages[rang] = page
      })
    base.pagesSansLigne = [...libres] // dans le dossier de la base, mais absentes du CSV
    for (const page of lignesPages) {
      const rang = base.pages.indexOf(page)
      const { props, reste } = separerProprietes(page.markdown, base.colonnes, rang >= 0 ? base.lignes[rang][meilleure] : '')
      page.markdown = reste
      page.props = {}
      if (rang >= 0) {
        base.colonnes.forEach((colonne, c) => {
          if (c !== meilleure && colonne && base.lignes[rang][c]) page.props[colonne] = base.lignes[rang][c]
        })
      } else {
        for (const [colonne, valeur] of Object.entries(props)) if (valeur) page.props[colonne] = valeur
      }
    }
  }

  const profondeur = (page) => (page.mere ? 1 + profondeur(page.mere) : 0)
  return {
    pages,
    bases,
    images,
    ignores,
    compte: {
      pages: pages.length,
      tableaux: bases.length,
      fichiersCsv: fichiersCsv.length,
      // Pages qui ne font qu'afficher une base de même identifiant : fondues dans la note du tableau.
      pagesFondues: pages.filter((p) => p.fusion).length,
      sousPages: pages.filter((p) => p.mere).length,
      lignes: pages.filter((p) => p.base).length,
      lignesSansPage: bases.reduce((n, b) => n + b.pages.filter((p) => !p).length, 0),
      niveaux: pages.reduce((n, p) => Math.max(n, profondeur(p)), 0),
      // Pages rangées dans un dossier dont on n'a retrouvé ni la page mère ni la base : importées sans mère.
      pagesSansMere: pages.filter((p) => p.dossier && !p.mere && !p.base).length,
    },
  }
}

// ---------------------------------------------------------------------------------------------------------
// Liens et images d'une page

// Un bloc de code, ou un lien / une image Markdown : [texte](cible) et ![texte](cible).
const MOTIF_LIEN =
  /(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]*`)|(!?)\[((?:[^\[\]\\]|\\.|\[[^\[\]]*\])*)\]\(\s*(<[^>\n]*>|(?:[^()\s\\]|\\.|\([^()\s]*\))+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g

// Jetons posés dans le Markdown à la place des liens internes et des images, remplacés une fois le HTML produit :
// la conversion ne peut donc ni les abîmer ni les interpréter.
const JETON = /\uE000([LI])(\d+)\uE001/g
const jeton = (genre, n) => '\uE000' + genre + n + '\uE001'

const titreLiable = (titre) => !!titre.trim() && !/[\[\]\n]/.test(titre)

function decoder(cible) {
  const brut = cible.startsWith('<') ? cible.slice(1, -1) : cible.replace(/\\(.)/g, '$1')
  try {
    return decodeURIComponent(brut)
  } catch {
    return brut
  }
}

// Réécrit le Markdown d'une page : liens internes → [[Titre]], images de l'export → jeton, liens externes → texte + adresse.
function preparer(page, analyse, parChemin, parId) {
  const liens = [], // titres visés par les liens internes, dans l'ordre
    jetons = [],
    absentes = []
  let casses = 0,
    cassesSansId = 0,
    integrees = 0,
    renvois = 0
  let markdown = page.markdown.replace(MOTIF_LIEN, (tout, code, image, texte, cible) => {
    if (code) return tout
    const adresse = decoder(cible).normalize('NFC')
    if (image) {
      if (/^data:/i.test(adresse)) return tout
      if (/^[a-z][a-z0-9+.-]*:/i.test(adresse)) {
        absentes.push({ page: page.chemin, chemin: adresse.slice(0, 200), raison: RAISON.enLigne })
        return texte
      }
      const chemin = resoudre(page.dossier, adresse.replace(/[?#].*$/, ''))
      const entree = chemin === null ? undefined : analyse.images.get(chemin)
      // Une image allégée avant l'aperçu (ecran.js) peut avoir changé de format : son type est alors donné avec elle.
      const type = entree && TYPES_IMAGE[entree.ext] && (Object.values(TYPES_IMAGE).includes(entree.type) ? entree.type : TYPES_IMAGE[entree.ext])
      const taille = entree?.taille ?? (entree?.base64 ? Math.floor((entree.base64.length * 3) / 4) : 0)
      const raison = !entree
        ? RAISON.absente
        : (entree.utilisee = true) && !type
          ? RAISON.formatImage
          : taille > LIMITE_IMAGE || entree.raison === 'trop-gros'
            ? RAISON.tropLourde
            : typeof entree.base64 !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(entree.base64)
              ? RAISONS.illisible
              : ''
      if (raison) {
        absentes.push({ page: page.chemin, chemin: chemin ?? adresse, raison })
        return texte
      }
      integrees++
      jetons.push('<img src="data:' + type + ';base64,' + entree.base64 + '" alt="' + echapper(texte) + '">')
      return jeton('I', jetons.length - 1)
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(adresse)) return !texte || texte === adresse ? adresse : texte + ' (' + adresse + ')'
    if (adresse.startsWith('#')) return texte
    const relatif = adresse.replace(/[?#].*$/, '')
    if (!/\.(md|markdown|csv)$/i.test(relatif)) return texte
    const decoupe = decouperNom(dernierSegment(relatif))
    const chemin = resoudre(page.dossier, relatif)
    const visee = (decoupe.id && parId.get(decoupe.id)) || (chemin !== null && parChemin.get(chemin))
    // La page d'une base renvoie à son propre tableau : il sera juste en dessous, dans la même note.
    if (visee && visee === page.fusion) {
      renvois++
      return ''
    }
    if (!visee) {
      casses++
      if (!decoupe.id) cassesSansId++
      return texte
    }
    liens.push(visee.titre)
    if (!titreLiable(visee.titre)) return texte || visee.titre
    jetons.push(echapper('[[' + visee.titre + ']]'))
    return jeton('L', jetons.length - 1)
  })
  // Le renvoi retiré laisse une ligne vide de trop.
  if (renvois) markdown = markdown.replace(/\n{3,}/g, '\n\n')
  return { markdown, jetons, liens, casses, cassesSansId, integrees, absentes }
}

const poserJetons = (html, jetons) =>
  html
    .replace(/<p>\uE000I(\d+)\uE001<\/p>/g, (_, n) => jetons[n] ?? '')
    .replace(JETON, (_, genre, n) => jetons[n] ?? '')

// La note « index » d'une base : le tableau complet. Le titre d'une ligne qui a sa page devient un lien [[Titre]].
// Les pages rangées dans la base mais absentes de son CSV sont ajoutées à la fin, avec leurs propriétés.
function tableauHtml(base) {
  if (!base.colonnes.length) return '<p></p>'
  const cellule = (balise, contenu) => '<' + balise + '><p>' + contenu + '</p></' + balise + '>'
  const texte = (valeur) => echapper(valeur).replace(/\r?\n/g, '<br>')
  const lignes = [
    ...base.lignes.map((valeurs, rang) => ({ valeurs, page: base.pages[rang] })),
    ...base.pagesSansLigne.map((page) => ({
      valeurs: base.colonnes.map((colonne, c) => (c === base.colonneTitre ? page.titre : (page.props[colonne] ?? ''))),
      page,
    })),
  ]
  return (
    '<table><tbody><tr>' +
    base.colonnes.map((c) => cellule('th', texte(c))).join('') +
    '</tr>' +
    lignes
      .map(
        ({ valeurs, page }) =>
          '<tr>' +
          valeurs
            .map((valeur, c) =>
              cellule(
                'td',
                c === base.colonneTitre && page && titreLiable(page.titre) ? echapper('[[' + page.titre + ']]') : texte(valeur),
              ),
            )
            .join('') +
          '</tr>',
      )
      .join('') +
    '</tbody></table>'
  )
}

// ---------------------------------------------------------------------------------------------------------
// Le plan

/**
 * Compare l'export à l'espace et dit quoi faire, sans rien modifier.
 *
 * options :
 *   convertir(markdown) → html   la conversion de la 1.0 (TipTap + nettoyerHtml) ; sans elle, une conversion sommaire
 *   texteDuHtml(html) → texte    pour comparer les textes ; sans elle, un retrait des balises
 *   exclure                      Set des clés (chemins) des pages « en corbeille » que l'on ne veut pas réimporter
 *   sansTitre                    le nom donné à une collection dont le tableau n'a pas de nom, dans la langue de l'espace
 *   maintenant, nouvelId, couleurs
 */
export function construirePlan(fichiers, espace, options = {}) {
  const {
    convertir = conversionSimple,
    texteDuHtml = texteSimple,
    exclure = new Set(),
    maintenant = Date.now(),
    nouvelId = idAleatoire,
    couleurs = COULEURS,
    sansTitre = 'Sans titre',
  } = options
  const analyse = analyserExport(fichiers)
  // Une page fondue dans sa base n'est pas un élément à part : c'est la base qui donnera la note.
  const elements = [...analyse.pages.filter((p) => !p.fusion), ...analyse.bases].sort((a, b) =>
    a.chemin < b.chemin ? -1 : a.chemin > b.chemin ? 1 : 0,
  )

  const parChemin = new Map(),
    parId = new Map()
  for (const e of elements) {
    parChemin.set(e.chemin, e)
    if (e.page) parChemin.set(e.page.chemin, e)
    if (e.id && !parId.has(e.id)) parId.set(e.id, e)
  }
  for (const page of analyse.pages) page.prepare = preparer(page, analyse, parChemin, parId)

  // Texte d'une note réduit à ses caractères : espaces et mise en forme ne comptent pas.
  const cle = (html) => texteDuHtml(html).replace(/\s+/g, '')
  // Les lignes vides du début (après le titre, après les propriétés) donneraient un paragraphe vide en tête de note.
  const sansBords = (markdown) => markdown.replace(/^(?:[ \t]*\n)+/, '').trimEnd()
  const texteDe = (page) => {
    const markdown = sansBords(page.prepare.markdown)
    return markdown || !page.fusion ? poserJetons(convertir(markdown), page.prepare.jetons) : ''
  }
  const corps = (e) => (e.corps ??= e.genre === 'tableau' ? (e.page ? texteDe(e.page) : '') + tableauHtml(e) : texteDe(e))
  // Une page peut déjà être dans Lyra sous deux formes : telle que cet import l'écrirait, ou telle que
  // l'import de fichiers Markdown de la 1.0 l'a écrite (liens à plat, propriétés dans le texte).
  const cles = (e) =>
    (e.cles ??= new Set(
      e.genre === 'tableau'
        ? [cle(corps(e))]
        : [cle(corps(e)), ...(e.markdownBrut === e.prepare.markdown ? [] : [cle(convertir(e.markdownBrut))])],
    ))
  const titres = (e) => [...new Set([e.titre, e.brut].map(normaliser))]

  // Ce que l'espace contient déjà.
  const parSource = new Map(),
    actives = new Map(),
    jetees = new Map()
  const clesNotes = new Map()
  const cleNote = (note) => clesNotes.get(note) ?? clesNotes.set(note, cle(note.body)).get(note)
  for (const note of espace.notes) {
    const source = note.source?.type === 'notion' && typeof note.source.id === 'string' ? note.source.id : ''
    if (source && (!parSource.has(source) || (parSource.get(source).deleted && !note.deleted))) parSource.set(source, note)
    if (note.box || note.chat || typeof note.body !== 'string') continue
    const index = note.deleted ? jetees : actives
    const titre = normaliser(note.title)
    index.set(titre, [...(index.get(titre) ?? []), note])
  }

  // Première passe : le sort de chaque page et de chaque base.
  const reclamees = new Set()
  for (const e of elements) {
    const connue = e.id ? parSource.get(e.id) : undefined
    if (connue && !connue.deleted) {
      e.statut = 'importee'
      e.noteId = connue.id
      continue
    }
    const homonymes = titres(e).flatMap((t) => actives.get(t) ?? [])
    const meme = homonymes.find((n) => !reclamees.has(n.id) && !n.source && cles(e).has(cleNote(n)))
    if (meme) {
      reclamees.add(meme.id)
      e.statut = 'reliee'
      e.noteId = meme.id
      continue
    }
    const jetee = connue ?? titres(e).flatMap((t) => jetees.get(t) ?? []).find((n) => cles(e).has(cleNote(n)))
    e.enCorbeille = !!jetee
    e.homonyme = homonymes.length > 0
    if (jetee && exclure.has(e.cle)) {
      e.statut = 'exclue'
      continue
    }
    e.statut = 'nouvelle'
    e.noteId = nouvelId()
  }

  // Deuxième passe : les notes à créer, leurs collections, les notes déjà là à relier.
  const collections = []
  const collectionDe = (base) => {
    // La base a déjà été importée : ses nouvelles lignes vont là où est sa note index, même si la collection a changé de nom.
    const index = base.statut === 'nouvelle' ? undefined : espace.notes.find((n) => n.id === base.noteId)
    const existante =
      (index?.folder && espace.folders.find((c) => c.id === index.folder)) ||
      [...espace.folders, ...collections].find((c) => normaliser(c.name) === normaliser(base.titre))
    if (existante) return existante.id
    const creee = {
      id: nouvelId(),
      name: base.titre || sansTitre,
      color: couleurs[(espace.folders.length + collections.length) % couleurs.length],
    }
    collections.push(creee)
    return creee.id
  }
  const notes = [],
    liaisons = []
  for (const e of elements) {
    const source = e.id ? { type: 'notion', id: e.id } : undefined
    const parent = e.mere?.noteId
    if (e.statut === 'reliee') {
      const note = espace.notes.find((n) => n.id === e.noteId)
      const liaison = { id: e.noteId }
      if (source) liaison.source = source
      if (parent && !note.parent && parent !== note.id) liaison.parent = parent
      if (liaison.source || liaison.parent) liaisons.push(liaison)
    }
    if (e.statut !== 'nouvelle') continue
    const base = e.genre === 'tableau' ? e : e.base
    const note = {
      id: e.noteId,
      title: e.titre,
      tags: [],
      body: corps(e),
      folder: base ? collectionDe(base) : '',
      edited: maintenant,
    }
    if (parent) note.parent = parent
    if (e.props && Object.keys(e.props).length) note.props = e.props
    if (source) note.source = source
    notes.push(note)
  }

  // Liens ambigus : le titre visé sera porté par plusieurs notes une fois l'import fait.
  const porteurs = new Map()
  const compter = (titre) => porteurs.set(normaliser(titre), (porteurs.get(normaliser(titre)) ?? 0) + 1)
  for (const note of espace.notes) if (!note.deleted && !note.box && !note.chat) compter(note.title)
  for (const note of notes) compter(note.title)
  const ambigus = new Map()
  let liensInternes = 0,
    liensCasses = 0,
    liensCassesSansId = 0,
    imagesIntegrees = 0
  const imagesAbsentes = []
  for (const page of analyse.pages) {
    liensInternes += page.prepare.liens.length
    liensCasses += page.prepare.casses
    liensCassesSansId += page.prepare.cassesSansId
    if ((page.fusion ?? page).statut !== 'nouvelle') continue
    imagesIntegrees += page.prepare.integrees
    imagesAbsentes.push(...page.prepare.absentes)
    for (const titre of page.prepare.liens)
      if (porteurs.get(normaliser(titre)) > 1) ambigus.set(titre, (ambigus.get(titre) ?? 0) + 1)
  }

  const ignores = [...analyse.ignores]
  for (const [chemin, image] of analyse.images)
    if (!image.utilisee) ignores.push({ chemin, raison: RAISONS[image.raison] ?? RAISON.sansPage })

  const resume = (e) => ({ cle: e.cle, titre: e.titre, genre: e.genre })
  const de = (statut) => elements.filter((e) => e.statut === statut)
  const corbeille = elements.filter((e) => e.enCorbeille)
  const homonymes = de('nouvelle').filter((e) => e.homonyme && !e.enCorbeille)
  const liensAmbigus = [...ambigus].map(([titre, nombre]) => ({ titre, nombre }))
  return {
    notes,
    collections,
    liaisons,
    corbeille: corbeille.map((e) => ({ ...resume(e), exclue: e.statut === 'exclue' })),
    homonymes: homonymes.map(resume),
    reliees: de('reliee').map(resume),
    liensAmbigus,
    imagesAbsentes,
    ignores,
    compte: {
      ...analyse.compte,
      aCreer: notes.length,
      collections: collections.length,
      reliees: de('reliee').length,
      dejaImportees: de('importee').length,
      enCorbeille: corbeille.length,
      exclues: de('exclue').length,
      homonymes: homonymes.length,
      liensInternes,
      liensAmbigus: liensAmbigus.reduce((n, l) => n + l.nombre, 0),
      liensCasses,
      liensCassesSansId,
      imagesIntegrees,
      imagesAbsentes: imagesAbsentes.length,
      ignores: ignores.length,
    },
  }
}

/**
 * Applique un plan à l'espace : crée les collections et les notes, relie les notes déjà présentes.
 * Aucune note existante n'est modifiée dans son titre, son texte ou sa collection. Rend le bilan.
 */
export function appliquerPlan(espace, plan) {
  const connus = new Set([...espace.notes, ...espace.folders].map((x) => x.id))
  const collections = plan.collections.filter((c) => !connus.has(c.id))
  const notes = plan.notes.filter((n) => !connus.has(n.id))
  espace.folders.push(...collections)
  let reliees = 0
  for (const liaison of plan.liaisons) {
    const note = espace.notes.find((n) => n.id === liaison.id)
    if (!note || note.deleted) continue
    let touchee = false
    if (liaison.source && !note.source) {
      note.source = liaison.source
      touchee = true
    }
    if (liaison.parent && !note.parent) {
      note.parent = liaison.parent
      touchee = true
    }
    if (touchee) reliees++
  }
  espace.notes.unshift(...notes)
  return { ...plan.compte, creees: notes.length, collectionsCreees: collections.length, liees: reliees }
}
