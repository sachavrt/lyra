// Coque simulée pour l'écran de récupération : un fichier de notes (sain, abîmé ou absent), un dossier de
// sauvegardes, et le relevé des actes reçus. Injectée dans la page avant ses scripts.
// Sa configuration arrive par localStorage.lyra, où le banc pose d'habitude l'espace :
//   { fichier: texte | null, erreurLecture, sauvegardes: { nom: texte }, precedente, sansListe, echecCopie, gonfler }
// Tout est synthétique. La vraie coque fait de même (SpaceFile, Backups, BackupEditor), avec ses tests Swift.
export function fausseCoqueRecuperation() {
  const config = JSON.parse(localStorage.lyra || '{}')
  localStorage.removeItem('lyra')
  let fichier = config.fichier ?? null
  // Un très gros espace, fabriqué ici : le texte ne passerait pas par localStorage.
  if (config.gonfler) {
    const espace = JSON.parse(fichier)
    espace.notes[0].body = '<p>' + 'x'.repeat(config.gonfler) + '</p>'
    fichier = JSON.stringify(espace)
  }
  const coque = (window.__coque = { fichier, sauvegardes: { ...(config.sauvegardes || {}) }, actes: [], ecritures: [] })
  const JOUR = 'espace-2026-12-13'
  window.webkit = {
    messageHandlers: {
      lyra: {
        postMessage: async ({ act, data, name }) => {
          coque.actes.push(act + (name ? ':' + name : ''))
          if (act === 'read') {
            if (config.erreurLecture) throw new Error(config.erreurLecture)
            return coque.fichier ?? ''
          }
          if (act === 'write') {
            if (!Array.isArray(JSON.parse(data).notes)) throw new Error('Écriture refusée')
            // Comme la vraie coque : la copie du jour, s'il n'y en a pas encore, avant de remplacer le fichier.
            if (coque.fichier !== null && !Object.keys(coque.sauvegardes).some((nom) => nom.startsWith(JOUR))) coque.sauvegardes[JOUR + '-100000.json'] = coque.fichier
            coque.fichier = data
            coque.ecritures.push(data)
            return 'ok'
          }
          if (act === 'sauvegardesLister') {
            if (config.sansListe) throw new Error('Commande inconnue')
            return JSON.stringify(Object.keys(coque.sauvegardes).sort())
          }
          if (act === 'sauvegardeLire') {
            if (!(name in coque.sauvegardes)) throw new Error('Copie inconnue')
            return coque.sauvegardes[name]
          }
          if (act === 'sauvegarder') {
            if (config.echecCopie) throw new Error('Copie impossible')
            if (coque.fichier !== null) coque.sauvegardes[JOUR + '-100001-' + name + '.json'] = coque.fichier
            return 'ok'
          }
          if (act === 'info') return JSON.stringify({ coque: '2.1.0', interface: '2.3.4', format: 2, precedente: config.precedente || null, historique: [] })
          if (act === 'majChercher') return ''
          if (act === 'depotLister') return '[]'
          if (act === 'cleAppareil') throw new Error('Commande inconnue')
          return 'ok'
        },
      },
    },
  }
}
