import {memo} from "react"

type BackgroundStar = {x: number; y: number; radius: number; opacity: number}

function seededRandom(seed: number) {
    let state = seed
    return () => {
        state = (state + 0x6d2b79f5) | 0
        let value = Math.imul(state ^ state >>> 15, 1 | state)
        value ^= value + Math.imul(value ^ value >>> 7, 61 | value)
        return ((value ^ value >>> 14) >>> 0) / 4294967296
    }
}

function scatterStars(count: number, seed: number, near: boolean): BackgroundStar[] {
    const random = seededRandom(seed)
    return Array.from({length: count}, () => ({
        x: random() * 1000,
        y: random() * 650,
        radius: near ? 1 + random() * .6 : .55 + random() * .65,
        opacity: near ? .2 + random() * .24 : .12 + random() * .275,
    }))
}

// Independent random coordinates remove lattice patterns; fixed seeds keep the sky still.
const layers = [
    {name: "far", parallax: .06, stars: scatterStars(100, 0x41c6ce57, false)},
    {name: "near", parallax: .16, stars: scatterStars(24, 0x9e3779b9, true)},
]

function scatterDust(count: number, seed: number, near: boolean): BackgroundStar[] {
    const random = seededRandom(seed)
    return Array.from({length: count}, () => ({
        x: random() * 1000,
        y: (1 - random() ** 1.6) * 650,
        radius: near ? .48 + random() * .56 : .22 + random() * .42,
        opacity: near ? .22 + random() * .3 : .12 + random() * .22,
    }))
}

const dustLayers = [
    {name: "far", particles: scatterDust(320, 0x13b82c65, false)},
    {name: "near", particles: scatterDust(90, 0x361fa87b, true)},
]

export const SdlcDust = memo(function SdlcDust() {
    return <div className="sdlc-dust" aria-hidden="true">
        {dustLayers.map(({name, particles}) => <svg key={name} className={`sdlc-dust-layer sdlc-dust-${name}`}
            viewBox="0 0 1000 650" preserveAspectRatio="xMidYMid slice">
            {particles.map(({x, y, radius, opacity}, index) => <circle key={index} cx={x} cy={y} r={radius} opacity={opacity}/>)}
        </svg>)}
    </div>
})

export function SdlcStarfield({camera}: {camera: {x: number; y: number}}) {
    return <>{layers.map(layer => <svg key={layer.name} className={`sdlc-starfield sdlc-stars-${layer.name}`}
        viewBox="0 0 1000 650" preserveAspectRatio="xMidYMid slice" aria-hidden="true"
        style={{transform: `translate3d(${camera.x * layer.parallax}px, ${camera.y * layer.parallax}px, 0)`}}>
        {layer.stars.map((star, index) => <circle key={index} cx={star.x} cy={star.y} r={star.radius} opacity={star.opacity}/>)}
    </svg>)}</>
}
