import Foundation
import LyraCore

/// Actes du pont pour « Hors IA » : la clé d'appareil, et les copies de sauvegarde à réécrire.
extension AppDelegate {
    func installerActesHorsIA() {
        // Le Trousseau ne sert qu'au vrai dossier de Lyra. Un dossier d'essai (LYRA_HOME) garde sa clé dans un fichier
        // chez lui : le mode d'essai n'affiche ainsi aucune fenêtre, et surtout personne ne peut faire travailler la
        // vraie clé sur un dossier qu'il a préparé.
        let coffre: KeyStore = chemins.reel && !essai ? KeychainKeyStore() : FileKeyStore(dossier: chemins.racine)
        let copies = BackupEditor(paths: chemins)

        // La clé d'appareil, en base64. L'interface ne la demande que s'il existe une note Hors IA ou quand on en
        // crée une : quelqu'un qui n'utilise pas la fonction ne voit jamais de fenêtre du Trousseau.
        // Tant que macOS attend une réponse à l'écran, l'acte répond « attente » et l'interface rappelle : le fil
        // principal reste libre. La clé ne va jamais au journal. Si le Trousseau refuse, l'erreur part à l'interface.
        let demande = KeyRequest(coffre: coffre)
        actes["cleAppareil"] = { [unowned self] rappel, _ in
            // Première demande : on laisse au Trousseau le temps de répondre s'il n'a rien à afficher. Rappels : aucune attente.
            guard case .cle(let cle) = try demande.reponse(patience: rappel.isEmpty ? 0.25 : 0) else { return "attente" }
            journal("cle-appareil fournie")
            return cle.base64EncodedString()
        }
        // Les copies de `sauvegardes/` : noms (tableau JSON), lecture, réécriture d'une copie existante.
        actes["sauvegardesLister"] = { _, _ in Bridge.json(copies.noms()) }
        actes["sauvegardeLire"] = { _, nom in try copies.lire(nom) }
        actes["sauvegardeReecrire"] = { [unowned self] contenu, nom in
            try copies.reecrire(nom, contenu: contenu)
            journal("sauvegarde-reecrite \(nom)")
            return "ok"
        }
    }
}
