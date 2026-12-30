import {invoke, isTauri} from "@tauri-apps/api/core"
import {ExternalLink, LoaderCircle} from "lucide-react"
import {useEffect, useRef, useState} from "react"
import {Navigate, useLocation, useNavigate} from "react-router-dom"

import {useAppDispatch} from "@/app/hooks"
import {BrandMark} from "@/components/brand-mark"
import {Alert, AlertDescription} from "@/components/ui/alert"
import {Button} from "@/components/ui/button"
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/components/ui/card"
import {authRedirectPath} from "@/features/auth/auth-redirect"
import {acceptAuthentication} from "@/features/auth/auth-session"
import {desktopCompletePath} from "@/features/auth/desktop-sign-in"
import {useExchangeDesktopMutation} from "@/features/auth/desktop-sign-in-api"
import {api} from "@/services/api"

type DesktopExchange = {code: string; verifier: string}

export function DesktopCompletePage() {
    return isTauri() ? <DesktopSignInCard/> : <Navigate to="/workshop" replace/>
}

export function DesktopSignInCard() {
    const dispatch = useAppDispatch()
    const navigate = useNavigate()
    const {pathname, search} = useLocation()
    const [exchange] = useExchangeDesktopMutation()
    const [stage, setStage] = useState<"ready" | "opening" | "waiting" | "finishing">("ready")
    const [error, setError] = useState("")
    const pending = useRef<Promise<DesktopExchange | null> | null>(null)
    const exchanged = useRef(false)

    useEffect(() => {
        if (pathname !== desktopCompletePath) return
        let active = true
        pending.current ??= invoke<DesktopExchange | null>("take_workshop_sign_in")
        void pending.current.then(async (attempt) => {
            if (!active || !attempt || exchanged.current) return
            exchanged.current = true
            setStage("finishing")
            const session = await exchange(attempt).unwrap()
            dispatch(api.util.resetApiState())
            acceptAuthentication(dispatch, session)
            navigate(authRedirectPath(search, "/workshop"), {replace: true})
        }).catch(() => {
            if (active) {
                setStage("ready")
                setError("Couldn’t complete sign-in. Open your browser to start again.")
            }
        })
        return () => {active = false}
    }, [dispatch, exchange, navigate, pathname, search])

    async function openBrowser() {
        setStage("opening")
        setError("")
        try {
            await invoke("open_workshop_sign_in", {resume: false})
            setStage("waiting")
        } catch {
            setStage("ready")
            setError("Workshop couldn’t open your browser. Try again.")
        }
    }

    const working = stage === "opening" || stage === "finishing"
    return <Card className="w-full max-w-md">
        <CardHeader>
            <BrandMark className="mb-2 size-12"/>
            <CardTitle className="text-2xl">Sign in to Workshop</CardTitle>
            <CardDescription>Sign in with your Zphiro account in your browser, then return to Workshop.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
            <Button className="w-full" disabled={working} onClick={openBrowser}>
                {working ? <LoaderCircle className="animate-spin"/> : <ExternalLink/>}
                {stage === "waiting" ? "Open browser again" : stage === "finishing" ? "Signing in" : "Sign in with your browser"}
            </Button>
            {stage === "waiting" && <p className="text-sm text-muted-foreground" role="status">Waiting for you to finish in your browser.</p>}
        </CardContent>
    </Card>
}
