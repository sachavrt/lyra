// « Hors IA » côté données : la clé d'appareil demandée à la coque, l'espace tel qu'il part sur le disque,
// et les copies de sauvegardes/ à chiffrer quand une note passe Hors IA. Le chiffrement lui-même est dans ../horsia.js.
import { appeler } from '../pont.js'
import { etat } from '../etat.js'
import { tr } from '../i18n.js'
import { toast } from '../outils.js'
import { enregistrer } from './enregistrement.js'
import {
  chiffrerPourDisque,
  dechiffrerDepuisDisque,
  chiffrerSauvegarde,
  cleDepuisBase64,
  estHorsIA,
  conserverProtection,
} from '../horsia.js'

// La clé d'appareil, une fois obtenue. Sans elle (hors de l'app, ou refus du Trousseau), les notes Hors IA restent
// chiffrées en mémoire comme sur le disque, et `raison` dit pourquoi. C'est une fonction : la clé peut être
// demandée avant que la langue de l'espace soit connue, le texte se lit donc au moment où on l'affiche.
let cle = null
let raison = () => ''
let demande = null
// Le dernier espace lu : c'est lui que la clé ouvrira si elle arrive tard.
let dernierLu = null

export const cleConnue = () => !!cle
export const raisonSansCle = () => raison()

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms))

// --- Tant que la clé d'appareil manque, rien n'entre en clair sous Hors IA ---
// Sans clé, une note ne peut pas être chiffrée. Plutôt que de l'écrire en clair sous une étiquette « Hors IA » qui
// mentirait, on refuse le geste qui l'y ferait entrer : elle reste où elle est, lisible et enregistrée comme avant.
// On refuse l'entrée, jamais l'écriture : aucune note n'est retenue ni bloquée.

// Cette collection est Hors IA et la clé manque : rien ne peut y entrer pour l'instant.
export const entreeRefusee = (idCollection) => !cle && !!idCollection && !!etat.espace?.folders.find((c) => c.id === idCollection)?.noai

// Cette note est Hors IA mais restée lisible (écrite en clair avant la 2.3.4, ou marquée par un autre programme) :
// sans clé, la dupliquer ferait une nouvelle note en clair sous Hors IA.
export const copieRefusee = (note) => !cle && !note.boxa && estHorsIA(note, etat.espace)

// Dit le refus, et redemande la clé : si la fenêtre du Trousseau avait été refusée, elle revient et peut être acceptée.
// `genre` : 'creation', 'copie', 'import' (un import entier abandonné), ou le nombre de notes concernées.
export function direRefus(genre = 1) {
  toast(
    genre === 'creation'
      ? tr('Clé Hors IA indisponible : impossible de créer une note dans cette collection pour l’instant.')
      : genre === 'copie'
        ? tr('Clé Hors IA indisponible : une note Hors IA ne peut pas être dupliquée pour l’instant.')
        : genre === 'import'
          ? tr('Clé Hors IA indisponible : rien n’a été importé, car des notes iraient dans une collection Hors IA.')
          : genre > 1
            ? tr('Clé Hors IA indisponible : ces notes ne peuvent pas y entrer pour l’instant.')
            : tr('Clé Hors IA indisponible : cette note ne peut pas y entrer pour l’instant.'),
  )
  obtenirCle()
}

// Y a-t-il quoi que ce soit de Hors IA dans cet espace ? Sinon la clé n'est jamais demandée : quelqu'un qui
// n'utilise pas la fonction ne voit aucune fenêtre du Trousseau.
const concerne = (espace) => espace.notes.some((n) => n.boxa || n.noai) || espace.folders.some((c) => c.noai)

// Demande la clé à la coque. Rend la clé, ou `null` si elle est indisponible (voir raisonSansCle).
// La coque répond « attente » tant que macOS attend une réponse à l'écran : on redemande jusqu'à la réponse.
export function obtenirCle() {
  if (cle) return Promise.resolve(cle)
  return (demande ??= demander().finally(() => (demande = null)))
}

async function demander() {
  try {
    let reponse = await appeler('cleAppareil')
    while (reponse === 'attente') {
      await pause(200)
      reponse = await appeler('cleAppareil', 'rappel')
    }
    cle = cleDepuisBase64(reponse)
    raison = () => (cle ? '' : tr('Hors IA n’est disponible que dans l’app Lyra.'))
  } catch (e) {
    // Le message de la coque est rendu tel quel : elle parle déjà la langue de l'utilisateur.
    const message = e?.message || String(e)
    // Une coque construite avant « Hors IA » ne connaît pas cet acte (et ne parlait que français).
    raison = /Commande inconnue/.test(message)
      ? () =>
          tr(
            'Cette version de l’application ne connaît pas encore Hors IA : il faut mettre à jour l’application elle-même.',
          )
      : () => message
  }
  // La clé arrive alors qu'un espace est déjà ouvert (fenêtre du Trousseau validée tard, ou nouvel essai) :
  // les notes restées chiffrées s'ouvrent sur place.
  if (cle) {
    // Si c'est l'espace affiché qui vient de changer, les vues se redessinent (vues/horsia.js).
    const afficheChange = reveler(etat.espace)
    reveler(dernierLu)
    if (afficheChange) document.dispatchEvent(new CustomEvent('lyra:horsia-ouvertes'))
    if (etat.espace && resteAChiffrer()) enregistrer()
    else if (etat.espace) suivreSauvegardes()
  }
  return cle
}

// Rend en clair, sur place, les notes de cet espace que la clé ouvre. Dit s'il y en avait.
function reveler(espace) {
  if (!cle || !espace?.notes.some((n) => n.boxa)) return false
  espace.notes = dechiffrerDepuisDisque(espace, cle).notes
  return true
}

// Les notes qui sont, ou ont été pendant cette session, en clair sur le disque. Quand l'une d'elles part chiffrée,
// ses anciennes copies de sauvegardes/ sont à chiffrer aussi. (Une note née Hors IA n'y entre jamais.)
const enClairSurDisque = new Set()
// Vrai quand une passe sur les sauvegardes est à faire.
let aTraiter = false
let passe = null
// Vrai entre le moment où des notes partent chiffrées pour la première fois et celui où cette écriture a réussi.
let passageEnRoute = false

// Reste-t-il sur le disque, en clair, une note Hors IA que la clé permet maintenant de chiffrer ? (Note écrite pendant
// que la clé manquait, ou marquée par un autre programme.) Si oui, l'appelant enregistre sans attendre.
export const resteAChiffrer = () =>
  !!cle && etat.espace.notes.some((n) => !n.boxa && enClairSurDisque.has(n.id) && estHorsIA(n, etat.espace))

// À appeler sur un espace qui vient d'être lu (lireEspace) : rend en clair ses notes Hors IA.
// Si la clé manque, elles restent chiffrées, à leur place. Si macOS tarde à répondre (fenêtre du Trousseau à l'écran),
// on n'attend pas : l'espace s'ouvre sans elles, et elles s'ouvriront sur place quand la clé arrivera.
// Les notes qui étaient Hors IA à la dernière lecture ou écriture : elles le restent si elles changent de place.
let protegees = new Set()
// Filet (voir refouler) : l'espace suivi d'une écriture à l'autre, et la collection de chaque note à la dernière écriture.
let suivi = null
let rangements = new Map()
const instantane = (espace) => new Map(espace.notes.map((note) => [note.id, note.folder || '']))

// Filet, sous les refus posés à chaque geste : si, sans clé, une note ordinaire se retrouve quand même dans une
// collection Hors IA (un chemin que personne n'a prévu), elle n'est pas écrite en clair sous Hors IA : elle retourne
// dans la collection qu'elle avait à l'écriture précédente (hors de toute collection si elle vient de naître).
// `avant` : les notes déjà Hors IA à l'écriture précédente ; celles-là ne sont jamais délogées.
function refouler(avant) {
  const refoulees = []
  for (const note of etat.espace.notes) {
    if (note.boxa || note.box || note.noai || avant.has(note.id)) continue
    if (!etat.espace.folders.find((c) => c.id === note.folder)?.noai) continue
    const precedente = rangements.get(note.id) ?? ''
    note.folder = etat.espace.folders.some((c) => c.id === precedente && !c.noai) ? precedente : ''
    refoulees.push(note.id)
  }
  if (!refoulees.length) return
  liberer(...refoulees)
  // L'écran montre encore la note dans la collection : il se redessine et dit le refus (vues/horsia.js).
  document.dispatchEvent(new CustomEvent('lyra:horsia-refoulees', { detail: refoulees.length }))
}

// À appeler quand l'utilisateur retire lui-même « Hors IA » d'une note ou d'une collection : c'est le seul moyen d'en sortir.
export const liberer = (...ids) => ids.forEach((id) => protegees.delete(id))

export async function ouvrirHorsIA(espace) {
  for (const note of espace.notes) if (!note.boxa) enClairSurDisque.add(note.id)
  if (espace.noaiPending) aTraiter = true // une passe sur les sauvegardes a été interrompue : elle reprend
  dernierLu = espace
  // Les notes de cet espace sont prises telles qu'elles sont rangées : le filet ne déloge que ce qui entre ensuite.
  ;((suivi = espace), (rangements = instantane(espace)))
  if (concerne(espace)) {
    await Promise.race([obtenirCle(), pause(1200)])
    reveler(espace)
  }
  for (const id of conserverProtection(espace, new Set())) protegees.add(id)
  return espace
}

// Une note verrouillée par code cache jusqu'à sa collection. Si elle est Hors IA par sa collection, elle prend donc
// la marque elle-même avant d'être verrouillée : sinon elle perdrait le chiffrement par la clé d'appareil et ne
// serait plus protégée que par son code à quatre chiffres.
export function marquerAvantVerrou(note) {
  if (!note.noai && estHorsIA(note, etat.espace)) note.noai = true
  return note
}

// L'espace tel qu'il s'écrit hors de Lyra : notes Hors IA chiffrées. Sert aussi à « Sauvegarder tout l'espace ».
export const texteSauvegarde = () => JSON.stringify(chiffrerPourDisque(etat.espace, cle))

// Le texte à écrire dans espace.json. Repère au passage les notes qui passent de « en clair » à « chiffrée » :
// l'espace porte alors la marque `noaiPending` jusqu'à ce que les sauvegardes soient traitées. Écrite avec la note
// chiffrée, la marque survit à une fermeture de l'app : la passe reprend au lancement suivant.
export function texteDisque() {
  const avant = protegees
  protegees = conserverProtection(etat.espace, protegees)
  // Sans clé, rien n'entre en clair sous Hors IA (sauf si l'espace vient d'être remplacé : on le prend tel quel).
  if (!cle && etat.espace === suivi) refouler(avant)
  ;((suivi = etat.espace), (rangements = instantane(etat.espace)))
  const disque = chiffrerPourDisque(etat.espace, cle)
  let passage = false
  for (const note of disque.notes) {
    if (!note.boxa) enClairSurDisque.add(note.id)
    else if (enClairSurDisque.delete(note.id)) passage = true
  }
  if (passage) {
    aTraiter = true
    passageEnRoute = true
    etat.espace.noaiPending = disque.noaiPending = true
  }
  return JSON.stringify(disque)
}

// Lance la passe sur les sauvegardes s'il y en a une à faire. Rend la promesse du bilan de la passe en cours,
// ou de `null` s'il n'y avait rien à traiter. Appelée après chaque écriture réussie et au démarrage. Ne lève jamais.
export function suivreSauvegardes() {
  if (aTraiter && cle && !passe) passe = traiter().finally(() => (passe = null))
  return passe ?? Promise.resolve(null)
}

// Après une écriture réussie. Si elle a rangé pour la première fois des notes chiffrées, la coque vient peut-être de
// faire la copie du jour à partir du fichier d'avant, donc avec ces notes encore en clair. Une passe lancée plus tôt
// (au démarrage) a lu la liste des copies avant que celle-là n'existe : on en redemande une, qui la verra.
export function apresEcriture() {
  if (passageEnRoute) {
    passageEnRoute = false
    aTraiter = true
  }
  return suivreSauvegardes()
}

// Dans chaque copie de sauvegardes/, chiffre les notes aujourd'hui Hors IA. Bilan : {copies, reecrites, echecs, illisibles}.
// `echecs` : copies que la coque n'a pas pu lire ou réécrire (la marque reste, on réessaiera au prochain lancement).
// `illisibles` : copies qui ne sont pas un espace Lyra (rien à y chiffrer, elles sont seulement signalées).
async function traiter() {
  const bilan = { copies: 0, reecrites: 0, echecs: [], illisibles: [] }
  try {
    do {
      aTraiter = false
      bilan.echecs = []
      bilan.illisibles = []
      const noms = JSON.parse(await appeler('sauvegardesLister'))
      bilan.copies = noms.length
      for (const nom of noms) {
        let texte, chiffree
        try {
          texte = await appeler('sauvegardeLire', '', nom)
        } catch {
          bilan.echecs.push(nom)
          continue
        }
        try {
          chiffree = chiffrerSauvegarde(texte, etat.espace, cle)
        } catch {
          bilan.illisibles.push(nom)
          continue
        }
        if (!chiffree) continue
        try {
          await appeler('sauvegardeReecrire', chiffree.texte, nom)
          bilan.reecrites++
        } catch {
          bilan.echecs.push(nom)
        }
      }
      // Une autre note est passée Hors IA pendant la passe : on recommence, pour elle.
    } while (aTraiter)
  } catch {
    bilan.echecs.push('sauvegardes/')
  }
  if (!bilan.echecs.length && etat.espace.noaiPending) {
    delete etat.espace.noaiPending
    enregistrer()
  }
  return bilan
}
