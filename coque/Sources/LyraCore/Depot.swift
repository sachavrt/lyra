import Foundation

public enum DepotError: Error, Equatable {
    /// Le nom n'est pas celui d'un fichier `.md` posé directement dans la boîte.
    case nomInvalide
    case introuvable
    /// Plus de 1 Mo.
    case tropGros
    /// Pas du texte UTF-8.
    case illisible
}

extension DepotError: LocalizedError {
    public var errorDescription: String? {
        switch self {
        case .nomInvalide: return Texte.depotNomInvalide.texte()
        case .introuvable: return Texte.depotIntrouvable.texte()
        case .tropGros: return Texte.fichierTropGros.texte()
        case .illisible: return Texte.fichierPasTexte.texte()
        }
    }
}

/// La boîte de dépôt : `depot/*.md`, où Claude pose des notes pour Lyra. Lyra les lit, puis range chaque
/// fichier dans `depot/traite/` ou, s'il est refusé, dans `depot/refuse/` avec la raison à côté.
/// La coque ne fait que lire et ranger : ce qu'un dépôt devient dans l'espace est décidé par l'interface.
public struct Depot {
    public static let tailleMax = 1_000_000

    private let paths: Paths
    private let now: () -> Date

    public init(paths: Paths, now: @escaping () -> Date = Date.init) {
        self.paths = paths
        self.now = now
    }

    public var traite: URL { paths.depot.appendingPathComponent("traite", isDirectory: true) }
    public var refuse: URL { paths.depot.appendingPathComponent("refuse", isDirectory: true) }

    private func nomValide(_ nom: String) -> Bool {
        !nom.isEmpty && !nom.hasPrefix(".") && !nom.contains("/") && !nom.contains("\0")
            && nom.lowercased().hasSuffix(".md") && (nom as NSString).lastPathComponent == nom
    }

    /// Vrai pour un fichier ordinaire : ni dossier, ni lien symbolique (un lien pourrait pointer hors de la boîte).
    private func estFichierOrdinaire(_ url: URL) -> Bool {
        (try? FileManager.default.attributesOfItem(atPath: url.path)[.type] as? FileAttributeType) == .typeRegular
    }

    /// Les dépôts en attente : noms des fichiers `.md` posés directement dans `depot/`, triés.
    public func lister() -> [String] {
        let noms = (try? FileManager.default.contentsOfDirectory(atPath: paths.depot.path)) ?? []
        return noms.filter { nomValide($0) && estFichierOrdinaire(paths.depot.appendingPathComponent($0)) }.sorted()
    }

    public func lire(_ nom: String) throws -> String {
        guard nomValide(nom) else { throw DepotError.nomInvalide }
        let url = paths.depot.appendingPathComponent(nom)
        guard estFichierOrdinaire(url) else { throw DepotError.introuvable }
        let taille = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? Int) ?? 0
        guard taille <= Depot.tailleMax else { throw DepotError.tropGros }
        guard let texte = String(data: try Data(contentsOf: url), encoding: .utf8) else { throw DepotError.illisible }
        return texte
    }

    /// Range un dépôt lu : dans `traite/` s'il a été accepté, sinon dans `refuse/` avec un fichier
    /// `<nom>.raison.txt`. Un fichier déjà rangé sous ce nom n'est jamais écrasé : le nouveau reçoit la date.
    @discardableResult
    public func ranger(_ nom: String, accepte: Bool, raison: String = "") throws -> URL {
        guard nomValide(nom) else { throw DepotError.nomInvalide }
        let source = paths.depot.appendingPathComponent(nom)
        guard estFichierOrdinaire(source) else { throw DepotError.introuvable }
        let dossier = accepte ? traite : refuse
        try FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        var cible = dossier.appendingPathComponent(nom)
        if FileManager.default.fileExists(atPath: cible.path) {
            let f = DateFormatter()
            f.locale = Locale(identifier: "en_US_POSIX")
            f.dateFormat = "yyyy-MM-dd-HHmmss"
            let base = (nom as NSString).deletingPathExtension, ext = (nom as NSString).pathExtension
            var rang = 1
            repeat {
                cible = dossier.appendingPathComponent("\(base)-\(f.string(from: now()))\(rang > 1 ? "-\(rang)" : "").\(ext)")
                rang += 1
            } while FileManager.default.fileExists(atPath: cible.path)
        }
        try FileManager.default.moveItem(at: source, to: cible)
        if !accepte {
            try Data((raison + "\n").utf8).write(to: URL(fileURLWithPath: cible.path + ".raison.txt"), options: .atomic)
        }
        return cible
    }
}
