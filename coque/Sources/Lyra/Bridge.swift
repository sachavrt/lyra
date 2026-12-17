import AppKit
import WebKit
import LyraCore

/// Le pont entre l'interface et la coque : canal `lyra`, message `{act, data, name}`, réponse en texte.
/// C'est le seul chemin par lequel l'interface atteint le disque.
///
/// « Commande inconnue » ne se traduit pas : c'est à ces mots que l'interface reconnaît une coque qui ne connaît
/// pas un acte (une coque plus ancienne qu'elle), dans toutes les langues.
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    static let canal = "lyra"
    unowned let app: AppDelegate

    init(app: AppDelegate) { self.app = app }

    func userContentController(_ controleur: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler repondre: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, let corps = message.body as? [String: Any], let act = corps["act"] as? String else {
            return repondre(nil, "Commande inconnue")
        }
        let data = corps["data"] as? String ?? "", name = corps["name"] as? String ?? ""
        do {
            switch act {
            case "read":
                repondre(try app.fichier.read(), nil)
            case "write":
                // Une copie du jour qui échoue (dossier de sauvegardes inutilisable) n'empêche pas d'enregistrer les notes.
                do { try app.sauvegardes.avantEcriture() } catch { app.journal("erreur sauvegarde-du-jour \(type(of: error))") }
                app.copierAuSecoursSiNecessaire()
                try app.fichier.write(data) { [app] raison in
                    // Écriture qui a l'air d'une erreur : l'état d'avant est mis de côté, puis on écrit quand même.
                    // Si la copie échoue, on le note, et elle sera retentée à la prochaine écriture douteuse.
                    do {
                        try app.sauvegardes.marquer("avant-\(raison)")
                        app.journal("ecriture-douteuse \(raison)")
                        return true
                    } catch {
                        app.journal("erreur copie-avant-\(raison) \(type(of: error))")
                        return false
                    }
                }
                repondre("ok", nil)
            case "export":
                repondre(app.exporter(contenu: data, nom: name) ? "ok" : "", nil)
            case "folder":
                NSWorkspace.shared.activateFileViewerSelecting([app.chemins.espace])
                repondre("ok", nil)
            case "sauvegarder":
                try app.sauvegardes.marquer(name)
                repondre("ok", nil)
            case "quit", "stay":
                app.reponseFermeture(quitter: act == "quit")
                repondre("ok", nil)
            case "ready":
                app.interfacePrete(version: data)
                repondre("ok", nil)
            case "info":
                repondre(app.informations(), nil)
            case "majChercher":
                repondre(app.miseAJourDisponible().map { Self.json($0) } ?? "", nil)
            case "majInstaller":
                repondre(app.installerMiseAJour() ?? "ok", nil)
            case "majRevenir":
                repondre(app.revenir() ?? "ok", nil)
            default:
                // Point d'extension : les actes ajoutés par une fonction (import, espace IA, …), voir AppDelegate.actes.
                if let acte = app.actes[act] {
                    repondre(try acte(data, name), nil)
                } else if let differe = app.actesDifferes[act] {
                    differe(data, name) { resultat in
                        switch resultat {
                        case .success(let reponse): repondre(reponse, nil)
                        case .failure(let erreur): repondre(nil, erreur.localizedDescription)
                        }
                    }
                } else {
                    repondre(nil, "Commande inconnue")
                }
            }
        } catch SpaceError.vide {
            repondre(nil, Texte.fichierVide.texte())
        } catch SpaceError.chargeInvalide {
            app.journal("erreur ecriture refusee")
            repondre(nil, Texte.ecritureRefusee.texte())
        } catch {
            // Les erreurs de LyraCore portent leur message dans la langue courante.
            app.journal("erreur \(act) \(type(of: error))")
            repondre(nil, "\(error.localizedDescription)")
        }
    }

    static func json<T: Encodable>(_ valeur: T) -> String {
        String(data: (try? JSONEncoder().encode(valeur)) ?? Data("null".utf8), encoding: .utf8) ?? "null"
    }
}
