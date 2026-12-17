import Foundation

public enum SecoursError: Error, Equatable, LocalizedError {
    /// Le dossier choisi n'existe pas (ou plus), ou n'est pas un dossier.
    case introuvable
    /// Le dossier choisi est celui de Lyra, ou un de ses sous-dossiers : la copie ne protégerait de rien.
    case dansLyra
    case ecriture
    /// Il n'y a pas encore d'espace à copier.
    case rienACopier

    public var errorDescription: String? {
        switch self {
        case .introuvable: return Texte.secoursIntrouvable.texte()
        case .dansLyra: return Texte.secoursDansLyra.texte()
        case .ecriture: return Texte.secoursEcriture.texte()
        case .rienACopier: return Texte.secoursRienACopier.texte()
        }
    }
}

/// Le dossier de secours : une copie de `espace.json` par jour, dans un dossier que l'utilisateur a choisi
/// (`<dossier>/Lyra Backup/lyra-AAAA-MM-JJ.json`). Éteint tant qu'aucun dossier n'est choisi.
///
/// C'est le seul endroit où Lyra écrit hors de son propre dossier. Si le dossier choisi est synchronisé, la copie
/// quitte le Mac : c'est le but, et c'est pourquoi rien n'est allumé par défaut. La copie est le fichier tel quel :
/// les notes « Hors IA » y restent chiffrées par la clé de l'appareil, qui n'y est pas.
///
/// Une copie qui échoue (disque débranché, dossier déplacé) n'empêche jamais d'enregistrer ni de quitter : l'erreur
/// est gardée pour être montrée dans les réglages.
public final class Secours {
    /// Nombre de jours gardés.
    public static let conservees = 14
    public static let sousDossier = "Lyra Backup"
    public static let cle = "secours"
    public static let nomFichier = "secours.txt"

    public struct Etat: Encodable, Equatable {
        public let dossier: String?
        /// La date de la copie la plus récente, `AAAA-MM-JJ`.
        public let derniere: String?
        public let copies: Int
        public let erreur: String?

        enum Cles: String, CodingKey { case dossier, derniere, copies, erreur }

        /// Les quatre clés sont toujours là : ce qui manque vaut `null`, pas une clé absente.
        public func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: Cles.self)
            try c.encode(dossier, forKey: .dossier)
            try c.encode(derniere, forKey: .derniere)
            try c.encode(copies, forKey: .copies)
            try c.encode(erreur, forKey: .erreur)
        }
    }

    private enum Rangement {
        case preferences(UserDefaults)
        case fichier(URL)
    }

    private let paths: Paths
    private let rangement: Rangement
    private let now: () -> Date
    /// Ce petit état peut être lu et écrit depuis deux fils (les copies se font hors du fil principal).
    private let verrou = NSLock()
    private var _derniereErreur: String?
    private var _regleLe: String?
    private var _dernierEchec: Date?
    private var derniereErreur: String? {
        get { verrou.lock(); defer { verrou.unlock() }; return _derniereErreur }
        set { verrou.lock(); _derniereErreur = newValue; verrou.unlock() }
    }
    private var regleLe: String? {
        get { verrou.lock(); defer { verrou.unlock() }; return _regleLe }
        set { verrou.lock(); _regleLe = newValue; verrou.unlock() }
    }
    private var dernierEchec: Date? {
        get { verrou.lock(); defer { verrou.unlock() }; return _dernierEchec }
        set { verrou.lock(); _dernierEchec = newValue; verrou.unlock() }
    }
    /// Après une copie quotidienne ratée, on attend avant de réessayer (le disque n'est peut-être pas rebranché).
    public static let attenteApresEchec: TimeInterval = 600

    /// Le réglage est rangé dans les préférences de l'app ; un dossier d'essai (LYRA_HOME) le garde chez lui.
    public init(paths: Paths, preferences: UserDefaults = .standard, now: @escaping () -> Date = Date.init) {
        self.paths = paths
        self.now = now
        rangement = paths.reel ? .preferences(preferences) : .fichier(paths.racine.appendingPathComponent(Self.nomFichier))
    }

    /// Le dossier choisi, ou `nil` si le secours est éteint.
    public var dossier: URL? {
        let chemin: String?
        switch rangement {
        case .preferences(let preferences): chemin = preferences.string(forKey: Self.cle)
        case .fichier(let fichier): chemin = (try? String(contentsOf: fichier, encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        return chemin.flatMap { $0.isEmpty ? nil : URL(fileURLWithPath: $0, isDirectory: true) }
    }

    private func retenir(_ chemin: String?) {
        switch rangement {
        case .preferences(let preferences):
            if let chemin { preferences.set(chemin, forKey: Self.cle) } else { preferences.removeObject(forKey: Self.cle) }
        case .fichier(let fichier):
            if let chemin { try? Data(chemin.utf8).write(to: fichier, options: .atomic) } else { try? FileManager.default.removeItem(at: fichier) }
        }
    }

    private static func estUnDossier(_ url: URL) -> Bool {
        var dossier: ObjCBool = false
        return FileManager.default.fileExists(atPath: url.path, isDirectory: &dossier) && dossier.boolValue
    }

    /// Choisit le dossier, puis fait une première copie tout de suite (s'il y a déjà des notes).
    public func choisir(_ url: URL) throws {
        guard Self.estUnDossier(url) else { throw SecoursError.introuvable }
        try verifierDehors(url)
        retenir(url.path)
        derniereErreur = nil
        regleLe = nil
        dernierEchec = nil
        do { try copier() } catch SecoursError.rienACopier {}
    }

    /// Ni le dossier choisi ni son sous-dossier de copies ne doivent mener dans le dossier de Lyra, même par un lien.
    private func verifierDehors(_ dossier: URL) throws {
        let lyra = paths.racine.resolvingSymlinksInPath().path
        for lieu in [dossier, dossier.appendingPathComponent(Self.sousDossier, isDirectory: true)] {
            let suivi = lieu.resolvingSymlinksInPath().path
            if suivi == lyra || suivi.hasPrefix(lyra + "/") { throw SecoursError.dansLyra }
        }
    }

    /// Éteint le secours. Les copies déjà faites restent où elles sont.
    public func arreter() {
        retenir(nil)
        derniereErreur = nil
    }

    private var jour: String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: now())
    }

    private static func estUneCopie(_ nom: String) -> Bool {
        let modele = Array("lyra-0000-00-00.json")
        return nom.count == modele.count && zip(nom, modele).allSatisfy { $1 == "0" ? $0.isNumber : $0 == $1 }
    }

    /// Les copies du dossier, triées : de vrais fichiers au nom d'une copie, rien d'autre.
    private func copies(dans dossier: URL) -> [String] {
        let rangee = dossier.appendingPathComponent(Self.sousDossier)
        return ((try? FileManager.default.contentsOfDirectory(atPath: rangee.path)) ?? []).filter { nom in
            guard Self.estUneCopie(nom) else { return false }
            let type = try? FileManager.default.attributesOfItem(atPath: rangee.appendingPathComponent(nom).path)[.type] as? FileAttributeType
            return type == .typeRegular
        }.sorted()
    }

    /// Efface les fichiers provisoires qu'une copie interrompue aurait laissés (vieux de plus d'une heure).
    private func nettoyerProvisoires(_ rangee: URL) {
        for nom in (try? FileManager.default.contentsOfDirectory(atPath: rangee.path)) ?? [] where nom.hasPrefix(".lyra-") && nom.hasSuffix(".tmp") {
            let fichier = rangee.appendingPathComponent(nom)
            let date = (try? FileManager.default.attributesOfItem(atPath: fichier.path)[.modificationDate] as? Date) ?? now()
            if now().timeIntervalSince(date) > 3600 { try? FileManager.default.removeItem(at: fichier) }
        }
    }

    /// Copie l'espace tel qu'il est sur le disque dans la copie du jour, qu'elle existe déjà ou non.
    @discardableResult
    public func copier() throws -> URL {
        do {
            guard let dossier, Self.estUnDossier(dossier) else { throw SecoursError.introuvable }
            try verifierDehors(dossier)
            guard FileManager.default.fileExists(atPath: paths.espace.path) else { throw SecoursError.rienACopier }
            let fm = FileManager.default
            let rangee = dossier.appendingPathComponent(Self.sousDossier, isDirectory: true)
            let cible = rangee.appendingPathComponent("lyra-\(jour).json")
            let provisoire = rangee.appendingPathComponent(".lyra-\(UUID().uuidString).tmp")
            do {
                try fm.createDirectory(at: rangee, withIntermediateDirectories: true)
                nettoyerProvisoires(rangee)
                try fm.copyItem(at: paths.espace, to: provisoire)
                guard rename(provisoire.path, cible.path) == 0 else { throw SecoursError.ecriture }
            } catch {
                try? fm.removeItem(at: provisoire)
                throw SecoursError.ecriture
            }
            for ancienne in copies(dans: dossier).dropLast(Self.conservees) { try? fm.removeItem(at: rangee.appendingPathComponent(ancienne)) }
            derniereErreur = nil
            dernierEchec = nil
            regleLe = jour
            return cible
        } catch let erreur as SecoursError {
            if erreur != .rienACopier { derniereErreur = erreur.errorDescription }
            throw erreur
        }
    }

    /// Fait la copie du jour si elle n'existe pas encore. Ne lève jamais : une erreur se lit dans `etat()`.
    /// Appelée à chaque enregistrement : une fois la copie du jour faite, elle ne regarde plus le disque ; après un
    /// échec, elle attend `attenteApresEchec` avant de réessayer.
    public func siNecessaire() {
        let aujourdhui = jour
        guard regleLe != aujourdhui, let dossier else { return }
        if let echec = dernierEchec, now().timeIntervalSince(echec) < Self.attenteApresEchec { return }
        if copies(dans: dossier).contains("lyra-\(aujourdhui).json") { regleLe = aujourdhui; return }
        if (try? copier()) == nil { dernierEchec = now() }
    }

    public func etat() -> Etat {
        guard let dossier else { return Etat(dossier: nil, derniere: nil, copies: 0, erreur: nil) }
        let noms = copies(dans: dossier)
        let derniere = noms.last.map { String($0.dropFirst("lyra-".count).dropLast(".json".count)) }
        return Etat(dossier: dossier.path, derniere: derniere, copies: noms.count, erreur: derniereErreur)
    }
}
