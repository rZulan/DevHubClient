import {cn} from "@/lib/utils"
import {useResolvedTheme} from "@/components/theme-provider"
import "./brand-mark.css"

type BrandMarkProps = {
    className?: string
}

export function BrandMark({className}: BrandMarkProps) {
    return (
        <img
            alt=""
            aria-hidden="true"
            className={cn("shrink-0 object-contain", className)}
            height="64"
            src="/brand/devhub-mark-64.png"
            width="64"
        />
    )
}

type BrandWordmarkProps = BrandMarkProps & {
    alt?: string
    withTagline?: boolean
}

export function BrandWordmark({className, alt = "Zphiro", withTagline = false}: BrandWordmarkProps) {
    const theme = useResolvedTheme()
    const color = theme === "light" ? "-light" : ""
    return <span className={cn("zphiro-wordmark inline-block shrink-0", className)} role={alt ? "img" : undefined}
        aria-label={alt || undefined} aria-hidden={alt ? undefined : true}>
        <span className="zphiro-wordmark-lockup">
            <span className="zphiro-wordmark-symbol" aria-hidden="true">
                <img alt="" src={`/brand/zhimera-wordmark${color}.png`} width="760" height="180"/>
            </span>
            <span className="zphiro-wordmark-lettering">
                <span className="zphiro-wordmark-name">PHIRO</span>
                {withTagline && <span className="zphiro-wordmark-tagline">The Swiss Army Knife For Programmers</span>}
            </span>
        </span>
    </span>
}
