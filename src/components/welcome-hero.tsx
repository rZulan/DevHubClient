import {ArrowRight, Compass, LayoutGrid} from "lucide-react"
import {memo, useEffect, useRef, useState} from "react"
import {Link} from "react-router-dom"
import {useAppSelector} from "@/app/hooks"
import {DiscoveryOrbitPreview, WorkshopTour} from "@/components/home-product-previews"

type Preview = "workshop" | "discovery"

export const WelcomeHero = memo(function WelcomeHero() {
    const user = useAppSelector(state => state.auth.user)
    const [hovered, setHovered] = useState<Preview | null>(null)
    const [focused, setFocused] = useState<Preview | null>(null)
    const [preview, setPreview] = useState<Preview>("workshop")
    const previewRef = useRef<HTMLDivElement>(null)
    const [playing, setPlaying] = useState(false)
    const target = hovered ?? focused ?? "workshop"

    useEffect(() => {
        const element = previewRef.current
        if (!element) return

        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
        let inView = !("IntersectionObserver" in window)
        const updatePlayback = () => setPlaying(inView && !document.hidden && !reducedMotion.matches)
        const observer = "IntersectionObserver" in window ? new IntersectionObserver(([entry]) => {
            inView = entry.isIntersecting
            updatePlayback()
        }) : null

        observer?.observe(element)
        document.addEventListener("visibilitychange", updatePlayback)
        reducedMotion.addEventListener("change", updatePlayback)
        updatePlayback()
        return () => {
            observer?.disconnect()
            document.removeEventListener("visibilitychange", updatePlayback)
            reducedMotion.removeEventListener("change", updatePlayback)
        }
    }, [])

    useEffect(() => {
        if (target === "workshop") {
            setPreview("workshop")
            return
        }
        const timer = window.setTimeout(() => setPreview(target), 350)
        return () => window.clearTimeout(timer)
    }, [target])

    const previewEvents = (name: Preview) => ({
        onPointerEnter: (event: React.PointerEvent) => { if (event.pointerType !== "touch") setHovered(name) },
        onPointerLeave: () => setHovered(null),
        onFocus: () => setFocused(name),
        onBlur: () => setFocused(null),
        onKeyDown: (event: React.KeyboardEvent) => {
            if (event.key === "Escape") { setHovered(null); setFocused(null) }
        },
        "data-waiting": name === "discovery" && target === name && preview !== name,
        "data-preview-active": preview === name,
    })

    return <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-hero-copy">
            <h1 id="landing-title">Build<br/>with your<br/><span>people.</span></h1>
            <p>Plan in Workshop. Explore in Discovery.</p>
            <div className="landing-actions" aria-label="Choose your space">
                <Link className="landing-button landing-button-primary" to="/workshop" {...previewEvents("workshop")}><LayoutGrid/><span>Workshop</span><ArrowRight/></Link>
                <Link className="landing-button landing-button-secondary landing-preview-trigger" to="/discovery" {...previewEvents("discovery")}><Compass/><span>Discovery</span><ArrowRight/></Link>
            </div>
        </div>
        <div className="landing-hero-preview" data-preview={preview} data-playing={playing} ref={previewRef}>
            <div className="landing-preview-frame" key={preview}>
                {preview === "discovery" ? <DiscoveryOrbitPreview user={user}/> : <WorkshopTour playing={playing}/>}
            </div>
        </div>
    </section>
})
