import Foundation
import WebKit
import LyraCore

/// Sert l'interface à la fenêtre sous l'adresse privée `lyra://app/…`.
/// Rien ne passe par le réseau, et rien n'est relu sur le disque : chaque requête reçoit le contenu d'une interface
/// vérifiée au lancement (signature et empreintes) et gardée en mémoire. Ce que la fenêtre charge est donc
/// exactement ce qui a été vérifié.
final class SchemeHandler: NSObject, WKURLSchemeHandler {
    static let schema = "lyra"
    static let accueil = URL(string: "lyra://app/index.html")!

    private let source: () -> InterfaceChargee?
    private let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
                         "woff2": "font/woff2", "json": "application/json", "txt": "text/plain; charset=utf-8",
                         "png": "image/png", "svg": "image/svg+xml"]

    init(source: @escaping () -> InterfaceChargee?) { self.source = source }

    func webView(_ webView: WKWebView, start tache: WKURLSchemeTask) {
        guard let url = tache.request.url, url.host == "app" else { return refuser(tache) }
        let chemin = url.path.isEmpty || url.path == "/" ? "index.html" : String(url.path.dropFirst())
        // Seuls les fichiers déclarés par le manifeste existent : aucun chemin ne mène ailleurs.
        guard let donnees = source()?.fichier(chemin) else { return refuser(tache) }
        let reponse = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: [
            "Content-Type": types[(chemin as NSString).pathExtension.lowercased()] ?? "application/octet-stream",
            "Content-Length": String(donnees.count),
            "Cache-Control": "no-store",
        ])!
        tache.didReceive(reponse)
        tache.didReceive(donnees)
        tache.didFinish()
    }

    func webView(_ webView: WKWebView, stop tache: WKURLSchemeTask) {}

    private func refuser(_ tache: WKURLSchemeTask) {
        tache.didFailWithError(NSError(domain: NSURLErrorDomain, code: NSURLErrorFileDoesNotExist))
    }
}
