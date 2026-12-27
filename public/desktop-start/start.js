const status = document.querySelector("#status")
const button = document.querySelector("#sign-in")
const invoke = window.__TAURI__?.core?.invoke

async function launch(resume) {
    button.disabled = true
    status.textContent = "Opening your browser to sign in."
    try {
        const workshop = await invoke("open_workshop_sign_in", {resume})
        if (workshop) {
            status.textContent = "Connecting to Workshop."
            try {
                await fetch(workshop, {
                    method: "HEAD", mode: "no-cors", credentials: "omit", signal: AbortSignal.timeout(5000),
                })
                window.location.assign(workshop)
            } catch {
                status.textContent = "Can’t reach Workshop. You can try signing in from your browser."
            }
            return
        }
        status.textContent = "Finish signing in in your browser, then choose Open Workshop."
    } catch {
        status.textContent = "Couldn’t open your browser. Try again."
    } finally {
        button.disabled = false
    }
}

if (invoke) {
    button.addEventListener("click", () => {void launch(false)})
    void launch(true)
} else {
    status.textContent = "Open the Workshop desktop app to start sign-in."
    button.hidden = true
}
