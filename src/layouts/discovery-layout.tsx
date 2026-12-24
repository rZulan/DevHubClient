import {type CSSProperties, memo, useState} from "react"
import {Outlet} from "react-router-dom"

export const DiscoveryLayout = memo(function DiscoveryLayout() {
    return (
        <>
            <HyperspaceEntry/>
            <main className="discovery-route-content min-h-svh w-full">
                <Outlet/>
            </main>
        </>
    )
})

const streakCount = 36
const hyperspaceStreaks = Array.from({length: streakCount}, (_, index) => {
    const angle = (index / streakCount) * 360 + pseudoRandom(index + 11) * 5
    const distance = 2 + pseudoRandom(index + 29) * 13
    const length = 16 + pseudoRandom(index + 47) * 32
    const delay = pseudoRandom(index + 71) * 180

    return {angle, delay, distance, index, length}
})

function pseudoRandom(seed: number) {
    const value = Math.sin(seed * 12.9898) * 43758.5453
    return value - Math.floor(value)
}

function HyperspaceEntry() {
    const [showing, setShowing] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    if (!showing) return null

    return (
        <div aria-hidden="true" className="hyperspace-entry" onAnimationEnd={(event) => {
            if (event.currentTarget === event.target) setShowing(false)
        }}>
            <div className="hyperspace-vortex"/>
            <div className="hyperspace-streaks">
                {hyperspaceStreaks.map(({angle, delay, distance, index, length}) => (
                    <span
                        className="hyperspace-streak"
                        key={index}
                        style={
                            {
                                "--streak-angle": `${angle}deg`,
                                "--streak-delay": `${delay}ms`,
                                "--streak-distance": `${distance}vmin`,
                                "--streak-length": `${length}vmin`,
                            } as CSSProperties
                        }
                    />
                ))}
            </div>
            <div className="hyperspace-flash"/>
        </div>
    )
}
