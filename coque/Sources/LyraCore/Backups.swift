import Foundation

/// Copies datées de `espace.json` dans `sauvegardes/`.
public struct Backups {
    /// Nombre de copies quotidiennes gardées (`espace-AAAA-MM-JJ-HHMMSS.json`).
    public static let conservees = 30
    /// Nombre de copies nommées gardées (`…-avant-maj-2.4.0.json`, `…-avant-import.json`). Elles ont leur propre
    /// compte : une série de mises à jour ne chasse pas les copies quotidiennes.
    /// Les fichiers au nom non daté (`espace-avant-2.0.json`…) ne comptent nulle part et ne sont jamais supprimés.
    public static let nommeesConservees = 20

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
        // La copie du jour est une copie quotidienne : une copie nommée faite ce matin (avant une mise à jour) n'en tient pas lieu.
        let jour = "espace-" + horodatage("yyyy-MM-dd")
        if liste().contains(where: { $0.lastPathComponent.hasPrefix(jour) && Self.sorte($0.lastPathComponent) == .quotidienne }) { return }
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

    enum Sorte { case quotidienne, nommee }

    /// Ce qu'est un fichier de `sauvegardes/` d'après son nom : une copie quotidienne (`espace-AAAA-MM-JJ-HHMMSS.json`),
    /// une copie nommée par Lyra (le même début, puis `-raison` en minuscules, chiffres, points et tirets), ou rien de
    /// tout cela (`nil`) : un fichier que quelqu'un d'autre a posé là, et que Lyra ne supprime jamais.
    static func sorte(_ nom: String) -> Sorte? {
        let modele = Array("espace-0000-00-00-000000")
        guard nom.hasSuffix(".json"), nom.count >= modele.count + 5,
              zip(nom.prefix(modele.count), modele).allSatisfy({ $1 == "0" ? $0.isNumber && $0.isASCII : $0 == $1 }) else { return nil }
        let suite = nom.dropFirst(modele.count).dropLast(5)
        if suite.isEmpty { return .quotidienne }
        let permis = Set("abcdefghijklmnopqrstuvwxyz0123456789.-")
        return suite.first == "-" && suite.count > 1 && suite.allSatisfy(permis.contains) ? .nommee : nil
    }

    private func nettoyer() {
        let copies = liste()
        let quotidiennes = copies.filter { Self.sorte($0.lastPathComponent) == .quotidienne }
        let nommees = copies.filter { Self.sorte($0.lastPathComponent) == .nommee }
        for ancienne in quotidiennes.dropLast(Backups.conservees) { try? FileManager.default.removeItem(at: ancienne) }
        for ancienne in nommees.dropLast(Backups.nommeesConservees) { try? FileManager.default.removeItem(at: ancienne) }
    }
}
