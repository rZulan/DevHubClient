import {isMobileOAuthProvider, mobileCallbackUri, type MobileAuthorizationClient} from "../../../mobile/protocol"

export const desktopAuthorizePath = "/desktop/authorize"
export const desktopCompletePath = "/desktop/complete"
export const desktopAuthorizationStorageKey = "zhimera.desktop-authorization"

const attemptLifetimeMs = 10 * 60 * 1000

export type DesktopAuthorization = {state: string; challenge: string; expiresAt: number; client?: MobileAuthorizationClient; localTicket?: string}

function isSecret(value: unknown): value is string {
    return typeof value === "string" && value.length === 43 && !/[^A-Za-z0-9_-]/.test(value)
}

function isMobileClient(value: unknown): value is MobileAuthorizationClient {
    return value === "mobile" || value === "mobile-copy" || (value === "mobile-local" && import.meta.env.DEV)
}

function readPendingAuthorization(): DesktopAuthorization | null {
    try {
        const value = JSON.parse(sessionStorage.getItem(desktopAuthorizationStorageKey) ?? "null") as {
            state?: unknown; expiresAt?: unknown; challenge?: unknown; client?: unknown; localTicket?: unknown
        } | null
        if (!isSecret(value?.state) || !isSecret(value.challenge) || typeof value.expiresAt !== "number" ||
            !Number.isFinite(value.expiresAt) || value.expiresAt <= Date.now() ||
            (value.client !== undefined && !isMobileClient(value.client))) return null
        if (value.client === "mobile-local" && !isSecret(value.localTicket)) return null
        return {state: value.state, challenge: value.challenge, expiresAt: value.expiresAt,
            client: isMobileClient(value.client) ? value.client : undefined,
            localTicket: value.client === "mobile-local" && isSecret(value.localTicket) ? value.localTicket : undefined}
    } catch {
        return null
    }
}

export function readDesktopAuthorization(search: string): DesktopAuthorization | null {
    const params = new URLSearchParams(search)
    if (params.has("state") || params.has("challenge")) {
        const state = params.get("state"), challenge = params.get("challenge")
        const clients = params.getAll("client")
        if (clients.length > 1 || (clients.length === 1 && !isMobileClient(clients[0]))) return null
        const client = isMobileClient(clients[0]) ? clients[0] : undefined
        const tickets = params.getAll("ticket")
        if (client === "mobile-local" && (tickets.length !== 1 || !isSecret(tickets[0]))) return null
        return params.getAll("state").length === 1 && params.getAll("challenge").length === 1 && isSecret(state) && isSecret(challenge)
            ? {state, challenge, expiresAt: Date.now() + attemptLifetimeMs, client, localTicket: client === "mobile-local" ? tickets[0] : undefined} : null
    }
    return readPendingAuthorization()
}

export function readMobileOAuthProvider(search: string, request: DesktopAuthorization | null) {
    if (!request?.client) return null
    const params = new URLSearchParams(search)
    const providers = params.getAll("provider")
    const provider = providers[0]
    return providers.length === 1 && isMobileOAuthProvider(provider) && !params.has("oauthError") &&
        params.get("state") === request.state && params.get("challenge") === request.challenge ? provider : null
}

function callbackProtocol() {
    return window.location.origin === "http://localhost:5173" ? "zhimera-workshop-dev:" : "zhimera-workshop:"
}

export function desktopCallbackUrl(code: string, state: string, client?: DesktopAuthorization["client"]) {
    const callback = isMobileClient(client) ? mobileCallbackUri : `${callbackProtocol()}//auth/callback`
    return `${callback}#${new URLSearchParams({code, state})}`
}
