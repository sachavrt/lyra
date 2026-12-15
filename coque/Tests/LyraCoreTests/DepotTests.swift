import XCTest
@testable import LyraCore

final class DepotTests: XCTestCase {
    private func boite() -> (Paths, Depot) {
        let p = dossierTemporaire()
        return (p, Depot(paths: p, now: { date("2026-12-13 10:15:00") }))
    }

    func test_liste_les_md_du_premier_niveau_tries() throws {
        let (p, d) = boite()
        XCTAssertEqual(d.lister(), [])
        ecrire("b", p.depot.appendingPathComponent("b.md"))
        ecrire("a", p.depot.appendingPathComponent("a.MD"))
        ecrire("x", p.depot.appendingPathComponent("notes.txt"))
        ecrire("x", p.depot.appendingPathComponent(".cache.md"))
        try FileManager.default.createDirectory(at: d.traite, withIntermediateDirectories: true)
        ecrire("déjà rangé", d.traite.appendingPathComponent("ancien.md"))
        try FileManager.default.createDirectory(at: p.depot.appendingPathComponent("dossier.md"), withIntermediateDirectories: true)
        XCTAssertEqual(d.lister(), ["a.MD", "b.md"])
    }

    func test_un_lien_symbolique_n_est_pas_un_depot() throws {
        let (p, d) = boite()
        let ailleurs = p.racine.appendingPathComponent("secret.md")
        ecrire("ne pas lire", ailleurs)
        try FileManager.default.createSymbolicLink(at: p.depot.appendingPathComponent("lien.md"), withDestinationURL: ailleurs)
        XCTAssertEqual(d.lister(), [])
        XCTAssertThrowsError(try d.lire("lien.md")) { XCTAssertEqual($0 as? DepotError, .introuvable) }
    }

    func test_lire_rend_le_texte() throws {
        let (p, d) = boite()
        ecrire("---\nid: a\n---\nBonjour", p.depot.appendingPathComponent("a.md"))
        XCTAssertEqual(try d.lire("a.md"), "---\nid: a\n---\nBonjour")
    }

    func test_lire_refuse_un_nom_qui_sort_de_la_boite() throws {
        let (p, d) = boite()
        ecrire(espaceValide, p.espace)
        ecrire("x", p.depot.appendingPathComponent("a.md"))
        for nom in ["../espace.json", "../depot/a.md", "traite/a.md", "/etc/hosts", "", ".", "a.txt", ".a.md"] {
            XCTAssertThrowsError(try d.lire(nom), nom) { XCTAssertEqual($0 as? DepotError, .nomInvalide, nom) }
            XCTAssertThrowsError(try d.ranger(nom, accepte: true), nom) { XCTAssertEqual($0 as? DepotError, .nomInvalide, nom) }
        }
        XCTAssertThrowsError(try d.lire("absent.md")) { XCTAssertEqual($0 as? DepotError, .introuvable) }
    }

    func test_lire_refuse_un_fichier_trop_gros_ou_qui_n_est_pas_du_texte() throws {
        let (p, d) = boite()
        ecrire(String(repeating: "a", count: Depot.tailleMax + 1), p.depot.appendingPathComponent("gros.md"))
        XCTAssertThrowsError(try d.lire("gros.md")) { XCTAssertEqual($0 as? DepotError, .tropGros) }
        try Data([0xff, 0xfe, 0x00, 0xc3]).write(to: p.depot.appendingPathComponent("binaire.md"))
        XCTAssertThrowsError(try d.lire("binaire.md")) { XCTAssertEqual($0 as? DepotError, .illisible) }
    }

    func test_ranger_un_depot_traite() throws {
        let (p, d) = boite()
        ecrire("contenu", p.depot.appendingPathComponent("a.md"))
        let range = try d.ranger("a.md", accepte: true)
        XCTAssertEqual(range.path, d.traite.appendingPathComponent("a.md").path)
        XCTAssertEqual(lire(range), "contenu")
        XCTAssertEqual(d.lister(), [])
        XCTAssertFalse(FileManager.default.fileExists(atPath: d.refuse.path))
    }

    func test_ranger_un_depot_refuse_avec_sa_raison() throws {
        let (p, d) = boite()
        ecrire("contenu", p.depot.appendingPathComponent("a.md"))
        let range = try d.ranger("a.md", accepte: false, raison: "En-tête illisible : il manque « id ».")
        XCTAssertEqual(range.path, d.refuse.appendingPathComponent("a.md").path)
        XCTAssertEqual(lire(d.refuse.appendingPathComponent("a.md.raison.txt")), "En-tête illisible : il manque « id ».\n")
        XCTAssertEqual(d.lister(), [])
    }

    func test_deux_depots_du_meme_nom_ne_s_ecrasent_pas() throws {
        let (p, d) = boite()
        ecrire("premier", p.depot.appendingPathComponent("a.md"))
        try d.ranger("a.md", accepte: true)
        ecrire("second", p.depot.appendingPathComponent("a.md"))
        let second = try d.ranger("a.md", accepte: true)
        XCTAssertEqual(second.lastPathComponent, "a-2026-12-13-101500.md")
        XCTAssertEqual(lire(d.traite.appendingPathComponent("a.md")), "premier")
        XCTAssertEqual(lire(second), "second")
        ecrire("troisième", p.depot.appendingPathComponent("a.md"))
        let troisieme = try d.ranger("a.md", accepte: false, raison: "r")
        XCTAssertEqual(troisieme.lastPathComponent, "a.md")
        ecrire("quatrième", p.depot.appendingPathComponent("a.md"))
        let quatrieme = try d.ranger("a.md", accepte: false, raison: "autre raison")
        XCTAssertEqual(lire(URL(fileURLWithPath: quatrieme.path + ".raison.txt")), "autre raison\n")
        XCTAssertEqual(lire(d.refuse.appendingPathComponent("a.md.raison.txt")), "r\n")
    }
}
