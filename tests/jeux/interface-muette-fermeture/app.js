// Interface d'essai : elle démarre, mais à la fermeture elle dit « j'enregistre » et ne répond jamais.
window.quitLyra = () => true
window.webkit.messageHandlers.lyra.postMessage({ act: 'ready', data: '2.0.1', name: '' })
