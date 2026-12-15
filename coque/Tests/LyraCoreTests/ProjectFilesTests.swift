import XCTest
@testable import LyraCore

/// Les vrais fichiers d'un projet. Chaque garde-fou a son test : c'est la seule partie de Lyra qui écrit hors de son dossier.
final class ProjectFilesTests: XCTestCase {
    /// Un faux dossier personnel jetable, avec un projet « atlas » dedans, et un dossier Lyra à part.
    private struct Banc {
        let paths: Paths
        let home: URL
        let projet: URL
        let fichiers: ProjectFiles
        var racines: Racines

        func chemin(_ relatif: String) -> String { projet.appendingPathComponent(relatif).path }
    }

    private func creer(_ url: URL) { try! FileManager.default.createDirectory(at: url, withIntermediateDirectories: true) }

    private func banc(maintenant: @escaping () -> Date = { date("2026-12-13 10:15:00") }) -> Banc {
        let paths = dossierTemporaire()
        // realpath : le dossier temporaire de macOS passe par un lien (/var → /private/var).
        let home = URL(fileURLWithPath: ProjectFiles.reel(FileManager.default.temporaryDirectory.path)!)
            .appendingPathComponent("lyra-home-\(UUID().uuidString)")
        let projet = home.appendingPathComponent("projets/atlas")
        for dossier in [".claude/skills/mesurer", ".claude/agents", "docs/plans", "memoire"] { creer(projet.appendingPathComponent(dossier)) }
        ecrire("# Atlas\n", projet.appendingPathComponent("CLAUDE.md"))
        ecrire("# Agents\n", projet.appendingPathComponent("AGENTS.md"))
        ecrire("lisez-moi", projet.appendingPathComponent("README.md"))
        ecrire("---\nname: mesurer\n---\nÉtapes.\n", projet.appendingPathComponent(".claude/skills/mesurer/SKILL.md"))
        ecrire("annexe", projet.appendingPathComponent(".claude/skills/mesurer/annexe.md"))
        ecrire("---\nname: relecteur\n---\n", projet.appendingPathComponent(".claude/agents/relecteur.md"))
        ecrire("pas un agent", projet.appendingPathComponent(".claude/agents/notes.txt"))
        ecrire("- un fait\n", projet.appendingPathComponent("memoire/MEMORY.md"))
        ecrire("# Passation\n", projet.appendingPathComponent("docs/passation.md"))
        ecrire("# Plan\n", projet.appendingPathComponent("docs/plans/etape-1.md"))
        let racines = Racines(instructions: [projet.path], skills: [projet.path + "/.claude/skills"], agents: [projet.path + "/.claude/agents"],
                              memory: [projet.path + "/memoire"], docs: [projet.path + "/docs"])
        return Banc(paths: paths, home: home, projet: projet, fichiers: ProjectFiles(paths: paths, home: home, now: maintenant), racines: racines)
    }

    private func attendre(_ erreur: ProjectFilesError, _ message: String = "", _ bloc: () throws -> Void, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertThrowsError(try bloc(), message, file: file, line: line) { XCTAssertEqual($0 as? ProjectFilesError, erreur, message, file: file, line: line) }
    }

    // MARK: Liste

    func test_liste_par_categorie() {
        let b = banc()
        let liste = b.fichiers.lister(b.racines)
        XCTAssertEqual(liste.refusees, [])
        XCTAssertEqual(liste.fichiers.map { "\($0.categorie):\($0.nom)" }, [
            "instructions:CLAUDE.md", "instructions:AGENTS.md",
            "skills:mesurer",
            "agents:relecteur.md",
            "memory:MEMORY.md",
            "docs:passation.md", "docs:plans/etape-1.md",
        ])
        let skill = liste.fichiers[2]
        XCTAssertEqual(skill.chemin, b.chemin(".claude/skills/mesurer/SKILL.md"))
        XCTAssertFalse(skill.lectureSeule)
        XCTAssertEqual(skill.taille, 31)
        XCTAssertGreaterThan(skill.modifie, 1_700_000_000_000)
    }

    func test_liste_ignore_dossiers_caches_et_dependances() {
        let b = banc()
        for dossier in ["docs/.brouillons", "docs/node_modules/paquet"] { creer(b.projet.appendingPathComponent(dossier)) }
        ecrire("x", b.projet.appendingPathComponent("docs/.brouillons/a.md"))
        ecrire("x", b.projet.appendingPathComponent("docs/node_modules/paquet/README.md"))
        XCTAssertEqual(b.fichiers.lister(Racines(docs: b.racines.docs)).fichiers.map(\.nom), ["passation.md", "plans/etape-1.md"])
    }

    // MARK: Emplacements admis

    func test_refuse_la_racine_du_disque_le_dossier_personnel_et_les_dossiers_systeme() {
        let b = banc()
        creer(b.home.appendingPathComponent("Library/Keychains"))
        ecrire("x", b.home.appendingPathComponent("CLAUDE.md"))
        let interdites = ["/", "~", "~/", b.home.path, b.home.deletingLastPathComponent().path + "/" + b.home.lastPathComponent + "/../" + b.home.lastPathComponent,
                          "/Users", "/System", "/System/Library", "/Library", "/usr", "/usr/bin", "/bin", "/etc", "/private/etc", "/private", "/private/var",
                          "/var", "/tmp", "/Applications", "/Volumes", "~/Library", "~/Library/Keychains"]
        for racine in interdites {
            if case .success(let r) = b.fichiers.examiner(racine) { XCTFail("« \(racine) » admise (\(r))") }
        }
        let liste = b.fichiers.lister(Racines(instructions: interdites))
        XCTAssertEqual(liste.fichiers, [])
        XCTAssertEqual(liste.refusees.map(\.racine), interdites)
    }

    func test_refuse_un_emplacement_qui_n_existe_pas_un_fichier_un_chemin_relatif_et_le_dossier_de_lyra() {
        let b = banc()
        ecrire("# dépôt", b.paths.depot.appendingPathComponent("a.md"))
        for racine in [b.chemin("absent"), b.chemin("CLAUDE.md"), "projets/atlas", "", b.paths.racine.path, b.paths.depot.path, b.paths.racine.deletingLastPathComponent().path] {
            if case .success(let r) = b.fichiers.examiner(racine) { XCTFail("« \(racine) » admise (\(r))") }
        }
        attendre(.horsRacine) { _ = try b.fichiers.lire(b.paths.depot.appendingPathComponent("a.md").path, racines: Racines(docs: [b.paths.depot.path])) }
    }

    func test_le_tilde_designe_le_dossier_personnel() throws {
        let b = banc()
        let racines = Racines(instructions: ["~/projets/atlas"])
        XCTAssertEqual(b.fichiers.lister(racines).fichiers.map(\.nom), ["CLAUDE.md", "AGENTS.md"])
        XCTAssertEqual(try b.fichiers.lire("~/projets/atlas/CLAUDE.md", racines: racines).texte, "# Atlas\n")
    }

    func test_seuls_les_emplacements_passes_comptent() {
        let b = banc()
        // Le fichier existe et son dossier serait admissible, mais l'interface ne l'a pas déclaré.
        attendre(.horsRacine) { _ = try b.fichiers.lire(b.chemin("docs/passation.md"), racines: Racines(skills: b.racines.skills)) }
        attendre(.horsRacine) { _ = try b.fichiers.lire(b.chemin("docs/passation.md"), racines: Racines()) }
        attendre(.horsRacine) { _ = try b.fichiers.ecrire(b.chemin("docs/passation.md"), texte: "x", empreinteLue: "", racines: Racines(skills: b.racines.skills)) }
    }

    // MARK: Chemin résolu strictement à l'intérieur

    func test_refuse_un_chemin_hors_des_emplacements_meme_deguise() {
        let b = banc()
        let dehors = b.home.appendingPathComponent("ailleurs")
        creer(dehors)
        ecrire("secret", dehors.appendingPathComponent("secret.md"))
        let racines = Racines(docs: b.racines.docs)
        for chemin in [dehors.path + "/secret.md", b.chemin("docs/../../../ailleurs/secret.md"), b.chemin("docs/../CLAUDE.md"), b.chemin("CLAUDE.md"),
                       "/etc/hosts", "docs/passation.md", "", b.chemin("docs")] {
            attendre(.horsRacine, chemin) { _ = try b.fichiers.lire(chemin, racines: racines) }
            attendre(.horsRacine, chemin) { _ = try b.fichiers.ecrire(chemin, texte: "écrasé", empreinteLue: "", racines: racines) }
            attendre(.horsRacine, chemin) { _ = try b.fichiers.versions(chemin, racines: racines) }
        }
        XCTAssertEqual(lire(dehors.appendingPathComponent("secret.md")), "secret")
        XCTAssertEqual(lire(b.projet.appendingPathComponent("CLAUDE.md")), "# Atlas\n")
    }

    func test_un_lien_symbolique_qui_sort_de_l_emplacement_est_refuse() throws {
        let b = banc()
        let dehors = b.home.appendingPathComponent("ailleurs")
        creer(dehors)
        ecrire("secret", dehors.appendingPathComponent("secret.md"))
        // Un lien vers un fichier, et un lien vers un dossier.
        try FileManager.default.createSymbolicLink(atPath: b.chemin("docs/lien.md"), withDestinationPath: dehors.path + "/secret.md")
        try FileManager.default.createSymbolicLink(atPath: b.chemin("docs/dossier-lie"), withDestinationPath: dehors.path)
        try FileManager.default.createSymbolicLink(atPath: b.chemin(".claude/skills/piege"), withDestinationPath: dehors.path)
        ecrire("faux skill", dehors.appendingPathComponent("SKILL.md"))
        for chemin in [b.chemin("docs/lien.md"), b.chemin("docs/dossier-lie/secret.md"), b.chemin(".claude/skills/piege/SKILL.md")] {
            attendre(.horsRacine, chemin) { _ = try b.fichiers.lire(chemin, racines: b.racines) }
            attendre(.horsRacine, chemin) { _ = try b.fichiers.ecrire(chemin, texte: "écrasé", empreinteLue: "", racines: b.racines) }
        }
        XCTAssertEqual(lire(dehors.appendingPathComponent("secret.md")), "secret")
        // La liste ne les montre pas non plus.
        let noms = b.fichiers.lister(b.racines).fichiers.map(\.nom)
        XCTAssertFalse(noms.contains("lien.md"))
        XCTAssertFalse(noms.contains("piege"))
        XCTAssertFalse(noms.contains { $0.hasPrefix("dossier-lie") })
    }

    func test_un_lien_symbolique_qui_reste_dans_l_emplacement_est_suivi() throws {
        let b = banc()
        try FileManager.default.createSymbolicLink(atPath: b.chemin("docs/raccourci.md"), withDestinationPath: b.chemin("docs/passation.md"))
        XCTAssertEqual(try b.fichiers.lire(b.chemin("docs/raccourci.md"), racines: b.racines).texte, "# Passation\n")
        // Un emplacement déclaré par un lien vaut pour sa cible.
        let lien = b.home.appendingPathComponent("lien-vers-docs").path
        try FileManager.default.createSymbolicLink(atPath: lien, withDestinationPath: b.chemin("docs"))
        XCTAssertEqual(b.fichiers.lister(Racines(docs: [lien])).fichiers.map(\.chemin), [b.chemin("docs/passation.md"), b.chemin("docs/plans/etape-1.md")])
    }

    // MARK: Uniquement des fichiers Markdown de 1 Mo au plus

    func test_refuse_ce_qui_n_est_pas_un_fichier_markdown() throws {
        let b = banc()
        creer(b.projet.appendingPathComponent("docs/dossier.md"))
        ecrire("{}", b.projet.appendingPathComponent("docs/config.json"))
        try FileManager.default.createSymbolicLink(atPath: b.chemin("docs/deguise.md"), withDestinationPath: b.chemin("docs/config.json"))
        for chemin in [b.chemin(".claude/agents/notes.txt"), b.chemin("docs/config.json"), b.chemin("docs/dossier.md"), b.chemin("docs/deguise.md")] {
            attendre(.typeRefuse, chemin) { _ = try b.fichiers.lire(chemin, racines: b.racines) }
            attendre(.typeRefuse, chemin) { _ = try b.fichiers.ecrire(chemin, texte: "x", empreinteLue: "", racines: b.racines) }
        }
        XCTAssertEqual(lire(b.projet.appendingPathComponent("docs/config.json")), "{}")
        attendre(.introuvable) { _ = try b.fichiers.lire(b.chemin("docs/absent.md"), racines: b.racines) }
    }

    func test_refuse_un_fichier_de_plus_de_1_mo_a_la_lecture_et_a_l_ecriture() throws {
        let b = banc()
        ecrire(String(repeating: "a", count: ProjectFiles.tailleMax + 1), b.projet.appendingPathComponent("docs/gros.md"))
        attendre(.tropGros) { _ = try b.fichiers.lire(b.chemin("docs/gros.md"), racines: b.racines) }
        XCTAssertFalse(b.fichiers.lister(b.racines).fichiers.contains { $0.nom == "gros.md" })
        let lu = try b.fichiers.lire(b.chemin("docs/passation.md"), racines: b.racines)
        attendre(.tropGros) {
            _ = try b.fichiers.ecrire(b.chemin("docs/passation.md"), texte: String(repeating: "é", count: ProjectFiles.tailleMax / 2 + 1), empreinteLue: lu.empreinte, racines: b.racines)
        }
        XCTAssertEqual(lire(b.projet.appendingPathComponent("docs/passation.md")), "# Passation\n")
        // Juste à la limite : accepté.
        XCTAssertNoThrow(try b.fichiers.ecrire(b.chemin("docs/passation.md"), texte: String(repeating: "a", count: ProjectFiles.tailleMax), empreinteLue: lu.empreinte, racines: b.racines))
    }

    func test_refuse_un_fichier_qui_n_est_pas_du_texte() throws {
        let b = banc()
        try Data([0xff, 0xfe, 0x00, 0xc3]).write(to: b.projet.appendingPathComponent("docs/binaire.md"))
        attendre(.illisible) { _ = try b.fichiers.lire(b.chemin("docs/binaire.md"), racines: b.racines) }
    }

    // MARK: Lecture et écriture

    func test_lire_rend_le_texte_et_son_empreinte() throws {
        let b = banc()
        let lu = try b.fichiers.lire(b.chemin("CLAUDE.md"), racines: b.racines)
        XCTAssertEqual(lu.texte, "# Atlas\n")
        XCTAssertEqual(lu.empreinte, ProjectFiles.empreinte(Data("# Atlas\n".utf8)))
        XCTAssertEqual(lu.empreinte.count, 64)
        XCTAssertFalse(lu.lectureSeule)
    }

    func test_ecrire_remplace_le_vrai_fichier_et_garde_une_copie_datee_de_l_ancienne_version() throws {
        let b = banc()
        let chemin = b.chemin(".claude/skills/mesurer/SKILL.md")
        let lu = try b.fichiers.lire(chemin, racines: b.racines)
        let resultat = try b.fichiers.ecrire(chemin, texte: "Nouvelle version.\n", empreinteLue: lu.empreinte, racines: b.racines)
        XCTAssertEqual(resultat, .ecrit(empreinte: ProjectFiles.empreinte(Data("Nouvelle version.\n".utf8))))
        XCTAssertEqual(lire(URL(fileURLWithPath: chemin)), "Nouvelle version.\n")
        // La copie est dans sauvegardes/fichiers/, datée, avec l'ancien contenu.
        let dossiers = try FileManager.default.contentsOfDirectory(at: b.paths.sauvegardes.appendingPathComponent("fichiers"), includingPropertiesForKeys: nil)
        XCTAssertEqual(dossiers.count, 1)
        XCTAssertEqual(lire(dossiers[0].appendingPathComponent("2026-12-13-101500.md")), lu.texte)
        XCTAssertEqual(lire(dossiers[0].appendingPathComponent("chemin.txt")), chemin + "\n")
        XCTAssertEqual(try b.fichiers.versions(chemin, racines: b.racines), [VersionFichier(nom: "2026-12-13-101500.md", date: "2026-12-13 10:15:00", taille: 31)])
        XCTAssertEqual(try b.fichiers.lireVersion(chemin, version: "2026-12-13-101500.md", racines: b.racines), lu.texte)
    }

    func test_deux_ecritures_dans_la_meme_seconde_gardent_deux_copies() throws {
        let b = banc()
        let chemin = b.chemin("CLAUDE.md")
        var empreinte = try b.fichiers.lire(chemin, racines: b.racines).empreinte
        for texte in ["v2", "v3"] {
            guard case .ecrit(let nouvelle) = try b.fichiers.ecrire(chemin, texte: texte, empreinteLue: empreinte, racines: b.racines) else { return XCTFail() }
            empreinte = nouvelle
        }
        let versions = try b.fichiers.versions(chemin, racines: b.racines)
        XCTAssertEqual(versions.map(\.nom), ["2026-12-13-101500-2.md", "2026-12-13-101500.md"])
        XCTAssertEqual(try b.fichiers.lireVersion(chemin, version: versions[0].nom, racines: b.racines), "v2")
        XCTAssertEqual(try b.fichiers.lireVersion(chemin, version: versions[1].nom, racines: b.racines), "# Atlas\n")
    }

    func test_enregistrer_sans_rien_changer_n_ecrit_rien_et_ne_garde_pas_de_copie() throws {
        let b = banc()
        let chemin = b.chemin("CLAUDE.md")
        let lu = try b.fichiers.lire(chemin, racines: b.racines)
        XCTAssertEqual(try b.fichiers.ecrire(chemin, texte: lu.texte, empreinteLue: lu.empreinte, racines: b.racines), .ecrit(empreinte: lu.empreinte))
        XCTAssertEqual(try b.fichiers.versions(chemin, racines: b.racines), [])
    }

    func test_les_30_dernieres_versions_sont_gardees() throws {
        var maintenant = date("2026-12-13 10:00:00")
        let b = banc(maintenant: { maintenant })
        let chemin = b.chemin("CLAUDE.md")
        var empreinte = try b.fichiers.lire(chemin, racines: b.racines).empreinte
        for i in 1...35 {
            maintenant = date(String(format: "2026-12-13 10:%02d:00", i))
            guard case .ecrit(let nouvelle) = try b.fichiers.ecrire(chemin, texte: "version \(i)", empreinteLue: empreinte, racines: b.racines) else { return XCTFail() }
            empreinte = nouvelle
        }
        let versions = try b.fichiers.versions(chemin, racines: b.racines)
        XCTAssertEqual(versions.count, ProjectFiles.versionsGardees)
        XCTAssertEqual(versions.first?.nom, "2026-12-13-103500.md")
        XCTAssertEqual(versions.last?.nom, "2026-12-13-100600.md")
        attendre(.introuvable) { _ = try b.fichiers.lireVersion(chemin, version: "../../../espace.json", racines: b.racines) }
    }

    func test_l_ecriture_est_atomique_et_garde_les_droits_du_fichier() throws {
        let b = banc()
        let chemin = b.chemin("docs/passation.md")
        try FileManager.default.setAttributes([.posixPermissions: 0o640], ofItemAtPath: chemin)
        let avant = try FileManager.default.attributesOfItem(atPath: chemin)[.systemFileNumber] as? Int
        let lu = try b.fichiers.lire(chemin, racines: b.racines)
        _ = try b.fichiers.ecrire(chemin, texte: "après", empreinteLue: lu.empreinte, racines: b.racines)
        let attributs = try FileManager.default.attributesOfItem(atPath: chemin)
        XCTAssertEqual(attributs[.posixPermissions] as? Int, 0o640)
        // Le fichier a été remplacé d'un seul coup par un autre (rename), pas réécrit sur place ; rien ne traîne à côté.
        XCTAssertNotEqual(attributs[.systemFileNumber] as? Int, avant)
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: b.chemin("docs")).sorted(), ["passation.md", "plans"])
    }

    func test_une_ecriture_impossible_laisse_le_fichier_intact_et_rien_a_cote() throws {
        let b = banc()
        let chemin = b.chemin("docs/passation.md")
        let lu = try b.fichiers.lire(chemin, racines: b.racines)
        try FileManager.default.setAttributes([.posixPermissions: 0o500], ofItemAtPath: b.chemin("docs"))
        defer { try? FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: b.chemin("docs")) }
        XCTAssertThrowsError(try b.fichiers.ecrire(chemin, texte: "après", empreinteLue: lu.empreinte, racines: b.racines))
        XCTAssertEqual(lire(URL(fileURLWithPath: chemin)), "# Passation\n")
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: b.chemin("docs")).sorted(), ["passation.md", "plans"])
    }

    // MARK: Conflit

    func test_conflit_si_le_fichier_a_change_depuis_sa_lecture() throws {
        let b = banc()
        let chemin = b.chemin("CLAUDE.md")
        let lu = try b.fichiers.lire(chemin, racines: b.racines)
        // Entre-temps, Claude ou un éditeur modifie le fichier.
        ecrire("# Atlas\n\nModifié ailleurs.\n", URL(fileURLWithPath: chemin))
        let resultat = try b.fichiers.ecrire(chemin, texte: "# Atlas\n\nModifié dans Lyra.\n", empreinteLue: lu.empreinte, racines: b.racines)
        XCTAssertEqual(resultat, .conflit(texte: "# Atlas\n\nModifié ailleurs.\n", empreinte: ProjectFiles.empreinte(Data("# Atlas\n\nModifié ailleurs.\n".utf8))))
        // Rien n'a été écrit, aucune copie n'a été faite.
        XCTAssertEqual(lire(URL(fileURLWithPath: chemin)), "# Atlas\n\nModifié ailleurs.\n")
        XCTAssertEqual(try b.fichiers.versions(chemin, racines: b.racines), [])
        // « Garder ma version » : l'interface renvoie l'empreinte de la version du disque qu'elle vient de montrer.
        guard case .conflit(_, let actuelle) = resultat else { return XCTFail() }
        XCTAssertEqual(try b.fichiers.ecrire(chemin, texte: "# Atlas\n\nModifié dans Lyra.\n", empreinteLue: actuelle, racines: b.racines),
                       .ecrit(empreinte: ProjectFiles.empreinte(Data("# Atlas\n\nModifié dans Lyra.\n".utf8))))
        XCTAssertEqual(try b.fichiers.lireVersion(chemin, version: "2026-12-13-101500.md", racines: b.racines), "# Atlas\n\nModifié ailleurs.\n")
    }

    func test_une_ecriture_sans_empreinte_est_un_conflit() throws {
        let b = banc()
        guard case .conflit = try b.fichiers.ecrire(b.chemin("CLAUDE.md"), texte: "x", empreinteLue: "", racines: b.racines) else { return XCTFail("écrit sans empreinte") }
        XCTAssertEqual(lire(b.projet.appendingPathComponent("CLAUDE.md")), "# Atlas\n")
    }

    // MARK: Plugins en lecture seule

    func test_un_fichier_sous_plugins_est_en_lecture_seule() throws {
        let b = banc()
        let plugin = b.home.appendingPathComponent(".claude/plugins/cache/outillage/skills")
        creer(plugin.appendingPathComponent("relecture"))
        ecrire("fourni par un plugin", plugin.appendingPathComponent("relecture/SKILL.md"))
        let racines = Racines(skills: [plugin.path], agents: [plugin.path])
        let chemin = plugin.path + "/relecture/SKILL.md"
        XCTAssertEqual(b.fichiers.lister(racines).fichiers.filter { $0.categorie == "skills" }.map(\.lectureSeule), [true])
        let lu = try b.fichiers.lire(chemin, racines: racines)
        XCTAssertTrue(lu.lectureSeule)
        attendre(.lectureSeule) { _ = try b.fichiers.ecrire(chemin, texte: "modifié", empreinteLue: lu.empreinte, racines: racines) }
        attendre(.lectureSeule) { _ = try b.fichiers.creer(.skills, nom: "nouveau", dans: plugin.path, racines: racines) }
        attendre(.lectureSeule) { _ = try b.fichiers.creer(.agents, nom: "nouveau", dans: plugin.path, racines: racines) }
        XCTAssertEqual(lire(URL(fileURLWithPath: chemin)), "fourni par un plugin")
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: plugin.path), ["relecture"])
    }

    // MARK: Création depuis un modèle

    func test_creer_un_skill_et_un_agent_depuis_un_modele() throws {
        let b = banc()
        let skill = try b.fichiers.creer(.skills, nom: "publier-carte", dans: b.racines.skills[0], racines: b.racines)
        XCTAssertEqual(skill, b.chemin(".claude/skills/publier-carte/SKILL.md"))
        XCTAssertTrue(lire(URL(fileURLWithPath: skill)).hasPrefix("---\nname: publier-carte\ndescription: "))
        let agent = try b.fichiers.creer(.agents, nom: "cartographe", dans: b.racines.agents[0], racines: b.racines)
        XCTAssertEqual(agent, b.chemin(".claude/agents/cartographe.md"))
        XCTAssertTrue(lire(URL(fileURLWithPath: agent)).hasPrefix("---\nname: cartographe\ndescription: "))
        XCTAssertEqual(b.fichiers.lister(b.racines).fichiers.filter { ["skills", "agents"].contains($0.categorie) }.map(\.nom),
                       ["mesurer", "publier-carte", "cartographe.md", "relecteur.md"])
        // Le fichier créé s'ouvre et s'enregistre comme les autres.
        let lu = try b.fichiers.lire(skill, racines: b.racines)
        XCTAssertNoThrow(try b.fichiers.ecrire(skill, texte: lu.texte + "suite", empreinteLue: lu.empreinte, racines: b.racines))
    }

    func test_creer_refuse_un_nom_invalide_un_nom_pris_et_un_emplacement_non_declare() throws {
        let b = banc()
        for nom in ["", "../evasion", "a/b", "Majuscule", "avec espace", ".cache", "-tiret", String(repeating: "a", count: 64), "é"] {
            attendre(.nomInvalide, nom) { _ = try b.fichiers.creer(.skills, nom: nom, dans: b.racines.skills[0], racines: b.racines) }
        }
        attendre(.existeDeja) { _ = try b.fichiers.creer(.skills, nom: "mesurer", dans: b.racines.skills[0], racines: b.racines) }
        attendre(.existeDeja) { _ = try b.fichiers.creer(.agents, nom: "relecteur", dans: b.racines.agents[0], racines: b.racines) }
        XCTAssertEqual(lire(b.projet.appendingPathComponent(".claude/agents/relecteur.md")), "---\nname: relecteur\n---\n")
        // L'emplacement doit être déclaré pour cette catégorie précise.
        attendre(.horsRacine) { _ = try b.fichiers.creer(.skills, nom: "nouveau", dans: b.racines.docs[0], racines: b.racines) }
        attendre(.horsRacine) { _ = try b.fichiers.creer(.agents, nom: "nouveau", dans: b.home.path, racines: b.racines) }
        attendre(.horsRacine) { _ = try b.fichiers.creer(.skills, nom: "nouveau", dans: b.chemin("absent"), racines: Racines(skills: [b.chemin("absent")])) }
        attendre(.typeRefuse) { _ = try b.fichiers.creer(.docs, nom: "nouveau", dans: b.racines.docs[0], racines: b.racines) }
    }

    // MARK: Emplacements habituels

    func test_emplacements_habituels_d_un_dossier_de_projet() {
        let b = banc()
        let cle = b.projet.path.map { $0.isASCII && ($0.isLetter || $0.isNumber) ? String($0) : "-" }.joined()
        let memoire = b.home.appendingPathComponent(".claude/projects/\(cle)/memory")
        creer(memoire)
        XCTAssertEqual(b.fichiers.emplacementsHabituels("~/projets/atlas/"), Racines(
            instructions: [b.projet.path], skills: [b.projet.path + "/.claude/skills"], agents: [b.projet.path + "/.claude/agents"],
            memory: [memoire.path], docs: [b.projet.path + "/docs"]))
        // Un dossier sans rien de tout cela : seulement lui-même, pour ses CLAUDE.md et AGENTS.md à venir.
        creer(b.home.appendingPathComponent("projets/vide"))
        XCTAssertEqual(b.fichiers.emplacementsHabituels(b.home.path + "/projets/vide"), Racines(instructions: [b.home.path + "/projets/vide"]))
        // Un dossier refusé ou absent : rien.
        XCTAssertEqual(b.fichiers.emplacementsHabituels("~"), Racines())
        XCTAssertEqual(b.fichiers.emplacementsHabituels("/"), Racines())
        XCTAssertEqual(b.fichiers.emplacementsHabituels(b.home.path + "/projets/absent"), Racines())
    }

    func test_les_racines_se_lisent_d_un_json_incomplet() throws {
        let racines = try JSONDecoder().decode(Racines.self, from: Data(#"{"skills":["/a"],"autre":1}"#.utf8))
        XCTAssertEqual(racines, Racines(skills: ["/a"]))
    }
}
