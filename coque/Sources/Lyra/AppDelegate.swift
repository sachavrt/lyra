import AppKit
import WebKit
import LyraCore

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, NSMenuItemValidation {
    let chemins = Paths()
    private(set) lazy var fichier = SpaceFile(paths: chemins)
    private(set) lazy var sauvegardes = Backups(paths: chemins)
    private lazy var versions = InterfaceStore(paths: chemins, usine: Bundle.main.resourceURL!.appendingPathComponent("interface", isDirectory: true))
    private lazy var misesAJour = Updater(paths: chemins, store: versions, coque: Coque.version)
    /// La langue retenue d'un lancement à l'autre (voir ActesLangue.swift).
    private(set) lazy var langueRetenue = LangueRetenue(paths: chemins)

    /// Actes du pont ajoutés par une fonction : nom → (data, name) → réponse. Chaque fonction les déclare dans
    /// sa propre `extension AppDelegate`, appelée depuis `installerActes()`.
    var actes: [String: (String, String) throws -> String] = [:]

    private(set) var fenetre: NSWindow!
    private(set) var vue: WKWebView!

    /// Mode d'essai (LYRA_ESSAI ou LYRA_ESSAI_ACTION) : pas de fenêtre à l'écran, les alertes vont au journal.
    let essai = ProcessInfo.processInfo.environment["LYRA_ESSAI"] != nil || ProcessInfo.processInfo.environment["LYRA_ESSAI_ACTION"] != nil
    private var actionEssai = ProcessInfo.processInfo.environment["LYRA_ESSAI_ACTION"]

    /// Si l'interface en service ne démarre pas, on sert celle d'usine.
    private var forcerUsine = false
    /// Version qu'on vient d'installer : si elle ne signale pas « prête », retour automatique.
    private var installationEnCours: String?
    private var gardeDemarrage: Timer?
    private var gardeFermeture: Timer?
    private var fermetureDemandee = false

    // MARK: Démarrage

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(essai ? .accessory : .regular)
        do {
            try chemins.creerDossiers()
            try fichier.lock()
        } catch {
            alerter(Texte.dejaOuverteTitre.texte(), Texte.dejaOuverteDetail.texte())
            return NSApp.terminate(nil)
        }
        journal("lancement coque \(Coque.version)")
        journal("langue \(Langue.courante.rawValue)")
        if essai { journal("systeme \(Bundle.main.preferredLocalizations.joined(separator: ","))") }
        if versions.actuelle == nil { installerUsine() }
        installerActes()
        Menus.installer(cible: self, langue: .courante)
        creerFenetre()
        charger()
    }

    /// Premier lancement : l'interface embarquée dans l'app devient la version en service.
    private func installerUsine() {
        do {
            let m = try misesAJour.installer(versions.usine, backups: sauvegardes)
            journal("usine-installee \(m.version)")
        } catch {
            journal("erreur usine \(error)")
        }
    }

    private func creerFenetre() {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(SchemeHandler(racine: { [unowned self] in forcerUsine ? versions.usine : versions.dossierActif() }),
                                   forURLScheme: SchemeHandler.schema)
        config.userContentController.addScriptMessageHandler(Bridge(app: self), contentWorld: .page, name: Bridge.canal)
        config.websiteDataStore = .nonPersistent()
        vue = WKWebView(frame: NSRect(x: 0, y: 0, width: 1440, height: 900), configuration: config)
        vue.navigationDelegate = self
        vue.uiDelegate = self
        vue.setValue(false, forKey: "drawsBackground")

        fenetre = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 900),
                           styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        fenetre.title = "Lyra"
        fenetre.isReleasedWhenClosed = false
        fenetre.minSize = NSSize(width: 980, height: 640)
        fenetre.appearance = NSAppearance(named: .darkAqua)
        fenetre.backgroundColor = NSColor(red: 0.047, green: 0.047, blue: 0.086, alpha: 1)
        fenetre.contentView = vue
        fenetre.center()
        fenetre.setFrameAutosaveName("LyraMain")
        if !essai {
            fenetre.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
    }

    private func charger() {
        gardeDemarrage?.invalidate()
        gardeDemarrage = Timer.scheduledTimer(withTimeInterval: 8, repeats: false) { [weak self] _ in self?.interfaceMuette() }
        vue.load(URLRequest(url: SchemeHandler.accueil))
    }

    /// Enregistre ce qui est en attente dans l'interface, puis recharge la fenêtre.
    private func recharger() {
        vue.callAsyncJavaScript("return await window.enregistrerLyra?.()", arguments: [:], in: nil, in: .page) { [weak self] _ in self?.charger() }
    }

    func interfacePrete(version: String) {
        gardeDemarrage?.invalidate()
        if let installee = installationEnCours {
            // Ce n'est pas la version qu'on vient d'installer qui répond : elle n'a pas démarré.
            if installee != version { return interfaceMuette() }
            journal("maj-installee \(version)")
        }
        installationEnCours = nil
        journal("pret \(version)")
        if let action = actionEssai {
            actionEssai = nil
            DispatchQueue.main.async { [self] in
                switch action {
                case "majInstaller": if let erreur = installerMiseAJour() { journal("erreur \(erreur)") }
                case "majRevenir": if let erreur = revenir() { journal("erreur \(erreur)") }
                case "quitter": NSApp.terminate(nil)
                case "importNotion": essaiImport()
                default: journal("erreur action d'essai inconnue")
                }
            }
        }
    }

    /// L'interface n'a pas signalé « prête » à temps.
    private func interfaceMuette() {
        if let ratee = installationEnCours, let avant = versions.precedente {
            installationEnCours = nil
            try? versions.revenir()
            misesAJour.ecarter(ratee)
            journal("retour \(avant)")
            charger()
            alerter(Texte.majPasDemarreTitre.texte(["version": ratee]), Texte.majPasDemarreDetail.texte(["version": avant.description]))
        } else if !forcerUsine {
            forcerUsine = true
            journal("usine-forcee")
            charger()
        } else {
            journal("erreur interface d'usine muette")
            alerter(Texte.demarrageImpossibleTitre.texte(), Texte.demarrageImpossibleDetail.texte())
        }
    }

    /// Une ligne par fonction qui ajoute des actes au pont.
    private func installerActes() {
        installerActesImport()
        installerActesIA()
        installerActesHorsIA()
        installerActesLangue()
    }

    /// Appelle une fonction de l'interface, si elle existe (window.<nom>?.()).
    func prevenirInterface(_ nom: String) { vue?.evaluateJavaScript("window.\(nom)?.()") }

    // MARK: Mises à jour

    /// Le manifeste de la mise à jour disponible, tel que l'interface le reçoit : ses nouveautés sont dans la langue courante.
    func miseAJourDisponible() -> Manifest? { misesAJour.disponible()?.1.presente(.courante) }

    /// Installe la mise à jour disponible. Renvoie `nil` si tout va bien, sinon le message d'erreur (dans la langue courante).
    @discardableResult
    func installerMiseAJour() -> String? {
        guard let (paquet, manifeste) = misesAJour.disponible() else { return Texte.majAucune.texte() }
        do {
            try misesAJour.installer(paquet, backups: sauvegardes)
            installationEnCours = manifeste.version
            forcerUsine = false
            recharger()
            return nil
        } catch let erreur as UpdateError {
            // Le journal garde toujours les mêmes mots ; l'utilisateur lit la raison dans sa langue.
            journal("erreur \(erreur.raison(.fr))")
            return Texte.majRefusee.texte(["raison": erreur.raison(.courante)])
        } catch {
            journal("erreur installation \(type(of: error))")
            return Texte.majImpossible.texte(["erreur": error.localizedDescription])
        }
    }

    /// Revient à la version précédente de l'interface. Les notes ne sont pas touchées.
    @discardableResult
    func revenir() -> String? {
        do {
            try versions.revenir()
            forcerUsine = false
            journal("retour \(versions.actuelle?.description ?? "?")")
            recharger()
            return nil
        } catch {
            return Texte.revenirImpossible.texte()
        }
    }

    func informations() -> String {
        struct Infos: Encodable { let coque: String, interface: String?, format: Int, precedente: String?, historique: [Manifest] }
        // Les nouveautés de chaque version sont rendues dans la langue courante.
        let historique = versions.historique().map { $0.presente(.courante) }
        let enService = versions.actuelle?.description
        return Bridge.json(Infos(coque: Coque.version.description, interface: enService,
                                 format: historique.first { $0.version == enService }?.format ?? 2,
                                 precedente: versions.precedente?.description, historique: historique))
    }

    @objc func rechercherMiseAJour(_ sender: Any?) {
        guard let (_, manifeste) = misesAJour.disponible() else {
            return alerter(Texte.aJour.texte(["version": versions.actuelle?.description ?? Coque.version.description]), "")
        }
        let alerte = NSAlert()
        alerte.messageText = Texte.majDisponible.texte(["version": manifeste.version])
        alerte.informativeText = manifeste.nouveautes(.courante).map { "• " + $0 }.joined(separator: "\n")
            + "\n\n" + Texte.majSauvegarde.texte()
        alerte.addButton(withTitle: Texte.boutonInstaller.texte())
        alerte.addButton(withTitle: Texte.boutonPlusTard.texte())
        if alerte.runModal() == .alertFirstButtonReturn, let erreur = installerMiseAJour() { alerter(Texte.majNonInstallee.texte(), erreur) }
    }

    /// La fenêtre « À propos » de macOS, avec la mention de Lyra dans la langue courante.
    @objc func aPropos(_ sender: Any?) {
        NSApp.orderFrontStandardAboutPanel(options: [NSApplication.AboutPanelOptionKey(rawValue: "Copyright"): Texte.copyright.texte()])
    }

    @objc func revenirVersionPrecedente(_ sender: Any?) {
        if let erreur = revenir() { alerter(erreur, "") }
    }

    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        item.action == #selector(revenirVersionPrecedente(_:)) ? versions.precedente != nil : true
    }

    // MARK: Fermeture

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    /// Avant de quitter, l'interface enregistre puis répond « quit » (ou « stay » si l'écriture a échoué).
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard vue != nil, !fermetureDemandee else { return .terminateNow }
        fermetureDemandee = true
        // Après « terminateLater », AppKit fait tourner la boucle dans un mode modal : la minuterie doit y être inscrite,
        // sinon une interface qui ne répond pas empêcherait de quitter.
        let garde = Timer(timeInterval: 4, repeats: false) { [weak self] _ in self?.reponseFermeture(quitter: true) }
        RunLoop.main.add(garde, forMode: .common)
        gardeFermeture = garde
        vue.evaluateJavaScript("typeof window.quitLyra==='function' && window.quitLyra()") { [weak self] resultat, _ in
            if (resultat as? Bool) != true { self?.reponseFermeture(quitter: true) }
        }
        return .terminateLater
    }

    func reponseFermeture(quitter: Bool) {
        guard fermetureDemandee else { return }
        fermetureDemandee = false
        gardeFermeture?.invalidate()
        if quitter { journal("fermeture") }
        NSApp.reply(toApplicationShouldTerminate: quitter)
    }

    func applicationDidResignActive(_ notification: Notification) { vue?.evaluateJavaScript("window.onHideLyra?.()") }
    func applicationDidBecomeActive(_ notification: Notification) { prevenirInterface("onLyraActive") }
    func applicationDidHide(_ notification: Notification) { vue?.evaluateJavaScript("window.onHideLyra?.()") }

    // MARK: Navigation et panneaux

    /// La fenêtre ne navigue que dans l'interface locale.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler decider: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        decider(url?.scheme == SchemeHandler.schema || url?.scheme == "about" || url?.scheme == "blob" ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parametres: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo,
                 completionHandler terminer: @escaping ([URL]?) -> Void) {
        let panneau = NSOpenPanel()
        panneau.allowsMultipleSelection = parametres.allowsMultipleSelection
        panneau.canChooseDirectories = false
        panneau.prompt = Texte.boutonOuvrir.texte()
        panneau.beginSheetModal(for: fenetre) { reponse in terminer(reponse == .OK ? panneau.urls : nil) }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler terminer: @escaping () -> Void) {
        alerter(message, "")
        terminer()
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler terminer: @escaping (Bool) -> Void) {
        if essai { return terminer(false) }
        let alerte = NSAlert()
        alerte.messageText = message
        alerte.addButton(withTitle: "OK")
        alerte.addButton(withTitle: Texte.boutonAnnuler.texte())
        terminer(alerte.runModal() == .alertFirstButtonReturn)
    }

    func exporter(contenu: String, nom: String) -> Bool {
        if essai { return false }
        let panneau = NSSavePanel()
        panneau.nameFieldStringValue = nom
        panneau.prompt = Texte.boutonEnregistrer.texte()
        guard panneau.runModal() == .OK, let url = panneau.url else { return false }
        return (try? contenu.data(using: .utf8)?.write(to: url, options: .atomic)) != nil
    }

    // MARK: Journal et alertes

    /// Une ligne par événement dans `journal.log`. Jamais de contenu de note.
    func journal(_ evenement: String) {
        let ligne = ISO8601DateFormatter().string(from: Date()) + "\t" + evenement + "\n"
        if let poignee = try? FileHandle(forWritingTo: chemins.journal) {
            poignee.seekToEndOfFile()
            poignee.write(Data(ligne.utf8))
            try? poignee.close()
        } else {
            try? Data(ligne.utf8).write(to: chemins.journal)
        }
    }

    private func alerter(_ titre: String, _ detail: String) {
        if essai { return journal("alerte \(titre)") }
        let alerte = NSAlert()
        alerte.messageText = titre
        alerte.informativeText = detail
        alerte.runModal()
    }
}
