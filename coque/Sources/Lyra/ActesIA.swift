import AppKit
import LyraCore

/// Actes du pont pour l'espace IA : la boîte de dépôt et les vrais fichiers d'un projet (onglet Structure).
/// Toute la logique, garde-fous compris, est dans LyraCore (`Depot`, `ProjectFiles`) ; ici on ne fait que traduire
/// les messages de l'interface. Une erreur levée arrive à l'interface comme un refus, avec son message.
extension AppDelegate {
    /// Ce que l'interface envoie dans `data`, en JSON. Chaque acte n'en lit que les champs qui le concernent.
    private struct Demande: Decodable {
        var racines: Racines?
        var chemin: String?
        var texte: String?
        var empreinte: String?
        var categorie: String?
        var racine: String?
        var nom: String?
        var version: String?
        var issue: String?
        var raison: String?
    }

    private struct ReponseEcriture: Encodable {
        var empreinte: String
        var conflit: Bool?
        var texte: String?
    }

    private struct Cree: Encodable { let chemin: String }
    private struct Texte: Encodable { let texte: String }

    func installerActesIA() {
        let depot = Depot(paths: chemins)
        let fichiers = ProjectFiles(paths: chemins)
        let essai = ProcessInfo.processInfo.environment["LYRA_ESSAI"] != nil || ProcessInfo.processInfo.environment["LYRA_ESSAI_ACTION"] != nil

        func lire(_ data: String) throws -> Demande { try JSONDecoder().decode(Demande.self, from: Data(data.utf8)) }

        // --- Boîte de dépôt ---
        actes["depotLister"] = { _, _ in Bridge.json(depot.lister()) }
        actes["depotLire"] = { _, nom in try depot.lire(nom) }
        actes["depotRanger"] = { [unowned self] data, _ in
            let d = try lire(data)
            let accepte = d.issue == "traite"
            try depot.ranger(d.nom ?? "", accepte: accepte, raison: d.raison ?? "")
            journal(accepte ? "depot-traite" : "depot-refuse")
            return "ok"
        }

        // --- Fichiers de structure d'un projet ---
        actes["projetFichiers"] = { data, _ in Bridge.json(fichiers.lister(try lire(data).racines ?? Racines())) }
        actes["projetFichierLire"] = { data, _ in
            let d = try lire(data)
            return Bridge.json(try fichiers.lire(d.chemin ?? "", racines: d.racines ?? Racines()))
        }
        actes["projetFichierEcrire"] = { [unowned self] data, _ in
            let d = try lire(data)
            switch try fichiers.ecrire(d.chemin ?? "", texte: d.texte ?? "", empreinteLue: d.empreinte ?? "", racines: d.racines ?? Racines()) {
            case .ecrit(let empreinte):
                journal("fichier-ecrit")
                return Bridge.json(ReponseEcriture(empreinte: empreinte))
            case .conflit(let texte, let empreinte):
                journal("fichier-conflit")
                return Bridge.json(ReponseEcriture(empreinte: empreinte, conflit: true, texte: texte))
            }
        }
        actes["projetFichierCreer"] = { [unowned self] data, _ in
            let d = try lire(data)
            guard let categorie = Categorie(rawValue: d.categorie ?? "") else { throw ProjectFilesError.typeRefuse }
            let chemin = try fichiers.creer(categorie, nom: d.nom ?? "", dans: d.racine ?? "", racines: d.racines ?? Racines())
            journal("fichier-cree \(categorie.rawValue)")
            return Bridge.json(Cree(chemin: chemin))
        }
        actes["projetFichierVersions"] = { data, _ in
            let d = try lire(data)
            return Bridge.json(try fichiers.versions(d.chemin ?? "", racines: d.racines ?? Racines()))
        }
        actes["projetFichierVersion"] = { data, _ in
            let d = try lire(data)
            return Bridge.json(Texte(texte: try fichiers.lireVersion(d.chemin ?? "", version: d.version ?? "", racines: d.racines ?? Racines())))
        }
        actes["projetEmplacements"] = { dossier, _ in Bridge.json(fichiers.emplacementsHabituels(dossier)) }

        // --- Ouvrir hors de Lyra ---
        // Le dossier d'un projet, dans le Finder. Mêmes refus que pour un emplacement de structure.
        actes["projetOuvrirDossier"] = { dossier, _ in
            switch fichiers.examiner(dossier) {
            case .failure(let refus): return refus.raison
            case .success(let reel):
                // Montrer, pas ouvrir : « ouvrir » un dossier qui est une application la lancerait.
                if !essai { NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: reel, isDirectory: true)]) }
                return "ok"
            }
        }
        // Un lien de projet : Lyra ne se connecte à rien, elle le confie au navigateur par défaut.
        actes["ouvrirLien"] = { adresse, _ in
            guard let url = URL(string: adresse), let schema = url.scheme?.lowercased(), ["http", "https"].contains(schema), url.host != nil else {
                // `LyraCore.Texte` : la table des textes de la coque, pas la réponse `Texte` de ce fichier.
                return LyraCore.Texte.lienRefuse.texte()
            }
            if !essai { NSWorkspace.shared.open(url) }
            return "ok"
        }
    }
}
