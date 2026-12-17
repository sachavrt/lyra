import XCTest
@testable import LyraCore

/// Le manifeste tel que la coque 2.1.0, déjà installée chez les utilisateurs, le décode : six champs, tous obligatoires.
private struct ManifesteDeLaCoque210: Codable {
    var version: String
    var date: String
    var nouveautes: [String]
    var coqueMin: String
    var format: Int
    var fichiers: [String: String]
}

final class NouveautesTests: XCTestCase {
    private let ancien = #"{"version":"2.2.3","date":"2026-12-14","nouveautes":["Un bouton « Tout sélectionner »."],"coqueMin":"2.1.0","format":2,"fichiers":{"index.html":"00"}}"#
    private let nouveau = #"{"version":"2.3.0","date":"2026-12-15","nouveautes":["Lyra parle anglais."],"nouveautesEn":["Lyra speaks English."],"coqueMin":"2.1.0","format":2,"fichiers":{"index.html":"00"}}"#

    private func decoder(_ json: String) throws -> Manifest { try JSONDecoder().decode(Manifest.self, from: Data(json.utf8)) }

    private func objet(_ m: Manifest) throws -> [String: Any] {
        try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(m)) as? [String: Any])
    }

    func test_un_manifeste_a_deux_langues_donne_les_nouveautes_de_la_langue() throws {
        let m = try decoder(nouveau)
        XCTAssertEqual(m.nouveautes(.fr), ["Lyra parle anglais."])
        XCTAssertEqual(m.nouveautes(.en), ["Lyra speaks English."])
    }

    func test_un_paquet_ancien_sans_anglais_retombe_sur_le_francais() throws {
        let m = try decoder(ancien)
        XCTAssertNil(m.nouveautesEn)
        XCTAssertEqual(m.nouveautes(.fr), ["Un bouton « Tout sélectionner »."])
        XCTAssertEqual(m.nouveautes(.en), ["Un bouton « Tout sélectionner »."])
        var vide = m
        vide.nouveautesEn = []
        XCTAssertEqual(vide.nouveautes(.en), ["Un bouton « Tout sélectionner »."], "une liste anglaise vide ne vaut pas mieux qu'une liste absente")
    }

    /// `nouveautesEn` ne sert qu'à l'affichage : mal formé (un texte au lieu d'une liste), il est ignoré, et le
    /// paquet reste lisible, comme pour la coque 2.1.0 qui ne connaît pas cette clé.
    func test_un_nouveautesEn_mal_forme_est_ignore_sans_rendre_le_manifeste_illisible() throws {
        let json = #"{"version":"2.3.0","date":"2026-12-15","nouveautes":["Lyra parle anglais."],"nouveautesEn":"Lyra speaks English.","coqueMin":"2.1.0","format":2,"fichiers":{}}"#
        let m = try JSONDecoder().decode(Manifest.self, from: Data(json.utf8))
        XCTAssertEqual(m.nouveautes, ["Lyra parle anglais."])
        XCTAssertNil(m.nouveautesEn)
    }

    /// Ce que la coque rend à l'interface (`info`, `majChercher`) : `nouveautes` est déjà dans la bonne langue,
    /// et l'interface ne voit jamais `nouveautesEn`.
    func test_le_manifeste_rendu_a_l_interface_n_a_qu_une_cle_dans_la_langue_courante() throws {
        let m = try decoder(nouveau)
        let enAnglais = try objet(m.presente(.en))
        XCTAssertEqual(enAnglais["nouveautes"] as? [String], ["Lyra speaks English."])
        XCTAssertNil(enAnglais["nouveautesEn"])
        let enFrancais = try objet(m.presente(.fr))
        XCTAssertEqual(enFrancais["nouveautes"] as? [String], ["Lyra parle anglais."])
        XCTAssertNil(enFrancais["nouveautesEn"])
        // Le reste du manifeste est rendu tel quel.
        for cle in ["version", "date", "coqueMin"] { XCTAssertEqual(enAnglais[cle] as? String, try objet(m)[cle] as? String) }
        XCTAssertEqual(enAnglais["format"] as? Int, 2)
        XCTAssertEqual(enAnglais["fichiers"] as? [String: String], ["index.html": "00"])
        let ancienRendu = try objet(try decoder(ancien).presente(.en))
        XCTAssertEqual(ancienRendu["nouveautes"] as? [String], ["Un bouton « Tout sélectionner »."])
    }

    func test_la_coque_2_1_0_lit_toujours_un_manifeste_a_deux_langues() throws {
        let lu = try JSONDecoder().decode(ManifesteDeLaCoque210.self, from: Data(nouveau.utf8))
        XCTAssertEqual(lu.nouveautes, ["Lyra parle anglais."], "la coque 2.1.0 affiche le français")
        // Et ce que la coque 2.2.0 écrit elle-même reste lisible par la 2.1.0.
        let reecrit = try JSONEncoder().encode(try decoder(nouveau))
        XCTAssertEqual(try JSONDecoder().decode(ManifesteDeLaCoque210.self, from: reecrit).nouveautes, ["Lyra parle anglais."])
    }

    func test_un_paquet_garde_ses_deux_langues_une_fois_installe() throws {
        let p = dossierTemporaire()
        let usine = paquet(p.racine.appendingPathComponent("usine"), version: "2.0.0", nouveautes: ["Première version"], nouveautesEn: ["First version"])
        let store = InterfaceStore(paths: p, usine: usine)
        let maj = Updater(paths: p, store: store, coque: Coque.version)
        ecrire(espaceValide, p.espace)
        _ = try maj.installer(usine, backups: Backups(paths: p))
        paquet(p.misesAJour.appendingPathComponent("2.0.1"), version: "2.0.1", nouveautes: ["Correctif"], nouveautesEn: ["Fix"])
        paquet(p.misesAJour.appendingPathComponent("2.0.2"), version: "2.0.2", nouveautes: ["Paquet ancien"])
        XCTAssertEqual(maj.disponible()?.1.nouveautes(.en), ["Paquet ancien"])
        _ = try maj.installer(p.misesAJour.appendingPathComponent("2.0.1"), backups: Backups(paths: p))
        XCTAssertEqual(store.historique().map { $0.nouveautes(.en) }, [["Fix"], ["First version"]])
        XCTAssertEqual(store.historique().map { $0.nouveautes(.fr) }, [["Correctif"], ["Première version"]])
    }
}

final class VersionCoqueTests: XCTestCase {
    func test_la_coque_est_en_2_4_0() {
        XCTAssertEqual(Coque.version, Version("2.4.0"))
        XCTAssertEqual(Coque.version.description, "2.4.0")
    }

    /// Le fichier `Info.plist` du dépôt porte le même numéro que la constante (le script de construction le repose de toute façon).
    func test_info_plist_porte_la_version_de_la_coque() throws {
        let plist = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("Ressources/Info.plist")
        let contenu = try XCTUnwrap(PropertyListSerialization.propertyList(from: Data(contentsOf: plist), format: nil) as? [String: Any])
        XCTAssertEqual(contenu["CFBundleShortVersionString"] as? String, Coque.version.description)
        XCTAssertEqual(contenu["CFBundleVersion"] as? String, Coque.version.description)
        // La langue vient de l'app : l'anglais par défaut, le français au choix, sans fichier de traduction du système.
        XCTAssertEqual(contenu["CFBundleDevelopmentRegion"] as? String, "en")
        XCTAssertEqual(contenu["CFBundleLocalizations"] as? [String], ["en", "fr"])
    }

    func test_une_interface_faite_pour_la_coque_2_1_0_s_installe_toujours() throws {
        let p = dossierTemporaire()
        let usine = paquet(p.racine.appendingPathComponent("usine"), version: "2.0.0")
        let store = InterfaceStore(paths: p, usine: usine)
        let maj = Updater(paths: p, store: store, coque: Coque.version)
        ecrire(espaceValide, p.espace)
        _ = try maj.installer(usine, backups: Backups(paths: p))
        let d = paquet(p.misesAJour.appendingPathComponent("2.2.3"), version: "2.2.3", coqueMin: "2.1.0")
        XCTAssertEqual(maj.disponible()?.1.version, "2.2.3")
        XCTAssertEqual(try maj.installer(d, backups: Backups(paths: p)).version, "2.2.3")
        XCTAssertEqual(store.actuelle, Version("2.2.3"))
        // Une interface qui demande exactement cette coque passe ; une interface qui demande plus ne passe pas.
        XCTAssertNoThrow(try maj.verifier(paquet(p.misesAJour.appendingPathComponent("2.3.0"), version: "2.3.0", coqueMin: Coque.version.description)))
        let tropRecente = paquet(p.misesAJour.appendingPathComponent("98.0.0"), version: "98.0.0", coqueMin: "99.0.0")
        XCTAssertThrowsError(try maj.verifier(tropRecente)) { XCTAssertEqual($0 as? UpdateError, .coqueTropAncienne) }
    }
}
