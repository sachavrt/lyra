import XCTest
@testable import LyraCore

/// La clé d'appareil des notes « Hors IA ». Seul `FileKeyStore` est exercé ici : le Trousseau de macOS
/// (`KeychainKeyStore`) n'est jamais appelé par un test, il afficherait des fenêtres à l'écran.
final class KeyStoreTests: XCTestCase {
    func test_new_key_is_32_random_bytes() throws {
        let a = try DeviceKey.nouvelle(), b = try DeviceKey.nouvelle()
        XCTAssertEqual(a.count, 32)
        XCTAssertEqual(b.count, 32)
        XCTAssertNotEqual(a, b)
        XCTAssertNotEqual(a, Data(count: 32))
    }

    func test_only_a_32_byte_key_is_valid() throws {
        XCTAssertEqual(try DeviceKey.verifier(Data(repeating: 7, count: 32)), Data(repeating: 7, count: 32))
        XCTAssertThrowsError(try DeviceKey.verifier(Data())) { XCTAssertEqual($0 as? KeyStoreError, .cleInvalide) }
        XCTAssertThrowsError(try DeviceKey.verifier(Data(repeating: 7, count: 31)))
        XCTAssertThrowsError(try DeviceKey.verifier(Data(repeating: 7, count: 33)))
    }

    func test_file_store_creates_the_key_once() throws {
        let p = dossierTemporaire()
        let fichier = p.racine.appendingPathComponent(FileKeyStore.nomFichier)
        XCTAssertFalse(FileManager.default.fileExists(atPath: fichier.path))
        let premiere = try FileKeyStore(dossier: p.racine).cle()
        XCTAssertEqual(premiere.count, 32)
        XCTAssertEqual(try Data(contentsOf: fichier), premiere)
        // Les appels suivants, même depuis un autre exemplaire, rendent la même clé.
        XCTAssertEqual(try FileKeyStore(dossier: p.racine).cle(), premiere)
        XCTAssertEqual(try FileKeyStore(dossier: p.racine).cle(), premiere)
        let droits = try FileManager.default.attributesOfItem(atPath: fichier.path)[.posixPermissions] as? Int
        XCTAssertEqual(droits, 0o600)
    }

    func test_file_store_reads_a_key_put_there() throws {
        let p = dossierTemporaire()
        let cle = Data((0..<32).map { UInt8($0 * 3) })
        try cle.write(to: p.racine.appendingPathComponent(FileKeyStore.nomFichier))
        XCTAssertEqual(try FileKeyStore(dossier: p.racine).cle(), cle)
    }

    func test_two_folders_have_two_keys() throws {
        XCTAssertNotEqual(try FileKeyStore(dossier: dossierTemporaire().racine).cle(),
                          try FileKeyStore(dossier: dossierTemporaire().racine).cle())
    }

    /// Une clé abîmée n'est jamais remplacée : la remplacer rendrait illisibles pour toujours les notes déjà chiffrées.
    func test_file_store_never_replaces_a_damaged_key() throws {
        let p = dossierTemporaire()
        let fichier = p.racine.appendingPathComponent(FileKeyStore.nomFichier)
        ecrire("abîmée", fichier)
        XCTAssertThrowsError(try FileKeyStore(dossier: p.racine).cle()) { XCTAssertEqual($0 as? KeyStoreError, .cleInvalide) }
        XCTAssertEqual(lire(fichier), "abîmée")
    }

    func test_file_store_fails_cleanly_without_folder() {
        let absent = FileManager.default.temporaryDirectory.appendingPathComponent("lyra-absent-\(UUID().uuidString)")
        XCTAssertThrowsError(try FileKeyStore(dossier: absent).cle())
        XCTAssertFalse(FileManager.default.fileExists(atPath: absent.path))
    }

    /// L'emplacement de la clé dans le Trousseau ne doit jamais changer : ce serait perdre l'accès aux notes Hors IA.
    /// (On ne lit ici que des constantes : aucun appel au Trousseau.)
    func test_keychain_item_identity() {
        XCTAssertEqual(KeychainKeyStore.service, "app.lyra.noteslocal")
        XCTAssertEqual(KeychainKeyStore.compte, "cle-appareil-hors-ia")
        // Le libellé, lui, n'identifie rien : c'est le texte que macOS montre dans sa fenêtre d'autorisation.
        XCTAssertEqual(KeychainKeyStore.libelle(.fr), "Lyra — clé des notes Hors IA (ne pas autoriser un autre programme)")
        XCTAssertTrue(KeychainKeyStore.libelle(.en).hasPrefix("Lyra — "))
        XCTAssertNotEqual(KeychainKeyStore.libelle(.en), KeychainKeyStore.libelle(.fr))
    }

    func test_keychain_statuses_become_readable_errors() {
        XCTAssertEqual(KeyStoreError(statut: -128), .refuse(-128))      // errSecUserCanceled
        XCTAssertEqual(KeyStoreError(statut: -25293), .refuse(-25293))  // errSecAuthFailed
        XCTAssertEqual(KeyStoreError(statut: -25308), .refuse(-25308))  // errSecInteractionNotAllowed
        XCTAssertEqual(KeyStoreError(statut: -25300), .trousseau(-25300))
        defer { Langue.courante = .parDefaut }
        for langue in Langue.allCases {
            Langue.courante = langue
            for erreur in [KeyStoreError.refuse(-128), .trousseau(-50), .cleInvalide, .aleatoire] {
                let message = erreur.localizedDescription
                XCTAssertTrue(message.contains(langue == .fr ? "Hors IA" : "Off AI"), message)
                XCTAssertFalse(message.contains("KeyStoreError"), message)
            }
        }
    }
}
