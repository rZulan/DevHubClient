import {useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type PointerEvent, type MouseEvent} from "react"
import {Hand, Link2, Magnet, MousePointer2, Redo2, Undo2} from "lucide-react"
import {Button} from "@/components/ui/button"
import {ZoomControls} from "./ideas/canvas-controls"
import {canvasGridSpacing, combinedBounds, fitBounds, zoomAt, type Bounds, type CanvasView} from "./canvas-view"
import {connectionTargetAt} from "./connection-drag"
import {useCanvasTouch} from "./use-canvas-touch"
import {canvasViewport, intersectsViewport} from "./canvas-visibility"
import {readCanvasView, saveCanvasView} from "./canvas-view-storage"

// Refresh culling within the 192px overscan so content is ready before it enters view.
const panCullStep = 96
const maxTranslatedGridTile = 128
const panFollowMs = 15
const maxPanLag = 24
const wheelEaseMs = 140
const zoomPreviewIdleMs = 250

function interpolateView(from: CanvasView, to: CanvasView, progress: number): CanvasView {
    const mix = (start: number, end: number) => start * (1 - progress) + end * progress
    return {zoom: mix(from.zoom, to.zoom), pan: {x: mix(from.pan.x, to.pan.x), y: mix(from.pan.y, to.pan.y)}}
}

export type ToolCanvasNode = Bounds & {id: string; name?: string; locked?: boolean}
export type NodePosition = {id: string; x: number; y: number; width: number; height: number}
type ConnectionDraft = {from: {x: number; y: number}; to: {x: number; y: number}; targetId?: string}
function ConnectionPreview({connection, zoom}: {connection: ConnectionDraft; zoom: number}) {
    const left = Math.min(connection.from.x, connection.to.x) - 100, top = Math.min(connection.from.y, connection.to.y) - 8 / zoom
    const width = Math.abs(connection.from.x - connection.to.x) + 200, height = Math.abs(connection.from.y - connection.to.y) + 16 / zoom
    const side = connection.to.x < connection.from.x ? -1 : 1
    return <svg className="tool-connection-preview" width={width} height={height} viewBox={`${left} ${top} ${width} ${height}`} style={{left, top}} aria-hidden="true">
        <path d={`M${connection.from.x} ${connection.from.y} C${connection.from.x + 80 * side} ${connection.from.y}, ${connection.to.x - 80 * side} ${connection.to.y}, ${connection.to.x} ${connection.to.y}`} vectorEffect="non-scaling-stroke"/>
        <circle cx={connection.to.x} cy={connection.to.y} r={4 / zoom}/>
    </svg>
}
export function ToolCanvas({nodes, selectedIds, onSelect, onMove, onResize, renderNode, connections, canEdit, beginTransaction, endTransaction,
    undo, redo, canUndo, canRedo, onDelete, onDuplicate, onCopy, onPaste, fileDrop, children, emptyState, contentBounds, onConnect, fitViewKey, viewStorageKey, cullNodes = false, deferMoves = false, renderConnections, sideToolbar = false, connectionHint = "Click to connect or drag to another table", label = "Design canvas"}: {
    nodes: ToolCanvasNode[]; selectedIds: string[]; onSelect: (ids: string[]) => void
    onMove: (positions: NodePosition[]) => void; onResize?: (id: string, width: number, height: number) => void
    renderNode: (node: ToolCanvasNode, view: {zoom: number; panning: boolean; zooming: boolean}) => ReactNode; connections?: ReactNode; canEdit: boolean
    beginTransaction: () => void; endTransaction: () => void; undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean
    onDelete: () => void; onDuplicate?: (offset: number) => void; onCopy?: () => string; onPaste?: (text: string, offset: number) => boolean; children?: ReactNode
    fileDrop?: {hint: string; onDrop: (files: FileList) => void}
    contentBounds?: Bounds[]
    emptyState?: ReactNode
    fitViewKey?: number
    viewStorageKey?: string
    onConnect?: (fromId: string, toId: string) => void
    cullNodes?: boolean; deferMoves?: boolean; renderConnections?: (positions: NodePosition[], viewport?: Bounds) => ReactNode
    sideToolbar?: boolean; connectionHint?: string; label?: string
}) {
    const root = useRef<HTMLDivElement>(null), world = useRef<HTMLDivElement>(null), grid = useRef<HTMLDivElement>(null)
    const lastPaste = useRef({text: "", count: 0})
    const [savedView] = useState(() => readCanvasView(viewStorageKey))
    const [view, setView] = useState<CanvasView>(savedView ?? {zoom: .85, pan: {x: 50, y: 100}})
    const {zoom, pan} = view
    const displayedView = useRef(view)
    const previewViews = useRef(new WeakSet<CanvasView>())
    const [reducedMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)"))
    const [hand, setHand] = useState(false), [space, setSpace] = useState(false), [snapping, setSnapping] = useState(true)
    const [pointerFocused, setPointerFocused] = useState(false)
    const [panning, setPanning] = useState(false)
    const [panPreviewing, setPanPreviewing] = useState(false)
    const [zoomPreviewing, setZoomPreviewing] = useState(false)
    const [fileDragging, setFileDragging] = useState(false)
    const suppressPanClick = useRef(false)
    const [marquee, setMarquee] = useState<Bounds>()
    const [connection, setConnection] = useState<ConnectionDraft>()
    const [viewportSize, setViewportSize] = useState({width: 0, height: 0})
    const [movePreview, setMovePreview] = useState<NodePosition[]>([])
    const latestMove = useRef<NodePosition[]>([]), moveFrame = useRef<number | undefined>(undefined)
    const panPreview = useRef<CanvasView | undefined>(undefined), panFrame = useRef<number | undefined>(undefined)
    const previousPanFrameTime = useRef<number | undefined>(undefined)
    const lastCulledPan = useRef(pan)
    const wheelMotion = useRef<{from: CanvasView; target: CanvasView; start?: number} | undefined>(undefined)
    const wheelFrame = useRef<number | undefined>(undefined)
    const zoomPreviewTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const gesture = useRef<{mode: "pan" | "move" | "resize" | "select" | "connect"; x: number; y: number; pan: typeof pan; nodes: ToolCanvasNode[]; id?: string; base: string[]; moved: boolean} | undefined>(undefined)
    useEffect(() => {
        if (!panning && !panPreview.current && !wheelMotion.current && !previewViews.current.has(view)) saveCanvasView(viewStorageKey, view)
    }, [viewStorageKey, view, panning])
    const updatePreviewView = useCallback((next: CanvasView) => {
        // A delayed React effect can run after the animation has already ended.
        previewViews.current.add(next)
        setView(next)
    }, [])
    const previewById = new Map(movePreview.map(node => [node.id, node]))
    const displayNodes = movePreview.length ? nodes.map(node => previewById.has(node.id) ? {...node, ...previewById.get(node.id)!} : node) : nodes
    const viewport = cullNodes ? canvasViewport({zoom, pan}, viewportSize) : undefined
    const gridSpacing = canvasGridSpacing(zoom)
    const translateGrid = gridSpacing <= maxTranslatedGridTile
    const drawCanvas = useCallback((next: CanvasView) => {
        displayedView.current = next
        const {pan, zoom} = next
        if (world.current) world.current.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`
        if (!grid.current) return
        const spacing = canvasGridSpacing(zoom)
        if (spacing <= maxTranslatedGridTile) {
            // A whole tile of extra background lets the layers move together without repainting the dot pattern.
            const offset = (position: number) => ((position % spacing) + spacing) % spacing - spacing
            grid.current.style.transform = `translate(${offset(pan.x)}px, ${offset(pan.y)}px)`
        } else {
            // At extreme zoom keep the grid layer bounded to the viewport.
            grid.current.style.transform = ""
            grid.current.style.backgroundPosition = `${pan.x - spacing / 2}px ${pan.y - spacing / 2}px`
        }
    }, [])
    useLayoutEffect(() => {if (!panPreview.current) drawCanvas(view)}, [drawCanvas, view])

    const finishPan = useCallback((settle = false, snapToTarget = false) => {
        if (gesture.current?.mode === "pan") {gesture.current = undefined; setPanning(false)}
        const target = panPreview.current
        if (settle || !target) return
        if (panFrame.current !== undefined) cancelAnimationFrame(panFrame.current)
        panFrame.current = undefined; panPreview.current = undefined
        previousPanFrameTime.current = undefined
        setPanPreviewing(false)
        const next = snapToTarget ? target : displayedView.current
        setView({...next})
    }, [])
    const animatePan = useCallback(function animatePan(now: number) {
        const target = panPreview.current
        if (!target) return
        const from = displayedView.current, distance = Math.hypot(target.pan.x - from.pan.x, target.pan.y - from.pan.y)
        const elapsed = previousPanFrameTime.current === undefined ? 1000 / 60 : now - previousPanFrameTime.current
        // Ease small movements while keeping fast drags close to the pointer.
        const remaining = Math.min(maxPanLag, distance * Math.exp(-elapsed / panFollowMs))
        const arrived = reducedMotion.matches || remaining < .5
        const next = arrived ? target : interpolateView(from, target, 1 - remaining / distance)
        drawCanvas(next)
        previousPanFrameTime.current = arrived ? undefined : now
        panFrame.current = arrived ? undefined : requestAnimationFrame(animatePan)
        if (arrived && !gesture.current) {
            panPreview.current = undefined
            setPanPreviewing(false)
            setView(target)
            return
        }
        const previous = lastCulledPan.current
        if (cullNodes && Math.max(Math.abs(next.pan.x - previous.x), Math.abs(next.pan.y - previous.y)) >= panCullStep) {
            lastCulledPan.current = next.pan
            updatePreviewView(next)
        }
    }, [cullNodes, drawCanvas, reducedMotion, updatePreviewView])
    function previewMove(positions: NodePosition[]) {
        latestMove.current = positions
        if (moveFrame.current === undefined) moveFrame.current = requestAnimationFrame(() => {moveFrame.current = undefined; setMovePreview(latestMove.current)})
    }
    const finishZoomPreview = useCallback(() => {
        clearTimeout(zoomPreviewTimer.current)
        zoomPreviewTimer.current = undefined
        setZoomPreviewing(false)
    }, [])
    const scheduleZoomPreviewEnd = useCallback(() => {
        clearTimeout(zoomPreviewTimer.current)
        zoomPreviewTimer.current = setTimeout(finishZoomPreview, zoomPreviewIdleMs)
    }, [finishZoomPreview])
    const showZoomPreview = useCallback(() => {
        clearTimeout(zoomPreviewTimer.current)
        zoomPreviewTimer.current = undefined
        setZoomPreviewing(true)
    }, [])
    useEffect(() => () => {
        if (moveFrame.current !== undefined) cancelAnimationFrame(moveFrame.current)
        if (panFrame.current !== undefined) cancelAnimationFrame(panFrame.current)
        if (wheelFrame.current !== undefined) cancelAnimationFrame(wheelFrame.current)
        clearTimeout(zoomPreviewTimer.current)
        const target = panPreview.current ?? wheelMotion.current?.target
        if (target) saveCanvasView(viewStorageKey, target)
    }, [viewStorageKey])
    const cancelZoom = useCallback(() => {
        finishZoomPreview()
        if (!wheelMotion.current) return
        if (wheelFrame.current !== undefined) cancelAnimationFrame(wheelFrame.current)
        wheelFrame.current = undefined; wheelMotion.current = undefined
        setView({...displayedView.current})
    }, [finishZoomPreview])
    const touch = useCanvasTouch(root, () => displayedView.current, next => {
        const current = displayedView.current
        if (next.zoom === current.zoom && next.pan.x === current.pan.x && next.pan.y === current.pan.y) return
        showZoomPreview()
        setView(next)
    }, () => {cancelZoom(); end()}, scheduleZoomPreviewEnd)
    useEffect(() => {
        function release() {setSpace(false); finishPan(); cancelZoom()}
        window.addEventListener("blur", release)
        return () => window.removeEventListener("blur", release)
    }, [cancelZoom, finishPan])
    const changeZoom = useCallback((next: number, anchor?: {x: number; y: number}) => {
        const current = displayedView.current
        if (!Number.isFinite(next) || next <= 0 || next === current.zoom) return
        const width = root.current?.clientWidth ?? 1
        if (!Number.isFinite(width / next)) return
        const position = anchor ?? {x: width / 2, y: (root.current?.clientHeight ?? 1) / 2}
        const nextPan = zoomAt(current.zoom, current.pan, next, position)
        if (!Number.isFinite(nextPan.x) || !Number.isFinite(nextPan.y)) return
        cancelZoom()
        finishPan()
        showZoomPreview()
        scheduleZoomPreviewEnd()
        setView({zoom: next, pan: nextPan})
    }, [cancelZoom, finishPan, scheduleZoomPreviewEnd, showZoomPreview])
    const animateWheel = useCallback(function animateWheel(now: number) {
        const motion = wheelMotion.current
        if (!motion) return
        motion.start ??= now - 1000 / 60
        const time = reducedMotion.matches ? 1 : Math.min(1, (now - motion.start) / wheelEaseMs)
        if (time === 1) {
            wheelFrame.current = undefined; wheelMotion.current = undefined
            scheduleZoomPreviewEnd()
            setView(motion.target)
        } else {
            // Interpolating translation and scale together keeps the cursor anchor fixed.
            updatePreviewView(interpolateView(motion.from, motion.target, 1 - (1 - time) ** 3))
            wheelFrame.current = requestAnimationFrame(animateWheel)
        }
    }, [reducedMotion, scheduleZoomPreviewEnd, updatePreviewView])
    const wheel = useEffectEvent((event: WheelEvent) => {
        event.preventDefault()
        if (gesture.current || !root.current || root.current.querySelector("[data-connection-dragging=true]")) return
        const rect = root.current.getBoundingClientRect()
        const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? root.current.clientHeight : 1)
        const current = wheelMotion.current?.target ?? displayedView.current, next = current.zoom * Math.exp(-delta * .0015)
        if (!Number.isFinite(next) || next <= 0 || next === current.zoom) return
        const nextPan = zoomAt(current.zoom, current.pan, next, {x: event.clientX - rect.left, y: event.clientY - rect.top})
        if (!Number.isFinite(nextPan.x) || !Number.isFinite(nextPan.y) || !Number.isFinite(root.current.clientWidth / next)) return
        finishPan()
        showZoomPreview()
        // Keep the accumulated destination as new wheel input redirects the motion.
        wheelMotion.current = {from: displayedView.current, target: {zoom: next, pan: nextPan}}
        if (wheelFrame.current === undefined) wheelFrame.current = requestAnimationFrame(animateWheel)
    })
    useEffect(() => {
        const canvas = root.current
        if (!canvas) return
        canvas.addEventListener("wheel", wheel, {passive: false})
        return () => canvas.removeEventListener("wheel", wheel)
    }, [])
    const fit = useCallback((fromControl = false) => {
        if (!root.current) return
        cancelZoom()
        finishPan()
        const viewport = {width: root.current.clientWidth, height: root.current.clientHeight}
        const next = fitBounds(combinedBounds([...nodes, ...(contentBounds ?? [])]), viewport)
        if (fromControl && next.zoom !== displayedView.current.zoom) {showZoomPreview(); scheduleZoomPreviewEnd()}
        setView(next)
    }, [cancelZoom, contentBounds, finishPan, nodes, scheduleZoomPreviewEnd, showZoomPreview])
    const fitResizedView = useEffectEvent(() => {if (nodes.length) fit()})
    const previousFitKey = useRef(fitViewKey)
    useEffect(() => {
        if (fitViewKey !== previousFitKey.current) {previousFitKey.current = fitViewKey; fitResizedView()}
    }, [fitViewKey])
    const hasNodes = nodes.length > 0
    useEffect(() => {
        if (!root.current || !hasNodes) return
        let initialized = false, canvasWidth = root.current.clientWidth, canvasHeight = root.current.clientHeight
        const observer = new ResizeObserver(() => {
            // Opening an inspector must not change the view in the middle of an edit or drag.
            const canvas = root.current
            if (!canvas || !canvas.clientWidth || !canvas.clientHeight) return
            if (cullNodes) setViewportSize(current => current.width === canvas.clientWidth && current.height === canvas.clientHeight ? current : {width: canvas.clientWidth, height: canvas.clientHeight})
            const dx = (canvas.clientWidth - canvasWidth) / 2, dy = (canvas.clientHeight - canvasHeight) / 2
            canvasWidth = canvas.clientWidth; canvasHeight = canvas.clientHeight
            if (initialized || savedView) {
                if ((dx || dy) && !gesture.current && !canvas.querySelector("[data-connection-dragging=true]")) {
                    finishPan(); cancelZoom()
                    setView(current => ({...current, pan: {x: current.pan.x + dx, y: current.pan.y + dy}}))
                }
                return
            }
            initialized = true
            fitResizedView()
        })
        observer.observe(root.current)
        return () => observer.disconnect()
    }, [cancelZoom, finishPan, hasNodes, cullNodes, savedView])
    function start(event: PointerEvent, node?: ToolCanvasNode, resize = false) {
        if (gesture.current || event.button !== 0 && event.button !== 1) return
        finishPan(); cancelZoom()
        const {pan} = displayedView.current
        setPointerFocused(true)
        event.stopPropagation(); event.preventDefault(); root.current?.focus({preventScroll: true})
        const panning = hand || space || event.button === 1 || event.pointerType === "touch" && !node
        let ids = selectedIds
        if (node && !panning) {
            ids = event.shiftKey ? selectedIds.includes(node.id) ? selectedIds.filter(id => id !== node.id) : [...selectedIds, node.id]
                : selectedIds.includes(node.id) ? selectedIds : [node.id]
            onSelect(ids)
        }
        if (node?.locked && !panning || node && !canEdit && !panning) return
        if (!root.current) return
        root.current.setPointerCapture(event.pointerId)
        gesture.current = {mode: panning ? "pan" : resize ? "resize" : node ? "move" : "select", x: event.clientX, y: event.clientY,
            pan, nodes: panning ? [] : nodes.filter(item => ids.includes(item.id) && !item.locked), id: node?.id, base: event.shiftKey ? selectedIds : [], moved: false}
        if (panning) lastCulledPan.current = pan
        setPanning(panning); suppressPanClick.current = panning
        if (!panning && !node && !event.shiftKey) onSelect([])
        if (!panning && node) beginTransaction()
    }
    function startConnection(event: PointerEvent<HTMLButtonElement>, node: ToolCanvasNode) {
        if (event.defaultPrevented || gesture.current || event.button !== 0 || !canEdit || !onConnect || !root.current) return
        event.stopPropagation(); event.preventDefault()
        cancelZoom()
        setPointerFocused(true)
        root.current.focus({preventScroll: true}); root.current.setPointerCapture(event.pointerId)
        const button = event.currentTarget.getBoundingClientRect()
        const point = worldPoint({clientX: button.left + button.width / 2, clientY: button.top + button.height / 2})
        gesture.current = {mode: "connect", x: event.clientX, y: event.clientY, pan, nodes: [], id: node.id, base: [], moved: false}
        setConnection({from: point, to: point})
    }
    function worldPoint(event: Pick<PointerEvent, "clientX" | "clientY">) {
        const rect = root.current!.getBoundingClientRect()
        const {pan, zoom} = displayedView.current
        return {x: (event.clientX - rect.left - pan.x) / zoom, y: (event.clientY - rect.top - pan.y) / zoom}
    }
    function move(event: PointerEvent) {
        const drag = gesture.current
        if (!drag) return
        if (drag.mode === "pan") {
            if (!panPreview.current) {
                if (event.clientX === drag.x && event.clientY === drag.y) return
                setPanPreviewing(true)
            }
            panPreview.current = {zoom, pan: {x: drag.pan.x + event.clientX - drag.x, y: drag.pan.y + event.clientY - drag.y}}
            if (panFrame.current === undefined) panFrame.current = requestAnimationFrame(animatePan)
            return
        }
        const dx = (event.clientX - drag.x) / zoom, dy = (event.clientY - drag.y) / zoom
        if (drag.mode === "connect" && drag.id && root.current) {
            drag.moved ||= Math.hypot(event.clientX - drag.x, event.clientY - drag.y) >= 4
            if (!drag.moved) return
            const point = worldPoint(event), target = connectionTargetAt(nodes, point, drag.id, 6 / zoom)
            setConnection(current => current && {...current, to: target ? {x: target.x + (point.x >= target.x + target.width / 2 ? target.width : 0), y: target.y + target.height / 2} : point, targetId: target?.id})
            return
        }
        drag.moved ||= Math.abs(dx) + Math.abs(dy) > 2
        if (drag.mode === "move" && drag.moved) {
            const first = drag.nodes[0]
            if (!first) return
            const snapX = snapping && !event.altKey ? Math.round((first.x + dx) / 8) * 8 - first.x : dx
            const snapY = snapping && !event.altKey ? Math.round((first.y + dy) / 8) * 8 - first.y : dy
            const positions = drag.nodes.map(item => ({...item, x: item.x + snapX, y: item.y + snapY}))
            if (deferMoves) previewMove(positions)
            else onMove(positions)
        } else if (drag.mode === "resize" && drag.id && onResize) {
            const node = drag.nodes.find(item => item.id === drag.id)
            if (node) onResize(node.id, Math.min(10000, Math.max(16, node.width + dx)), Math.min(10000, Math.max(16, node.height + dy)))
        } else if (drag.mode === "select" && root.current) {
            const rect = root.current.getBoundingClientRect()
            const x = (drag.x - rect.left - pan.x) / zoom, y = (drag.y - rect.top - pan.y) / zoom
            const area = {x: x + Math.min(0, dx), y: y + Math.min(0, dy), width: Math.abs(dx), height: Math.abs(dy)}
            setMarquee(area)
            onSelect([...new Set([...drag.base, ...nodes.filter(item => item.x < area.x + area.width && item.x + item.width > area.x && item.y < area.y + area.height && item.y + item.height > area.y).map(item => item.id)])])
        }
    }
    function end(event?: PointerEvent) {
        const drag = gesture.current
        if (drag?.mode === "pan") {
            const released = event?.type === "pointerup"
            if (released) move(event)
            finishPan(released && !reducedMotion.matches, released)
            return
        }
        if (deferMoves && drag?.mode === "move") {
            if (event?.type === "pointerup") move(event)
            if (moveFrame.current !== undefined) {cancelAnimationFrame(moveFrame.current); moveFrame.current = undefined}
            // Cancellation discards only the local preview; pointer release commits one history entry.
            if (event?.type === "pointerup" && latestMove.current.length && canEdit) onMove(latestMove.current)
            latestMove.current = []; setMovePreview([])
        }
        if (drag?.mode === "move" || drag?.mode === "resize") endTransaction()
        gesture.current = undefined; setPanning(false); setMarquee(undefined); setConnection(undefined)
        if (event?.type === "pointerup" && drag?.mode === "connect" && drag.id && canEdit && root.current && nodes.some(node => node.id === drag.id)) {
            if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) {
                onConnect?.(drag.id, "")
                return
            }
            const target = connectionTargetAt(nodes, worldPoint(event), drag.id, 6 / zoom)
            if (target) onConnect?.(drag.id, target.id)
        }
    }
    function blockPanClick(event: MouseEvent) {
        if (!event.currentTarget.contains(event.target as Node)) return
        if (event.detail && (hand || space || suppressPanClick.current) && !(event.target as Element).closest(".tool-canvas-actions, .workshop-zoom-control")) {event.preventDefault(); event.stopPropagation()}
    }
    const handActive = hand || space || panning
    // The toolbar follows tool changes and the start/end of a temporary pan.
    const actions = useMemo(() => {
        const tools = <>
            <Button size="icon-sm" variant={handActive ? "ghost" : "secondary"} aria-label="Select tool" data-tooltip="Select tool" aria-pressed={!handActive} onClick={() => setHand(false)}><MousePointer2/></Button>
            <Button size="icon-sm" variant={handActive ? "secondary" : "ghost"} aria-label="Hand tool" data-tooltip="Hand tool" aria-pressed={handActive} onClick={() => setHand(true)}><Hand/></Button>
            <Button size="icon-sm" variant="ghost" disabled={!canEdit || !canUndo} aria-label="Undo" data-tooltip="Undo" onClick={undo}><Undo2/></Button>
            <Button size="icon-sm" variant="ghost" disabled={!canEdit || !canRedo} aria-label="Redo" data-tooltip="Redo" onClick={redo}><Redo2/></Button>
            <Button size={sideToolbar ? "icon-sm" : "sm"} variant={snapping ? "secondary" : "ghost"}
                aria-label={sideToolbar ? "Snap to grid" : undefined} data-tooltip={sideToolbar ? `Snap to grid ${snapping ? "on" : "off"}` : undefined}
                aria-pressed={snapping} onClick={() => setSnapping(value => !value)}>
                {sideToolbar ? <Magnet/> : `Snap ${snapping ? "on" : "off"}`}
            </Button>
        </>
        return <div className="tool-canvas-actions" data-placement={sideToolbar ? "left" : undefined} role="group" aria-label="Canvas tools"
            onPointerDown={event => event.stopPropagation()}>
            {sideToolbar ? <div className="tool-canvas-action-group">{tools}</div> : tools}
            {children}
        </div>
    }, [canEdit, canRedo, canUndo, children, handActive, redo, sideToolbar, snapping, undo])
    const zoomControls = useMemo(() => <ZoomControls zoom={zoom} onZoom={changeZoom} onFit={() => fit(true)}/>, [zoom, changeZoom, fit])
    const canvas = <div className={`tool-canvas workshop-ideation ${handActive ? "hand-tool" : ""} ${panning ? "panning" : ""} ${panPreviewing ? "pan-preview" : ""}`} ref={root} tabIndex={0} aria-label={label}
                data-pointer-focused={pointerFocused || undefined}
                onBlur={event => {if (event.target === event.currentTarget) setPointerFocused(false)}}
                {...touch}
                onPointerDownCapture={event => {
                    if (!event.currentTarget.contains(event.target as Node)) return
                    suppressPanClick.current = false
                    touch.onPointerDownCapture?.(event)
                    const target = event.target as Element
                    if (event.defaultPrevented || gesture.current || target.closest(".workshop-zoom-control")) return
                    finishPan(); cancelZoom()
                    if (target.closest(".tool-canvas-actions")) return
                    if (event.button === 1 || event.button === 0 && (hand || space)) start(event)
                }}
                onClickCapture={blockPanClick} onDoubleClickCapture={blockPanClick}
                onPointerDown={event => {if (!(event.target as HTMLElement).closest("button, input, textarea, select, a, [contenteditable=true]")) start(event)}} onPointerMove={move} onPointerUp={end} onPointerCancel={() => end()} onLostPointerCapture={() => end()}
                onAuxClick={event => {if (event.button === 1) event.preventDefault()}}
                onDragOver={fileDrop && (event => {
                    if (!event.dataTransfer.types.includes("Files")) return
                    event.preventDefault()
                    event.dataTransfer.dropEffect = canEdit ? "copy" : "none"
                    setFileDragging(canEdit)
                })}
                onDragLeave={fileDrop && (event => {
                    const target = event.relatedTarget
                    if (!target || !(target instanceof Node) || !event.currentTarget.contains(target)) setFileDragging(false)
                })}
                onDrop={fileDrop && (event => {
                    setFileDragging(false)
                    if (!event.dataTransfer.types.includes("Files")) return
                    event.preventDefault()
                    event.stopPropagation()
                    if (canEdit) fileDrop.onDrop(event.dataTransfer.files)
                })}
                onCopy={event => {
                    if ((event.target as HTMLElement).closest("input, textarea, select, [contenteditable=true]") || gesture.current) return
                    const text = onCopy?.()
                    if (!text) return
                    event.clipboardData.setData("text/plain", text); event.preventDefault(); lastPaste.current = {text, count: 0}
                }}
                onCut={event => {
                    if (!canEdit || (event.target as HTMLElement).closest("input, textarea, select, [contenteditable=true]") || gesture.current) return
                    const text = onCopy?.()
                    if (!text) return
                    event.clipboardData.setData("text/plain", text); event.preventDefault(); lastPaste.current = {text, count: 0}; onDelete()
                }}
                onPaste={event => {
                    if (!canEdit || !onPaste || (event.target as HTMLElement).closest("input, textarea, select, [contenteditable=true]") || gesture.current) return
                    const text = event.clipboardData.getData("text/plain")
                    const count = lastPaste.current.text === text ? lastPaste.current.count + 1 : 1
                    if (onPaste(text, 24 * count / zoom)) {event.preventDefault(); lastPaste.current = {text, count}}
                }}
                onKeyDown={event => {
                    if ((event.target as HTMLElement).closest("input, textarea, select, button, [contenteditable=true]")) return
                    if (event.defaultPrevented) return
                    if (!event.repeat && event.target === event.currentTarget && !gesture.current) setPointerFocused(false)
                    const modified = event.ctrlKey || event.metaKey, key = event.key.toLowerCase()
                    if (event.code === "Space") {event.preventDefault(); setSpace(true)}
                    if (event.key === "Escape") {end(); finishPan(); cancelZoom(); onSelect([]); setHand(false)}
                    if (!modified && !event.altKey && key === "h") setHand(true)
                    if (!modified && !event.altKey && key === "v") setHand(false)
                    if (event.key === "0" && (event.ctrlKey || event.metaKey)) {event.preventDefault(); fit(true)}
                    if (modified && ["+", "=", "-"].includes(event.key)) {event.preventDefault(); changeZoom(zoom * (event.key === "-" ? 1 / 1.2 : 1.2)); return}
                    if (modified && key === "a") {event.preventDefault(); if (!gesture.current) onSelect(nodes.map(node => node.id)); return}
                    if (!canEdit) return
                    if (modified && (key === "z" || key === "y")) {event.preventDefault(); if (!event.repeat && !gesture.current) {if (key === "y" || event.shiftKey) redo(); else undo()} return}
                    if (modified && key === "d" && onDuplicate) {event.preventDefault(); if (!event.repeat && !gesture.current) onDuplicate(24 / zoom); return}
                    if (gesture.current) return
                    if (event.key === "Delete" || event.key === "Backspace") {event.preventDefault(); onDelete()}
                    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
                        event.preventDefault()
                        const step = event.shiftKey ? 10 : 1
                        onMove(nodes.filter(node => selectedIds.includes(node.id) && !node.locked).map(node => ({...node,
                            x: node.x + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0),
                            y: node.y + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0)})))
                    }
                }} onKeyUp={event => {if (event.code === "Space") setSpace(false)}}>
        <div ref={grid} className="tool-canvas-grid" aria-hidden="true" style={{backgroundSize: `${gridSpacing}px ${gridSpacing}px`,
            backgroundPosition: translateGrid ? `${-gridSpacing / 2}px ${-gridSpacing / 2}px` : undefined,
            right: translateGrid ? -gridSpacing : 0, bottom: translateGrid ? -gridSpacing : 0}}/>
        {!sideToolbar && actions}
        <div ref={world} className="tool-world">
            {renderConnections ? renderConnections(movePreview, viewport) : connections}
            {displayNodes.filter(node => !cullNodes || selectedIds.includes(node.id) || intersectsViewport(node, viewport)).map(node => <div key={node.id} className={`tool-node ${selectedIds.includes(node.id) ? "selected" : ""} ${node.locked ? "locked" : ""} ${connection?.targetId === node.id ? "connection-target" : ""}`}
                style={{left: node.x, top: node.y, width: node.width, height: node.height}} onPointerDown={event => start(event, node)}>
                {renderNode(node, {zoom, panning: panPreviewing, zooming: zoomPreviewing})}
                {onConnect && canEdit && <button type="button" className="tool-connect-handle" aria-label={`Connect ${node.name ?? "table"}`} data-tooltip={connectionHint}
                    onPointerDown={event => startConnection(event, node)} onClick={event => {if (event.detail === 0) onConnect(node.id, "")}}><Link2 aria-hidden="true"/></button>}
                {canEdit && onResize && !node.locked && selectedIds.includes(node.id) && <button type="button" aria-label="Resize selected layer" className="tool-resize-handle" onPointerDown={event => start(event, node, true)}/>}
            </div>)}
            {connection && gesture.current?.moved && <ConnectionPreview connection={connection} zoom={zoom}/>}
            {marquee && <div className="tool-marquee" style={{left: marquee.x, top: marquee.y, width: marquee.width, height: marquee.height}}/>}
        </div>
        {nodes.length === 0 && emptyState}
        {fileDrop && canEdit && fileDragging && <div aria-hidden="true" className="pointer-events-none absolute inset-2 z-20 grid place-items-center rounded-lg border-2 border-dashed border-primary bg-background/90 p-6 text-center text-sm font-semibold text-foreground">{fileDrop.hint}</div>}
        {zoomControls}
    </div>
    return sideToolbar ? <>{actions}{canvas}</> : canvas
}
