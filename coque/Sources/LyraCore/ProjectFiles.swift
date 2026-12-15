import Foundation
import CryptoKit

/// Les emplacements déclarés par la fiche d'un projet : où sont ses instructions, ses skills, ses agents,
/// sa mémoire et ses documents. Ce sont les seuls endroits du disque que l'onglet Structure peut lire ou écrire.
public struct Racines: Codable, Equatable {
    public var instructions: [String]
    public var skills: [String]
    public var agents: [String]
    public var memory: [String]
    public var docs: [String]

    public init(instructions: [String] = [], skills: [String] = [], agents: [String] = [], memory: [String] = [], docs: [String] = []) {
        self.instructions = instructions; self.skills = skills; self.agents = agents; self.memory = memory; self.docs = docs
    }

    /// Une catégorie absente du JSON vaut une liste vide.
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        func liste(_ cle: CodingKeys) -> [String] { (try? c.decodeIfPresent([String].self, forKey: cle)) ?? [] }
        self.init(instructions: liste(.instructions), skills: liste(.skills), agents: liste(.agents), memory: liste(.memory), docs: liste(.docs))
    }

    public func de(_ categorie: Categorie) -> [String] {
        switch categorie {
        case .instructions: return instructions
        case .skills: return skills
        case .agents: return agents
        case .memory: return memory
        case .docs: return docs
        }
    }

    public var toutes: [String] { Categorie.allCases.flatMap(de) }
}

public enum Categorie: String, Codable, CaseIterable {
    case instructions, skills, agents, memory, docs
}

public struct FichierProjet: Codable, Equatable {
    public let categorie: String
    /// Nom affiché : nom du fichier, nom du dossier pour un skill, chemin relatif pour un document.
    public let nom: String
    /// Chemin réel du fichier (liens symboliques résolus).
    public let chemin: String
    /// Vrai sous un dossier `plugins/` : une mise à jour du plugin écraserait toute modification.
    public let lectureSeule: Bool
    public let taille: Int
    /// Date de modification, en millisecondes depuis 1970.
    public let modifie: Double
}

public struct RacineRefusee: Codable, Equatable, Error {
    public let racine: String
    public let raison: String
}

public struct ListeFichiers: Codable, Equatable {
    public let fichiers: [FichierProjet]
    public let refusees: [RacineRefusee]
}

public struct LectureFichier: Codable, Equatable {
    public let texte: String
    /// SHA-256 du contenu lu. L'interface la renvoie à l'écriture : c'est ce qui détecte un conflit.
    public let empreinte: String
    public let lectureSeule: Bool
}

public enum Ecriture: Equatable {
    case ecrit(empreinte: String)
    /// Le fichier a changé sur le disque depuis sa lecture : rien n'a été écrit. Voici ce qu'il contient maintenant.
    case conflit(texte: String, empreinte: String)
}

public struct VersionFichier: Codable, Equatable {
    public let nom: String
    public let date: String
    public let taille: Int
}

public enum ProjectFilesError: Error, Equatable {
    /// Le chemin, une fois résolu, n'est pas strictement à l'intérieur d'un emplacement déclaré et admis.
    case horsRacine
    /// Ni un fichier `.md`, ni un `SKILL.md` : dossier, autre extension, fichier spécial.
    case typeRefuse
    /// Plus de 1 Mo.
    case tropGros
    /// Pas du texte UTF-8.
    case illisible
    /// Fichier fourni par un plugin.
    case lectureSeule
    case introuvable
    case nomInvalide
    case existeDeja
}

extension ProjectFilesError: LocalizedError {
    public var errorDescription: String? {
        switch self {
        case .horsRacine: return Texte.projetHorsRacine.texte()
        case .typeRefuse: return Texte.projetTypeRefuse.texte()
        case .tropGros: return Texte.fichierTropGros.texte()
        case .illisible: return Texte.fichierPasTexte.texte()
        case .lectureSeule: return Texte.projetLectureSeule.texte()
        case .introuvable: return Texte.projetIntrouvable.texte()
        case .nomInvalide: return Texte.projetNomInvalide.texte()
        case .existeDeja: return Texte.projetExisteDeja.texte()
        }
    }
}

/// Les vrais fichiers d'un projet (instructions, skills, agents, mémoire, documents), pour l'onglet Structure.
///
/// C'est la seule partie de Lyra qui écrit hors de son dossier. Garde-fous, tous vérifiés ici et jamais dans l'interface :
/// - un chemin n'est accepté que si, liens symboliques résolus, il est strictement à l'intérieur d'un emplacement
///   que l'interface a passé, qui existe, et qui n'est ni `/`, ni le dossier personnel, ni un dossier système ;
/// - uniquement des fichiers `.md` ordinaires de 1 Mo au plus, en UTF-8 ;
/// - avant chaque écriture, une copie datée de l'ancienne version dans `sauvegardes/fichiers/` ;
/// - écriture atomique (fichier provisoire puis `rename`) ;
/// - écriture refusée si le fichier a changé depuis sa lecture (comparaison d'empreinte) ;
/// - un fichier sous un dossier `plugins/` est en lecture seule.
public struct ProjectFiles {
    public static let tailleMax = 1_000_000
    /// Nombre de versions précédentes gardées par fichier.
    public static let versionsGardees = 30
    static let documentsMax = 300
    static let profondeurDocuments = 3
    static let dossiersIgnores: Set<String> = ["node_modules", "Pods", "build", "dist", "DerivedData", "vendor"]
    /// Dossiers système : refusés comme emplacement, eux et tout ce qu'ils contiennent.
    static let systeme = ["/System", "/Library", "/usr", "/bin", "/sbin", "/etc", "/private/etc", "/dev", "/Applications", "/cores"]
    /// Dossiers trop larges pour être un emplacement de projet : refusés eux-mêmes, pas leur contenu.
    static let tropLarges = ["/", "/Users", "/Volumes", "/private", "/private/var", "/private/tmp", "/var", "/tmp", "/opt"]

    private let paths: Paths
    private let home: String
    private let now: () -> Date

    public init(paths: Paths, home: URL = FileManager.default.homeDirectoryForCurrentUser, now: @escaping () -> Date = Date.init) {
        self.paths = paths
        self.home = ProjectFiles.reel(home.path) ?? home.path
        self.now = now
    }

    public var dossierVersions: URL { paths.sauvegardes.appendingPathComponent("fichiers", isDirectory: true) }

    // MARK: Chemins

    /// Chemin réel : tous les liens symboliques résolus, `..` compris. `nil` si le chemin n'existe pas.
    static func reel(_ chemin: String) -> String? {
        guard let resolu = realpath(chemin, nil) else { return nil }
        defer { free(resolu) }
        return String(cString: resolu)
    }

    /// Remplace un `~` de tête par le dossier personnel. `nil` si le chemin n'est pas absolu.
    func developper(_ chemin: String) -> String? {
        let c = chemin.trimmingCharacters(in: .whitespacesAndNewlines)
        if c == "~" { return home }
        if c.hasPrefix("~/") { return home + String(c.dropFirst(1)) }
        return c.hasPrefix("/") ? c : nil
    }

    static func estDossier(_ chemin: String) -> Bool {
        var dossier: ObjCBool = false
        return FileManager.default.fileExists(atPath: chemin, isDirectory: &dossier) && dossier.boolValue
    }

    static func contient(_ dossier: String, _ chemin: String) -> Bool {
        chemin == dossier || chemin.hasPrefix(dossier == "/" ? "/" : dossier + "/")
    }

    /// Examine un emplacement déclaré. Rend son chemin réel s'il est admis, sinon la raison du refus (dans la langue courante).
    public func examiner(_ racine: String) -> Result<String, RacineRefusee> {
        func refus(_ raison: Texte) -> Result<String, RacineRefusee> { .failure(RacineRefusee(racine: racine, raison: raison.texte())) }
        guard let absolu = developper(racine) else { return refus(.racineRelative) }
        guard let reel = ProjectFiles.reel(absolu), ProjectFiles.estDossier(reel) else { return refus(.racineAbsente) }
        if ProjectFiles.contient(reel, home) { return refus(.racinePersonnelle) }
        if ProjectFiles.tropLarges.contains(reel) { return refus(.racineTropLarge) }
        if ProjectFiles.systeme.contains(where: { ProjectFiles.contient($0, reel) }) { return refus(.racineSysteme) }
        if ProjectFiles.contient(home + "/Library", reel) { return refus(.racineApplications) }
        let lyra = ProjectFiles.reel(paths.racine.path) ?? paths.racine.path
        if ProjectFiles.contient(reel, lyra) || ProjectFiles.contient(lyra, reel) { return refus(.racineLyra) }
        return .success(reel)
    }

    /// Les emplacements admis parmi ceux passés, en chemins réels.
    func racinesAdmises(_ racines: [String]) -> [String] {
        racines.compactMap { if case .success(let r) = examiner($0) { return r } else { return nil } }
    }

    static func sousPlugins(_ chemin: String) -> Bool { chemin.split(separator: "/").contains("plugins") }

    static func estMarkdown(_ chemin: String) -> Bool { (chemin as NSString).pathExtension.lowercased() == "md" }

    static func estFichierOrdinaire(_ chemin: String) -> Bool {
        (try? FileManager.default.attributesOfItem(atPath: chemin)[.type] as? FileAttributeType) == .typeRegular
    }

    /// Vérifie qu'un chemin désigne un fichier Markdown existant à l'intérieur d'un emplacement admis.
    /// Rend son chemin réel. C'est le passage obligé de toute lecture et de toute écriture.
    func resoudre(_ chemin: String, dans racines: [String]) throws -> String {
        guard let absolu = developper(chemin) else { throw ProjectFilesError.horsRacine }
        let admises = racinesAdmises(racines)
        guard let reel = ProjectFiles.reel(absolu) else {
            // Le fichier n'existe pas : « introuvable » seulement si son dossier, lui, est bien dans un emplacement admis.
            let parent = ProjectFiles.reel((absolu as NSString).deletingLastPathComponent)
            if let parent, admises.contains(where: { ProjectFiles.contient($0, parent) }) { throw ProjectFilesError.introuvable }
            throw ProjectFilesError.horsRacine
        }
        guard admises.contains(where: { reel != $0 && ProjectFiles.contient($0, reel) }) else { throw ProjectFilesError.horsRacine }
        guard ProjectFiles.estMarkdown(reel), ProjectFiles.estFichierOrdinaire(reel) else { throw ProjectFilesError.typeRefuse }
        return reel
    }

    static func empreinte(_ donnees: Data) -> String {
        SHA256.hash(data: donnees).map { String(format: "%02x", $0) }.joined()
    }

    // MARK: Liste

    /// Les fichiers de structure trouvés dans les emplacements déclarés, par catégorie, et les emplacements refusés.
    public func lister(_ racines: Racines) -> ListeFichiers {
        var fichiers: [FichierProjet] = [], refusees: [RacineRefusee] = []
        for categorie in Categorie.allCases {
            var vus = Set<String>()
            for racine in racines.de(categorie) {
                let reel: String
                switch examiner(racine) {
                case .failure(let refus): refusees.append(refus); continue
                case .success(let r): reel = r
                }
                for (nom, chemin) in candidats(categorie, dans: reel) {
                    // Chaque candidat repasse par les mêmes contrôles qu'une lecture : un lien qui sort de l'emplacement est écarté.
                    guard let resolu = ProjectFiles.reel(chemin), resolu != reel, ProjectFiles.contient(reel, resolu),
                          ProjectFiles.estMarkdown(resolu), ProjectFiles.estFichierOrdinaire(resolu), vus.insert(resolu).inserted,
                          let attributs = try? FileManager.default.attributesOfItem(atPath: resolu),
                          let taille = attributs[.size] as? Int, taille <= ProjectFiles.tailleMax
                    else { continue }
                    let modifie = (attributs[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0
                    fichiers.append(FichierProjet(categorie: categorie.rawValue, nom: nom, chemin: resolu,
                                                  lectureSeule: ProjectFiles.sousPlugins(resolu), taille: taille, modifie: (modifie * 1000).rounded()))
                }
            }
        }
        return ListeFichiers(fichiers: fichiers, refusees: refusees)
    }

    private func contenu(_ dossier: String) -> [String] {
        ((try? FileManager.default.contentsOfDirectory(atPath: dossier)) ?? []).sorted { $0.localizedStandardCompare($1) == .orderedAscending }
    }

    /// (nom affiché, chemin) des fichiers qu'une catégorie cherche dans un emplacement.
    private func candidats(_ categorie: Categorie, dans racine: String) -> [(String, String)] {
        switch categorie {
        case .instructions:
            return ["CLAUDE.md", "AGENTS.md"].map { ($0, racine + "/" + $0) }
        case .skills:
            return contenu(racine).filter { !$0.hasPrefix(".") }.map { ($0, racine + "/" + $0 + "/SKILL.md") }
        case .agents, .memory:
            return contenu(racine).filter { !$0.hasPrefix(".") && ProjectFiles.estMarkdown($0) }.map { ($0, racine + "/" + $0) }
        case .docs:
            var trouves: [(String, String)] = []
            func parcourir(_ dossier: String, _ prefixe: String, _ profondeur: Int) {
                let noms = contenu(dossier).filter { !$0.hasPrefix(".") }
                for nom in noms where ProjectFiles.estMarkdown(nom) && trouves.count < ProjectFiles.documentsMax {
                    trouves.append((prefixe + nom, dossier + "/" + nom))
                }
                guard profondeur < ProjectFiles.profondeurDocuments else { return }
                for nom in noms where !ProjectFiles.dossiersIgnores.contains(nom) && ProjectFiles.estDossier(dossier + "/" + nom) {
                    parcourir(dossier + "/" + nom, prefixe + nom + "/", profondeur + 1)
                }
            }
            parcourir(racine, "", 1)
            return trouves
        }
    }

    // MARK: Lecture

    public func lire(_ chemin: String, racines: Racines) throws -> LectureFichier {
        let reel = try resoudre(chemin, dans: racines.toutes)
        let donnees = try lireDonnees(reel)
        guard let texte = String(data: donnees, encoding: .utf8) else { throw ProjectFilesError.illisible }
        return LectureFichier(texte: texte, empreinte: ProjectFiles.empreinte(donnees), lectureSeule: ProjectFiles.sousPlugins(reel))
    }

    private func lireDonnees(_ reel: String) throws -> Data {
        let taille = (try? FileManager.default.attributesOfItem(atPath: reel)[.size] as? Int) ?? 0
        guard taille <= ProjectFiles.tailleMax else { throw ProjectFilesError.tropGros }
        return try Data(contentsOf: URL(fileURLWithPath: reel))
    }

    // MARK: Écriture

    /// Écrit `texte` dans le fichier, si celui-ci n'a pas changé depuis que l'interface l'a lu (`empreinteLue`).
    /// L'ancienne version est d'abord copiée dans `sauvegardes/fichiers/`.
    public func ecrire(_ chemin: String, texte: String, empreinteLue: String, racines: Racines) throws -> Ecriture {
        let reel = try resoudre(chemin, dans: racines.toutes)
        if ProjectFiles.sousPlugins(reel) { throw ProjectFilesError.lectureSeule }
        let nouveau = Data(texte.utf8)
        guard nouveau.count <= ProjectFiles.tailleMax else { throw ProjectFilesError.tropGros }
        let actuel = try lireDonnees(reel)
        let empreinteActuelle = ProjectFiles.empreinte(actuel)
        guard empreinteActuelle == empreinteLue else {
            return .conflit(texte: String(data: actuel, encoding: .utf8) ?? "", empreinte: empreinteActuelle)
        }
        if nouveau == actuel { return .ecrit(empreinte: empreinteActuelle) }
        try garderVersion(reel, actuel)
        try ecrireAtomiquement(nouveau, vers: reel)
        return .ecrit(empreinte: ProjectFiles.empreinte(nouveau))
    }

    /// Fichier provisoire dans le même dossier, puis `rename` : le fichier n'est jamais vu à moitié écrit.
    private func ecrireAtomiquement(_ donnees: Data, vers reel: String) throws {
        let dossier = (reel as NSString).deletingLastPathComponent
        let provisoire = dossier + "/.lyra-" + UUID().uuidString + ".tmp"
        let droits = (try? FileManager.default.attributesOfItem(atPath: reel)[.posixPermissions] as? NSNumber) ?? 0o644
        do {
            try donnees.write(to: URL(fileURLWithPath: provisoire))
            try FileManager.default.setAttributes([.posixPermissions: droits], ofItemAtPath: provisoire)
            guard rename(provisoire, reel) == 0 else { throw CocoaError(.fileWriteUnknown) }
        } catch {
            try? FileManager.default.removeItem(atPath: provisoire)
            throw error
        }
    }

    // MARK: Versions précédentes

    /// Dossier des copies d'un fichier : l'empreinte de son chemin réel (le chemin en clair est noté dans `chemin.txt`).
    private func dossierVersions(de reel: String) -> URL {
        dossierVersions.appendingPathComponent(String(ProjectFiles.empreinte(Data(reel.utf8)).prefix(16)), isDirectory: true)
    }

    private func horodatage(_ format: String, _ date: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = format
        return f.string(from: date)
    }

    private func garderVersion(_ reel: String, _ contenu: Data) throws {
        let dossier = dossierVersions(de: reel)
        try FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let repere = dossier.appendingPathComponent("chemin.txt")
        if !FileManager.default.fileExists(atPath: repere.path) { try Data((reel + "\n").utf8).write(to: repere) }
        let base = horodatage("yyyy-MM-dd-HHmmss", now())
        var cible = dossier.appendingPathComponent(base + ".md"), rang = 2
        while FileManager.default.fileExists(atPath: cible.path) {
            cible = dossier.appendingPathComponent("\(base)-\(rang).md")
            rang += 1
        }
        try contenu.write(to: cible, options: .withoutOverwriting)
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: cible.path)
        for ancienne in nomsDesVersions(dossier).dropFirst(ProjectFiles.versionsGardees) {
            try? FileManager.default.removeItem(at: dossier.appendingPathComponent(ancienne))
        }
    }

    /// Noms des copies, de la plus récente à la plus ancienne.
    private func nomsDesVersions(_ dossier: URL) -> [String] {
        ((try? FileManager.default.contentsOfDirectory(atPath: dossier.path)) ?? [])
            .filter { $0.range(of: #"^\d{4}-\d{2}-\d{2}-\d{6}(-\d+)?\.md$"#, options: .regularExpression) != nil }
            .sorted { ProjectFiles.rangDeVersion($0) > ProjectFiles.rangDeVersion($1) }
    }

    /// Clé de tri d'une copie : sa date, puis son rang dans la seconde (`…-101500.md` vaut 1, `…-101500-2.md` vaut 2).
    static func rangDeVersion(_ nom: String) -> (String, Int) {
        let base = (nom as NSString).deletingPathExtension
        return (String(base.prefix(17)), Int(base.dropFirst(18)) ?? 1)
    }

    public func versions(_ chemin: String, racines: Racines) throws -> [VersionFichier] {
        let dossier = dossierVersions(de: try resoudre(chemin, dans: racines.toutes))
        return nomsDesVersions(dossier).map { nom in
            let taille = (try? FileManager.default.attributesOfItem(atPath: dossier.appendingPathComponent(nom).path)[.size] as? Int) ?? 0
            let c = Array(nom)
            let date = "\(String(c[0..<10])) \(String(c[11..<13])):\(String(c[13..<15])):\(String(c[15..<17]))"
            return VersionFichier(nom: nom, date: date, taille: taille)
        }
    }

    /// Le texte d'une version précédente. La restaurer, c'est l'écrire par `ecrire` (qui garde d'abord la version actuelle).
    public func lireVersion(_ chemin: String, version: String, racines: Racines) throws -> String {
        let dossier = dossierVersions(de: try resoudre(chemin, dans: racines.toutes))
        guard nomsDesVersions(dossier).contains(version) else { throw ProjectFilesError.introuvable }
        guard let texte = String(data: try Data(contentsOf: dossier.appendingPathComponent(version)), encoding: .utf8) else { throw ProjectFilesError.illisible }
        return texte
    }

    // MARK: Création

    /// Le contenu d'un nouveau skill ou d'un nouvel agent, dans la langue de l'app au moment où on le crée.
    public static func modele(_ categorie: Categorie, nom: String, langue: Langue = .courante) -> String {
        func t(_ texte: Texte) -> String { texte.texte(langue: langue) }
        switch categorie {
        case .skills:
            return "---\nname: \(nom)\ndescription: \(t(.modeleSkillDescription))\n---\n\n# \(nom)\n\n## \(t(.modeleSkillQuand))\n\n\n## \(t(.modeleSkillEtapes))\n\n1. \n"
        default:
            return "---\nname: \(nom)\ndescription: \(t(.modeleAgentDescription))\n---\n\n\(t(.modeleAgentCorps))\n"
        }
    }

    /// Crée un skill (`<emplacement>/<nom>/SKILL.md`) ou un agent (`<emplacement>/<nom>.md`) à partir d'un modèle.
    /// `racine` doit être l'un des emplacements déclarés pour cette catégorie. Rend le chemin du fichier créé.
    public func creer(_ categorie: Categorie, nom: String, dans racine: String, racines: Racines) throws -> String {
        guard categorie == .skills || categorie == .agents else { throw ProjectFilesError.typeRefuse }
        guard nom.range(of: #"^[a-z0-9][a-z0-9-]{0,62}$"#, options: .regularExpression) != nil else { throw ProjectFilesError.nomInvalide }
        guard case .success(let reel) = examiner(racine), racinesAdmises(racines.de(categorie)).contains(reel) else { throw ProjectFilesError.horsRacine }
        if ProjectFiles.sousPlugins(reel) { throw ProjectFilesError.lectureSeule }
        let dossier = categorie == .skills ? reel + "/" + nom : reel
        let fichier = categorie == .skills ? dossier + "/SKILL.md" : reel + "/" + nom + ".md"
        // Ni fichier, ni dossier, ni lien de ce nom : on ne crée que du neuf.
        for existant in Set([dossier == reel ? fichier : dossier, fichier]) where (try? FileManager.default.attributesOfItem(atPath: existant)) != nil {
            throw ProjectFilesError.existeDeja
        }
        if categorie == .skills { try FileManager.default.createDirectory(atPath: dossier, withIntermediateDirectories: false) }
        try Data(ProjectFiles.modele(categorie, nom: nom).utf8).write(to: URL(fileURLWithPath: fichier), options: .withoutOverwriting)
        return fichier
    }

    // MARK: Emplacements habituels

    /// Pour un dossier de projet, les emplacements habituels qui existent : le dossier lui-même (CLAUDE.md, AGENTS.md),
    /// `.claude/skills`, `.claude/agents`, `docs`, et la mémoire que Claude Code garde pour ce dossier.
    public func emplacementsHabituels(_ dossier: String) -> Racines {
        guard let absolu = developper(dossier), case .success = examiner(absolu) else { return Racines() }
        let base = absolu.hasSuffix("/") ? String(absolu.dropLast()) : absolu
        func siAdmis(_ chemin: String) -> [String] { if case .success = examiner(chemin) { return [chemin] } else { return [] } }
        let cle = String(base.map { c -> Character in c.isASCII && (c.isLetter || c.isNumber) ? c : "-" })
        return Racines(instructions: [base], skills: siAdmis(base + "/.claude/skills"), agents: siAdmis(base + "/.claude/agents"),
                       memory: siAdmis(home + "/.claude/projects/" + cle + "/memory"), docs: siAdmis(base + "/docs"))
    }
}
