import AppKit
import LyraCore

/// L'acte `lang` du pont : l'interface annonce la langue de l'espace, `"en"` ou `"fr"`, au démarrage puis à chaque
/// changement. La coque la retient pour les lancements suivants, refait sa barre des menus tout de suite, et s'en sert
/// pour tout ce qu'elle affiche ou rend ensuite. Tant qu'elle n'a rien reçu, elle parle anglais.
extension AppDelegate {
    func installerActesLangue() {
        actes["lang"] = { [unowned self] valeur, _ in
            // Une valeur inconnue est ignorée : la coque garde sa langue, et l'interface n'a pas d'erreur à traiter.
            guard let langue = langueRetenue.retenir(valeur) else { return "ok" }
            if langue != Langue.courante {
                Langue.courante = langue
                Menus.installer(cible: self, langue: langue)
                journal("langue \(langue.rawValue)")
                if essai { journal("menus \(Menus.titres())") }
            }
            return "ok"
        }
    }
}
