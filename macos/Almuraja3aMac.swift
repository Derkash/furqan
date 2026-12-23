// Almuraja3a pour Mac : fenêtre native qui ouvre https://almuraja3a.com (compte connecté).
// Sans réseau, bascule sur la copie hors ligne ~/almuraja3a-offline/site (export statique
// + audio Husary local) servie par le schéma maison almuraja3a-local://.
import AppKit
import WebKit

let ADMIN = URL(string: "https://almuraja3a.com/exercises/")!
let LOCAL = URL(string: "almuraja3a-local://app/exercises/")!
let HOTES = ["almuraja3a.com", "www.almuraja3a.com", "app"]
let DOSSIER_LOCAL = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("almuraja3a-offline/site")

func estAlmuraja3a(_ url: URL?) -> Bool { HOTES.contains(url?.host?.lowercased() ?? "") }

// Sert la copie hors ligne (dossiers → index.html, types MIME, plages pour l'audio).
final class ServeurLocal: NSObject, WKURLSchemeHandler {
    static let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "json": "application/json",
                        "mp3": "audio/mpeg", "png": "image/png", "jpg": "image/jpeg", "svg": "image/svg+xml",
                        "woff2": "font/woff2", "woff": "font/woff", "ttf": "font/ttf", "ico": "image/x-icon",
                        "txt": "text/plain", "webp": "image/webp", "m4a": "audio/mp4", "webmanifest": "application/manifest+json"]
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        var chemin = url.path.removingPercentEncoding ?? url.path
        var fichier = DOSSIER_LOCAL.appendingPathComponent(chemin)
        var dossier: ObjCBool = false
        if FileManager.default.fileExists(atPath: fichier.path, isDirectory: &dossier), dossier.boolValue {
            fichier = fichier.appendingPathComponent("index.html"); chemin += "/index.html"
        } else if !FileManager.default.fileExists(atPath: fichier.path),
                  FileManager.default.fileExists(atPath: fichier.path + ".html") {
            fichier = URL(fileURLWithPath: fichier.path + ".html")
        }
        guard let data = try? Data(contentsOf: fichier) else {
            let r = HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: [:])!
            task.didReceive(r); task.didReceive(Data()); task.didFinish(); return
        }
        let type = ServeurLocal.types[fichier.pathExtension.lowercased()] ?? "application/octet-stream"
        var corps = data, statut = 200
        var entetes = ["Content-Type": type, "Accept-Ranges": "bytes", "Access-Control-Allow-Origin": "*"]
        if let plage = task.request.value(forHTTPHeaderField: "Range"), plage.hasPrefix("bytes=") {
            let p = plage.dropFirst(6).split(separator: "-", omittingEmptySubsequences: false)
            let debut = Int(p.first ?? "") ?? 0
            let fin = min((p.count > 1 ? Int(p[1]) : nil) ?? data.count - 1, data.count - 1)
            if debut <= fin {
                corps = data.subdata(in: debut..<(fin + 1)); statut = 206
                entetes["Content-Range"] = "bytes \(debut)-\(fin)/\(data.count)"
            }
        }
        entetes["Content-Length"] = String(corps.count)
        task.didReceive(HTTPURLResponse(url: url, statusCode: statut, httpVersion: "HTTP/1.1", headerFields: entetes)!)
        task.didReceive(corps); task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
let serveurLocal = ServeurLocal()

// Une seule base de données web partagée : la session admin survit aux relances.
let configuration: WKWebViewConfiguration = {
    let c = WKWebViewConfiguration()
    c.websiteDataStore = .default()
    c.preferences.javaScriptCanOpenWindowsAutomatically = true
    c.preferences.isElementFullscreenEnabled = true
    c.applicationNameForUserAgent = "Almuraja3aMac/1.0"
    c.mediaTypesRequiringUserActionForPlayback = []
    c.setURLSchemeHandler(serveurLocal, forURLScheme: "almuraja3a-local")
    return c
}()

final class Fenetre: NSObject, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    let window: NSWindow
    let web: WKWebView
    private var derniereUrl: URL?

    init(url: URL?, config: WKWebViewConfiguration = configuration, principale: Bool) {
        web = WKWebView(frame: .zero, configuration: config)
        web.allowsBackForwardNavigationGestures = true
        web.allowsMagnification = true
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 860),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                          backing: .buffered, defer: false)
        super.init()
        window.title = "Almuraja3a"
        window.titlebarAppearsTransparent = false
        window.minSize = NSSize(width: 420, height: 520)
        window.contentView = web
        window.delegate = self
        window.isReleasedWhenClosed = false
        window.tabbingMode = .preferred
        window.center()
        if principale { window.setFrameAutosaveName("Almuraja3aPrincipale") }
        web.navigationDelegate = self
        web.uiDelegate = self
        web.addObserver(self, forKeyPath: "title", options: .new, context: nil)
        if let url { web.load(URLRequest(url: url, cachePolicy: .reloadRevalidatingCacheData)) }
    }

    override func observeValue(forKeyPath keyPath: String?, of object: Any?, change: [NSKeyValueChangeKey: Any]?, context: UnsafeMutableRawPointer?) {
        let t = web.title ?? ""
        window.title = t.isEmpty ? "Almuraja3a" : t
    }

    func windowWillClose(_ notification: Notification) {
        web.removeObserver(self, forKeyPath: "title")
        App.shared.fermee(self)
    }

    // MARK: navigation

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if action.shouldPerformDownload { return decisionHandler(.download) }
        let scheme = url.scheme?.lowercased() ?? ""
        if ["about", "data", "blob", "almuraja3a-local"].contains(scheme) { return decisionHandler(.allow) }
        // tel:, sms:, mailto:, whatsapp:… → app du Mac (FaceTime, Messages, Mail…)
        if scheme != "http" && scheme != "https" { NSWorkspace.shared.open(url); return decisionHandler(.cancel) }
        // Hors almuraja3a.com dans la fenêtre principale → navigateur par défaut
        if action.targetFrame?.isMainFrame != false && !estAlmuraja3a(url) {
            NSWorkspace.shared.open(url); return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        let piece = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition") ?? ""
        decisionHandler(!response.canShowMIMEType || piece.lowercased().hasPrefix("attachment") ? .download : .allow)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        if let u = webView.url, u.scheme?.hasPrefix("http") == true { derniereUrl = u }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let e = error as NSError
        if e.code == NSURLErrorCancelled || e.domain == "WebKitErrorDomain" { return }
        horsLigne()
    }

    // La page reçoit le clavier (barre d'espace = tap) sans clic préalable.
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        window.makeFirstResponder(webView)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    func horsLigne() {
        // Pas de réseau : on ouvre la même page dans la copie hors ligne.
        var c = URLComponents(url: derniereUrl ?? ADMIN, resolvingAgainstBaseURL: false)!
        c.scheme = "almuraja3a-local"; c.host = "app"; c.port = nil
        web.load(URLRequest(url: c.url ?? LOCAL))
    }

    // Micro (récitation / hifz) : autorisé pour l'app.
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) { decisionHandler(.grant) }

    // MARK: fenêtres et panneaux

    // target=_blank / window.open : almuraja3a.com dans une nouvelle fenêtre de l'app, le reste au navigateur.
    func webView(_ webView: WKWebView, createWebViewWith config: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = action.request.url else { return nil }
        let scheme = url.scheme?.lowercased() ?? ""
        if scheme == "http" || scheme == "https", estAlmuraja3a(url) {
            return App.shared.ouvrir(url: nil, config: config).web
        }
        if !url.absoluteString.isEmpty && scheme != "about" { NSWorkspace.shared.open(url) }
        return nil
    }

    func webViewDidClose(_ webView: WKWebView) { window.close() }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let p = NSOpenPanel()
        p.allowsMultipleSelection = parameters.allowsMultipleSelection
        p.canChooseDirectories = parameters.allowsDirectories
        p.canChooseFiles = true
        p.beginSheetModal(for: window) { completionHandler($0 == .OK ? p.urls : nil) }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "OK")
        a.beginSheetModal(for: window) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = message
        a.addButton(withTitle: "OK"); a.addButton(withTitle: "Annuler")
        a.beginSheetModal(for: window) { completionHandler($0 == .alertFirstButtonReturn) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let a = NSAlert(); a.messageText = prompt
        let champ = NSTextField(frame: NSRect(x: 0, y: 0, width: 300, height: 24))
        champ.stringValue = defaultText ?? ""
        a.accessoryView = champ
        a.addButton(withTitle: "OK"); a.addButton(withTitle: "Annuler")
        a.window.initialFirstResponder = champ
        a.beginSheetModal(for: window) { completionHandler($0 == .alertFirstButtonReturn ? champ.stringValue : nil) }
    }

    // MARK: téléchargements → ~/Téléchargements, puis affichés dans le Finder

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let dossier = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        let nom = (suggestedFilename as NSString).deletingPathExtension
        let ext = (suggestedFilename as NSString).pathExtension
        var cible = dossier.appendingPathComponent(suggestedFilename)
        var i = 2
        while FileManager.default.fileExists(atPath: cible.path) {
            cible = dossier.appendingPathComponent(ext.isEmpty ? "\(nom) \(i)" : "\(nom) \(i).\(ext)"); i += 1
        }
        objc_setAssociatedObject(download, &cleCible, cible, .OBJC_ASSOCIATION_RETAIN)
        completionHandler(cible)
    }

    func downloadDidFinish(_ download: WKDownload) {
        if let u = objc_getAssociatedObject(download, &cleCible) as? URL {
            NSWorkspace.shared.activateFileViewerSelecting([u])
        }
    }
}

private var cleCible = 0

final class App: NSObject, NSApplicationDelegate {
    static let shared = App()
    private var fenetres: [Fenetre] = []

    func applicationDidFinishLaunching(_ notification: Notification) {
        construireMenu()
        ouvrir(url: ADMIN, principale: true)
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { ouvrir(url: ADMIN, principale: fenetres.isEmpty) }
        return true
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    @discardableResult
    func ouvrir(url: URL?, config: WKWebViewConfiguration = configuration, principale: Bool = false) -> Fenetre {
        let f = Fenetre(url: url, config: config, principale: principale)
        fenetres.append(f)
        f.window.makeKeyAndOrderFront(nil)
        return f
    }

    func fermee(_ f: Fenetre) { fenetres.removeAll { $0 === f } }

    private var active: WKWebView? {
        (NSApp.keyWindow?.contentView as? WKWebView) ?? fenetres.last?.web
    }

    @objc func horsLigneMenu(_ s: Any?) { active?.load(URLRequest(url: LOCAL)) }
    @objc func nouvelleFenetre(_ s: Any?) { ouvrir(url: ADMIN) }
    @objc func accueil(_ s: Any?) { active?.load(URLRequest(url: ADMIN)) }
    @objc func recharger(_ s: Any?) { active?.reload() }
    @objc func precedent(_ s: Any?) { active?.goBack() }
    @objc func suivant(_ s: Any?) { active?.goForward() }
    @objc func zoomPlus(_ s: Any?) { if let w = active { w.pageZoom = min(w.pageZoom + 0.1, 3) } }
    @objc func zoomMoins(_ s: Any?) { if let w = active { w.pageZoom = max(w.pageZoom - 0.1, 0.5) } }
    @objc func zoomReel(_ s: Any?) { active?.pageZoom = 1 }
    @objc func ouvrirNavigateur(_ s: Any?) { if let u = active?.url { NSWorkspace.shared.open(u) } }
    @objc func copierLien(_ s: Any?) {
        guard let u = active?.url?.absoluteString else { return }
        NSPasteboard.general.clearContents(); NSPasteboard.general.setString(u, forType: .string)
    }

    private func construireMenu() {
        func item(_ titre: String, _ action: Selector?, _ touche: String = "", _ mods: NSEvent.ModifierFlags = .command, cible: AnyObject? = nil) -> NSMenuItem {
            let i = NSMenuItem(title: titre, action: action, keyEquivalent: touche)
            i.keyEquivalentModifierMask = mods
            i.target = cible
            return i
        }
        func menu(_ titre: String, _ items: [NSMenuItem]) -> NSMenuItem {
            let m = NSMenu(title: titre); items.forEach(m.addItem)
            let i = NSMenuItem(title: titre, action: nil, keyEquivalent: ""); i.submenu = m
            return i
        }
        let barre = NSMenu()
        barre.addItem(menu("Almuraja3a", [
            item("À propos d'Almuraja3a", #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
            .separator(),
            item("Masquer Almuraja3a", #selector(NSApplication.hide(_:)), "h"),
            item("Masquer les autres", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
            item("Tout afficher", #selector(NSApplication.unhideAllApplications(_:))),
            .separator(),
            item("Quitter Almuraja3a", #selector(NSApplication.terminate(_:)), "q"),
        ]))
        barre.addItem(menu("Fichier", [
            item("Nouvelle fenêtre", #selector(nouvelleFenetre(_:)), "n", cible: self),
            item("Fermer", #selector(NSWindow.performClose(_:)), "w"),
            .separator(),
            item("Ouvrir dans le navigateur", #selector(ouvrirNavigateur(_:)), "o", [.command, .shift], cible: self),
            item("Copier le lien de la page", #selector(copierLien(_:)), "c", [.command, .shift], cible: self),
        ]))
        barre.addItem(menu("Édition", [
            item("Annuler", Selector(("undo:")), "z"),
            item("Rétablir", Selector(("redo:")), "z", [.command, .shift]),
            .separator(),
            item("Couper", #selector(NSText.cut(_:)), "x"),
            item("Copier", #selector(NSText.copy(_:)), "c"),
            item("Coller", #selector(NSText.paste(_:)), "v"),
            item("Tout sélectionner", #selector(NSText.selectAll(_:)), "a"),
            .separator(),
            item("Rechercher…", #selector(NSTextView.performFindPanelAction(_:)), "f"),
        ]))
        barre.addItem(menu("Présentation", [
            item("Accueil", #selector(accueil(_:)), "1", cible: self),
            item("Version hors ligne", #selector(horsLigneMenu(_:)), "2", cible: self),
            item("Recharger", #selector(recharger(_:)), "r", cible: self),
            item("Précédent", #selector(precedent(_:)), "[", cible: self),
            item("Suivant", #selector(suivant(_:)), "]", cible: self),
            .separator(),
            item("Taille réelle", #selector(zoomReel(_:)), "0", cible: self),
            item("Agrandir", #selector(zoomPlus(_:)), "+", cible: self),
            item("Réduire", #selector(zoomMoins(_:)), "-", cible: self),
            .separator(),
            item("Plein écran", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
        ]))
        let fen = menu("Fenêtre", [
            item("Placer dans le Dock", #selector(NSWindow.performMiniaturize(_:)), "m"),
            item("Réduire/agrandir", #selector(NSWindow.performZoom(_:))),
        ])
        barre.addItem(fen)
        NSApp.mainMenu = barre
        NSApp.windowsMenu = fen.submenu
    }
}

@main
enum Principal {
    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.regular)
        app.delegate = App.shared
        app.run()
    }
}
