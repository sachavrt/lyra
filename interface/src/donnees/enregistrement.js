// Écriture de l'espace vers la coque, avec file d'attente.
import { un, afficherErreur } from '../outils.js'
import { etat } from '../etat.js'
import { appeler } from '../pont.js'
import { chiffrerNote } from '../chiffrement.js'
import { texteDisque, suivreSauvegardes, marquerAvantVerrou } from './horsia.js'
import { tr } from '../i18n.js'
import { dater } from '../univers/filtres.js'

let minuterieEcriture

let fileEcriture = Promise.resolve()

let aEcrire = !1

export function enregistrer(t = !1) {
  dater(etat.espace.notes) // date de création (`created`) de toute note qui n'en a pas : univers/filtres.js
  if (
    (clearTimeout(minuterieEcriture),
    (aEcrire = !0),
    un('#saved') && (un('#saved').textContent = tr('Enregistrement…')),
    t)
  )
    return ecrireMaintenant()
  minuterieEcriture = setTimeout(ecrireMaintenant, 320)
}

export function ecrireMaintenant() {
  if ((clearTimeout(minuterieEcriture), !aEcrire)) return fileEcriture
  aEcrire = !1
  // Les notes « Hors IA » partent chiffrées avec la clé d'appareil (donnees/horsia.js).
  let t = texteDisque()
  return (
    (fileEcriture = fileEcriture
      .then(() => appeler('write', t))
      .then(
        () => (
          afficherErreur(''),
          !aEcrire && un('#saved') && (un('#saved').textContent = tr('Enregistré sur ce Mac')),
          suivreSauvegardes(),
          !0
        ),
      )
      .catch(
        (e) => (
          (aEcrire = !0),
          afficherErreur(
            tr('Échec de l’enregistrement. Exportez une sauvegarde dans les réglages. {erreur}', { erreur: String(e) }),
          ),
          !1
        ),
      )),
    fileEcriture
  )
}

export function noteModifiee() {
  // Une note d'avant la 2.3 n'a pas de date de création : elle prend sa dernière modification d'avant celle-ci
  // (y compris une note déverrouillée, dont la date repart alors dans le chiffré).
  etat.note.created === undefined && Number.isFinite(etat.note.edited) && (etat.note.created = etat.note.edited)
  ;((etat.note.edited = Date.now()),
    delete etat.note.demo,
    etat.cleNote &&
      (etat.espace.notes[etat.espace.notes.findIndex((t) => t.id === etat.note.id)] = chiffrerNote(
        marquerAvantVerrou(etat.note),
        etat.cleNote,
      )),
    enregistrer())
}

export function oublierCle() {
  etat.cleNote && (etat.cleNote.key.fill(0), (etat.cleNote = null), (etat.note = null), ecrireMaintenant())
}
