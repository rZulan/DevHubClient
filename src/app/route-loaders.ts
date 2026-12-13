import {type LoaderFunctionArgs, matchPath, redirect} from "react-router-dom"

import {store} from "@/app/store"
import {clearSession, setUser} from "@/features/auth/auth-slice"
import type {AuthUser} from "@/features/auth/auth-types"
import {bugReportRoutePatterns} from "@/features/workshop/bug-reports"
import {getWorkshopResumePath, hasWorkshopResumePath} from "@/features/workshop/workshop-storage"
import {api} from "@/services/api"

let sessionRestoration: Promise<void> | undefined

export async function rootLoader({request}: LoaderFunctionArgs) {
    const url = new URL(request.url)
    if (bugReportRoutePatterns.some(pattern => matchPath(pattern, url.pathname))) return null
    if (url.pathname === "/" && (url.search || !hasWorkshopResumePath())) {
        void ensureSessionRestored()
        return null
    }
    await ensureSessionRestored()

    const user = store.getState().auth.user
    if (user && url.pathname === "/" && !url.search) {
        const workshopPath = getWorkshopResumePath(user.id)
        if (workshopPath) throw redirect(workshopPath)
    }

    return null
}

export async function anonymousOnlyLoader() {
    await ensureSessionRestored()

    if (store.getState().auth.user) {
        throw redirect("/workshop")
    }

    return null
}

export async function protectedLoader({request}: LoaderFunctionArgs) {
    await requireUser(request)
    return null
}

export async function accountLoader({request}: LoaderFunctionArgs) {
    const sessionUser = await requireUser(request)
    const currentUser = store.dispatch(
        api.endpoints.getCurrentUser.initiate(undefined, {
            forceRefetch: true,
            subscribe: false,
        }),
    )

    try {
        const profile = await currentUser.unwrap()
        store.dispatch(setUser(profile))
        return profile
    } catch {
        return sessionUser
    } finally {
        currentUser.unsubscribe()
    }
}

async function ensureSessionRestored() {
    sessionRestoration ??= restoreSession()
    await sessionRestoration
}

async function restoreSession() {
    const currentUser = store.dispatch(
        api.endpoints.getCurrentUser.initiate(undefined, {
            forceRefetch: true,
            subscribe: false,
        }),
    )

    try {
        store.dispatch(setUser(await currentUser.unwrap()))
    } catch {
        store.dispatch(clearSession())
    } finally {
        currentUser.unsubscribe()
    }
}

async function requireUser(request: Request): Promise<AuthUser> {
    await ensureSessionRestored()

    const user = store.getState().auth.user

    if (!user) {
        const url = new URL(request.url)
        const loginSearch = new URLSearchParams({redirectTo: url.pathname})
        const oauthError = url.searchParams.get("oauthError")

        if (oauthError) {
            loginSearch.set("oauthError", oauthError)
        } else {
            const fragment = url.hash || (window.location.pathname === url.pathname && window.location.search === url.search ? window.location.hash : "")
            loginSearch.set("redirectTo", `${url.pathname}${url.search}${fragment}`)
        }

        throw redirect(`/login?${loginSearch}`)
    }

    return user
}
