import {useCallback, useEffect, useLayoutEffect, useRef, useState} from "react"
import {canvasGridSpacing, type CanvasView, zoomAt} from "./canvas-view"
import {readCanvasView, saveCanvasView} from "./canvas-view-storage"

// Update culling inside the 192px overscan. Give UML pan frames a little more time to follow the pointer.
const cullStep = 96
const panFollowMs = 22
const maxPanLag = 28
const wheelEaseMs = 140
const wheelRenderIntervalMs = 48
const maxGridTile = 128
const rasterGridTile = 22

type Motion =
    | {kind: "pan"; target: CanvasView; previousFrame?: number; onSettled?: () => void}
    | {kind: "wheel"; target: CanvasView; from: CanvasView; size: {width: number; height: number}; start?: number; onEnd: () => void}
    | {kind: "direct"; target: CanvasView}

function interpolate(from: CanvasView, to: CanvasView, progress: number): CanvasView {
    const mix = (start: number, end: number) => start * (1 - progress) + end * progress
    return {zoom: mix(from.zoom, to.zoom), pan: {x: mix(from.pan.x, to.pan.x), y: mix(from.pan.y, to.pan.y)}}
}

function viewportEdgeMovement(from: CanvasView, to: CanvasView, {width, height}: {width: number; height: number}) {
    const scale = to.zoom / from.zoom
    const x = to.pan.x - from.pan.x * scale
    const y = to.pan.y - from.pan.y * scale
    return Math.max(Math.abs(x), Math.abs(y), Math.abs(x + width * (scale - 1)), Math.abs(y + height * (scale - 1)))
}

export function useUmlCanvasNavigation(storageKey: string | undefined, trackPan: boolean) {
    const world = useRef<HTMLDivElement>(null)
    const grid = useRef<HTMLDivElement>(null)
    const [view, setViewState] = useState<CanvasView>(() => readCanvasView(storageKey) ?? {zoom: .85, pan: {x: 60, y: 30}})
    const displayed = useRef(view)
    const published = useRef(view)
    const lastWheelRender = useRef(-Infinity)
    const motion = useRef<Motion | undefined>(undefined)
    const frame = useRef<number | undefined>(undefined)
    const viewListener = useRef<((view: CanvasView) => void) | undefined>(undefined)
    const [reducedMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)"))
    const trackPanRef = useRef(trackPan)
    trackPanRef.current = trackPan

    const draw = useCallback((next: CanvasView, wheelPreview = false) => {
        displayed.current = next
        if (world.current) {
            world.current.style.transform = `translate(${next.pan.x}px, ${next.pan.y}px) scale(${next.zoom})`
        }
        viewListener.current?.(next)
        if (!grid.current) return
        const spacing = canvasGridSpacing(next.zoom, 22)
        const tiled = spacing <= maxGridTile
        // Reuse one painted tile layer during common wheel zooms. The transform keeps its dots aligned to the world.
        const rasterized = wheelPreview && spacing >= 16 && spacing <= 32
        const paintSpacing = rasterized ? rasterGridTile : spacing
        const gridScale = rasterized ? spacing / rasterGridTile : 1
        const style = grid.current.style
        const size = `${paintSpacing}px ${paintSpacing}px`
        const extent = rasterized ? "calc(-40% - 44px)" : tiled ? `-${spacing}px` : "0px"
        if (style.backgroundSize !== size) style.backgroundSize = size
        if (style.right !== extent) style.right = extent
        if (style.bottom !== extent) style.bottom = extent
        if (tiled) {
            const offset = (position: number) => ((position % spacing) + spacing) % spacing - spacing
            style.transform = `translate(${offset(next.pan.x)}px, ${offset(next.pan.y)}px) scale(${gridScale})`
            const backgroundPosition = `${-paintSpacing / 2}px ${-paintSpacing / 2}px`
            if (style.backgroundPosition !== backgroundPosition) style.backgroundPosition = backgroundPosition
        } else {
            style.transform = ""
            style.backgroundPosition = `${next.pan.x - spacing / 2}px ${next.pan.y - spacing / 2}px`
        }
    }, [])

    const observeView = useCallback((onView: (view: CanvasView) => void) => {
        viewListener.current = onView
        onView(displayed.current)
        return () => {
            if (viewListener.current === onView) viewListener.current = undefined
        }
    }, [])

    const publish = useCallback((next: CanvasView) => {
        if (published.current === next) return
        published.current = next
        setViewState(next)
    }, [])

    const cancelFrame = useCallback(() => {
        if (frame.current !== undefined) cancelAnimationFrame(frame.current)
        frame.current = undefined
    }, [])

    const setView = useCallback((next: CanvasView, persist = true) => {
        cancelFrame()
        const onSettled = motion.current?.kind === "pan" ? motion.current.onSettled : undefined
        motion.current = undefined
        draw(next)
        publish(next)
        if (persist) saveCanvasView(storageKey, next)
        onSettled?.()
    }, [cancelFrame, draw, publish, storageKey])

    useLayoutEffect(() => {draw(displayed.current)}, [draw])
    useEffect(() => () => {
        cancelFrame()
        // Keep the latest requested camera if the user leaves during animation or a pinch.
        saveCanvasView(storageKey, motion.current?.target ?? displayed.current)
    }, [cancelFrame, storageKey])

    function animate(now: number) {
        frame.current = undefined
        const current = motion.current
        if (!current) return
        if (current.kind === "direct") {
            setView(current.target, false)
            return
        }
        if (current.kind === "wheel") {
            current.start ??= now - 1000 / 60
            const time = reducedMotion.matches ? 1 : Math.min(1, (now - current.start) / wheelEaseMs)
            if (time === 1) {
                setView(current.target)
                current.onEnd()
                return
            }
            // Interpolate translation and scale together to keep the cursor anchor fixed.
            const next = interpolate(current.from, current.target, 1 - (1 - time) ** 3)
            draw(next, true)
            // Move the canvas every frame. Update React when the view has moved far enough to affect culling,
            // or periodically so controls and overlays keep up with the camera.
            if (trackPanRef.current || now - lastWheelRender.current >= wheelRenderIntervalMs
                || viewportEdgeMovement(published.current, next, current.size) >= cullStep) {
                publish(next)
                lastWheelRender.current = now
            }
            frame.current = requestAnimationFrame(animate)
            return
        }
        const from = displayed.current
        const distance = Math.hypot(current.target.pan.x - from.pan.x, current.target.pan.y - from.pan.y)
        const elapsed = current.previousFrame === undefined ? 1000 / 60 : now - current.previousFrame
        const remaining = Math.min(maxPanLag, distance * Math.exp(-elapsed / panFollowMs))
        const arrived = reducedMotion.matches || remaining < .5
        if (arrived && current.onSettled) {
            setView(current.target)
            return
        }
        const next = arrived ? current.target : interpolate(from, current.target, 1 - remaining / distance)
        draw(next)
        const last = published.current.pan
        if (trackPanRef.current || Math.max(Math.abs(next.pan.x - last.x), Math.abs(next.pan.y - last.y)) >= cullStep) {
            publish(next)
        }
        current.previousFrame = arrived ? undefined : now
        if (!arrived) frame.current = requestAnimationFrame(animate)
    }

    function requestFrame() {
        if (frame.current === undefined) frame.current = requestAnimationFrame(animate)
    }

    function previewView(next: CanvasView) {
        motion.current = {kind: "direct", target: next}
        requestFrame()
    }

    function commitPreview() {
        setView(motion.current?.kind === "direct" ? motion.current.target : displayed.current)
    }

    function panTo(pan: CanvasView["pan"]) {
        const current = motion.current
        const target = current?.kind === "pan" ? current.target : displayed.current
        if (target.pan.x === pan.x && target.pan.y === pan.y) return false
        const next = {zoom: target.zoom, pan}
        if (current?.kind === "pan") current.target = next
        else motion.current = {kind: "pan", target: next}
        requestFrame()
        return true
    }

    const finishPan = useCallback((released = false, onSettled?: () => void) => {
        const current = motion.current
        if (current?.kind !== "pan") {
            onSettled?.()
            return
        }
        if (released && onSettled && !reducedMotion.matches && frame.current !== undefined) {
            current.onSettled = onSettled
            return
        }
        current.onSettled = onSettled ?? current.onSettled
        setView(released ? current.target : displayed.current)
    }, [reducedMotion, setView])

    const finishWheel = useCallback(() => {
        const current = motion.current
        if (current?.kind !== "wheel") return
        setView(displayed.current)
        current.onEnd()
    }, [setView])

    function wheelZoom(delta: number, anchor: CanvasView["pan"], size: {width: number; height: number}, onEnd: () => void) {
        const current = motion.current?.kind === "wheel" ? motion.current.target : displayed.current
        const zoom = current.zoom * Math.exp(-delta * .0015)
        if (!Number.isFinite(zoom) || zoom <= 0 || zoom === current.zoom || !Number.isFinite(size.width / zoom)) return false
        const pan = zoomAt(current.zoom, current.pan, zoom, anchor)
        if (!Number.isFinite(pan.x) || !Number.isFinite(pan.y)) return false
        if (motion.current?.kind !== "wheel") lastWheelRender.current = -Infinity
        motion.current = {kind: "wheel", from: displayed.current, target: {zoom, pan}, size, onEnd}
        requestFrame()
        return true
    }

    return {view, displayed, world, grid, observeView, setView, previewView, commitPreview, panTo, finishPan, finishWheel, wheelZoom}
}
