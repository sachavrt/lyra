import Foundation

public enum SpaceError: Error, Equatable {
    /// Un autre exemplaire de Lyra tient déjà ce dossier.
    case dejaOuverte
    /// Le fichier existe mais ne contient rien.
    case vide
    /// Le fichier n'est pas du texte UTF-8.
    case illisible
    /// Ce qu'on demande d'écrire n'est pas un espace Lyra.
    case chargeInvalide
}

extension SpaceError: LocalizedError {
    public var errorDescription: String? {
        switch self {
        case .dejaOuverte: return Texte.dejaOuverteTitre.texte()
        case .vide: return Texte.fichierVide.texte()
        case .illisible: return Texte.espaceIllisible.texte()
        case .chargeInvalide: return Texte.ecritureRefusee.texte()
        }
    }
}

/// Le fichier `espace.json` : lecture, écriture gardée et atomique, verrou d'exclusivité.
public final class SpaceFile {
    private let paths: Paths
    private var descripteurVerrou: Int32 = -1

    public init(paths: Paths) { self.paths = paths }

    deinit { unlock() }

    /// Réserve le dossier pour cet exemplaire de Lyra (verrou `flock` sur `session.lock`).
    public func lock() throws {
        let fd = open(paths.verrou.path, O_CREAT | O_RDWR, 0o600)
        guard fd >= 0 else { throw SpaceError.dejaOuverte }
        guard flock(fd, LOCK_EX | LOCK_NB) == 0 else { close(fd); throw SpaceError.dejaOuverte }
        descripteurVerrou = fd
    }

    public func unlock() {
        guard descripteurVerrou >= 0 else { return }
        flock(descripteurVerrou, LOCK_UN)
        close(descripteurVerrou)
        descripteurVerrou = -1
    }

    /// Le texte du fichier, `""` s'il n'existe pas encore. Le contenu n'est pas interprété ici :
    /// c'est l'interface qui décide s'il est valide, et elle n'écrit rien s'il ne l'est pas.
    public func read() throws -> String {
        guard FileManager.default.fileExists(atPath: paths.espace.path) else { return "" }
        let donnees = try Data(contentsOf: paths.espace)
        if donnees.isEmpty { throw SpaceError.vide }
        guard let texte = String(data: donnees, encoding: .utf8) else { throw SpaceError.illisible }
        return texte
    }

    /// Remplace le fichier d'un seul coup. Refuse tout ce qui n'est pas un objet JSON avec un tableau `notes`.
    public func write(_ json: String) throws {
        guard let donnees = json.data(using: .utf8),
              let objet = try? JSONSerialization.jsonObject(with: donnees) as? [String: Any],
              objet["notes"] is [Any]
        else { throw SpaceError.chargeInvalide }
        let provisoire = paths.racine.appendingPathComponent(".espace-\(UUID().uuidString).tmp")
        do {
            try donnees.write(to: provisoire)
            try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: provisoire.path)
            guard rename(provisoire.path, paths.espace.path) == 0 else { throw CocoaError(.fileWriteUnknown) }
        } catch {
            try? FileManager.default.removeItem(at: provisoire)
            throw error
        }
    }
}
