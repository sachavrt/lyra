import Foundation

/// Copies datées de `espace.json` dans `sauvegardes/`.
public struct Backups {
    /// Nombre de copies datées gardées. Les fichiers au nom non daté (`espace-avant-2.0.json`…) ne comptent pas
    /// et ne sont jamais supprimés.
    public static let conservees = 30

    private let paths: Paths
    private let now: () -> Date

    public init(paths: Paths, now: @escaping () -> Date = Date.init) {
        self.paths = paths
        self.now = now
    }

    private func horodatage(_ format: String) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = format
        return f.string(from: now())
    }

    /// Toutes les sauvegardes, de la plus ancienne à la plus récente par nom.
    public func liste() -> [URL] {
        let fichiers = (try? FileManager.default.contentsOfDirectory(at: paths.sauvegardes, includingPropertiesForKeys: nil)) ?? []
        return fichiers.filter { $0.pathExtension == "json" }.sorted { $0.lastPathComponent < $1.lastPathComponent }
    }

    /// À appeler avant chaque écriture : fait la copie du jour s'il n'y en a pas encore.
    public func avantEcriture() throws {
        let jour = "espace-" + horodatage("yyyy-MM-dd")
        if liste().contains(where: { $0.lastPathComponent.hasPrefix(jour) }) { return }
        try copier(suffixe: "")
    }

    /// Copie immédiate, quelle que soit la date, avec une raison dans le nom. `nil` s'il n'y a pas encore d'espace.
    @discardableResult
    public func marquer(_ raison: String) throws -> URL? {
        let propre = raison.lowercased()
            .components(separatedBy: CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyz0123456789.").inverted)
            .filter { !$0.isEmpty && !$0.allSatisfy({ $0 == "." }) }
            .joined(separator: "-")
        return try copier(suffixe: propre.isEmpty ? "" : "-" + propre)
    }

    @discardableResult
    private func copier(suffixe: String) throws -> URL? {
        guard FileManager.default.fileExists(atPath: paths.espace.path) else { return nil }
        try FileManager.default.createDirectory(at: paths.sauvegardes, withIntermediateDirectories: true,
                                                attributes: [.posixPermissions: 0o700])
        let cible = paths.sauvegardes.appendingPathComponent("espace-\(horodatage("yyyy-MM-dd-HHmmss"))\(suffixe).json")
        if FileManager.default.fileExists(atPath: cible.path) { return cible }
        try FileManager.default.copyItem(at: paths.espace, to: cible)
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: cible.path)
        nettoyer()
        return cible
    }

    private func nettoyer() {
        let datees = liste().filter { $0.lastPathComponent.hasPrefix("espace-20") }
        for ancienne in datees.dropLast(Backups.conservees) { try? FileManager.default.removeItem(at: ancienne) }
    }
}
