import Foundation
import CryptoKit

/// La clé publique qui reconnaît les mises à jour de l'interface (Ed25519).
/// La clé privée correspondante ne quitte pas la machine de qui publie Lyra ; elle n'est ni dans l'app ni dans le dépôt.
public struct ClePublique {
    private let cle: Curve25519.Signing.PublicKey

    /// `nil` si le texte n'est pas une clé de 32 octets en base64.
    public init?(base64: String) {
        guard let brute = Data(base64Encoded: base64.trimmingCharacters(in: .whitespacesAndNewlines)),
              let cle = try? Curve25519.Signing.PublicKey(rawRepresentation: brute) else { return nil }
        self.cle = cle
    }

    public func reconnait(_ signature: Data, de donnees: Data) -> Bool { cle.isValidSignature(signature, for: donnees) }
}

/// Une interface vérifiée, gardée en mémoire : la fenêtre reçoit exactement ce qui a été vérifié, même si les
/// fichiers changent ensuite sur le disque.
public struct InterfaceChargee {
    public let manifeste: Manifest
    /// Le manifeste tel qu'il est écrit sur le disque (c'est sur ces octets que porte la signature).
    public let manifesteBrut: Data
    let fichiers: [String: Data]

    /// Le contenu d'un fichier de l'interface, par son chemin relatif. `nil` pour tout ce que le manifeste ne déclare pas.
    public func fichier(_ chemin: String) -> Data? { chemin == Manifest.nomDeFichier ? manifesteBrut : fichiers[chemin] }
}

/// Un dossier d'interface : `manifeste.json`, sa signature `manifeste.sig`, et les fichiers que le manifeste déclare.
public enum Paquet {
    /// La signature du manifeste, en base64. Le manifeste porte l'empreinte de chaque fichier : le signer, c'est signer tout le paquet.
    public static let nomSignature = "manifeste.sig"

    /// Un chemin de fichier acceptable dans un paquet : relatif, sans `..`, sans segment vide.
    static func cheminSur(_ nom: String) -> Bool {
        let parties = nom.split(separator: "/", omittingEmptySubsequences: false)
        return !(nom.hasPrefix("/") || nom.isEmpty || parties.contains("..") || parties.contains(".") || parties.contains(""))
    }

    static func estUnLien(_ url: URL) -> Bool {
        (try? url.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink) == true
    }

    /// Vrai si le manifeste du dossier est signé par `cle`. Ne regarde pas les fichiers.
    public static func signe(_ dossier: URL, par cle: ClePublique) -> Bool {
        guard let manifeste = try? Data(contentsOf: dossier.appendingPathComponent(Manifest.nomDeFichier)) else { return false }
        return signature(dossier).map { cle.reconnait($0, de: manifeste) } ?? false
    }

    private static func signature(_ dossier: URL) -> Data? {
        guard let texte = try? String(contentsOf: dossier.appendingPathComponent(nomSignature), encoding: .utf8) else { return nil }
        return Data(base64Encoded: texte.trimmingCharacters(in: .whitespacesAndNewlines))
    }

    /// Vérifie un dossier d'interface et le charge : manifeste lisible, signature (si une clé est donnée), coque assez
    /// récente, chemins sûrs, aucun fichier en trop, aucun lien, chaque empreinte exacte.
    /// Sans clé, la signature n'est pas exigée : c'est le cas de l'interface embarquée dans l'app, et d'elle seule.
    public static func charger(_ dossier: URL, cle: ClePublique?, coque: Version) throws -> InterfaceChargee {
        // Le dossier lui-même ne doit pas être un lien : son contenu échapperait aux contrôles.
        if estUnLien(dossier) { throw UpdateError.cheminInterdit(dossier.lastPathComponent) }
        // Le manifeste est lu une seule fois : la signature et la liste des fichiers portent sur les mêmes octets.
        // (Relu, il pourrait avoir été échangé entre les deux lectures.)
        guard let brut = try? Data(contentsOf: dossier.appendingPathComponent(Manifest.nomDeFichier)) else { throw UpdateError.manifesteIllisible }
        let m = try Manifest.lire(donnees: brut)
        if let cle {
            guard let signature = signature(dossier), cle.reconnait(signature, de: brut) else { throw UpdateError.signature }
        }
        if m.fichiers["index.html"] == nil { throw UpdateError.incomplet("index.html") }
        guard let min = Version(m.coqueMin), min <= coque else { throw UpdateError.coqueTropAncienne }
        for nom in m.fichiers.keys.sorted() where !cheminSur(nom) { throw UpdateError.cheminInterdit(nom) }
        // Tout ce que contient réellement le dossier doit être déclaré, et rien ne doit être un lien.
        let racine = dossier.resolvingSymlinksInPath().path
        let parcours = FileManager.default.enumerator(at: dossier, includingPropertiesForKeys: [.isSymbolicLinkKey, .isDirectoryKey], options: [])
        while let url = parcours?.nextObject() as? URL {
            let relatif = String(url.resolvingSymlinksInPath().path.dropFirst(racine.count + 1))
            let valeurs = try url.resourceValues(forKeys: [.isSymbolicLinkKey, .isDirectoryKey])
            if valeurs.isSymbolicLink == true { throw UpdateError.cheminInterdit(url.lastPathComponent) }
            if valeurs.isDirectory == true || relatif == Manifest.nomDeFichier || relatif == nomSignature || url.lastPathComponent == ".DS_Store" { continue }
            if m.fichiers[relatif] == nil { throw UpdateError.cheminInterdit(relatif) }
        }
        var fichiers: [String: Data] = [:]
        for (nom, attendue) in m.fichiers.sorted(by: { $0.key < $1.key }) {
            guard let donnees = try? Data(contentsOf: dossier.appendingPathComponent(nom)) else { throw UpdateError.empreinte(nom) }
            let obtenue = SHA256.hash(data: donnees).map { String(format: "%02x", $0) }.joined()
            if obtenue != attendue.lowercased() { throw UpdateError.empreinte(nom) }
            fichiers[nom] = donnees
        }
        return InterfaceChargee(manifeste: m, manifesteBrut: brut, fichiers: fichiers)
    }
}

/// Un paquet publié « en un seul fichier » : c'est sous cette forme qu'une mise à jour se télécharge.
/// `{"format":1,"manifeste":"<texte exact de manifeste.json>","signature":"<base64>","fichiers":{"chemin":"<base64>"}}`
struct PaquetPublie: Decodable {
    let format: Int
    let manifeste: String
    let signature: String
    let fichiers: [String: String]
}
