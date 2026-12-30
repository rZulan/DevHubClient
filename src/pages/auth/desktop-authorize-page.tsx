import {isTauri} from "@tauri-apps/api/core"
import {Copy, ExternalLink} from "lucide-react"
import {useEffect, useRef, useState} from "react"
import {Link, Navigate, useLocation} from "react-router-dom"

import {useAppSelector} from "@/app/hooks"
import {Alert, AlertDescription} from "@/components/ui/alert"
import {Button} from "@/components/ui/button"
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/components/ui/card"
import {Input} from "@/components/ui/input"
import {desktopAuthorizationStorageKey, desktopAuthorizePath, desktopCallbackUrl, readDesktopAuthorization, readMobileOAuthProvider} from "@/features/auth/desktop-sign-in"
import {useAuthorizeDesktopMutation} from "@/features/auth/desktop-sign-in-api"
import {isOAuthProviderEnabled, oauthProviders, oauthProviderUrl} from "@/features/auth/oauth-providers"
import {mobilePairingPath} from "../../../mobile/protocol"

export function DesktopAuthorizePage() {
    const {search} = useLocation()
    const [request] = useState(() => readDesktopAuthorization(search))
    const user = useAppSelector((state) => state.auth.user)
    const [authorize, {isLoading}] = useAuthorizeDesktopMutation()
    const [appUrl, setAppUrl] = useState("")
    const [copied, setCopied] = useState(false)
    const [phoneConnected, setPhoneConnected] = useState(false)
    const [approvingPhone, setApprovingPhone] = useState(false)
    const [error, setError] = useState("")
    const providerStarted = useRef(false)
    const providerFailed = new URLSearchParams(search).has("oauthError")
    const copyHandoff = request?.client === "mobile-copy"
    const localHandoff = request?.client === "mobile-local"
    const provider = readMobileOAuthProvider(search, request)
    const providerLabel = oauthProviders.find(item => item.id === provider)?.label
    const providerEnabled = provider !== null && isOAuthProviderEnabled(provider)
    const openingProvider = providerEnabled && error === ""

    useEffect(() => {
        if (!request || isTauri()) return
        try {
            sessionStorage.setItem(desktopAuthorizationStorageKey, JSON.stringify(request))
            if (provider && providerEnabled && !providerStarted.current) {
                // The provider returns to the plain authorization route, where this request is restored.
                providerStarted.current = true
                window.location.replace(oauthProviderUrl(provider, "login", desktopAuthorizePath))
            }
        } catch {
            setError("Couldn’t start sign-in in this browser. Open a new request from Workshop.")
        }
    }, [provider, providerEnabled, request])

    async function confirm() {
        if (!request || request.expiresAt <= Date.now()) {
            setError("This sign-in request expired. Start a new one from the Workshop app.")
            return
        }

        setError("")
        if (localHandoff) setApprovingPhone(true)
        try {
            const {code} = await authorize({challenge: request.challenge}).unwrap()
            if (localHandoff) {
                const approval = await fetch(`${mobilePairingPath}/approve`, {
                    method: "POST", headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({ticket: request.localTicket, code, state: request.state}),
                })
                if (!approval.ok) throw new Error("Phone approval expired")
                sessionStorage.removeItem(desktopAuthorizationStorageKey)
                setPhoneConnected(true)
                return
            }
            const url = desktopCallbackUrl(code, request.state, request.client)
            setAppUrl(url)
            sessionStorage.removeItem(desktopAuthorizationStorageKey)
            if (!copyHandoff) window.location.assign(url)
        } catch {
            setError("Couldn’t authorize the app. Try again or start a new sign-in from Workshop.")
        } finally {
            setApprovingPhone(false)
        }
    }

    async function copySignInLink() {
        try {
            await navigator.clipboard.writeText(appUrl)
            setCopied(true)
            setError("")
        } catch {
            setError("Select and copy the sign-in link below.")
        }
    }

    if (isTauri()) return <Navigate replace to="/login"/>

    const loginPath = `/login?${new URLSearchParams({redirectTo: desktopAuthorizePath})}`
    const description = phoneConnected ? "Return to Workshop on your phone. It will finish signing in automatically." : appUrl
        ? (copyHandoff ? "Copy this link, then paste it in Workshop to finish signing in." : "Your browser may ask you to open Workshop.")
        : openingProvider ? `Opening ${providerLabel} sign-in…`
        : `Connect your Zphiro account to the Workshop ${request?.client ? "mobile" : "desktop"} app.`
    return <Card className="mx-auto max-w-md">
        <CardHeader>
            <CardTitle className="text-2xl">Open Workshop</CardTitle>
            <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
            {!request && <p className="text-sm text-muted-foreground">Start sign-in from the Workshop app to continue.</p>}
            {request && (error || providerFailed) && <Alert variant="destructive">
                <AlertDescription>{error || "The provider sign-in didn’t complete. Try again from the sign-in page."}</AlertDescription>
            </Alert>}
            {provider && !providerEnabled && <Alert><AlertDescription>{providerLabel} sign-in requires server configuration.</AlertDescription></Alert>}
            {request && !user && !openingProvider && <Button asChild className="w-full"><Link to={loginPath}>Sign in to Zphiro</Link></Button>}
            {request && user && !appUrl && !openingProvider && !phoneConnected && <>
                <p className="break-all text-sm text-muted-foreground">Signed in as <strong className="text-foreground">{user.email}</strong></p>
                <Button className="w-full" disabled={isLoading || approvingPhone} onClick={confirm}>
                    <ExternalLink/>{localHandoff ? "Connect this phone" : copyHandoff ? "Create sign-in link" : "Open Workshop"}
                </Button>
            </>}
            {appUrl && (copyHandoff ? <>
                <Input aria-label="Sign-in link" autoComplete="off" readOnly value={appUrl} onFocus={event => event.currentTarget.select()}/>
                <Button className="w-full" onClick={copySignInLink}><Copy/>{copied ? "Link copied" : "Copy sign-in link"}</Button>
            </> : <Button asChild className="w-full"><a href={appUrl}><ExternalLink/>Open Workshop</a></Button>)}
        </CardContent>
    </Card>
}
