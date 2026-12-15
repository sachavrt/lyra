import XCTest
@testable import LyraCore

final class ExportFolderTests: XCTestCase {
    private let gestion = FileManager.default

    /// Un dossier jetable, effacé à la fin du test.
    private func dossier() -> URL {
        let url = gestion.temporaryDirectory.appendingPathComponent("lyra-export-\(UUID().uuidString)", isDirectory: true)
        try! gestion.createDirectory(at: url, withIntermediateDirectories: true)
        addTeardownBlock { try? FileManager.default.removeItem(at: url) }
        return url
    }

    private func poser(_ contenu: Data, _ racine: URL, _ chemin: String) {
        let url = racine.appendingPathComponent(chemin)
        try! gestion.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try! contenu.write(to: url)
    }

    private func poser(_ texte: String, _ racine: URL, _ chemin: String) { poser(Data(texte.utf8), racine, chemin) }

    /// Un faux export : deux pages dont une sous-page, un CSV, une image, un PDF, un fichier caché.
    private func exportSynthetique() -> URL {
        let racine = dossier()
        poser("# Accueil\n\nBonjour.\n", racine, "Accueil 0123456789abcdef0123456789abcdef.md")
        poser("# Détail\n", racine, "Accueil/Détail 11112222333344445555666677778888.md")
        poser("Nom,Statut\nUn,Fait\n", racine, "Suivi 99990000999900009999000099990000_all.csv")
        poser(Data([0x89, 0x50, 0x4E, 0x47]), racine, "Accueil/image.png")
        poser("%PDF", racine, "notice.pdf")
        poser("x", racine, ".DS_Store")
        poser("x", racine, "__MACOSX/._Accueil.md")
        return racine
    }

    func test_reads_a_synthetic_export() throws {
        let fichiers = try ExportFolder.lire(exportSynthetique())
        XCTAssertEqual(fichiers.map(\.chemin), [
            "Accueil 0123456789abcdef0123456789abcdef.md",
            "Accueil/Détail 11112222333344445555666677778888.md",
            "Accueil/image.png",
            "Suivi 99990000999900009999000099990000_all.csv",
            "notice.pdf",
        ])
        XCTAssertEqual(fichiers[0].texte, "# Accueil\n\nBonjour.\n")
        XCTAssertEqual(fichiers[1].texte, "# Détail\n")
        XCTAssertEqual(fichiers[2].base64, "iVBORw==")
        XCTAssertNil(fichiers[2].texte)
        XCTAssertEqual(fichiers[3].texte, "Nom,Statut\nUn,Fait\n")
        // Un format que l'import ne connaît pas : mentionné, jamais lu.
        XCTAssertEqual(fichiers[4], ExportFolder.Fichier(chemin: "notice.pdf", taille: 4))
    }

    func test_paths_are_composed_unicode_even_when_the_disk_name_is_decomposed() throws {
        let racine = dossier()
        poser("# Été\n", racine, "Été 0123456789abcdef0123456789abcdef.md".decomposedStringWithCanonicalMapping)
        let chemin = try ExportFolder.lire(racine)[0].chemin
        XCTAssertEqual(Array(chemin.unicodeScalars), Array("Été 0123456789abcdef0123456789abcdef.md".precomposedStringWithCanonicalMapping.unicodeScalars))
    }

    func test_reads_the_repository_fixture_with_emoji_folder() throws {
        let jeu = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
            .appendingPathComponent("../../../tests/jeux/notion").standardizedFileURL
        let fichiers = try ExportFolder.lire(jeu)
        XCTAssertEqual(fichiers.count, 23)
        XCTAssertEqual(fichiers.filter { $0.texte != nil }.count, 21)
        XCTAssertEqual(fichiers.filter { $0.base64 != nil }.map(\.chemin), ["Recettes/Desserts/tarte.png"])
        XCTAssertTrue(fichiers.contains { $0.chemin.hasPrefix("🌱 Jardin/Semences/") && $0.texte?.hasPrefix("# Basilic") == true })
    }

    func test_symbolic_links_are_refused_and_never_followed() throws {
        let dehors = dossier()
        poser("secret hors de l'export", dehors, "secret.md")
        poser("# Ailleurs\n", dehors, "ailleurs/Page.md")
        let racine = exportSynthetique()
        try gestion.createSymbolicLink(at: racine.appendingPathComponent("raccourci.md"), withDestinationURL: dehors.appendingPathComponent("secret.md"))
        try gestion.createSymbolicLink(at: racine.appendingPathComponent("vers-dossier"), withDestinationURL: dehors.appendingPathComponent("ailleurs"))
        let fichiers = try ExportFolder.lire(racine)
        XCTAssertEqual(fichiers.first { $0.chemin == "raccourci.md" }, ExportFolder.Fichier(chemin: "raccourci.md", taille: 0, raison: "lien"))
        XCTAssertEqual(fichiers.first { $0.chemin == "vers-dossier" }, ExportFolder.Fichier(chemin: "vers-dossier", taille: 0, raison: "lien"))
        XCTAssertFalse(fichiers.contains { $0.chemin.hasPrefix("vers-dossier/") })
        XCTAssertFalse(fichiers.contains { ($0.texte ?? "").contains("secret") || ($0.texte ?? "").contains("Ailleurs") })
    }

    func test_huge_files_are_mentioned_but_not_read() throws {
        let racine = exportSynthetique()
        poser(String(repeating: "a", count: 2_000), racine, "Énorme 0123456789abcdef0123456789abcdef.md")
        poser(Data(repeating: 7, count: 500), racine, "photo.jpg")
        var limites = ExportFolder.Limites()
        limites.texte = 1_000
        limites.image = 100
        let fichiers = try ExportFolder.lire(racine, limites: limites)
        XCTAssertEqual(fichiers.first { $0.chemin.hasPrefix("Énorme") },
                       ExportFolder.Fichier(chemin: "Énorme 0123456789abcdef0123456789abcdef.md", taille: 2_000, raison: "trop-gros"))
        XCTAssertEqual(fichiers.first { $0.chemin == "photo.jpg" }, ExportFolder.Fichier(chemin: "photo.jpg", taille: 500, raison: "trop-gros"))
        // Les autres fichiers sont lus normalement.
        XCTAssertEqual(fichiers.first { $0.chemin.hasPrefix("Accueil 0") }?.texte, "# Accueil\n\nBonjour.\n")
    }

    func test_default_limits_are_3_MB_for_images() {
        XCTAssertEqual(ExportFolder.Limites().image, 3 * 1024 * 1024)
    }

    func test_total_weight_is_capped() throws {
        let racine = dossier()
        for i in 1...4 { poser(String(repeating: "x", count: 400), racine, "Page \(i).md") }
        var limites = ExportFolder.Limites()
        limites.total = 1_000
        let fichiers = try ExportFolder.lire(racine, limites: limites)
        XCTAssertEqual(fichiers.map { $0.texte == nil ? $0.raison : "lu" }, ["lu", "lu", "limite", "limite"])
    }

    func test_a_folder_that_is_not_an_export_is_refused() throws {
        let racine = dossier()
        for i in 1...12 { poser("x", racine, "sous/dossier/\(i).txt") }
        var limites = ExportFolder.Limites()
        limites.entrees = 10
        XCTAssertThrowsError(try ExportFolder.lire(racine, limites: limites)) { XCTAssertEqual($0 as? ExportError, .tropVaste) }
        XCTAssertThrowsError(try ExportFolder.lire(racine.appendingPathComponent("absent"))) { XCTAssertEqual($0 as? ExportError, .introuvable) }
        XCTAssertThrowsError(try ExportFolder.lire(racine.appendingPathComponent("sous/dossier/1.txt"))) { XCTAssertEqual($0 as? ExportError, .introuvable) }
    }

    private func compresser(_ source: URL, vers zip: URL) {
        let ditto = Process()
        ditto.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
        ditto.arguments = ["-c", "-k", source.path, zip.path]
        try! ditto.run()
        ditto.waitUntilExit()
        XCTAssertEqual(ditto.terminationStatus, 0)
    }

    func test_zip_is_extracted_read_and_cleaned_up() throws {
        let zip = dossier().appendingPathComponent("export.zip")
        compresser(exportSynthetique(), vers: zip)
        let temporaire = dossier()
        let fichiers = try ExportFolder.lireZip(zip, temporaire: temporaire)
        XCTAssertEqual(fichiers.map(\.chemin), [
            "Accueil 0123456789abcdef0123456789abcdef.md",
            "Accueil/Détail 11112222333344445555666677778888.md",
            "Accueil/image.png",
            "Suivi 99990000999900009999000099990000_all.csv",
            "notice.pdf",
        ])
        XCTAssertEqual(fichiers[1].texte, "# Détail\n")
        // Rien ne reste dans le dossier temporaire.
        XCTAssertEqual(try gestion.contentsOfDirectory(atPath: temporaire.path), [])
    }

    func test_zip_inside_the_zip_is_opened_too() throws {
        let interieur = dossier()
        compresser(exportSynthetique(), vers: interieur.appendingPathComponent("Export-Part-1.zip"))
        let zip = dossier().appendingPathComponent("Export.zip")
        compresser(interieur, vers: zip)
        let temporaire = dossier()
        let chemins = try ExportFolder.lireZip(zip, temporaire: temporaire).map(\.chemin)
        XCTAssertTrue(chemins.contains("Export-Part-1/Accueil/Détail 11112222333344445555666677778888.md"))
        XCTAssertFalse(chemins.contains { $0.hasSuffix(".zip") })
        XCTAssertEqual(try gestion.contentsOfDirectory(atPath: temporaire.path), [])
    }

    func test_a_file_that_is_not_a_zip_is_refused_and_leaves_nothing_behind() throws {
        let faux = dossier().appendingPathComponent("faux.zip")
        try Data("pas une archive".utf8).write(to: faux)
        let temporaire = dossier()
        XCTAssertThrowsError(try ExportFolder.lireZip(faux, temporaire: temporaire)) { XCTAssertEqual($0 as? ExportError, .zipRefuse) }
        XCTAssertEqual(try gestion.contentsOfDirectory(atPath: temporaire.path), [])
        var limites = ExportFolder.Limites()
        limites.zip = 4
        XCTAssertThrowsError(try ExportFolder.lireZip(faux, limites: limites, temporaire: temporaire)) { XCTAssertEqual($0 as? ExportError, .zipRefuse) }
    }
}
