// Réglages → Données : le dossier de secours. La coque (2.4.0) y dépose chaque jour une copie de l'espace, dans un
// dossier que l'utilisateur choisit ; éteint tant qu'il n'a rien choisi. Si ce dossier est synchronisé, c'est le seul
// chemin par lequel des notes quittent le Mac : l'écran le dit avant le choix.
// Une coque plus ancienne ne connaît pas ces actes et ne les annonce pas : la section reste alors vide.
import { appeler, pontNatif } from '../pont.js'
import { echapper, bouton, un, toast } from '../outils.js'
import { tr, localeDates } from '../i18n.js'

const ACTES = ['secoursChoisir', 'secoursArreter', 'secoursMaintenant']

// La réponse de la coque, remise d'aplomb : jamais de « undefined » ni de date inventée à l'écran.
function lire(texte) {
  const r = JSON.parse(texte)
  if (!r || typeof r !== 'object') throw new Error('secours')
  return {
    visible: true,
    dossier: typeof r.dossier == 'string' && r.dossier ? r.dossier : null,
    derniere: typeof r.derniere == 'string' && /^\d{4}-\d\d-\d\d$/.test(r.derniere) ? r.derniere : null,
    copies: Number.isInteger(r.copies) && r.copies > 0 ? r.copies : 0,
    erreur: typeof r.erreur == 'string' && r.erreur ? r.erreur : null,
  }
}

// L'état du dossier de secours. Hors de l'app, sur une coque qui ne l'annonce pas, ou si elle répond mal : rien à montrer.
export async function etatSecours({ natif = !!pontNatif, appel = appeler } = {}) {
  if (!natif) return { visible: false }
  try {
    if (JSON.parse(await appel('info')).secours !== true) return { visible: false }
    return lire(await appel('secoursInfo'))
  } catch {
    return { visible: false }
  }
}

// Choisir un dossier, copier maintenant, arrêter : le nouvel état, ou `null` si le panneau de macOS a été annulé.
export async function demanderSecours(acte, { appel = appeler } = {}) {
  if (!ACTES.includes(acte)) throw new Error(acte)
  const reponse = await appel(acte)
  return reponse ? lire(reponse) : null
}

const jour = (date) => new Date(date + 'T12:00:00').toLocaleDateString(localeDates(), { day: 'numeric', month: 'long', year: 'numeric' })

// Ce que la copie ne protège pas : dit avant de choisir, et rappelé tant que c'est allumé.
const misesEnGarde = () =>
  '<p>' +
  tr('Les notes « Hors IA » restent chiffrées dans la copie : elles ne se rouvrent que sur ce Mac, leur clé n’est pas dans la copie.') +
  ' ' +
  tr('Les notes verrouillées n’y sont protégées que par leur code.') +
  '</p>'

export function sectionSecours(e) {
  if (!e?.visible) return ''
  const titre = '<h5>' + tr('Dossier de secours') + '</h5>'
  if (!e.dossier)
    return (
      titre +
      '<p>' +
      tr(
        'Lyra peut déposer chaque jour une copie de tes notes dans un dossier de ton choix. Si ce dossier est synchronisé (iCloud Drive ou un autre service), la copie quitte ton Mac.',
      ) +
      '</p>' +
      misesEnGarde() +
      bouton('secoursChoisir', 'Folder', tr('Choisir un dossier…'), 'nav')
    )
  return (
    titre +
    '<p>' +
    tr('Une copie de tes notes est déposée chaque jour dans ce dossier :') +
    '<br>' +
    echapper(e.dossier) +
    '</p><p>' +
    (e.derniere ? tr('Dernière copie : {date}', { date: jour(e.derniere) }) : tr('Aucune copie pour l’instant.')) +
    (e.copies ? ' · ' + (e.copies === 1 ? tr('1 copie dans ce dossier') : tr('{n} copies dans ce dossier', { n: e.copies })) : '') +
    '</p>' +
    (e.erreur ? '<p>' + tr('La dernière copie n’a pas pu être faite : {erreur}', { erreur: echapper(e.erreur) }) + '</p>' : '') +
    misesEnGarde() +
    bouton('secoursMaintenant', 'Copy', tr('Copier maintenant'), 'nav') +
    bouton('secoursChoisir', 'Folder', tr('Changer de dossier…'), 'nav') +
    bouton('secoursArreter', 'X', tr('Arrêter les copies'), 'nav')
  )
}

// --- Dans la fenêtre des Réglages ---

const afficher = (e) => un('#secours') && (un('#secours').innerHTML = sectionSecours(e))

// La section se remplit après coup : il faut interroger la coque.
export function remplirSecours() {
  if (!un('#secours')) return
  etatSecours().then(afficher)
}

const FAIT = {
  secoursChoisir: () => tr('Dossier de secours activé'),
  secoursMaintenant: () => tr('Copie faite'),
  secoursArreter: () => tr('Copies arrêtées. Celles déjà faites restent dans le dossier.'),
}

export async function actionSecours(acte) {
  try {
    const e = await demanderSecours(acte)
    // Panneau annulé : rien n'a changé.
    if (!e) return
    afficher(e)
    toast(e.erreur ?? FAIT[acte]())
  } catch (erreur) {
    toast(String(erreur?.message ?? erreur))
  }
}
