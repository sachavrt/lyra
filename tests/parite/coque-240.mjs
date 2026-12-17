// Coque simulée pour ce que la coque 2.4.0 ajoute aux Réglages : la recherche de mise à jour en ligne et le dossier
// de secours. Injectée dans la page avant ses scripts. Sa configuration arrive par localStorage.lyra :
//   { fichier: texte de l'espace, coque: '2.4.0' | '2.2.0', enLigne: [réponses successives à majEnLigne],
//     delai: ms avant chaque réponse en ligne, paquet: manifeste rendu par majChercher après un téléchargement,
//     secours: état de départ, choix: état rendu par secoursChoisir ('' : panneau annulé) }
// Une coque « 2.2.0 » ne connaît aucun de ces actes et ne les annonce pas, comme la vraie. Tout est synthétique.
export function fausseCoque240() {
  const config = JSON.parse(localStorage.lyra || '{}')
  localStorage.removeItem('lyra')
  const recente = (config.coque ?? '2.4.0') === '2.4.0'
  const ETEINT = { dossier: null, derniere: null, copies: 0, erreur: null }
  const coque = (window.__coque = { fichier: config.fichier, actes: [], secours: config.secours ?? ETEINT, paquet: null })
  const enLigne = [...(config.enLigne || [])]
  const inconnue = () => {
    throw new Error('Commande inconnue')
  }
  window.webkit = {
    messageHandlers: {
      lyra: {
        postMessage: async ({ act, data }) => {
          coque.actes.push(act)
          if (act === 'read') return coque.fichier ?? ''
          if (act === 'write') return ((coque.fichier = data), 'ok')
          if (act === 'info')
            return JSON.stringify({
              coque: config.coque ?? '2.4.0', interface: '2.4.0', format: 2, precedente: null, historique: [],
              ...(recente ? { enLigne: true, secours: true } : {}),
            })
          if (act === 'majChercher') return coque.paquet ? JSON.stringify(coque.paquet) : ''
          if (act === 'majEnLigne') {
            if (!recente) inconnue()
            await new Promise((suite) => setTimeout(suite, config.delai ?? 0))
            const reponse = enLigne.shift() ?? { etat: 'aJour' }
            if (reponse.etat === 'disponible') coque.paquet = config.paquet
            return JSON.stringify(reponse)
          }
          if (act === 'majOuvrirPage') return recente ? 'ok' : inconnue()
          if (act === 'secoursInfo') return recente ? JSON.stringify(coque.secours) : inconnue()
          if (act === 'secoursChoisir') {
            if (!recente) inconnue()
            if (config.choix === '') return ''
            return JSON.stringify((coque.secours = config.choix))
          }
          if (act === 'secoursMaintenant') {
            if (!recente) inconnue()
            return JSON.stringify((coque.secours = { ...coque.secours, derniere: '2026-12-13', copies: coque.secours.copies + 1, erreur: null }))
          }
          if (act === 'secoursArreter') return recente ? JSON.stringify((coque.secours = ETEINT)) : inconnue()
          if (act === 'depotLister') return '[]'
          if (act === 'sauvegardesLister') return '[]'
          if (act === 'cleAppareil') inconnue()
          return 'ok'
        },
      },
    },
  }
}
