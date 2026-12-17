import Foundation

public enum BackupEditError: Error, Equatable, LocalizedError {
    /// Le nom donné n'est pas celui d'une copie présente dans `sauvegardes/`.
    case inconnue
    /// La copie n'est pas du texte UTF-8.
    case illisible
    /// Ce qu'on demande d'écrire n'est pas un espace Lyra.
    case contenuInvalide

    public var errorDescription: String? {
        switch self {
        case .inconnue: return Texte.sauvegardeInconnue.texte()
        case .illisible: return Texte.sauvegardeIllisible.texte()
        case .contenuInvalide: return Texte.ecritureRefusee.texte()
        }
    }
}

/// Lecture et réécriture des copies de `sauvegardes/`, pour y chiffrer une note devenue « Hors IA ».
/// La transformation est faite par l'interface (`horsia.js`) ; ici on ne fait que lister, lire et remplacer.
///
/// On ne peut atteindre que les fichiers `.json` déjà présents directement dans `sauvegardes/` : un nom n'est
/// accepté que s'il figure dans la liste, donc ni chemin, ni `..`, ni lien, ni nouveau fichier.
public struct BackupEditor {
    private let dossier: URL

    public init(paths: Paths) { dossier = paths.sauvegardes }

    /// Les noms des copies, triés. Vrais fichiers seulement : ni dossiers, ni liens, ni fichiers cachés.
    public func noms() -> [String] {
        let noms = (try? FileManager.default.contentsOfDirectory(atPath: dossier.path)) ?? []
        return noms.filter { nom in
            guard nom.hasSuffix(".json"), !nom.hasPrefix(".") else { return false }
            let type = try? FileManager.default.attributesOfItem(atPath: dossier.appendingPathComponent(nom).path)[.type] as? FileAttributeType
            return type == .typeRegular
        }.sorted()
    }

    private func fichier(_ nom: String) throws -> URL {
        guard noms().contains(nom) else { throw BackupEditError.inconnue }
        return dossier.appendingPathComponent(nom)
    }

    public func lire(_ nom: String) throws -> String {
        guard let texte = String(data: try Data(contentsOf: try fichier(nom)), encoding: .utf8) else { throw BackupEditError.illisible }
        return texte
    }

    /// Les identifiants des notes d'un espace, triés ; `nil` si ce n'est pas un objet JSON avec un tableau `notes`.
    private static func identifiants(_ donnees: Data) -> [String]? {
        guard let objet = try? JSONSerialization.jsonObject(with: donnees) as? [String: Any], let notes = objet["notes"] as? [Any] else { return nil }
        return notes.map { ($0 as? [String: Any])?["id"] as? String ?? "" }.sorted()
    }

    /// Remplace une copie existante d'un seul coup. Refuse tout ce qui n'est pas un objet JSON avec un tableau `notes`,
    /// et tout ce qui n'a pas exactement les mêmes notes que la copie en place : réécrire une copie sert à y chiffrer
    /// des notes, jamais à en ajouter ni à en retirer.
    public func reecrire(_ nom: String, contenu: String) throws {
        let cible = try fichier(nom)
        guard let donnees = contenu.data(using: .utf8), let nouvelles = Self.identifiants(donnees),
              let enPlace = (try? Data(contentsOf: cible)).flatMap(Self.identifiants), nouvelles == enPlace
        else { throw BackupEditError.contenuInvalide }
        let provisoire = dossier.appendingPathComponent(".reecriture-\(UUID().uuidString).tmp")
        do {
            try donnees.write(to: provisoire)
            try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: provisoire.path)
            SpaceFile.poserSurLeDisque(provisoire)
            guard rename(provisoire.path, cible.path) == 0 else { throw CocoaError(.fileWriteUnknown) }
        } catch {
            try? FileManager.default.removeItem(at: provisoire)
            throw error
        }
    }
}
