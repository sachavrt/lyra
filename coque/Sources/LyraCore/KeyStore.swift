import Foundation
import Security

/// Ce qui garde la clé d'appareil des notes « Hors IA » : 32 octets que seule l'app Lyra sait obtenir.
/// Les notes Hors IA sont chiffrées avec cette clé dans `espace.json` et dans les sauvegardes.
public protocol KeyStore {
    /// La clé. Elle est créée au premier appel, puis c'est toujours la même.
    func cle() throws -> Data
}

public enum KeyStoreError: Error, Equatable, LocalizedError {
    /// macOS n'a pas donné la clé : demande refusée, annulée, ou impossible sans fenêtre d'autorisation.
    case refuse(Int32)
    /// Autre réponse du Trousseau.
    case trousseau(Int32)
    /// Ce qui est rangé n'est pas une clé de 32 octets. On ne la remplace jamais (voir `DeviceKey.verifier`).
    case cleInvalide
    /// Le générateur aléatoire du système n'a pas répondu.
    case aleatoire

    /// L'erreur qui correspond à un code du Trousseau (`OSStatus`).
    public init(statut: Int32) {
        switch statut {
        case errSecUserCanceled, errSecAuthFailed, errSecInteractionNotAllowed: self = .refuse(statut)
        default: self = .trousseau(statut)
        }
    }

    /// Message montré tel quel dans l'interface, dans la langue courante.
    public var errorDescription: String? {
        switch self {
        case .refuse: return Texte.cleRefusee.texte()
        case .trousseau(let code): return Texte.cleTrousseau.texte(["code": String(code)])
        case .cleInvalide: return Texte.cleInvalide.texte()
        case .aleatoire: return Texte.cleAleatoire.texte()
        }
    }
}

/// Ce que les deux coffres ont en commun : fabriquer une clé, reconnaître une clé.
public enum DeviceKey {
    public static let taille = 32

    public static func nouvelle() throws -> Data {
        var cle = Data(count: taille)
        let statut = cle.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, taille, $0.baseAddress!) }
        guard statut == errSecSuccess else { throw KeyStoreError.aleatoire }
        return cle
    }

    /// Rend la clé si c'en est une. Sinon lève `cleInvalide` : l'appelant s'arrête là. Remplacer une clé abîmée
    /// par une neuve rendrait illisibles pour toujours les notes déjà chiffrées.
    public static func verifier(_ donnees: Data) throws -> Data {
        guard donnees.count == taille else { throw KeyStoreError.cleInvalide }
        return donnees
    }
}

/// La clé dans le Trousseau de macOS (trousseau de session) : c'est le coffre de la vraie app.
///
/// L'élément créé par Lyra n'est lisible sans fenêtre que par le binaire qui l'a créé. Tout autre programme,
/// y compris un outil lancé par Claude, fait apparaître une fenêtre d'autorisation de macOS (constaté par un essai manuel,
/// le 13/12/2026). Tant que l'app est signée ad hoc, une coque recompilée est « un autre
/// programme » : macOS demande alors une fois le mot de passe de session.
///
/// Jamais synchronisé : l'élément est rangé dans le trousseau de session, qui ne part pas dans iCloud. On ne pose
/// volontairement ni `kSecAttrSynchronizable` ni `kSecUseDataProtectionKeychain` : ils désignent l'autre trousseau
/// de macOS, celui qui peut se synchroniser. La requête est exactement celle de l'essai, la seule dont les
/// protections ont été constatées ; rien d'autre n'a été essayé (aucun test ne touche au Trousseau).
///
/// Aucun test n'appelle ce type (une fenêtre s'afficherait à l'écran) : tests et mode d'essai utilisent `FileKeyStore`.
public struct KeychainKeyStore: KeyStore {
    public static let service = "app.lyra.noteslocal"
    public static let compte = "cle-appareil-hors-ia"
    /// Ce libellé s'affiche dans la fenêtre d'autorisation de macOS : il dit quoi répondre. Il est posé une fois,
    /// à la création de la clé, dans la langue de l'app à ce moment-là ; il n'identifie pas l'élément.
    public static func libelle(_ langue: Langue = .courante) -> String { Texte.trousseauLibelle.texte(langue: langue) }

    public init() {}

    private var element: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: Self.service,
         kSecAttrAccount as String: Self.compte]
    }

    public func cle() throws -> Data {
        if let existante = try lire() { return existante }
        // Aucune clé : c'est la première note Hors IA de ce Mac. (On n'arrive ici que si le Trousseau a répondu
        // « élément introuvable » ; un refus ou une erreur lève plus haut, sans jamais créer de seconde clé.)
        let nouvelle = try DeviceKey.nouvelle()
        var ajout = element
        ajout[kSecValueData as String] = nouvelle
        ajout[kSecAttrLabel as String] = Self.libelle()
        let statut = SecItemAdd(ajout as CFDictionary, nil)
        guard statut == errSecSuccess || statut == errSecDuplicateItem else { throw KeyStoreError(statut: statut) }
        // On ne rend que ce qui est réellement rangé : une clé qui n'aurait pas été gardée chiffrerait des notes
        // que plus rien ne pourrait rouvrir. (En cas de doublon, c'est la clé déjà présente qui compte.)
        guard let rangee = try lire() else { throw KeyStoreError(statut: errSecItemNotFound) }
        return rangee
    }

    /// La clé rangée, ou `nil` s'il n'y en a pas encore.
    private func lire() throws -> Data? {
        var requete = element
        requete[kSecReturnData as String] = true
        requete[kSecMatchLimit as String] = kSecMatchLimitOne
        var resultat: CFTypeRef?
        let statut = SecItemCopyMatching(requete as CFDictionary, &resultat)
        if statut == errSecItemNotFound { return nil }
        guard statut == errSecSuccess, let donnees = resultat as? Data else { throw KeyStoreError(statut: statut) }
        return try DeviceKey.verifier(donnees)
    }
}

/// La clé dans un fichier du dossier donné. Pour les tests et le mode d'essai uniquement : un fichier est lisible
/// par n'importe quel programme, il ne protège rien.
public struct FileKeyStore: KeyStore {
    public static let nomFichier = "cle-hors-ia-essai.key"

    private let fichier: URL

    public init(dossier: URL) { fichier = dossier.appendingPathComponent(Self.nomFichier) }

    public func cle() throws -> Data {
        if FileManager.default.fileExists(atPath: fichier.path) { return try DeviceKey.verifier(Data(contentsOf: fichier)) }
        let nouvelle = try DeviceKey.nouvelle()
        do {
            try nouvelle.write(to: fichier, options: .withoutOverwriting)
        } catch let erreur as CocoaError where erreur.code == .fileWriteFileExists {
            // Un autre exemplaire vient de la créer : c'est la sienne qui compte.
            return try DeviceKey.verifier(Data(contentsOf: fichier))
        }
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: fichier.path)
        return nouvelle
    }
}

/// Une demande de clé qui ne bloque pas celui qui la fait.
///
/// Le Trousseau peut attendre une réponse à l'écran (mot de passe de session après un changement de coque). Si la coque
/// l'attendait sur son fil principal, l'app serait figée, et elle prendrait l'interface pour muette au bout de
/// quelques secondes. La demande est donc faite à part : `reponse()` rend la clé si elle arrive vite, sinon `.attente`,
/// et l'interface rappelle jusqu'à la réponse.
public final class KeyRequest {
    public enum Reponse: Equatable {
        /// macOS n'a pas encore répondu : rappeler plus tard.
        case attente
        case cle(Data)
    }

    private let coffre: KeyStore
    private let file = DispatchQueue(label: "app.lyra.noteslocal.cle-appareil")
    private let verrou = NSLock()
    private var enCours: DispatchGroup?
    private var resultat: Result<Data, Error>?

    public init(coffre: KeyStore) { self.coffre = coffre }

    /// Lance la demande s'il n'y en a pas déjà une, puis attend sa réponse au plus `patience` secondes.
    /// Un refus est levé une fois ; l'appel suivant refait la demande (« Réessayer »). La clé n'est pas gardée ici.
    public func reponse(patience: TimeInterval = 0.25) throws -> Reponse {
        verrou.lock()
        let groupe: DispatchGroup
        if let dejaLancee = enCours {
            groupe = dejaLancee
        } else {
            groupe = DispatchGroup()
            enCours = groupe
            resultat = nil
            file.async(group: groupe) { [coffre, weak self] in
                let obtenu = Result { try coffre.cle() }
                self?.verrou.lock()
                self?.resultat = obtenu
                self?.verrou.unlock()
            }
        }
        verrou.unlock()
        guard groupe.wait(timeout: .now() + patience) == .success else { return .attente }
        verrou.lock()
        defer { verrou.unlock() }
        if enCours === groupe { enCours = nil }
        guard let obtenu = resultat else { return .attente }
        resultat = nil
        return .cle(try obtenu.get())
    }
}
