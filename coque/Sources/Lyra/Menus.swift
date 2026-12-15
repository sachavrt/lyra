import AppKit
import LyraCore

/// La barre des menus. Les raccourcis de l'interface (⌘N, ⌘K, ⌘,, ⌘S) sont gérés par l'interface elle-même.
/// Elle se refait en entier à chaque changement de langue (acte `lang`).
enum Menus {
    static func installer(cible: AppDelegate, langue: Langue) {
        func t(_ texte: Texte) -> String { texte.texte(langue: langue) }
        let barre = NSMenu()

        let lyra = NSMenu(title: "Lyra")
        ajouter(lyra, t(.menuAPropos), #selector(AppDelegate.aPropos(_:)), cible: cible)
        lyra.addItem(.separator())
        ajouter(lyra, t(.menuRechercherMaj), #selector(AppDelegate.rechercherMiseAJour(_:)), cible: cible)
        ajouter(lyra, t(.menuRevenir), #selector(AppDelegate.revenirVersionPrecedente(_:)), cible: cible)
        lyra.addItem(.separator())
        lyra.addItem(withTitle: t(.menuMasquer), action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        lyra.addItem(withTitle: t(.menuQuitter), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        sousMenu(barre, lyra)

        let edition = NSMenu(title: t(.menuEdition))
        edition.addItem(withTitle: t(.menuAnnuler), action: Selector(("undo:")), keyEquivalent: "z")
        let retablir = edition.addItem(withTitle: t(.menuRetablir), action: Selector(("redo:")), keyEquivalent: "z")
        retablir.keyEquivalentModifierMask = [.command, .shift]
        edition.addItem(.separator())
        edition.addItem(withTitle: t(.menuCouper), action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edition.addItem(withTitle: t(.menuCopier), action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edition.addItem(withTitle: t(.menuColler), action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edition.addItem(withTitle: t(.menuToutSelectionner), action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        sousMenu(barre, edition)

        let fenetre = NSMenu(title: t(.menuFenetre))
        fenetre.addItem(withTitle: t(.menuReduire), action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        fenetre.addItem(withTitle: t(.menuAgrandir), action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        let pleinEcran = fenetre.addItem(withTitle: t(.menuPleinEcran), action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        pleinEcran.keyEquivalentModifierMask = [.command, .control]
        fenetre.addItem(.separator())
        fenetre.addItem(withTitle: t(.menuFermer), action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        sousMenu(barre, fenetre)
        NSApp.windowsMenu = fenetre

        NSApp.mainMenu = barre
    }

    /// Les titres de la barre en place et de ses entrées visibles, relus dans la barre elle-même : « Lyra : À propos
    /// de Lyra, … | Édition : … ». Sert aux essais, qui n'ont pas d'écran, à constater que la barre a bien été refaite.
    /// On y voit aussi les entrées que macOS ajoute de lui-même (dictée, emoji…), dans la langue du lancement.
    static func titres() -> String {
        (NSApp.mainMenu?.items ?? []).map { entree in
            let lignes = (entree.submenu?.items ?? []).filter { !$0.isSeparatorItem && !$0.isAlternate && !$0.isHidden }.map(\.title)
            return entree.title + " : " + lignes.joined(separator: ", ")
        }.joined(separator: " | ")
    }

    private static func ajouter(_ menu: NSMenu, _ titre: String, _ action: Selector, cible: AnyObject) {
        menu.addItem(withTitle: titre, action: action, keyEquivalent: "").target = cible
    }

    private static func sousMenu(_ barre: NSMenu, _ menu: NSMenu) {
        let entree = NSMenuItem(title: menu.title, action: nil, keyEquivalent: "")
        entree.submenu = menu
        barre.addItem(entree)
    }
}
