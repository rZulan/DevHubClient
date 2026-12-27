import {mobileSignInEvents} from "../../../mobile/protocol"

declare global {
    interface Window {
        ReactNativeWebView?: {postMessage: (message: string) => void}
    }
}

export {mobileCompletePath, mobileSignInEvents} from "../../../mobile/protocol"

export function isWorkshopMobile() {
    return typeof window.ReactNativeWebView?.postMessage === "function"
}

export function notifyWorkshopMobile(event: typeof mobileSignInEvents[keyof typeof mobileSignInEvents]) {
    window.ReactNativeWebView?.postMessage(JSON.stringify({event, location: window.location.href}))
}
