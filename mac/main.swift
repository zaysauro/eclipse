// Native macOS shell for Eclipse: one window, WebKit on Metal, the game bundled inside the app. No network use.
// Eclipse --probe <outPrefix> runs a self-test on a throwaway profile, writes <outPrefix>.json and .png, then quits.
import AppKit
import WebKit

final class Files: NSObject, WKURLSchemeHandler {
    func webView(_ w: WKWebView, start t: WKURLSchemeTask) {
        guard let u = t.request.url, u.path == "/" || u.path == "/index.html",
              let f = Bundle.main.url(forResource: "eclipse", withExtension: "html"), let d = try? Data(contentsOf: f) else {
            t.didFailWithError(URLError(.fileDoesNotExist)); return
        }
        t.didReceive(URLResponse(url: u, mimeType: "text/html", expectedContentLength: d.count, textEncodingName: "utf-8"))
        t.didReceive(d); t.didFinish()
    }
    func webView(_ w: WKWebView, stop t: WKURLSchemeTask) {}
}

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    var win: NSWindow!, web: WKWebView!
    let files = Files()
    var probe: String?
    var locks = 0

    func applicationDidFinishLaunching(_ n: Notification) {
        if let i = CommandLine.arguments.firstIndex(of: "--probe"), i + 1 < CommandLine.arguments.count { probe = CommandLine.arguments[i + 1] }
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(files, forURLScheme: "eclipse")
        c.mediaTypesRequiringUserActionForPlayback = []
        c.preferences.inactiveSchedulingPolicy = .none
        c.websiteDataStore = probe == nil ? .default() : .nonPersistent()
        web = WKWebView(frame: .zero, configuration: c)
        web.navigationDelegate = self; web.uiDelegate = self
        web.underPageBackgroundColor = .black
        win = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 900), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        win.title = "Eclipse"; win.backgroundColor = .black; win.minSize = NSSize(width: 900, height: 560)
        win.titlebarAppearsTransparent = true
        win.collectionBehavior = [.fullScreenPrimary]
        win.contentView = web; win.isReleasedWhenClosed = false
        win.center(); if probe == nil { win.setFrameAutosaveName("main") }
        menu()
        win.makeKeyAndOrderFront(nil); win.makeFirstResponder(web)
        NSApp.activate(ignoringOtherApps: true)
        web.load(URLRequest(url: URL(string: "eclipse://game/")!))
        if probe != nil { Task { await self.runProbe() } }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { w.reload() }

    // WebKit asks its host app before it captures the mouse.
    @objc(_webViewDidRequestPointerLock:completionHandler:)
    func lockRequested(_ w: WKWebView, completionHandler: @escaping (Bool) -> Void) { locks += 1; completionHandler(true) }
    @objc(_webViewDidLosePointerLock:)
    func lockLost(_ w: WKWebView) {}

    func menu() {
        let bar = NSMenu(), app = NSMenu(), view = NSMenu(title: "View"), window = NSMenu(title: "Window")
        app.addItem(withTitle: "About Eclipse", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Hide Eclipse", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "Quit Eclipse", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let fs = view.addItem(withTitle: "Toggle Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fs.keyEquivalentModifierMask = [.command, .control]
        window.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        window.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        for m in [app, view, window] { let i = NSMenuItem(); i.submenu = m; bar.addItem(i) }
        NSApp.mainMenu = bar
    }

    // ---- self-test
    @MainActor func js(_ s: String) async -> Any? { do { return try await web.callAsyncJavaScript(s, arguments: [:], in: nil, contentWorld: .page) } catch { return "error: \(error.localizedDescription) \((error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? "")" } }
    @MainActor func nap(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1e9)) }
    @MainActor func mouse(_ t: NSEvent.EventType) { let b = web.bounds; if let e = NSEvent.mouseEvent(with: t, location: NSPoint(x: b.midX, y: b.midY), modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: win.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1) { win.sendEvent(e) } }
    @MainActor func key(_ t: NSEvent.EventType, _ ch: String, _ code: UInt16) { if let e = NSEvent.keyEvent(with: t, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: win.windowNumber, context: nil, characters: ch, charactersIgnoringModifiers: ch, isARepeat: false, keyCode: code) { win.sendEvent(e) } }
    @MainActor func shot(_ name: String) async { if let i = try? await web.takeSnapshot(configuration: nil), let t = i.tiffRepresentation, let r = NSBitmapImageRep(data: t), let p = r.representation(using: .png, properties: [:]) { try? p.write(to: URL(fileURLWithPath: probe! + "-" + name + ".png")) } }
    @MainActor func runProbe() async {
        var r: [String: Any] = [:]; let t0 = Date()
        for _ in 0..<240 { if await js("return !!window.ready") as? Bool == true { break }; await nap(0.25) }
        r["bootSeconds"] = Date().timeIntervalSince(t0)
        r["load"] = await js("return document.querySelector('#load span')?.textContent ?? ''")
        r["gpu"] = await js("const g=ECLIPSE.stage.r.getContext(),e=g.getExtension('WEBGL_debug_renderer_info');return String(g.getParameter(e?e.UNMASKED_RENDERER_WEBGL:g.RENDERER))+' | '+g.getParameter(g.VERSION)")
        await nap(2); await shot("title")
        let fps = "const G=ECLIPSE;return await new Promise(d=>{const t=[];let a=performance.now();const f=b=>{t.push(b-a);a=b;t.length<240?requestAnimationFrame(f):(t.shift(),t.sort((x,y)=>x-y),d({fps:Math.round(1000/(t.reduce((x,y)=>x+y,0)/t.length)),medianMs:t[119],p95Ms:t[227],resolution:G.stage.r.domElement.width+'x'+G.stage.r.domElement.height,autoScale:G.stage.dyn}))};requestAnimationFrame(f)})"
        let state = "const G=ECLIPSE;G.begin();const s=G.gs;Object.assign(s.flags,{intro:1,tut:1,%@});s.pos=%@;G.reset(s);G.mode='play';G.dir.fadeTo=0;G.cam.shot=null;return G.mode"
        for (n, f, p) in [("meadow", "", "[0,118,Math.PI]"), ("court", "court:1,vane:1,x_e_vane:1", "[0,30,Math.PI]"), ("undercroft", "court:1,vane:1,x_e_vane:1,p1:1,undercroft:1,ucseen:1", "[400,16,Math.PI]")] {
            _ = await js(String(format: state, f, p)); await nap(2); r["fps_" + n] = await js(fps); await shot(n)
        }
        _ = await js(String(format: state, "court:1,vane:1,x_e_vane:1", "[0,30,Math.PI]")); await nap(1)
        mouse(.leftMouseDown); await nap(0.1); mouse(.leftMouseUp); await nap(1)
        r["mouseLockAsked"] = locks
        r["mouseLocked"] = await js("return !!document.pointerLockElement")
        let at = "const a=ECLIPSE.combat.leader;return [a.x,a.z]"
        let a = await js(at) as? [Double] ?? [0, 0]; key(.keyDown, "w", 13); await nap(1); key(.keyUp, "w", 13); let b = await js(at) as? [Double] ?? [0, 0]
        r["walkedMetres"] = hypot(a[0] - b[0], a[1] - b[1])
        key(.keyDown, "\u{1b}", 53); key(.keyUp, "\u{1b}", 53); await nap(0.8)
        r["escOnce"] = await js("return [ECLIPSE.mode,!!document.pointerLockElement].join()")
        r["audio"] = await js("const c=new AudioContext();const s=c.state;c.close();return s")
        r["saves"] = await js("ECLIPSE.saveNow&&(ECLIPSE.closeMenu(),ECLIPSE.saveNow(true));return Object.keys(localStorage).join()")
        if let d = try? JSONSerialization.data(withJSONObject: r.mapValues { JSONSerialization.isValidJSONObject([$0]) ? $0 : "\($0)" }, options: [.prettyPrinted, .sortedKeys]) { try? d.write(to: URL(fileURLWithPath: probe! + ".json")) }
        NSApp.terminate(nil)
    }
}

let app = NSApplication.shared, delegate = App()
app.setActivationPolicy(.regular); app.delegate = delegate; app.run()
