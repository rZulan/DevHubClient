import {memo} from "react"
import {Download} from "lucide-react"
import {Link, NavLink} from "react-router-dom"

import {useAppSelector} from "@/app/hooks"
import {BrandMark, BrandWordmark} from "@/components/brand-mark"
import {ThemeToggle} from "@/components/theme-toggle"
import {Button} from "@/components/ui/button"
import {UserMenu} from "@/components/user-menu"
import {cn} from "@/lib/utils"

const navItems = [
    {label: "Home", requiresUser: false, to: "/"},
    {label: "Workshop", requiresUser: true, to: "/workshop"},
]

export const AppHeader = memo(function AppHeader() {
    const user = useAppSelector((state) => state.auth.user)

    return (
        <header className="border-b bg-background/95 backdrop-blur">
            <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-3 sm:px-4">
                <Link aria-label="Zphiro home" className="shrink-0" to="/">
                    <BrandMark className="size-9 min-[420px]:hidden"/>
                    <BrandWordmark alt="" className="hidden w-28 min-[420px]:block sm:w-36"/>
                </Link>
                <div className="flex items-center gap-1 sm:gap-2">
                    <nav aria-label="Main navigation" className="flex items-center gap-1">
                        {navItems.filter((item) => !item.requiresUser || user).map((item) => (
                            <Button asChild className="hidden sm:inline-flex" key={item.to} size="sm" variant="ghost">
                                <NavLink
                                    className={({isActive}) =>
                                        cn(isActive && "bg-muted text-foreground")
                                    }
                                    end={item.to === "/"}
                                    to={item.to}
                                >
                                    {item.label}
                                </NavLink>
                            </Button>
                        ))}
                        <Button asChild size="sm" variant="ghost">
                            <a href="https://docs.zphiro.com/">Docs</a>
                        </Button>
                        <Button asChild size="sm" variant="ghost">
                            <NavLink to="/downloads" aria-label="Download" className={({isActive}) => cn(isActive && "bg-muted text-foreground")}>
                                <Download aria-hidden="true" className="sm:hidden"/><span className="hidden sm:inline">Download</span>
                            </NavLink>
                        </Button>
                    </nav>
                    {user ? (
                        <UserMenu user={user}/>
                    ) : (
                        <>
                            <Button asChild size="sm" variant="ghost">
                                <Link to="/login">Log in</Link>
                            </Button>
                            <Button asChild size="sm">
                                <Link to="/register">Get started</Link>
                            </Button>
                            <ThemeToggle/>
                        </>
                    )}
                </div>
            </div>
        </header>
    )
})
