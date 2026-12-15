// « Hors IA » à l'écran : interrupteur d'une note et d'une collection, pastille, message après activation,
// note indisponible quand la clé d'appareil manque. Le chiffrement est dans ../horsia.js, la clé dans ../donnees/horsia.js.
import { ACTIONS, allerA, rouvrirNote } from './navigation.js'
import { ouvrirFenetre, fermerFenetre, confirmer } from './fenetre.js'
import { dessinerVolet } from './volet.js'
import { un, icone, bouton, echapper, toast } from '../outils.js'
import { etat } from '../etat.js'
import { tr } from '../i18n.js'
import { collectionParId, titreDe } from '../donnees/acces.js'
import { enregistrer, ecrireMaintenant, noteModifiee } from '../donnees/enregistrement.js'
import { obtenirCle, cleConnue, raisonSansCle, suivreSauvegardes, liberer, direRefus } from '../donnees/horsia.js'
import { estHorsIA } from '../horsia.js'

const explication = () => tr('Chiffré sur ce Mac : un autre programme, Claude compris, ne peut pas le lire dans le fichier.')

// Pastille discrète sur la note ouverte et sur sa carte. Vide si la note n'est pas Hors IA.
export function pastilleHorsIA(note) {
  if (!estHorsIA(note, etat.espace)) return ''
  // Sans clé d'appareil, une note Hors IA qui n'est pas déjà chiffrée part en clair : la pastille le dit.
  const enAttente = !note.boxa && !cleConnue()
  return (
    '<small class="horsia" title="' +
    (enAttente ? tr('Clé indisponible : cette note est enregistrée en clair pour l’instant.') : explication()) +
    '">' +
    icone('ShieldCheck', 12) +
    (enAttente ? tr('Hors IA en attente') : tr('Hors IA')) +
    '</small>'
  )
}

const interrupteur = (detail, attributs) =>
  '<label class="pref horsia-choix" title="' +
  explication() +
  '">' +
  icone('ShieldCheck') +
  '<span class="grow">' +
  tr('Hors IA') +
  (detail ? '<small>' + detail + '</small>' : '') +
  '</span><input type="checkbox" ' +
  attributs +
  '></label>'

// Interrupteur du menu « Options » d'une note. Une note Hors IA par sa collection se règle sur la collection.
export function interrupteurHorsIA(note) {
  const collection = collectionParId(note.folder)
  const parCollection = !note.noai && !!collection?.noai
  return interrupteur(
    parCollection ? tr('Par la collection «\xA0{nom}\xA0»', { nom: echapper(collection.name) }) : '',
    'data-horsia' + (estHorsIA(note, etat.espace) ? ' checked' : '') + (parCollection ? ' disabled' : ''),
  )
}

// Interrupteur de « Modifier la collection ». Il prend effet avec « Enregistrer » (collectionEnregistree).
export const interrupteurCollection = (collection) =>
  interrupteur(tr('Toutes ses notes, présentes et futures'), 'id="fnoai"' + (collection.noai ? ' checked' : ''))

document.addEventListener('change', (e) => {
  if (e.target.dataset && 'horsia' in e.target.dataset && etat.note) basculerNote(e.target.checked)
  // La note change de collection : elle peut devenir Hors IA, ou cesser de l'être.
  else if (e.target.id === 'category' && etat.note) {
    un('.bar .horsia')?.remove()
    un('.bar span.cut')?.insertAdjacentHTML('afterend', pastilleHorsIA(etat.note))
  }
})

async function basculerNote(activer) {
  const note = etat.note
  if (!activer)
    return confirmer(
      tr('Retirer «\xA0Hors IA\xA0»'),
      tr('La note sera enregistrée en clair : les autres programmes, Claude compris, pourront de nouveau la lire.'),
      tr('Retirer'),
      () => {
        liberer(note.id)
        delete note.noai
        noteModifiee()
        ecrireMaintenant()
        rouvrirNote()
        toast(estHorsIA(note, etat.espace) ? tr('Toujours Hors IA par sa collection') : tr('Hors IA retiré'))
      },
    )
  if (!(await obtenirCle())) return sansCle()
  if (etat.note !== note) return
  note.noai = true
  noteModifiee()
  const ecrit = await ecrireMaintenant()
  const bilan = ecrit ? await suivreSauvegardes() : null
  if (etat.note === note) rouvrirNote()
  if (ecrit)
    messageActivation(
      tr(
        'Cette note est maintenant chiffrée sur ce Mac. Lyra l’ouvre comme avant, sans code ; un autre programme, Claude compris, ne peut plus la lire dans le fichier.',
      ),
      bilan,
    )
}

// Appelée par « Enregistrer » dans « Modifier la collection », avant que la fenêtre ne se ferme.
export function collectionEnregistree(collection) {
  const voulu = un('#fnoai')?.checked
  if (voulu === undefined || voulu === !!collection.noai) return
  if (voulu) return void activerCollection(collection)
  liberer(...etat.espace.notes.filter((note) => note.folder === collection.id && !note.noai).map((note) => note.id))
  delete collection.noai
  toast(tr('Hors IA retiré de la collection'))
}

async function activerCollection(collection) {
  if (!(await obtenirCle())) return sansCle()
  if (!collectionParId(collection.id)) return
  collection.noai = true
  enregistrer()
  const ecrit = await ecrireMaintenant()
  const bilan = ecrit ? await suivreSauvegardes() : null
  if (!etat.galaxie) etat.note ? rouvrirNote() : allerA(etat.vue, etat.collectionOuverte)
  const notes = etat.espace.notes.filter((n) => n.folder === collection.id).length
  const nom = echapper(collection.name)
  if (ecrit)
    messageActivation(
      notes > 1
        ? tr(
            'Les {n} notes de «\xA0{nom}\xA0» sont maintenant chiffrées sur ce Mac, et celles que tu y ajouteras le seront aussi. Lyra les ouvre comme avant, sans code ; un autre programme, Claude compris, ne peut plus les lire dans le fichier.',
            { n: notes, nom },
          )
        : notes
          ? tr(
              'La note de «\xA0{nom}\xA0» est maintenant chiffrée sur ce Mac, et celles que tu y ajouteras le seront aussi. Lyra les ouvre comme avant, sans code ; un autre programme, Claude compris, ne peut plus les lire dans le fichier.',
              { nom },
            )
          : tr(
              'La collection «\xA0{nom}\xA0» est maintenant Hors IA : les notes que tu y ajouteras seront chiffrées sur ce Mac. Lyra les ouvrira comme les autres, sans code ; un autre programme, Claude compris, ne pourra pas les lire dans le fichier.',
              { nom },
            ),
      bilan,
    )
}

// Retirer une collection Hors IA ne doit pas rendre ses notes lisibles en silence : elles gardent la marque.
export function garderHorsIA(idCollection) {
  if (collectionParId(idCollection)?.noai)
    for (const note of etat.espace.notes) if (note.folder === idCollection) note.noai = true
}

const noms = (liste) => echapper(liste.join(', '))

function phraseSauvegardes(bilan) {
  // Pas de passe : ce contenu n'a jamais été enregistré en clair, aucune copie n'est à traiter.
  if (!bilan) return ''
  const { copies, reecrites, echecs, illisibles } = bilan
  return (
    '<p>' +
    (reecrites > 1
      ? tr(
          'Dans le dossier de sauvegardes de Lyra, {n} copies sur {total} contenaient ce texte en clair : elles ont été réécrites, chiffrées.',
          { n: reecrites, total: copies },
        )
      : reecrites
        ? tr(
            'Dans le dossier de sauvegardes de Lyra, 1 copie sur {total} contenait ce texte en clair : elle a été réécrite, chiffrée.',
            { total: copies },
          )
        : copies > 1
          ? tr(
              'Le dossier de sauvegardes de Lyra a été vérifié ({n} copies) : ce texte n’y figure nulle part en clair.',
              { n: copies },
            )
          : copies
            ? tr(
                'Le dossier de sauvegardes de Lyra a été vérifié (1 copie) : ce texte n’y figure nulle part en clair.',
              )
            : tr('Le dossier de sauvegardes de Lyra ne contient encore aucune copie.')) +
    '</p>' +
    (echecs.length
      ? '<p class="bad">' +
        (echecs.length > 1
          ? tr('{n} copies n’ont pas pu être réécrites ({noms}). Lyra réessaiera au prochain lancement.', {
              n: echecs.length,
              noms: noms(echecs),
            })
          : tr('1 copie n’a pas pu être réécrite ({noms}). Lyra réessaiera au prochain lancement.', {
              noms: noms(echecs),
            })) +
        '</p>'
      : '') +
    (illisibles.length
      ? '<p class="bad">' +
        (illisibles.length > 1
          ? tr('{n} copies illisibles, non vérifiées ({noms}).', { n: illisibles.length, noms: noms(illisibles) })
          : tr('1 copie illisible, non vérifiée ({noms}).', { noms: noms(illisibles) })) +
        '</p>'
      : '')
  )
}

// Après l'activation : ce qui est fait, et ce que Lyra ne peut pas traiter.
function messageActivation(fait, bilan) {
  ouvrirFenetre(
    tr('Hors IA activé'),
    '<p>' +
      fait +
      '</p>' +
      phraseSauvegardes(bilan) +
      '<h5>' +
      tr('Ce que Lyra ne peut pas traiter') +
      '</h5><ul class="horsia-limites">' +
      '<li>' +
      tr('Tes exports Notion et tes exports en Markdown : si ce texte y figure, il y reste en clair.') +
      '</li>' +
      '<li>' +
      // Le nom du bouton de Réglages → Données, tel qu'il s'affiche dans la langue courante.
      tr(
        'Les sauvegardes rangées ailleurs que dans le dossier de Lyra : fichiers créés par «\xA0{action}\xA0», copies dans Documents ou sur un autre disque, Time Machine.',
        { action: tr('Sauvegarder tout l’espace') },
      ) +
      '</li>' +
      '</ul><p>' +
      tr(
        'La clé reste sur ce Mac, dans le Trousseau. Sans elle, ce contenu ne peut être relu nulle part ailleurs. Si une fenêtre du Trousseau demande cette clé pour un autre programme, refuse : il pourrait alors lire ces notes.',
      ) +
      '</p>' +
      '<div class="actions">' +
      bouton('close', '', tr('Compris'), 'primary') +
      '</div>',
  )
}

// La clé d'appareil n'a pas pu être obtenue : rien n'est changé.
function sansCle() {
  ouvrirFenetre(
    tr('Hors IA indisponible'),
    '<p>' +
      echapper(raisonSansCle()) +
      '</p><p>' +
      tr('Rien n’a été modifié.') +
      '</p><div class="actions">' +
      bouton('close', '', tr('Fermer'), 'primary') +
      '</div>',
  )
}

// Ouverture d'une note restée chiffrée : on explique, on ne montre ni ne modifie rien.
export function noteIndisponible(note) {
  const cleManquante = !cleConnue()
  // Déclarée ici, à l'usage : ce module est chargé avant navigation.js, ACTIONS n'existe pas encore à l'import.
  ACTIONS['horsiaReessayer'] = reessayer
  ouvrirFenetre(
    titreDe(note),
    '<p>' +
      (cleManquante
        ? tr('Ce contenu est chiffré avec la clé de cet appareil, et Lyra n’a pas pu l’obtenir.')
        : tr('La clé de cet appareil n’ouvre pas ce contenu : il a été chiffré avec une autre clé.')) +
      '</p>' +
      (cleManquante && raisonSansCle() ? '<p class="bad">' + echapper(raisonSansCle()) + '</p>' : '') +
      '<p>' +
      tr('Il reste intact dans ton espace, tel quel, et se rouvrira quand sa clé sera disponible.') +
      '</p><div class="actions">' +
      bouton('close', '', tr('Fermer'), 'soft') +
      (cleManquante ? bouton('horsiaReessayer', 'KeyRound', tr('Réessayer'), 'primary') : '') +
      '</div>',
  )
}

async function reessayer() {
  fermerFenetre()
  if (!(await obtenirCle())) toast(raisonSansCle())
}

// Sans clé, le filet a renvoyé d'où elles venaient des notes entrées dans une collection Hors IA (donnees/horsia.js).
// L'annonce arrive au milieu d'une écriture : l'écran se redessine juste après, pas pendant.
document.addEventListener('lyra:horsia-refoulees', (e) =>
  setTimeout(() => {
    if (etat.note) (dessinerVolet(), rouvrirNote())
    else if (!etat.genreFenetre && !etat.galaxie) allerA(etat.vue, etat.collectionOuverte)
    direRefus(e.detail)
  }),
)

// La clé vient d'arriver et des notes se sont ouvertes sur place (donnees/horsia.js) : on redessine.
document.addEventListener('lyra:horsia-ouvertes', () => {
  if (etat.note) dessinerVolet()
  else if (!etat.genreFenetre) allerA(etat.vue, etat.collectionOuverte)
  toast(tr('Notes Hors IA disponibles'))
})
