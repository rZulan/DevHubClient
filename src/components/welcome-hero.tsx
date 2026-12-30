import {ArrowRight, BookOpen, LayoutGrid} from "lucide-react"
import {memo, useEffect, useRef, useState} from "react"
import {Link} from "react-router-dom"
import {BrandWordmark} from "@/components/brand-mark"
import {WorkshopTour} from "@/components/home-product-previews"

export const WelcomeHero = memo(function WelcomeHero() {
    const previewRef = useRef<HTMLDivElement>(null)
    const [playing, setPlaying] = useState(false)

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

    return <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-hero-copy">
            <h1 id="landing-title" aria-label="Zphiro Workshop">
                <BrandWordmark withTagline alt="" className="w-full max-w-[25rem]"/>
            </h1>
            <span className="sr-only">The Swiss Army Knife for Programmers.</span>
            <div className="landing-actions">
                <Link className="landing-button landing-button-primary" to="/workshop"><LayoutGrid aria-hidden="true"/><span>Open Workshop</span><ArrowRight aria-hidden="true"/></Link>
                <a className="landing-button landing-button-secondary" href="https://docs.zphiro.com/"><BookOpen aria-hidden="true"/><span>Workshop docs</span></a>
            </div>
        </div>
        <div className="landing-hero-preview" data-playing={playing} ref={previewRef}>
            <div className="landing-preview-frame">
                <WorkshopTour playing={playing}/>
            </div>
        </div>
    </section>
})
