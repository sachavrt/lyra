import AppKit
import LyraCore

// La langue retenue au dernier lancement vaut tout de suite, avant la première fenêtre et la première alerte.
// Rien de retenu encore : celle de l'espace déjà présent, s'il y en a un (LangueRetenue.auLancement).
let chemins = Paths()
Langue.courante = LangueRetenue(paths: chemins).auLancement(espace: chemins.espace)

// Les textes que macOS fournit lui-même (boutons des panneaux de fichiers, entrées qu'il ajoute aux menus) suivent
// la langue de l'app plutôt que celle du système. C'est un réglage en mémoire, pour ce lancement seulement : rien
// n'est écrit dans les préférences. Après un changement de langue, ces textes-là suivent au lancement suivant.
do {
    var reglages = UserDefaults.standard.volatileDomain(forName: UserDefaults.argumentDomain)
    reglages["AppleLanguages"] = [Langue.courante.rawValue]
    UserDefaults.standard.setVolatileDomain(reglages, forName: UserDefaults.argumentDomain)
}

let application = NSApplication.shared
let delegue = AppDelegate()
application.delegate = delegue
application.run()
