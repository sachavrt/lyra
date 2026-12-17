import Foundation

/// Les emplacements de Lyra sur le disque.
/// La racine est, dans l'ordre : celle donnée, la variable d'environnement LYRA_HOME (essais), sinon
/// `~/Library/Application Support/Lyra`.
public struct Paths {
    public let racine: URL
    /// Vrai quand la racine est le vrai dossier de Lyra, faux pour un dossier d'essai (LYRA_HOME, ou dossier donné).
    /// Un dossier d'essai garde tout chez lui, y compris ce que la vraie app range dans ses préférences, et lui seul
    /// accepte les réglages d'essai. Le vrai dossier reste « réel » même si on le désigne par LYRA_HOME ou par un lien :
    /// aucun réglage d'essai ne peut donc s'appliquer aux vraies notes.
    public let reel: Bool

    /// Le vrai dossier de Lyra.
    public static var racineReelle: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Lyra", isDirectory: true)
    }

    /// Le chemin d'un dossier une fois les liens suivis et, s'il existe, la casse du disque retrouvée.
    private static func canonique(_ url: URL) -> String {
        let suivi = url.resolvingSymlinksInPath().standardizedFileURL
        return (try? suivi.resourceValues(forKeys: [.canonicalPathKey]).canonicalPath) ?? suivi.path
    }

    public init(home: URL? = nil, environnement: [String: String] = ProcessInfo.processInfo.environment, reelle: URL = Paths.racineReelle) {
        let demandee = home ?? environnement["LYRA_HOME"].flatMap { $0.isEmpty ? nil : URL(fileURLWithPath: $0, isDirectory: true) }
        if let demandee, Self.canonique(demandee).lowercased() != Self.canonique(reelle).lowercased() {
            racine = demandee
            reel = false
        } else {
            racine = reelle
            reel = true
        }
    }

    public var espace: URL { racine.appendingPathComponent("espace.json") }
    public var verrou: URL { racine.appendingPathComponent("session.lock") }
    public var journal: URL { racine.appendingPathComponent("journal.log") }
    public var sauvegardes: URL { racine.appendingPathComponent("sauvegardes", isDirectory: true) }
    public var interface: URL { racine.appendingPathComponent("interface", isDirectory: true) }
    public var misesAJour: URL { racine.appendingPathComponent("mises-a-jour", isDirectory: true) }
    public var depot: URL { racine.appendingPathComponent("depot", isDirectory: true) }

    /// Crée la racine et ses sous-dossiers, lisibles par l'utilisateur seul.
    public func creerDossiers() throws {
        for dossier in [racine, sauvegardes, interface, misesAJour, depot] {
            try FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true,
                                                    attributes: [.posixPermissions: 0o700])
        }
    }
}
