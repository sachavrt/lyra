import AppKit
import LyraCore

/// Ce qu'une recherche en ligne a donné.
enum RechercheEnLigne {
    case aJour
    case disponible(String)
    case appRequise(String)
    case injoignable
    case refusee(String)

    /// La réponse de l'acte `majEnLigne`.
    var json: String {
        struct Reponse: Encodable { let etat: String; var version: String?; var raison: String? }
        switch self {
        case .aJour: return Bridge.json(Reponse(etat: "aJour"))
        case .disponible(let v): return Bridge.json(Reponse(etat: "disponible", version: v))
        case .appRequise(let v): return Bridge.json(Reponse(etat: "appRequise", version: v))
        case .injoignable: return Bridge.json(Reponse(etat: "injoignable"))
        case .refusee(let raison): return Bridge.json(Reponse(etat: "refusee", raison: raison))
        }
    }

    var pourJournal: String {
        switch self {
        case .aJour: return "a-jour"
        case .disponible(let v): return "disponible \(v)"
        case .appRequise(let v): return "app-requise \(v)"
        case .injoignable: return "injoignable"
        case .refusee: return "refusee"
        }
    }
}

/// La recherche d'une mise à jour en ligne : seulement quand l'utilisateur la demande, par le menu ou par les Réglages.
extension AppDelegate {
    func installerActesEnLigne() {
        actesDifferes["majEnLigne"] = { [unowned self] _, _, repondre in
            rechercherEnLigne { repondre(.success($0.json)) }
        }
        actes["majOuvrirPage"] = { [unowned self] _, _ in
            ouvrirPageDeTelechargement()
            return "ok"
        }
    }

    func ouvrirPageDeTelechargement() {
        journal("page-de-telechargement")
        if !essai { NSWorkspace.shared.open(Publication.page) }
    }

    /// Les adresses interrogées : celles de GitHub. Un dossier d'essai (LYRA_HOME) peut en donner d'autres par
    /// LYRA_PUBLICATION, pour un essai sans réseau ; le vrai dossier de Lyra n'interroge que GitHub.
    private var adresses: (annonce: URL, paquet: (Version) -> URL) {
        if !chemins.reel, let base = ProcessInfo.processInfo.environment["LYRA_PUBLICATION"].flatMap({ URL(string: $0) }) {
            return (base.appendingPathComponent("lyra-update.json"), { base.appendingPathComponent("Lyra-interface-\($0).json") })
        }
        return (Publication.annonce, Publication.paquet)
    }

    /// Interroge la publication hors du fil principal, puis rend le résultat sur le fil principal.
    /// Une seule recherche à la fois : une seconde demande (le menu et les Réglages en même temps) attend le résultat
    /// de la première au lieu de télécharger le même paquet en parallèle.
    func rechercherEnLigne(_ suite: @escaping (RechercheEnLigne) -> Void) {
        if attentesEnLigne != nil { attentesEnLigne?.append(suite); return }
        attentesEnLigne = [suite]
        journal("en-ligne recherche")
        let actuelle = versions.actuelle, updater = misesAJour, adresses = adresses
        DispatchQueue.global(qos: .userInitiated).async {
            let resultat: RechercheEnLigne
            do {
                switch try Publication.chercher(actuelle: actuelle, coque: Coque.version, updater: updater,
                                                annonce: adresses.annonce, paquet: adresses.paquet, telecharger: { adresse, max in
                    // Une annonce absente (la dernière version publiée n'en a pas) n'est pas une panne de réseau.
                    do { return try Reseau.telecharger(adresse, max: max) }
                    catch Reseau.Erreur.reponse(404) where adresse == adresses.annonce { throw PublicationError.rienDePublie }
                }) {
                case .aJour: resultat = .aJour
                case .disponible(let v): resultat = .disponible(v)
                case .appRequise(let v): resultat = .appRequise(v)
                }
            } catch let erreur as UpdateError {
                resultat = .refusee(erreur.raison(.courante))
            } catch PublicationError.annonceIllisible {
                resultat = .refusee(Texte.majAnnonceIllisible.texte())
            } catch PublicationError.rienDePublie {
                resultat = .aJour
            } catch {
                resultat = .injoignable
            }
            DispatchQueue.main.async { [self] in
                let attentes = attentesEnLigne ?? []
                attentesEnLigne = nil
                attentes.forEach { $0(resultat) }
            }
        }
    }

    /// Par le menu, quand aucune mise à jour n'attend sur le Mac : « Lyra est à jour », et la recherche en ligne est proposée.
    func proposerRechercheEnLigne() {
        let version = versions.actuelle?.description ?? Coque.version.description
        if essai { return journal("alerte \(Texte.aJour.texte(["version": version]))") }
        let alerte = NSAlert()
        alerte.messageText = Texte.aJour.texte(["version": version])
        alerte.informativeText = Texte.majEnLigneDetail.texte()
        alerte.addButton(withTitle: Texte.boutonChercherEnLigne.texte())
        alerte.addButton(withTitle: Texte.menuFermer.texte())
        guard alerte.runModal() == .alertFirstButtonReturn else { return }
        rechercherEnLigne { [self] resultat in
            switch resultat {
            case .aJour:
                alerter(Texte.aJour.texte(["version": version]), "")
            case .disponible:
                if let (_, manifeste) = misesAJour.disponible() { proposerInstallation(manifeste) }
            case .appRequise(let nouvelle):
                let annonce = NSAlert()
                annonce.messageText = Texte.majDisponible.texte(["version": nouvelle])
                annonce.informativeText = Texte.majAppRequiseDetail.texte()
                annonce.addButton(withTitle: Texte.boutonOuvrirPage.texte())
                annonce.addButton(withTitle: Texte.boutonPlusTard.texte())
                if annonce.runModal() == .alertFirstButtonReturn { ouvrirPageDeTelechargement() }
            case .injoignable:
                alerter(Texte.majInjoignableTitre.texte(), Texte.majInjoignableDetail.texte())
            case .refusee(let raison):
                alerter(Texte.majNonInstallee.texte(), Texte.majRefusee.texte(["raison": raison]))
            }
        }
    }
}
