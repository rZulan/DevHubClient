export function authRedirectPath(search: string, fallback: string) {
    const path = new URLSearchParams(search).get("redirectTo")
    if (!path?.startsWith("/") || path.startsWith("//") || /[\\\s]/.test(path)) return fallback

    const base = "https://redirect.local"
    const destination = new URL(path, base)
    if (destination.origin !== base || destination.pathname.startsWith("//")) return fallback
    return `${destination.pathname}${destination.search}${destination.hash}`
}
