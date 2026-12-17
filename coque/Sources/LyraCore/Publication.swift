import Foundation

public enum PublicationError: Error, Equatable {
    /// La réponse ne dit pas lisiblement quelle est la dernière version.
    case annonceIllisible
    /// Rien n'est publié à cette adresse (la dernière version publiée n'annonce pas de mise à jour).
    case rienDePublie
}

/// Où Lyra est publiée, et comment y trouver une version plus récente de l'interface.
///
/// Rien d'automatique : `chercher` n'est appelé que lorsque l'utilisateur demande une recherche en ligne. C'est le seul
/// moment où l'app touche au réseau. Deux adresses fixes, toutes deux chez GitHub ; la réponse ne peut pas en donner
/// d'autre : l'adresse du paquet se déduit du seul numéro de version annoncé. Le paquet téléchargé passe ensuite
/// par la même vérification que n'importe quel paquet (signature, empreintes) : une réponse falsifiée n'installe rien.
public enum Publication {
    /// La page où télécharger l'app elle-même.
    public static let page = URL(string: "https://github.com/sachavrt/lyra/releases/latest")!
    /// La dernière version publiée : `{"version":"2.4.1","coqueMin":"2.4.0"}`.
    public static let annonce = URL(string: "https://github.com/sachavrt/lyra/releases/latest/download/lyra-update.json")!
    public static let tailleAnnonce = 64 * 1024
    public static let taillePaquet = 32 * 1024 * 1024

    /// Le paquet d'une version, publié en un seul fichier.
    public static func paquet(_ version: Version) -> URL {
        URL(string: "https://github.com/sachavrt/lyra/releases/download/v\(version)/Lyra-interface-\(version).json")!
    }

    private struct Annonce: Decodable { let version: String; let coqueMin: String }

    public enum Resultat: Equatable {
        case aJour
        /// Le paquet de cette version est rangé dans `mises-a-jour/`, vérifié : il ne reste qu'à l'installer.
        case disponible(String)
        /// Cette version demande une app plus récente que celle-ci : rien n'a été téléchargé.
        case appRequise(String)
    }

    /// `telecharger(adresse, taille maximale)` rend le contenu d'une adresse, ou lève une erreur.
    public static func chercher(actuelle: Version?, coque: Version, updater: Updater,
                                annonce: URL = Publication.annonce, paquet: (Version) -> URL = Publication.paquet,
                                telecharger: (URL, Int) throws -> Data) throws -> Resultat {
        // Une adresse qui ne répond pas lève telle quelle (« injoignable ») ; seule une réponse illisible est une annonce illisible.
        let recue = try telecharger(annonce, tailleAnnonce)
        guard let lue = try? JSONDecoder().decode(Annonce.self, from: recue),
              let version = Version(lue.version), let min = Version(lue.coqueMin) else { throw PublicationError.annonceIllisible }
        if let actuelle, version <= actuelle { return .aJour }
        if min > coque { return .appRequise(version.description) }
        // Déjà téléchargé et toujours valide : on ne le redemande pas.
        if let (dossier, m) = updater.disponible(), m.version == version.description, (try? updater.verifier(dossier)) != nil {
            return .disponible(m.version)
        }
        // Une version qui n'a pas démarré sur ce Mac n'est pas retéléchargée.
        if updater.ecartee(version.description) { throw UpdateError.dejaEcartee(version.description) }
        try updater.recevoir(try telecharger(paquet(version), taillePaquet), attendue: version)
        return .disponible(version.description)
    }
}
