import Foundation

public enum ExportError: Error, Equatable, LocalizedError {
    /// Le dossier choisi n'existe pas ou n'est pas un dossier.
    case introuvable
    /// Trop de fichiers : ce n'est pas un export, on arrête avant de parcourir tout le disque.
    case tropVaste
    /// L'archive ZIP est trop lourde ou n'a pas pu être décompressée.
    case zipRefuse

    public var errorDescription: String? {
        switch self {
        case .introuvable: return Texte.exportIntrouvable.texte()
        case .tropVaste: return Texte.exportTropVaste.texte()
        case .zipRefuse: return Texte.exportZipRefuse.texte()
        }
    }
}

/// Lecture d'un dossier d'export (ou d'une archive ZIP) pour l'import : la liste de ses fichiers, à plat.
/// Le texte des `.md` et `.csv` est rendu, les images légères le sont en base64, le reste est seulement mentionné.
/// Les liens symboliques ne sont jamais suivis : rien n'est lu hors du dossier choisi.
public enum ExportFolder {
    public struct Fichier: Encodable, Equatable {
        /// Chemin relatif au dossier choisi, séparé par « / », en Unicode composé.
        public let chemin: String
        public let taille: Int
        public var texte: String?
        public var base64: String?
        /// Pourquoi le contenu n'est pas rendu : `trop-gros`, `lien`, `illisible`, `limite`.
        public var raison: String?
    }

    public struct Limites {
        /// Taille maximale d'un `.md` ou d'un `.csv`.
        public var texte = 8 * 1024 * 1024
        /// Taille maximale d'une image (la limite des images dans une note de Lyra).
        public var image = 3 * 1024 * 1024
        /// Poids total de ce qui est rendu à l'interface.
        public var total = 200 * 1024 * 1024
        /// Nombre maximal de fichiers et de dossiers parcourus.
        public var entrees = 20_000
        /// Taille maximale d'une archive ZIP.
        public var zip = 500 * 1024 * 1024

        public init() {}
    }

    private static let textes: Set<String> = ["md", "markdown", "csv"]
    private static let images: Set<String> = ["png", "jpg", "jpeg", "gif", "webp"]
    private static let cles: [URLResourceKey] = [.isSymbolicLinkKey, .isDirectoryKey, .isRegularFileKey, .fileSizeKey]

    /// Lit le dossier `racine`. Les fichiers cachés et `__MACOSX` sont sautés.
    public static func lire(_ racine: URL, limites: Limites = Limites()) throws -> [Fichier] {
        var estDossier: ObjCBool = false
        guard FileManager.default.fileExists(atPath: racine.path, isDirectory: &estDossier), estDossier.boolValue else {
            throw ExportError.introuvable
        }
        var fichiers: [Fichier] = []
        var parcourus = 0, poids = 0

        func parcourir(_ dossier: URL, _ prefixe: String, _ profondeur: Int) throws {
            guard profondeur <= 32 else { return }
            let contenu = try FileManager.default.contentsOfDirectory(at: dossier, includingPropertiesForKeys: cles)
                .sorted { $0.lastPathComponent < $1.lastPathComponent }
            for url in contenu {
                let nom = url.lastPathComponent
                if nom.hasPrefix(".") || nom == "__MACOSX" { continue }
                parcourus += 1
                if parcourus > limites.entrees { throw ExportError.tropVaste }
                let chemin = prefixe + nom.precomposedStringWithCanonicalMapping
                let valeurs = try? url.resourceValues(forKeys: Set(cles))
                if valeurs?.isSymbolicLink == true {
                    fichiers.append(Fichier(chemin: chemin, taille: 0, raison: "lien"))
                } else if valeurs?.isDirectory == true {
                    try parcourir(url, chemin + "/", profondeur + 1)
                } else if valeurs?.isRegularFile == true {
                    let taille = valeurs?.fileSize ?? 0
                    let ext = url.pathExtension.lowercased()
                    let estTexte = textes.contains(ext), estImage = images.contains(ext)
                    guard estTexte || estImage else {
                        fichiers.append(Fichier(chemin: chemin, taille: taille))
                        continue
                    }
                    if taille > (estTexte ? limites.texte : limites.image) {
                        fichiers.append(Fichier(chemin: chemin, taille: taille, raison: "trop-gros"))
                    } else if poids + taille > limites.total {
                        fichiers.append(Fichier(chemin: chemin, taille: taille, raison: "limite"))
                    } else if let donnees = try? Data(contentsOf: url) {
                        poids += donnees.count
                        fichiers.append(estTexte
                            ? Fichier(chemin: chemin, taille: donnees.count, texte: String(decoding: donnees, as: UTF8.self))
                            : Fichier(chemin: chemin, taille: donnees.count, base64: donnees.base64EncodedString()))
                    } else {
                        fichiers.append(Fichier(chemin: chemin, taille: taille, raison: "illisible"))
                    }
                }
            }
        }
        try parcourir(racine, "", 0)
        return fichiers.sorted { $0.chemin < $1.chemin }
    }

    /// Décompresse l'archive dans un dossier temporaire (`/usr/bin/ditto -x -k`), la lit, puis efface ce dossier.
    /// Notion range parfois l'export dans une seconde archive à l'intérieur de la première : elle est ouverte aussi.
    public static func lireZip(_ zip: URL, limites: Limites = Limites(),
                               temporaire: URL = FileManager.default.temporaryDirectory) throws -> [Fichier] {
        let gestion = FileManager.default
        guard let taille = try? zip.resourceValues(forKeys: [.fileSizeKey]).fileSize, taille > 0, taille <= limites.zip else {
            throw ExportError.zipRefuse
        }
        let dossier = temporaire.appendingPathComponent("lyra-import-\(UUID().uuidString)", isDirectory: true)
        try gestion.createDirectory(at: dossier, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        defer { try? gestion.removeItem(at: dossier) }
        try decompresser(zip, vers: dossier)
        // Un seul niveau d'archives intérieures, et pas plus d'une vingtaine.
        let interieures = (gestion.enumerator(at: dossier, includingPropertiesForKeys: [.isRegularFileKey])?
            .compactMap { $0 as? URL } ?? [])
            .filter { $0.pathExtension.lowercased() == "zip" && (try? $0.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true }
            .prefix(20)
        for interieure in interieures {
            let cible = interieure.deletingPathExtension()
            if !gestion.fileExists(atPath: cible.path) {
                try gestion.createDirectory(at: cible, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
                try decompresser(interieure, vers: cible)
            }
            try? gestion.removeItem(at: interieure)
        }
        return try lire(dossier, limites: limites)
    }

    private static func decompresser(_ zip: URL, vers dossier: URL) throws {
        let ditto = Process()
        ditto.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
        ditto.arguments = ["-x", "-k", zip.path, dossier.path]
        ditto.standardOutput = FileHandle.nullDevice
        ditto.standardError = FileHandle.nullDevice
        do { try ditto.run() } catch { throw ExportError.zipRefuse }
        ditto.waitUntilExit()
        guard ditto.terminationStatus == 0 else { throw ExportError.zipRefuse }
    }
}
