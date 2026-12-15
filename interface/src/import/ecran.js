// Réglages → Données → « Importer un export Notion » : choix du dossier ou du ZIP, aperçu, import, rapport.
// Rien n'est écrit dans l'espace avant le clic sur « Importer ». Le calcul est dans notion.js.
import { ACTIONS, allerA, rouvrirNote } from '../vues/navigation.js'
import { appeler, pontNatif } from '../pont.js'
import { etat } from '../etat.js'
import { bouton, echapper, pluriel, toast, un, tous, texteDuHtml, zoneFenetre } from '../outils.js'
import { ouvrirFenetre } from '../vues/fenetre.js'
import { afficherUnivers } from '../vues/univers.js'
import { enregistrer } from '../donnees/enregistrement.js'
import { nouvelId } from '../donnees/exemples.js'
import { tr, trv } from '../i18n.js'
import { construirePlan, appliquerPlan, aUnIdNotion, LIMITE_IMAGE } from './notion.js'
import { creerConvertisseur } from './conversion.js'
import { accord } from './accord.js'
import { entreeRefusee, direRefus } from '../donnees/horsia.js'
import { allegerImage } from '../images.js'

const LIMITE_TEXTE = 8 * 1024 * 1024
const LIMITE_ZIP = 100 * 1024 * 1024
const LIMITE_FICHIERS = 20000
const IMAGE = /\.(png|jpe?g|gif|webp)$/i
const TEXTE = /\.(md|markdown|csv)$/i

// L'import en cours d'aperçu : { nom, fichiers, exclure, plan }.
let enCours = null
let convertir = null

// ---------------------------------------------------------------------------------------------------------
// Lecture de ce qui a été choisi ou déposé

const enBase64 = (fichier) =>
  new Promise((ok, non) => {
    const lecteur = new FileReader()
    lecteur.onload = () => ok(String(lecteur.result).replace(/^[^,]*,/, ''))
    lecteur.onerror = () => non(lecteur.error)
    lecteur.readAsDataURL(fichier)
  })

const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }

// Avant l'aperçu, les images de l'export sont allégées comme celles qu'on colle dans une note (images.js) : elles
// finiront dans le texte des notes. `taille` reste celle du fichier d'origine : c'est elle que la limite regarde.
async function allegerImages(fichiers) {
  const typeDe = (f) => typeof f.base64 == 'string' && !f.raison && (f.taille ?? 0) <= LIMITE_IMAGE && TYPES[(/\.([a-z0-9]+)$/i.exec(f.chemin)?.[1] || '').toLowerCase()]
  // Avec beaucoup d'images, l'aperçu met quelques secondes à venir : on le dit.
  fichiers.filter(typeDe).length > 3 && toast(tr('Préparation des images de l’export…'))
  const sortie = []
  for (const f of fichiers) {
    const type = typeDe(f)
    if (!type || !/^[A-Za-z0-9+/]+=*$/.test(f.base64)) {
      sortie.push(f)
      continue
    }
    const allegee = await allegerImage('data:' + type + ';base64,' + f.base64, type)
    sortie.push(allegee.octets < allegee.origine ? { ...f, base64: allegee.src.slice(allegee.src.indexOf(',') + 1), type: allegee.type } : f)
  }
  return sortie
}

// Des fichiers du navigateur ([{ chemin, fichier: File }]) vers la liste attendue par construirePlan.
async function lireFichiers(liste) {
  const fichiers = []
  for (const { chemin, fichier } of liste) {
    const taille = fichier.size
    if (TEXTE.test(chemin))
      fichiers.push(taille > LIMITE_TEXTE ? { chemin, taille, raison: 'trop-gros' } : { chemin, taille, texte: await fichier.text() })
    else if (IMAGE.test(chemin))
      fichiers.push(taille > LIMITE_IMAGE ? { chemin, taille, raison: 'trop-gros' } : { chemin, taille, base64: await enBase64(fichier) })
    else fichiers.push({ chemin, taille })
  }
  return fichiers
}

// Parcourt un dossier déposé depuis le Finder (FileSystemEntry).
async function parcourir(entree, prefixe, sortie) {
  if (entree.name.startsWith('.') || entree.name === '__MACOSX') return
  if (sortie.length > LIMITE_FICHIERS) throw Error(tr('Ce dossier contient trop de fichiers pour être un export.'))
  if (entree.isFile) sortie.push({ chemin: prefixe + entree.name, fichier: await new Promise((ok, non) => entree.file(ok, non)) })
  else if (entree.isDirectory) {
    const lecteur = entree.createReader()
    for (;;) {
      const lot = await new Promise((ok, non) => lecteur.readEntries(ok, non))
      if (!lot.length) break
      for (const fille of lot) await parcourir(fille, prefixe + entree.name + '/', sortie)
    }
  }
}

// Une archive ZIP déposée : la coque la décompresse (elle n'en reçoit que les octets, jamais un chemin).
async function lireZip(fichier) {
  if (!pontNatif) throw Error(tr('Dans le navigateur, décompresse d’abord l’archive puis choisis son dossier.'))
  if (fichier.size > LIMITE_ZIP) throw Error(tr('Archive trop lourde. Décompresse-la puis choisis son dossier.'))
  return JSON.parse(await appeler('importZip', await enBase64(fichier), fichier.name)).fichiers
}

// Ce qui a été déposé : des dossiers (entrées) ou des fichiers à plat.
async function lireDepot(fichiers, entrees) {
  const liste = []
  const dossiers = entrees.filter((e) => e?.isDirectory)
  // Un seul dossier déposé : c'est la racine de l'export, son nom ne fait pas partie des chemins.
  if (dossiers.length === 1 && entrees.length === 1) {
    const lecteur = dossiers[0].createReader()
    for (;;) {
      const lot = await new Promise((ok, non) => lecteur.readEntries(ok, non))
      if (!lot.length) break
      for (const fille of lot) await parcourir(fille, '', liste)
    }
  } else if (entrees.some(Boolean)) for (const entree of entrees.filter(Boolean)) await parcourir(entree, '', liste)
  else for (const fichier of fichiers) liste.push({ chemin: fichier.name, fichier })
  const lus = await lireFichiers(liste.filter((x) => !/\.zip$/i.test(x.chemin)))
  for (const { chemin, fichier } of liste.filter((x) => /\.zip$/i.test(x.chemin)))
    for (const f of await lireZip(fichier)) lus.push({ ...f, chemin: chemin.replace(/\.zip$/i, '') + '/' + f.chemin })
  const nom = dossiers.length === 1 && entrees.length === 1 ? dossiers[0].name : liste.length === 1 ? liste[0].chemin : pluriel(liste.length, 'fichier')
  return { nom, fichiers: lus }
}

// Hors de l'app (navigateur, banc d'essai) : un sélecteur de dossier du navigateur.
function choisirDossier() {
  const champ = document.createElement('input')
  champ.type = 'file'
  champ.multiple = true
  champ.webkitdirectory = true
  champ.onchange = async () => {
    const liste = [...champ.files]
      .map((fichier) => ({ fichier, segments: (fichier.webkitRelativePath || fichier.name).split('/') }))
      .filter(({ segments }) => !segments.some((s) => s.startsWith('.') || s === '__MACOSX'))
    if (!liste.length) return
    const nom = liste[0].segments.length > 1 ? liste[0].segments[0] : pluriel(liste.length, 'fichier')
    try {
      ouvrirApercu(nom, await allegerImages(await lireFichiers(liste.map(({ fichier, segments }) => ({ fichier, chemin: segments.slice(segments.length > 1 ? 1 : 0).join('/') })))))
    } catch (erreur) {
      toast(erreur?.message || tr('Import impossible.'))
    }
  }
  champ.click()
}

// ---------------------------------------------------------------------------------------------------------
// Aperçu

function calculer() {
  convertir ??= creerConvertisseur()
  // Le nom fabriqué pour une collection dont le tableau n'a pas de nom : dans la langue de l'espace, au moment de l'import.
  enCours.plan = construirePlan(enCours.fichiers, etat.espace, { convertir, texteDuHtml, exclure: enCours.exclure, nouvelId, sansTitre: tr('Sans titre') })
}

const ligne = (libelle, valeur) => '<div class="pref">' + libelle + '<output>' + valeur + '</output></div>'
// Un libellé suivi de sa précision en petit.
const precise = (libelle, precision) => libelle + ' <small>' + precision + '</small>'
const dernier = (chemin) => chemin.slice(chemin.lastIndexOf('/') + 1)

// Les lignes de détail communes à l'aperçu et au rapport : liens ambigus, images, éléments ignorés.
function details(plan) {
  const bloc = (titre, lignes) =>
    lignes.length ? '<h5>' + titre + ' · ' + lignes.length + '</h5><div class="liste">' + lignes.map((l) => '<p>' + l + '</p>').join('') + '</div>' : ''
  return (
    bloc(
      tr('Liens ambigus'),
      plan.liensAmbigus.map(
        (l) =>
          '<b>' +
          echapper(l.titre) +
          '</b> — ' +
          accord(
            l.nombre,
            tr('{n} lien vers ce titre, porté par plusieurs notes', { n: l.nombre }),
            tr('{n} liens vers ce titre, porté par plusieurs notes', { n: l.nombre }),
          ),
      ),
    ) +
    // Les raisons sont des libellés fixes de notion.js (RAISONS_CONNUES), traduits ici.
    bloc(
      tr('Images non intégrées'),
      plan.imagesAbsentes.map((i) => '<b>' + echapper(dernier(i.chemin)) + '</b> — ' + echapper(trv(i.raison))),
    ) +
    bloc(
      tr('Éléments ignorés'),
      plan.ignores.map((i) => '<b>' + echapper(i.chemin) + '</b> — ' + echapper(trv(i.raison))),
    )
  )
}

function dessinerApercu() {
  const { plan, nom } = enCours
  const c = plan.compte
  const dejaLa = c.reliees + c.dejaImportees
  const rienAFaire = !c.aCreer && !plan.liaisons.length
  const defilement = un('.modal', zoneFenetre)?.scrollTop ?? 0
  ouvrirFenetre(
    tr('Importer un export Notion'),
    '<div class="importe"><p>' +
      (rienAFaire
        ? tr('Tout ce que contient <b>{nom}</b> est déjà dans Lyra.', { nom: echapper(nom) }) + ' ' + tr('Il n’y a rien à importer.')
        : tr('Voici ce que contient <b>{nom}</b>.', { nom: echapper(nom) }) +
          ' ' +
          tr('Rien n’est écrit tant que tu n’as pas cliqué sur Importer.') +
          ' ' +
          tr('Tout arrive dans l’espace Notes.')) +
      '</p>' +
      ligne(tr('Pages'), c.pages) +
      ligne(
        precise(tr('Tableaux'), tr('une collection et une note index chacun')),
        c.tableaux + (c.lignes ? ' · ' + accord(c.lignes, tr('{n} ligne', { n: c.lignes }), tr('{n} lignes', { n: c.lignes })) : ''),
      ) +
      (c.pagesFondues ? ligne(precise(tr('Pages d’un tableau'), tr('réunies avec lui dans une seule note')), c.pagesFondues) : '') +
      (c.lignesSansPage ? ligne(precise(tr('Lignes sans page'), tr('gardées dans le tableau de l’index')), c.lignesSansPage) : '') +
      ligne(tr('Sous-pages'), c.sousPages) +
      ligne(precise(tr('Déjà dans Lyra'), tr('reliées, pas dupliquées')), dejaLa) +
      (c.homonymes ? ligne(precise(tr('Même titre qu’une note de Lyra, texte différent'), tr('importées à côté')), c.homonymes) : '') +
      ligne(
        tr('Liens internes'),
        c.liensAmbigus
          ? accord(
              c.liensAmbigus,
              tr('{total}, dont {n} ambigu', { total: c.liensInternes, n: c.liensAmbigus }),
              tr('{total}, dont {n} ambigus', { total: c.liensInternes, n: c.liensAmbigus }),
            )
          : c.liensInternes,
      ) +
      (c.liensCasses ? ligne(precise(tr('Liens vers une page absente de l’export'), tr('laissés en texte')), c.liensCasses) : '') +
      (c.imagesIntegrees || c.imagesAbsentes
        ? ligne(
            tr('Images'),
            accord(c.imagesIntegrees, tr('{n} intégrée', { n: c.imagesIntegrees }), tr('{n} intégrées', { n: c.imagesIntegrees })) +
              (c.imagesAbsentes
                ? ', ' + accord(c.imagesAbsentes, tr('{n} manquante', { n: c.imagesAbsentes }), tr('{n} manquantes', { n: c.imagesAbsentes }))
                : ''),
          )
        : '') +
      ligne(tr('Éléments ignorés'), c.ignores) +
      (plan.corbeille.length
        ? '<h5>' +
          tr('Dans la corbeille') +
          ' · ' +
          plan.corbeille.length +
          '</h5><p>' +
          tr('Ces pages correspondent à des notes que tu as mises à la corbeille.') +
          ' ' +
          tr('Elles seront importées à neuf, sans toucher à la corbeille.') +
          ' ' +
          tr('Décoche celles que tu ne veux pas retrouver.') +
          '</p><div class="liste">' +
          plan.corbeille
            .map(
              (p, i) =>
                '<label class="pref"><span class="cut">' +
                echapper(p.titre || tr('Sans titre')) +
                '</span><input type="checkbox" data-corbeille="' +
                i +
                '"' +
                (p.exclue ? '' : ' checked') +
                '></label>',
            )
            .join('') +
          '</div>'
        : '') +
      details(plan) +
      '</div><div class="actions">' +
      bouton('close', '', rienAFaire ? tr('Fermer') : tr('Annuler'), 'soft') +
      (rienAFaire
        ? ''
        : bouton('importNotionValider', '', c.aCreer ? tr('Importer {notes}', { notes: pluriel(c.aCreer, 'note') }) : tr('Importer') + ' ', 'primary')) +
      '</div>',
    'wide',
    'importNotion',
  )
  un('.modal', zoneFenetre).scrollTop = defilement
  for (const coche of tous('[data-corbeille]', zoneFenetre))
    coche.onchange = () => {
      const cle = plan.corbeille[+coche.dataset.corbeille].cle
      coche.checked ? enCours.exclure.delete(cle) : enCours.exclure.add(cle)
      calculer()
      dessinerApercu()
    }
}

export function ouvrirApercu(nom, fichiers) {
  enCours = { nom, fichiers, exclure: new Set(), plan: null }
  convertir?.oublier()
  calculer()
  if (!enCours.plan.compte.pages && !enCours.plan.compte.tableaux) {
    enCours = null
    return toast(tr('Aucune page Notion trouvée ici.'))
  }
  dessinerApercu()
}

// ---------------------------------------------------------------------------------------------------------
// Import et rapport

async function importer() {
  if (!enCours) return
  const { plan, nom } = enCours
  // Des notes de cet import iraient dans une collection Hors IA alors que la clé d'appareil manque : rien n'est importé.
  if (plan.notes.some((note) => entreeRefusee(note.folder))) return direRefus('import')
  enCours = null
  try {
    // Copie datée de l'espace avant d'y écrire quoi que ce soit.
    await appeler('sauvegarder', '', 'avant-import')
  } catch (erreur) {
    return toast(tr('Sauvegarde impossible, rien n’a été importé. {erreur}', { erreur: erreur?.message ?? erreur }))
  }
  const bilan = appliquerPlan(etat.espace, plan)
  // En cas d'échec d'écriture, l'interface affiche son bandeau d'erreur et réessaiera : les notes sont en mémoire.
  await enregistrer(!0)
  convertir?.oublier()
  // L'écran derrière la fenêtre montre les nouvelles notes.
  etat.galaxie ? afficherUnivers() : etat.note ? rouvrirNote() : allerA(etat.vue, etat.collectionOuverte)
  const c = plan.compte
  ouvrirFenetre(
    tr('Import terminé'),
    '<div class="importe"><p>' +
      tr('<b>{nom}</b> est dans Lyra.', { nom: echapper(nom) }) +
      ' ' +
      tr('Une sauvegarde de ton espace a été faite juste avant.') +
      '</p>' +
      ligne(tr('Notes importées'), bilan.creees) +
      (bilan.collectionsCreees ? ligne(tr('Collections créées'), bilan.collectionsCreees) : '') +
      ligne(tr('Reliées à une note déjà là'), c.reliees) +
      (c.dejaImportees ? ligne(tr('Déjà importées auparavant'), c.dejaImportees) : '') +
      (c.exclues ? ligne(precise(tr('Laissées de côté'), tr('décochées dans l’aperçu')), c.exclues) : '') +
      ligne(tr('Ignorés'), c.ignores) +
      details(plan) +
      '</div><div class="actions">' +
      bouton('close', '', tr('Fermer'), 'soft') +
      bouton('notes', '', tr('Voir les notes'), 'primary') +
      '</div>',
    'wide',
    'importNotion',
  )
}

// ---------------------------------------------------------------------------------------------------------
// Actions et dépôt depuis le Finder

ACTIONS.importNotion = async () => {
  if (!pontNatif) return choisirDossier()
  try {
    const reponse = await appeler('importChoisir')
    if (!reponse) return // rien de choisi
    const { nom, fichiers } = JSON.parse(reponse)
    ouvrirApercu(nom, await allegerImages(fichiers))
  } catch (erreur) {
    toast(tr('Import impossible. {erreur}', { erreur: erreur?.message ?? erreur }))
  }
}

ACTIONS.importNotionValider = importer

// L'étape 3 émet cet événement quand des fichiers sont déposés dans la fenêtre. Un dossier, une archive ou des
// fichiers à identifiant Notion sont pour nous : on ouvre l'aperçu, et l'import Markdown simple n'a pas lieu.
document.addEventListener('lyra:depot-fichiers', (evenement) => {
  const fichiers = [...(evenement.detail?.fichiers ?? [])]
  const entrees = [...(evenement.detail?.entrees ?? [])]
  const pourNous =
    entrees.some((e) => e?.isDirectory) || fichiers.some((f) => /\.zip$/i.test(f.name) || (TEXTE.test(f.name) && aUnIdNotion(f.name)))
  if (!pourNous || !etat.espace) return
  evenement.preventDefault()
  lireDepot(fichiers, entrees)
    .then(async ({ nom, fichiers: lus }) => ouvrirApercu(nom, await allegerImages(lus)))
    .catch((erreur) => toast(tr('Import impossible. {erreur}', { erreur: erreur?.message ?? erreur })))
})
