function mountWorkshopFrame(workshopOrigin, title, css, darkWordmark, lightWordmark) {
    const bundled = location.origin === "http://tauri.localhost"
    if (window.top !== window || (!bundled && location.origin !== workshopOrigin)) return

    function mount() {
        const appWindow = window.__TAURI__?.window?.getCurrentWindow()
        if (!appWindow || document.getElementById("workshop-window-bar")) return

        const stylesheet = new CSSStyleSheet()
        stylesheet.replaceSync(css)
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, stylesheet]

        document.documentElement.setAttribute("data-workshop-window", "")
        if (bundled || location.pathname === "/desktop-start/index.html") {
            document.documentElement.setAttribute("data-workshop-window-start", "")
        }

        const bar = document.createElement("header")
        bar.id = "workshop-window-bar"
        bar.setAttribute("aria-label", "Window controls")
        const dragArea = document.createElement("div")
        dragArea.className = "workshop-window-drag"
        dragArea.setAttribute("data-tauri-drag-region", "deep")

        const wordmark = document.createElement("div")
        wordmark.className = "workshop-window-brand"
        wordmark.setAttribute("aria-label", "Zphiro")
        wordmark.setAttribute("role", "img")
        const symbol = document.createElement("span")
        symbol.className = "workshop-window-symbol"
        const mark = document.createElement("img")
        mark.alt = ""
        mark.draggable = false
        symbol.append(mark)
        const lettering = document.createElement("span")
        lettering.textContent = "PHIRO"
        wordmark.append(symbol, lettering)
        const name = document.createElement("span")
        name.textContent = title.replace(/^Zphiro\s+/, "")
        mark.addEventListener("error", () => {
            themeObserver.disconnect()
            wordmark.remove()
            name.textContent = title
        }, {once: true})
        function syncWordmark() {
            const dark = getComputedStyle(document.documentElement).colorScheme === "dark"
            const source = `data:image/png;base64,${dark ? darkWordmark : lightWordmark}`
            if (mark.src !== source) mark.src = source
        }
        const themeObserver = new MutationObserver(syncWordmark)
        themeObserver.observe(document.documentElement, {attributeFilter: ["class", "style"]})
        syncWordmark()
        dragArea.append(wordmark, name)
        bar.append(dragArea)

        function windowButton(action, label, activate) {
            const button = document.createElement("button")
            button.type = "button"
            button.dataset.windowAction = action
            button.setAttribute("aria-label", label)
            button.title = label
            button.append(document.createElement("span"))
            button.addEventListener("click", () => {void activate().catch(console.error)})
            bar.append(button)
            return button
        }

        windowButton("minimize", "Minimize window", () => appWindow.minimize())
        const maximize = windowButton("maximize", "Maximize window", async () => {
            await appWindow.toggleMaximize()
            await updateMaximize()
        })
        windowButton("close", "Close window", () => appWindow.close())
        document.body.prepend(bar)

        async function updateMaximize() {
            const maximized = await appWindow.isMaximized()
            maximize.toggleAttribute("data-maximized", maximized)
            const label = maximized ? "Restore window" : "Maximize window"
            maximize.setAttribute("aria-label", label)
            maximize.title = label
        }

        let resizeFrame = 0
        window.addEventListener("resize", () => {
            if (resizeFrame) return
            resizeFrame = requestAnimationFrame(() => {
                resizeFrame = 0
                void updateMaximize().catch(console.error)
            })
        })
        void updateMaximize().catch(console.error)
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, {once: true})
    else mount()
}
