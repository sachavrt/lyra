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
    ///
    /// Une écriture qui a l'air d'une erreur n'est pas refusée (on ne doit jamais empêcher d'enregistrer) : elle est
    /// signalée à `douteuse`, avant le remplacement, pour qu'une copie de l'état d'avant soit mise de côté ;
    /// `douteuse` rend vrai si la copie est faite. Deux raisons :
    /// - `"chute"` : le nombre de notes tombe de plus de moitié d'un coup, à partir de dix notes. Signalée à chaque fois ;
    /// - `"forme"` : une note qui n'est pas un objet, ou sans identifiant. Signalée jusqu'à ce qu'une copie soit faite,
    ///   puis plus de tout le lancement (elle se répéterait à chaque enregistrement).
    public func write(_ json: String, douteuse: ((String) -> Bool)? = nil) throws {
        guard let donnees = json.data(using: .utf8),
              let objet = try? JSONSerialization.jsonObject(with: donnees) as? [String: Any],
              let notes = objet["notes"] as? [Any]
        else { throw SpaceError.chargeInvalide }
        let avant = dernierCompte ?? compteSurDisque()
        if avant >= 10, notes.count * 2 < avant { _ = douteuse?("chute") }
        if !formeSignalee, notes.contains(where: { (($0 as? [String: Any])?["id"] as? String ?? "").isEmpty }) {
            formeSignalee = douteuse?("forme") ?? false
        }
        let provisoire = paths.racine.appendingPathComponent(".espace-\(UUID().uuidString).tmp")
        do {
            try donnees.write(to: provisoire)
            try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: provisoire.path)
            Self.poserSurLeDisque(provisoire)
            guard rename(provisoire.path, paths.espace.path) == 0 else { throw CocoaError(.fileWriteUnknown) }
        } catch {
            try? FileManager.default.removeItem(at: provisoire)
            throw error
        }
        dernierCompte = notes.count
    }

    private var dernierCompte: Int?
    private var formeSignalee = false

    /// Le nombre de notes du fichier en place ; 0 s'il n'existe pas ou ne se lit pas.
    private func compteSurDisque() -> Int {
        guard let donnees = try? Data(contentsOf: paths.espace),
              let objet = try? JSONSerialization.jsonObject(with: donnees) as? [String: Any] else { return 0 }
        return (objet["notes"] as? [Any])?.count ?? 0
    }

    /// Demande au disque de garder le fichier avant qu'on le renomme : après une coupure de courant, on retrouve
    /// l'ancien fichier ou le nouveau, jamais un fichier vide. (Barrière d'écriture ; `fsync` si elle n'existe pas.)
    static func poserSurLeDisque(_ fichier: URL) {
        let fd = open(fichier.path, O_RDONLY)
        guard fd >= 0 else { return }
        if fcntl(fd, F_BARRIERFSYNC) != 0 { fsync(fd) }
        close(fd)
    }

    /// Au lancement : efface les fichiers provisoires qu'une écriture interrompue aurait laissés.
    public func nettoyerProvisoires() {
        for (dossier, prefixe) in [(paths.racine, ".espace-"), (paths.sauvegardes, ".reecriture-")] {
            for nom in (try? FileManager.default.contentsOfDirectory(atPath: dossier.path)) ?? [] where nom.hasPrefix(prefixe) && nom.hasSuffix(".tmp") {
                try? FileManager.default.removeItem(at: dossier.appendingPathComponent(nom))
            }
        }
    }
}
