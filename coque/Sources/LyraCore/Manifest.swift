import Foundation

/// Numéro de version à trois nombres, comparable (2.0.10 > 2.0.9).
public struct Version: Comparable, Equatable, CustomStringConvertible {
    public let majeure: Int, mineure: Int, correctif: Int

    public init?(_ texte: String) {
        let parties = texte.split(separator: ".", omittingEmptySubsequences: false)
        guard parties.count == 3, parties.allSatisfy({ !$0.isEmpty && $0.allSatisfy(\.isNumber) }),
              let a = Int(parties[0]), let b = Int(parties[1]), let c = Int(parties[2]) else { return nil }
        (majeure, mineure, correctif) = (a, b, c)
    }

    public var description: String { "\(majeure).\(mineure).\(correctif)" }

    public static func < (g: Version, d: Version) -> Bool {
        (g.majeure, g.mineure, g.correctif) < (d.majeure, d.mineure, d.correctif)
    }
}

/// Le `manifeste.json` qui accompagne chaque version de l'interface.
public struct Manifest: Codable, Equatable {
    public var version: String
    public var date: String
    /// Ce que la version apporte, en français, une phrase par élément. C'est la seule liste que lit la coque 2.1.0.
    public var nouveautes: [String]
    /// La même liste en anglais. Absente des paquets fabriqués avant la coque 2.2.0.
    public var nouveautesEn: [String]?
    /// Version minimale de la coque capable de faire tourner cette interface.
    public var coqueMin: String
    /// Version du format de données que cette interface écrit.
    public var format: Int
    /// Chemin relatif de chaque fichier → empreinte SHA-256 en hexadécimal.
    public var fichiers: [String: String]

    public init(version: String, date: String, nouveautes: [String], nouveautesEn: [String]? = nil, coqueMin: String, format: Int,
                fichiers: [String: String]) {
        self.version = version; self.date = date; self.nouveautes = nouveautes; self.nouveautesEn = nouveautesEn
        self.coqueMin = coqueMin; self.format = format; self.fichiers = fichiers
    }

    enum CodingKeys: String, CodingKey { case version, date, nouveautes, nouveautesEn, coqueMin, format, fichiers }

    /// Tout est exigé, sauf `nouveautesEn` : il ne sert qu'à l'affichage, donc absent ou mal formé il est ignoré,
    /// sans rendre le paquet illisible (la coque 2.1.0, qui ne connaît pas cette clé, l'accepterait aussi).
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        version = try c.decode(String.self, forKey: .version)
        date = try c.decode(String.self, forKey: .date)
        nouveautes = try c.decode([String].self, forKey: .nouveautes)
        nouveautesEn = try? c.decodeIfPresent([String].self, forKey: .nouveautesEn)
        coqueMin = try c.decode(String.self, forKey: .coqueMin)
        format = try c.decode(Int.self, forKey: .format)
        fichiers = try c.decode([String: String].self, forKey: .fichiers)
    }

    /// Les nouveautés dans une langue. Un paquet ancien n'a que le français : il vaut alors pour les deux langues.
    public func nouveautes(_ langue: Langue) -> [String] {
        if langue == .en, let anglais = nouveautesEn, !anglais.isEmpty { return anglais }
        return nouveautes
    }

    /// Le manifeste tel qu'on le rend à l'interface : `nouveautes` est déjà dans la langue demandée, et
    /// `nouveautesEn` n'y est plus. L'interface n'a rien à savoir de ces deux clés.
    public func presente(_ langue: Langue) -> Manifest {
        var rendu = self
        rendu.nouveautes = nouveautes(langue)
        rendu.nouveautesEn = nil
        return rendu
    }

    public static let nomDeFichier = "manifeste.json"

    public static func lire(_ url: URL) throws -> Manifest {
        guard let donnees = try? Data(contentsOf: url) else { throw UpdateError.manifesteIllisible }
        return try lire(donnees: donnees)
    }

    /// Le manifeste contenu dans ces octets. Qui a vérifié une signature sur des octets lit le manifeste dans ces
    /// mêmes octets, jamais dans le fichier relu.
    public static func lire(donnees: Data) throws -> Manifest {
        guard let m = try? JSONDecoder().decode(Manifest.self, from: donnees),
              Version(m.version) != nil, Version(m.coqueMin) != nil
        else { throw UpdateError.manifesteIllisible }
        return m
    }
}

public enum UpdateError: Error, Equatable {
    /// Le fichier nommé ne correspond pas à l'empreinte du manifeste (ou manque).
    case empreinte(String)
    /// Chemin absolu, sortant du dossier, lien symbolique, ou fichier non déclaré.
    case cheminInterdit(String)
    case coqueTropAncienne
    /// Il manque un fichier indispensable (la page `index.html`).
    case incomplet(String)
    case manifesteIllisible
    /// Pas de version précédente vers laquelle revenir.
    case rienAvant
    /// Le manifeste n'est pas signé par la clé de Lyra.
    case signature
    /// Cette version a déjà été installée sur ce Mac et n'a pas démarré : elle a été mise de côté.
    case dejaEcartee(String)

    /// Pourquoi la mise à jour est refusée, en quelques mots. Le journal la note en français, quelle que soit la
    /// langue de l'app ; l'utilisateur la lit dans la sienne.
    public func raison(_ langue: Langue) -> String {
        switch self {
        case .empreinte(let fichier): return Texte.majEmpreinte.texte(["fichier": fichier], langue: langue)
        case .cheminInterdit(let fichier): return Texte.majCheminInterdit.texte(["fichier": fichier], langue: langue)
        case .coqueTropAncienne: return Texte.majCoqueTropAncienne.texte(langue: langue)
        case .incomplet(let fichier): return Texte.majIncomplet.texte(["fichier": fichier], langue: langue)
        case .manifesteIllisible: return Texte.majManifesteIllisible.texte(langue: langue)
        case .rienAvant: return Texte.majRienAvant.texte(langue: langue)
        case .signature: return Texte.majSignature.texte(langue: langue)
        case .dejaEcartee(let version): return Texte.majDejaEcartee.texte(["version": version], langue: langue)
        }
    }
}
