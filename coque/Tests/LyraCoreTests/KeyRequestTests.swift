import XCTest
@testable import LyraCore

/// Un coffre qui met du temps à répondre, comme le Trousseau quand macOS affiche une fenêtre d'autorisation.
private final class CoffreLent: KeyStore, @unchecked Sendable {
    private let verrou = NSLock()
    private var compte = 0
    let porte = DispatchSemaphore(value: 0)
    var reponse: Result<Data, Error> = .success(Data(repeating: 9, count: 32))

    var appels: Int { verrou.lock(); defer { verrou.unlock() }; return compte }

    func cle() throws -> Data {
        verrou.lock(); compte += 1; verrou.unlock()
        porte.wait()
        return try reponse.get()
    }
}

/// La demande de clé ne bloque jamais longtemps celui qui la fait.
final class KeyRequestTests: XCTestCase {
    func test_fast_store_answers_at_once() throws {
        let p = dossierTemporaire()
        let demande = KeyRequest(coffre: FileKeyStore(dossier: p.racine))
        guard case .cle(let cle) = try demande.reponse(patience: 2) else { return XCTFail("la clé aurait dû arriver") }
        XCTAssertEqual(cle, try FileKeyStore(dossier: p.racine).cle())
        // Une seconde demande rend la même clé.
        XCTAssertEqual(try demande.reponse(patience: 2), .cle(cle))
    }

    func test_slow_store_is_asked_once_and_caller_is_not_blocked() throws {
        let coffre = CoffreLent()
        let demande = KeyRequest(coffre: coffre)
        let debut = Date()
        XCTAssertEqual(try demande.reponse(patience: 0.05), .attente)
        XCTAssertEqual(try demande.reponse(patience: 0.05), .attente)
        XCTAssertEqual(try demande.reponse(patience: 0.05), .attente)
        XCTAssertLessThan(Date().timeIntervalSince(debut), 1)
        XCTAssertEqual(coffre.appels, 1) // une seule fenêtre à l'écran, quel que soit le nombre de rappels
        coffre.porte.signal()
        XCTAssertEqual(try demande.reponse(patience: 2), .cle(Data(repeating: 9, count: 32)))
        XCTAssertEqual(coffre.appels, 1)
    }

    func test_refusal_is_reported_once_then_a_new_request_can_be_made() throws {
        let coffre = CoffreLent()
        coffre.reponse = .failure(KeyStoreError.refuse(-128))
        let demande = KeyRequest(coffre: coffre)
        XCTAssertEqual(try demande.reponse(patience: 0.05), .attente)
        coffre.porte.signal()
        XCTAssertThrowsError(try demande.reponse(patience: 2)) { XCTAssertEqual($0 as? KeyStoreError, .refuse(-128)) }
        // « Réessayer » : la demande repart, et cette fois macOS donne la clé.
        coffre.reponse = .success(Data(repeating: 4, count: 32))
        coffre.porte.signal()
        XCTAssertEqual(try demande.reponse(patience: 2), .cle(Data(repeating: 4, count: 32)))
        XCTAssertEqual(coffre.appels, 2)
    }
}
