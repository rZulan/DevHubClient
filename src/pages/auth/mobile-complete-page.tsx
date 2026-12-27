import {useEffect, useRef} from "react"
import {Navigate, useNavigate} from "react-router-dom"

import {useAppDispatch} from "@/app/hooks"
import {authRedirectPath} from "@/features/auth/auth-redirect"
import {acceptAuthentication} from "@/features/auth/auth-session"
import {useExchangeDesktopMutation} from "@/features/auth/desktop-sign-in-api"
import {isWorkshopMobile, mobileSignInEvents, notifyWorkshopMobile} from "@/features/auth/mobile-sign-in"
import {api} from "@/services/api"

type WorkshopExchange = {code?: unknown; verifier?: unknown; returnTo?: unknown}

export function MobileCompletePage() {
    return isWorkshopMobile() ? <CompleteWorkshopSignIn/> : <Navigate to="/workshop" replace/>
}

function CompleteWorkshopSignIn() {
    const dispatch = useAppDispatch()
    const navigate = useNavigate()
    const [exchange] = useExchangeDesktopMutation()
    const started = useRef(false)

    useEffect(() => {
        async function complete(event: Event) {
            if (started.current) return
            const attempt = (event as CustomEvent<WorkshopExchange | null>).detail
            if (typeof attempt?.code !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(attempt.code) ||
                typeof attempt.verifier !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(attempt.verifier)) return

            started.current = true
            try {
                const session = await exchange({code: attempt.code, verifier: attempt.verifier}).unwrap()
                dispatch(api.util.resetApiState())
                acceptAuthentication(dispatch, session)
                const redirect = typeof attempt.returnTo === "string" ? attempt.returnTo : "/workshop"
                const path = authRedirectPath(`?${new URLSearchParams({redirectTo: redirect})}`, "/workshop")
                const pathname = new URL(path, window.location.origin).pathname
                notifyWorkshopMobile(mobileSignInEvents.authenticated)
                navigate(pathname === "/workshop" || pathname.startsWith("/workshop/") ? path : "/workshop", {replace: true})
            } catch {
                notifyWorkshopMobile(mobileSignInEvents.failed)
            }
        }

        window.addEventListener(mobileSignInEvents.exchange, complete)
        notifyWorkshopMobile(mobileSignInEvents.ready)
        return () => window.removeEventListener(mobileSignInEvents.exchange, complete)
    }, [dispatch, exchange, navigate])

    return null
}
