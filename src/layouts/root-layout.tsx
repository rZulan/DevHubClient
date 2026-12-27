import {isTauri} from "@tauri-apps/api/core"
import {memo, useEffect} from "react"
import {Outlet, useLocation} from "react-router-dom"

import {AppFooter} from "@/components/app-footer"
import {AppHeader} from "@/components/app-header"
import {MeshSurface} from "@/components/mesh-surface"
import {desktopCompletePath} from "@/features/auth/desktop-sign-in"
import {isWorkshopMobile, mobileCompletePath, mobileSignInEvents, notifyWorkshopMobile} from "@/features/auth/mobile-sign-in"

export const RootLayout = memo(function RootLayout() {
    const {pathname} = useLocation()
    useEffect(() => {
        if (pathname === "/login" || pathname === "/register") notifyWorkshopMobile(mobileSignInEvents.required)
    }, [pathname])

    if (isWorkshopMobile() && (pathname === "/login" || pathname === "/register" || pathname === mobileCompletePath)) {
        return pathname === mobileCompletePath ? <Outlet/> : null
    }
    if (isTauri() && (pathname === "/login" || pathname === "/register" || pathname === desktopCompletePath)) {
        return <MeshSurface className="mesh-page">
            <main className="grid min-h-svh place-items-center px-6 py-12"><Outlet/></main>
        </MeshSurface>
    }

    return (
        <MeshSurface className="mesh-page" contentClassName="flex min-h-svh flex-col">
            <AppHeader/>
            <main className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col px-4 py-12 sm:py-16">
                <Outlet/>
            </main>
            <AppFooter/>
        </MeshSurface>
    )
})
