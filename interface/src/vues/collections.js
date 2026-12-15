// Création et modification d'une collection.
import { COULEURS } from '../donnees/exemples.js'
import { bouton, boutonIcone, champ } from '../outils.js'
import { etat } from '../etat.js'
import { ouvrirFenetre } from './fenetre.js'
import { pastilles } from '../reglages.js'
import { interrupteurCollection } from './horsia.js'
import { tr } from '../i18n.js'

export let collectionEditee

export function ouvrirCollection(t) {
  ;((collectionEditee = t?.id),
    (etat.couleurChoisie = t?.color || COULEURS[etat.espace.folders.length % COULEURS.length]),
    ouvrirFenetre(
      t ? tr('Modifier la collection') : tr('Nouvelle collection'),
      champ('fname', tr('Nom de la collection'), t?.name, 'maxlength="40"') +
        pastilles(etat.couleurChoisie) +
        (t ? interrupteurCollection(t) : '') +
        '<div class="actions">' +
        (t
          ? boutonIcone('dropfolder', 'Trash2', tr('Retirer la collection')) +
            // Espace IA : envoyer toutes les notes de la collection dans un projet.
            boutonIcone('iaCollectionVersProjet', 'MoveRight', tr('Déplacer ses notes vers un projet…'))
          : '') +
        bouton('folderSave', '', tr('Enregistrer'), 'primary push') +
        '</div>',
      '',
      'folder',
    ))
}
