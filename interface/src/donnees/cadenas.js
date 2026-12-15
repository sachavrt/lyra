// Le cadenas : après trois codes faux, plus aucun essai pendant trente minutes. Le compte est commun à toutes les
// notes verrouillées et rangé dans les réglages de l'espace (`pinEchecs`, `pinJusqua`) : quitter Lyra ou rouvrir
// la note ne le remet pas à zéro. Module pur : l'appelant donne les réglages et l'heure, et enregistre ensuite.
//
// Ce que cela protège : une personne devant le Mac, qui essaierait des codes dans la fenêtre. Pas un programme qui
// lirait le fichier : celui-là n'a pas besoin de la fenêtre.

export const ESSAIS_MAX = 3
export const ATTENTE = 30 * 60e3

const echecs = (prefs) => (Number.isInteger(prefs.pinEchecs) && prefs.pinEchecs > 0 ? prefs.pinEchecs : 0)

// Le temps d'attente qui reste, en millisecondes (0 : on peut essayer). Passé le délai, le compte repart à zéro.
// Si l'horloge du Mac a reculé, l'échéance est ramenée à trente minutes au plus : on n'attend jamais davantage.
export function attenteRestante(prefs, maintenant = Date.now()) {
  const jusqua = prefs.pinJusqua
  if (!Number.isFinite(jusqua)) {
    delete prefs.pinJusqua
    return 0
  }
  if (jusqua <= maintenant) {
    codeJuste(prefs)
    return 0
  }
  if (jusqua - maintenant > ATTENTE) prefs.pinJusqua = maintenant + ATTENTE
  return prefs.pinJusqua - maintenant
}

// Combien d'essais restent avant l'attente.
export const essaisRestants = (prefs) => Math.max(0, ESSAIS_MAX - echecs(prefs))

// Un code faux de plus. Au troisième, l'attente commence.
export function codeFaux(prefs, maintenant = Date.now()) {
  prefs.pinEchecs = echecs(prefs) + 1
  if (prefs.pinEchecs >= ESSAIS_MAX) prefs.pinJusqua = maintenant + ATTENTE
}

// Un code juste (ou la fin de l'attente) : le compte repart à zéro.
export function codeJuste(prefs) {
  delete prefs.pinEchecs
  delete prefs.pinJusqua
}
