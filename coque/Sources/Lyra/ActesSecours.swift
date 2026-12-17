import AppKit
import LyraCore

/// Actes du pont pour le dossier de secours (Réglages → Données). Chacun rend l'état en JSON :
/// `{"dossier":…,"derniere":"AAAA-MM-JJ","copies":n,"erreur":…}`.
extension AppDelegate {
    func installerActesSecours() {
        actes["secoursInfo"] = { [unowned self] _, _ in Bridge.json(secours.etat()) }
        // Ouvre le panneau de macOS. Rend "" si l'utilisateur annule. En mode d'essai (pas d'écran), le dossier est donné.
        actes["secoursChoisir"] = { [unowned self] donne, _ in
            guard let dossier = essai ? (donne.isEmpty ? nil : URL(fileURLWithPath: donne, isDirectory: true)) : demanderDossierDeSecours() else { return "" }
            try secours.choisir(dossier)
            journal("secours choisi")
            return Bridge.json(secours.etat())
        }
        actes["secoursArreter"] = { [unowned self] _, _ in
            secours.arreter()
            journal("secours arrete")
            return Bridge.json(secours.etat())
        }
        actes["secoursMaintenant"] = { [unowned self] _, _ in
            // Une copie impossible n'est pas une erreur du pont : elle se lit dans l'état rendu.
            _ = try? secours.copier()
            return Bridge.json(secours.etat())
        }
    }

    private func demanderDossierDeSecours() -> URL? {
        let panneau = NSOpenPanel()
        panneau.canChooseDirectories = true
        panneau.canChooseFiles = false
        panneau.canCreateDirectories = true
        panneau.allowsMultipleSelection = false
        panneau.message = Texte.secoursPanneau.texte()
        panneau.prompt = Texte.boutonChoisir.texte()
        return panneau.runModal() == .OK ? panneau.url : nil
    }
}
