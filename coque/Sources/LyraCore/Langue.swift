import Foundation

/// Les deux langues de Lyra. La langue vient de l'espace ouvert dans l'interface (acte `lang` du pont),
/// jamais des réglages de macOS.
public enum Langue: String, CaseIterable, Equatable {
    case en, fr

    /// Tant que l'interface n'a rien dit, la coque parle anglais.
    public static let parDefaut: Langue = .en

    private static let verrou = NSLock()
    private static var enCours: Langue = parDefaut

    /// La langue dans laquelle la coque parle en ce moment : menus, alertes, panneaux, et tout message rendu à
    /// l'interface (les erreurs de LyraCore la lisent ici). L'app la pose au lancement, puis à chaque acte `lang`.
    public static var courante: Langue {
        get { verrou.lock(); defer { verrou.unlock() }; return enCours }
        set { verrou.lock(); enCours = newValue; verrou.unlock() }
    }
}

/// La langue retenue d'un lancement à l'autre.
///
/// Dans la vraie app, elle est rangée dans les préférences de l'app (UserDefaults). Dans un dossier d'essai
/// (`LYRA_HOME`), elle est rangée dans ce dossier, fichier `langue.txt` : un essai ne lit ni n'écrit les
/// préférences réelles.
public struct LangueRetenue {
    public static let cle = "langue"
    public static let nomFichier = "langue.txt"

    enum Rangement {
        case preferences(UserDefaults)
        case fichier(URL)
    }

    private let rangement: Rangement

    public init(paths: Paths, preferences: UserDefaults = .standard) {
        rangement = paths.reel ? .preferences(preferences) : .fichier(paths.racine.appendingPathComponent(Self.nomFichier))
    }

    init(rangement: Rangement) { self.rangement = rangement }

    /// La langue retenue. Rien de retenu, ou une valeur qui n'est pas une langue de Lyra : l'anglais.
    public func lire() -> Langue {
        let valeur: String?
        switch rangement {
        case .preferences(let preferences): valeur = preferences.string(forKey: Self.cle)
        case .fichier(let fichier): valeur = (try? Data(contentsOf: fichier)).flatMap { String(data: $0, encoding: .utf8) }
        }
        return valeur.flatMap { Langue(rawValue: $0.trimmingCharacters(in: .whitespacesAndNewlines)) } ?? .parDefaut
    }

    /// La langue au lancement de l'app. Ce qui est retenu passe d'abord. Sinon, si un espace existe déjà, c'est le sien :
    /// `prefs.lang`, et le français pour un espace sans langue (un espace d'avant la traduction, comme dans
    /// l'interface). Une coque neuve posée sur une interface plus ancienne, qui n'envoie jamais `lang`, parle ainsi
    /// la même langue qu'elle. Sans espace, ou avec un espace illisible : l'anglais.
    public func auLancement(espace: URL) -> Langue {
        if existe { return lire() }
        guard let donnees = try? Data(contentsOf: espace),
              let lu = try? JSONSerialization.jsonObject(with: donnees) as? [String: Any],
              let reglages = lu["prefs"] as? [String: Any] else { return .parDefaut }
        guard let valeur = reglages["lang"] as? String else { return .fr }
        return Langue(rawValue: valeur) ?? .parDefaut
    }

    /// Retient la langue que l'interface annonce : `"en"` ou `"fr"`, tels quels. Rend la langue retenue,
    /// ou `nil` pour toute autre valeur : elle est ignorée, et ce qui était retenu ne change pas.
    @discardableResult
    public func retenir(_ valeur: String) -> Langue? {
        guard let langue = Langue(rawValue: valeur) else { return nil }
        if langue == lire(), existe { return langue }
        switch rangement {
        case .preferences(let preferences): preferences.set(langue.rawValue, forKey: Self.cle)
        case .fichier(let fichier): try? Data(langue.rawValue.utf8).write(to: fichier, options: .atomic)
        }
        return langue
    }

    /// Vrai si quelque chose est déjà rangé (même illisible).
    private var existe: Bool {
        switch rangement {
        case .preferences(let preferences): return preferences.object(forKey: Self.cle) != nil
        case .fichier(let fichier): return FileManager.default.fileExists(atPath: fichier.path)
        }
    }
}
