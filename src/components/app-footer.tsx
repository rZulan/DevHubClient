import {memo} from "react"
import {Link} from "react-router-dom"

import {BrandWordmark} from "@/components/brand-mark"
import {Button} from "@/components/ui/button"

export const AppFooter = memo(function AppFooter() {
    return (
        <footer className="border-t border-border/60 bg-background/90">
            <div className="mx-auto grid max-w-5xl items-center gap-3 px-4 py-5 sm:grid-cols-[auto_1fr] md:grid-cols-[1fr_auto_1fr] md:gap-6">
                <Link aria-label="Zphiro home" className="inline-flex justify-self-start" to="/">
                    <BrandWordmark alt="" className="w-32"/>
                </Link>

                <nav aria-label="Footer navigation" className="-ml-2 flex flex-wrap items-center gap-1 sm:ml-0 sm:justify-self-end md:justify-self-center">
                    <Button asChild size="sm" variant="ghost">
                        <Link to="/">Home</Link>
                    </Button>
                    <Button asChild size="sm" variant="ghost">
                        <a href="https://docs.zphiro.com/">Docs</a>
                    </Button>
                    <Button asChild size="sm" variant="ghost">
                        <Link to="/account/profile">Account</Link>
                    </Button>
                </nav>

                <p className="text-xs text-muted-foreground sm:col-span-2 sm:justify-self-end md:col-auto">
                    &copy; {new Date().getFullYear()} Zphiro. All rights reserved.
                </p>
            </div>
        </footer>
    )
})
