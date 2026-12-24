import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {workshopToast} from "@/features/workshop/workshop-toast-store"
import {WorkshopNoProject} from "@/features/workshop/workshop-empty-state"
import {type ShapePreset} from "@/features/workshop/shape-catalog"
import {canvasViewport, intersectsViewport} from "@/features/workshop/canvas-visibility"
import {useUmlCanvasNavigation} from "@/features/workshop/use-uml-canvas-navigation"
import {ArrowLeft, ChevronLeft, ChevronRight, FileText, Keyboard, Layers, Lightbulb, Magnet, Redo2, Save, Undo2} from "lucide-react"
import {
    type CSSProperties,
    type MouseEvent as ReactMouseEvent,
    type PointerEvent as ReactPointerEvent,
    useCallback,
    useEffect,
    useId,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type WheelEvent,
} from "react"
import {Navigate, useOutletContext} from "react-router-dom"

import {Button} from "@/components/ui/button"
import {useResolvedTheme} from "@/components/theme-provider"
import {useCompactWorkshopContent} from "@/hooks/use-compact-workshop"
import type {WorkshopOutletContext} from "@/layouts/workshop-layout"
import {createClientId} from "@/lib/create-client-id"
import type {ResizeDirection} from "@/features/workshop/resize-rectangle"
import {type SnapGuide, snapShape} from "@/features/workshop/snap-shape"
import {axisAlignedBounds, canvasItemTransform, combinedBounds, fitBounds, zoomAt, type Bounds} from "@/features/workshop/canvas-view"
import {resizeSelection} from "@/features/workshop/resize-selection"
import {rotateSelection} from "@/features/workshop/rotate-selection"
import {WorkshopCanvasNotice} from "@/features/workshop/workshop-limit-notices"
import {prioritizedUmlPresets, umlPresets} from "@/features/workshop/uml-catalog"
import type {UmlDiagram} from "@/features/workshop/uml-library"
import {updateUmlShapeStyle, withUmlThemeColors} from "@/features/workshop/uml-colors"
import {upgradeUmlConnections, visibleUmlItems, canConnectUmlShape, canUseUmlPort, isCircularUmlShape, newUmlConnection, syncUmlConnections, umlCircleOutlineRadius, umlCirclePorts, umlEndpointAt, umlEndpointPoint, umlConnectionRoute, umlPointOutsidePort, umlSelectionWithConnections, translateUmlItems} from "@/features/workshop/uml-connections"
import {umlConnectorSymbols, umlSides, umlWaypointLimit, validUmlEndpoint, type UmlConnection, type UmlConnectorSymbol, type UmlPoint, type UmlSide} from "@/features/workshop/uml-connection-types"
import {moveUmlLineSegment} from "@/features/workshop/uml-line-path"
import {UmlConnectionSuggestions} from "@/features/workshop/ideas/uml-connection-suggestions"
import {addUmlSuggestedElement, createUmlPresetItems, umlFacingEndpoint, validUmlConnectionSuggestion, type UmlConnectionSuggestion} from "@/features/workshop/uml-connection-drop"
import {UmlConnectionsLayer} from "@/features/workshop/ideas/uml-connections-layer"
import {UmlConnectionLabelEditor} from "@/features/workshop/ideas/uml-connection-label-editor"
import {UmlConnectorPanel} from "@/features/workshop/ideas/uml-connector-panel"
import {UmlElementFields} from "@/features/workshop/ideas/uml-element-fields"
import {UmlCanvasActions, UmlShapeArrangement} from "@/features/workshop/ideas/uml-canvas-actions"
import {arrangeUmlItems} from "@/features/workshop/uml-layout"
import {UmlLayersPanel} from "@/features/workshop/ideas/uml-layers-panel"
import {umlPanelLayout, umlPanelMinimums, umlToolbarWidth} from "@/features/workshop/uml-panel-layout"
import {WorkshopPanelResizer} from "@/features/workshop/workshop-panel-resizer"
import {ConnectionLightning} from "@/features/workshop/connections/connection-lightning"
import {ResponsiveWorkshopPanel} from "@/features/workshop/responsive-workshop-panel"
import {expandGroupedIds, groupShapes, ungroupShapes} from "@/features/workshop/shape-groups"
import {CanvasCard, type TextSelection, type TextStyleCommand} from "@/features/workshop/ideas/canvas-card"
import {CanvasToolbar, ShapeSelector, ZoomControls} from "@/features/workshop/ideas/canvas-controls"
import {CanvasMinimap} from "@/features/workshop/ideas/canvas-minimap"
import {IdeasShortcutsDialog} from "@/features/workshop/ideas/shortcuts-dialog"
import {type CanvasContextAction, CanvasContextMenu} from "@/features/workshop/ideas/canvas-context-menu"
import {ShapePropertiesPanel, type ShapeStyleChanges} from "@/features/workshop/ideas/shape-properties-panel"
import {useCanvasTouch} from "@/features/workshop/use-canvas-touch"
import {type CharacterStyleChanges, selectedCharacterStyle} from "@/features/workshop/ideas/rich-text"

import {
    type CanvasItem,
    cloneShapes,
    decodeShapes,
    encodeShapes,
} from "@/features/workshop/shape-clipboard"

export function WorkshopIdeationPage() {
    return <Navigate to="../uml" replace/>
}

type UmlHistoryEntry = {items: CanvasItem[]} | {name: string}
type ConnectionDrag = {mode: "new" | "start" | "end"} | {mode: "bend"; index: number; insert?: boolean}
    | {mode: "segment"; index: number; quarter: boolean; points: UmlPoint[]}
type ActiveConnectionDrag = ConnectionDrag & {pointerId: number; original: CanvasItem; draft: CanvasItem; point: UmlPoint;
    clientX: number; clientY: number; moved: boolean; blocked: boolean; hold?: ReturnType<typeof setTimeout>}
const navigationPreviewIdleMs = 250
const occupiedCirclePortMessage = "That side of the circle already has a connection. Choose a free side."
const collapsedPanelWidth = 40

function UmlPanelToggle({label, side, expanded, controls, onToggle}: {
    label: string; side: "left" | "right"; expanded: boolean; controls: string; onToggle: () => void
}) {
    const Chevron = (side === "left") === expanded ? ChevronLeft : ChevronRight
    const action = `${expanded ? "Collapse" : "Expand"} ${label} panel`
    return <Button type="button" size="icon-sm" variant="ghost" className="uml-panel-toggle"
        aria-label={action} aria-expanded={expanded} aria-controls={controls} data-tooltip={action} onClick={onToggle}><Chevron aria-hidden="true"/></Button>
}

export function PlaygroundCanvas({diagram, adapter, onBack, viewStorageKey, initialItemId}: {diagram: UmlDiagram; adapter: {
    canEdit: boolean; status: string; error: string
    setItems: (items: CanvasItem[]) => void; setName: (name: string) => void
    save: () => void; retry: () => void; reload: () => void
}; onBack: () => void; viewStorageKey?: string; initialItemId?: string}) {
    const {project} = useOutletContext<WorkshopOutletContext>()
    const umlTheme = useResolvedTheme()
    const items = useMemo(()=>upgradeUmlConnections(diagram.items),[diagram.items]), setDocumentItems = adapter.setItems, saveStatus = adapter.status, saveError = adapter.error, save = adapter.save, retry = adapter.retry, reload = adapter.reload, hasEditPermission = adapter.canEdit
    const circlePorts = useMemo(() => umlCirclePorts(items), [items])
    const themedItems = useMemo(() => items.map(item => withUmlThemeColors(item, umlTheme)), [items, umlTheme])
    const visibleItems = useMemo(() => visibleUmlItems(themedItems), [themedItems])
    const shapes = useMemo(() => items.filter(item => !item.connection && !item.hidden).map((item, index) => ({
        item, bounds: axisAlignedBounds(item), layer: index + 1,
    })), [items])
    const itemsRef = useRef(items)
    itemsRef.current = items
    const history = useRef<{past: UmlHistoryEntry[]; future: UmlHistoryEntry[]}>({past: [], future: []})
    const [, refreshHistory] = useState(0)
    const historyTransaction = useRef<CanvasItem[] | null>(null)
    const lastLocalItems = useRef(items)
    const lastLocalName = useRef(diagram.name)
    const [nameDraft, setNameDraft] = useState<string>()
    const restoreNameFocus = useRef(false)
    const restoreNameButton = useCallback((button: HTMLButtonElement | null) => {
        if (!button || !restoreNameFocus.current) return
        restoreNameFocus.current = false
        button.focus({preventScroll: true})
    }, [])
    useEffect(() => {
        if (items === lastLocalItems.current && diagram.name === lastLocalName.current) return
        history.current = {past: [], future: []}
        historyTransaction.current = null
        lastLocalItems.current = items
        if (diagram.name !== lastLocalName.current) setNameDraft(undefined)
        lastLocalName.current = diagram.name
        refreshHistory(version => version + 1)
    }, [items, diagram.name])
    const canEditIdeation = hasEditPermission && !["loading", "load-error", "conflict"].includes(saveStatus)
    useEffect(() => {if (!canEditIdeation) setNameDraft(undefined)}, [canEditIdeation])

    function rememberChange(entry: UmlHistoryEntry) {
        history.current.past.push(entry)
        if (history.current.past.length > 100) history.current.past.shift()
    }

    function setItems(action: CanvasItem[] | ((current: CanvasItem[]) => CanvasItem[])) {
        if (!hasEditPermission) return
        const current = itemsRef.current
        const next = syncUmlConnections(typeof action === "function" ? action(current) : action)
        if (next === current || next.length === current.length && next.every((item, index) => item === current[index])) return
        if (!historyTransaction.current) rememberChange({items: current})
        history.current.future = []
        itemsRef.current = next
        lastLocalItems.current = next
        setDocumentItems(next)
    }

    function beginHistoryTransaction() {
        historyTransaction.current ??= itemsRef.current
    }

    function endHistoryTransaction() {
        const start = historyTransaction.current
        historyTransaction.current = null
        const current = itemsRef.current
        if (!start || start === current || start.length === current.length && start.every((item, index) => item === current[index])) return
        rememberChange({items: start})
        refreshHistory(version => version + 1)
    }

    function changeHistory(from: "past" | "future") {
        if (!canEditIdeation || historyTransaction.current) return
        const entry = history.current[from].pop()
        if (!entry) return
        const destination = history.current[from === "past" ? "future" : "past"]
        if ("items" in entry) {
            destination.push({items: itemsRef.current})
            itemsRef.current = entry.items
            lastLocalItems.current = entry.items
            setDocumentItems(entry.items)
        } else {
            destination.push({name: lastLocalName.current})
            lastLocalName.current = entry.name
            adapter.setName(entry.name)
        }
        setSnapGuides([])
    }

    function commitDiagramName() {
        const name = nameDraft?.trim()
        setNameDraft(undefined)
        if (!canEditIdeation || !name || name === lastLocalName.current) return
        rememberChange({name: lastLocalName.current})
        history.current.future = []
        lastLocalName.current = name
        adapter.setName(name)
    }

    function saveDiagram() {
        if (nameDraft !== undefined) restoreNameFocus.current = true
        commitDiagramName()
        save()
    }
    const manualSave = useRef(saveDiagram)
    manualSave.current = saveDiagram
    useEffect(() => {
        function saveShortcut(event: globalThis.KeyboardEvent) {
            if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return
            event.preventDefault()
            if (!event.repeat && canEditIdeation) manualSave.current()
        }

        window.addEventListener("keydown", saveShortcut, true)
        return () => window.removeEventListener("keydown", saveShortcut, true)
    }, [canEditIdeation])
    const [tool, setTool] = useState<"select" | "hand">("select")
    const [connecting, setConnecting] = useState(false)
    const [connectionSymbol, setConnectionSymbol] = useState<UmlConnectorSymbol>(diagram.type === "sequence" ? "sync" : diagram.type === "class" || diagram.type === "use-case" ? "association" : "directed")
    const defaultConnectionRouting = diagram.type === "sequence" || diagram.type === "communication" ? "straight" : "orthogonal"
    const [connectionDraft, setConnectionDraft] = useState<CanvasItem>()
    const [pendingConnection, setPendingConnection] = useState<UmlConnectionSuggestion & {beforeDrop:CanvasItem[];afterDrop:CanvasItem[]}>()
    const navigation = useUmlCanvasNavigation(viewStorageKey, Boolean(pendingConnection))
    const {setView, finishPan, finishWheel, displayed, observeView} = navigation
    const getZoom = useCallback(() => displayed.current.zoom, [displayed])
    const {zoom, pan} = navigation.view
    const [editingLabelId, setEditingLabelId] = useState<string>()
    const compact = useCompactWorkshopContent(820 + umlToolbarWidth)
    const [layersOpen, setLayersOpen] = useState(false)
    const [shapesCollapsed, setShapesCollapsed] = useState(false)
    const [inspectorCollapsed, setInspectorCollapsed] = useState(false)
    const [compactLayersOpen, setCompactLayersOpen] = useState(false)
    const shapesPanelId = useId(), inspectorPanelId = useId()
    const railCollapsed = canEditIdeation && shapesCollapsed
    const showLayers = compact ? compactLayersOpen : layersOpen && !railCollapsed
    const showRail = canEditIdeation || (!compact && showLayers)
    const editorBody = useRef<HTMLDivElement>(null)
    const [editorWidth, setEditorWidth] = useState(0)
    const [panelWidths, setPanelWidths] = useState(umlPanelMinimums)
    useLayoutEffect(() => {
        const body = editorBody.current
        if (!body) return
        const measure = () => setEditorWidth(body.clientWidth)
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(body)
        return () => observer.disconnect()
    }, [])
    useEffect(() => {if (!compact) setCompactLayersOpen(false)}, [compact])
    const connectionGesture = useRef<ActiveConnectionDrag | null>(null)
    const [spacePanning, setSpacePanning] = useState(false)
    const [isPanning, setIsPanning] = useState(false)
    const [panPreviewing, setPanPreviewing] = useState(false)
    const [navigationPreviewing, setNavigationPreviewing] = useState(false)
    const navigationPreviewTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const simplifyText = panPreviewing || navigationPreviewing
    useEffect(() => () => clearTimeout(navigationPreviewTimer.current), [])
    const [isHotkeysOpen, setIsHotkeysOpen] = useState(false)
    const [contextMenu, setContextMenu] = useState<{
        x: number;
        y: number;
        worldX: number;
        worldY: number;
        target: "canvas" | "selection"
        line?: {id: string; joint?: number; hasJoints: boolean}
    }>()
    const [selectedIds, setSelectedIds] = useState<string[]>(() => initialItemId ? [initialItemId] : [])
    const [activeTextSelection, setActiveTextSelection] = useState<TextSelection>()
    const [textStyleCommand, setTextStyleCommand] = useState<TextStyleCommand>()
    const textStyleCommandId = useRef(0)
    const selectorsByShape = new Map<string, string[]>()
    const [snapping, setSnapping] = useState(true)
    const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([])
    const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds])
    useEffect(() => {
        const available = new Set(items.map(item => item.id))
        setSelectedIds(current => {
            const next = current.filter(id => available.has(id))
            return next.length === current.length ? current : next
        })
    }, [items])
    const selectedItems = useMemo(() => items.filter((item) => selectedIdSet.has(item.id)), [items, selectedIdSet])
    const arrangeableShapeCount = selectedItems.filter(item => !item.connection && !item.locked && !item.hidden).length
    const selectedGroupId = useMemo(() => selectedItems.length > 1 && selectedItems[0].groupId && selectedItems.every((item) => item.groupId === selectedItems[0].groupId)
        ? selectedItems[0].groupId
        : undefined, [selectedItems])
    const [propertyItemId, setPropertyItemId] = useState(initialItemId)
    useEffect(() => {
        if (!selectedItems.some((item) => item.id === propertyItemId)) setPropertyItemId(selectedItems[0]?.id)
    }, [propertyItemId, selectedItems])
    const selectedItem = selectedItems.find((item) => item.id === propertyItemId) ?? selectedItems[0]
    const collapsedPanelsWidth = (railCollapsed ? collapsedPanelWidth : 0)
        + (!compact && selectedItem && inspectorCollapsed ? collapsedPanelWidth : 0)
    const panels = umlPanelLayout(panelWidths, editorWidth - collapsedPanelsWidth - umlToolbarWidth, {
        library: !compact && showRail && !railCollapsed,
        inspector: !compact && !!selectedItem && !inspectorCollapsed,
    })
    function resizePanel(panel: keyof typeof panelWidths, width: number) {
        setPanelWidths({library: panels.library || panelWidths.library, inspector: panels.inspector || panelWidths.inspector, [panel]: width})
    }
    const selectedTextStyle = useMemo(() => selectedItem && activeTextSelection?.itemId === selectedItem.id
        ? selectedCharacterStyle(selectedItem, activeTextSelection.part, activeTextSelection.start, activeTextSelection.end)
        : undefined, [activeTextSelection, selectedItem])
    const propertyItems = useMemo(() => selectedGroupId && selectedItem ? [selectedItem] : selectedItems, [selectedGroupId, selectedItem, selectedItems])
    const propertyTargetIds = useMemo(() => new Set(propertyItems.map((item) => item.id)), [propertyItems])
    const canvasRef = useRef<HTMLDivElement>(null)
    const lastPaste = useRef({text: "", count: 0})
    const contextClipboard = useRef<CanvasItem[]>([])
    const [viewportSize, setViewportSize] = useState({width: 1, height: 1})
    const viewport = useMemo(() => canvasViewport(navigation.view, viewportSize), [navigation.view, viewportSize])
    const visibleShapes = useMemo(() => shapes.filter(({item, bounds}) => selectedIdSet.has(item.id) || intersectsViewport(bounds, viewport)), [shapes, selectedIdSet, viewport])
    const [hoveredShapeId, setHoveredShapeId] = useState<string>()
    const observeMinimapViewport = useCallback((onViewport: (viewport: Bounds) => void) => observeView(view => {
        const next = canvasViewport(view, viewportSize, 0)
        if (next) onViewport(next)
    }), [observeView, viewportSize])
    const revealedInitialItem = useRef(false)
    useLayoutEffect(() => {
        if (revealedInitialItem.current || !initialItemId || viewportSize.width < 2 || viewportSize.height < 2) return
        const item = diagram.items.find(candidate => candidate.id === initialItemId)
        if (!item) return
        const view = fitBounds(combinedBounds([item]), viewportSize)
        setView(view)
        revealedInitialItem.current = true
    }, [diagram.items, initialItemId, viewportSize, setView])
    useLayoutEffect(() => {
        const canvas = canvasRef.current
        if (!canvas) return
        const observer = new ResizeObserver(() => setViewportSize({
            width: canvas.clientWidth,
            height: canvas.clientHeight
        }))
        observer.observe(canvas)
        return () => observer.disconnect()
    }, [project?.id])
    const selectionStart = useRef<{ pointerId: number; x: number; y: number; base: string[] } | null>(null)
    const groupStart = useRef<CanvasItem[]>([])
    const [marquee, setMarquee] = useState<{ x: number; y: number; width: number; height: number }>()
    const panStart = useRef<{ pointerId: number; pointerX: number; pointerY: number; panX: number; panY: number; clearSelectionOnTap: boolean } | null>(null)
    const endPan = useCallback((released = false) => {
        selectionStart.current = null
        setMarquee(undefined)
        panStart.current = null
        setIsPanning(false)
        finishPan(released, () => setPanPreviewing(false))
    }, [finishPan])
    const touch = useCanvasTouch(canvasRef, () => navigation.displayed.current, view => {
        clearTimeout(navigationPreviewTimer.current)
        setNavigationPreviewing(true)
        navigation.previewView(view)
    }, () => {
        cancelConnection(); endPan(); groupStart.current = []; setSnapGuides([]); endHistoryTransaction()
    }, () => {
        navigation.commitPreview()
        scheduleNavigationPreviewEnd()
    })
    const panningMode = tool === "hand" || spacePanning
    const editingLabel = canEditIdeation && !panningMode && editingLabelId
        ? visibleItems.find(item => item.id === editingLabelId && item.connection && !item.locked)
        : undefined

    function toggleLayers() {
        if (compact) setCompactLayersOpen(current => !current)
        else {
            setLayersOpen(!showLayers)
            setShapesCollapsed(false)
        }
    }

    function closeLayers() {
        if (compact) setCompactLayersOpen(false)
        else setLayersOpen(false)
    }

    function editConnectionLabel(id:string) {
        const item=itemsRef.current.find(candidate=>candidate.id===id)
        if(!canEditIdeation || panningMode || !item?.connection || item.locked || item.hidden) return
        cancelConnection()
        setSelectedIds([id])
        setPropertyItemId(id)
        setEditingLabelId(id)
    }
    function commitConnectionLabel(text:string) {
        const id=editingLabelId
        if(canEditIdeation) setItems(current=>current.map(item=>item.id===id && item.connection && !item.locked && item.text!==text ? {...item,text,textRuns:undefined} : item))
        setEditingLabelId(undefined)
    }
    useEffect(()=>{if(editingLabelId && !editingLabel) setEditingLabelId(undefined)},[editingLabelId,editingLabel])

    function offerConnectionSuggestions(item:CanvasItem,end:"start"|"end",beforeDrop:CanvasItem[]) {
        const endpoint=item.connection![end]
        if("shapeId" in endpoint) {setPendingConnection(undefined);return}
        setPendingConnection({connectionId:item.id,end,point:endpoint,beforeDrop,afterDrop:itemsRef.current})
    }
    function chooseSuggestedElement(presetId:string) {
        if(!canEditIdeation || !pendingConnection) return "This canvas is not editable right now."
        const current=itemsRef.current,result=addUmlSuggestedElement(current,pendingConnection,presetId,createClientId)
        if(!result) return "This connection changed. Drag its end again to add an element."
        const lastChange = history.current.past.at(-1)
        const combineUndo = current === pendingConnection.afterDrop && lastChange && "items" in lastChange
            && lastChange.items === pendingConnection.beforeDrop && !historyTransaction.current
        setItems(result.items)
        if(combineUndo) history.current.past.pop()
        setSelectedIds([result.id]);setPropertyItemId(result.id)
        setPendingConnection(undefined)
        return ""
    }
    useEffect(()=>{
        if(pendingConnection && (!canEditIdeation || !validUmlConnectionSuggestion(items,pendingConnection))) setPendingConnection(undefined)
    },[canEditIdeation,items,pendingConnection])

    function worldPoint(event: {clientX:number;clientY:number}) {
        const rect = canvasRef.current!.getBoundingClientRect()
        const {pan, zoom} = navigation.displayed.current
        return {x:(event.clientX-rect.left-pan.x)/zoom,y:(event.clientY-rect.top-pan.y)/zoom}
    }
    function changeLineJoints(id: string, remove?: number) {
        if (!canEditIdeation) return
        setItems(current => current.map(item => {
            const connection = item.connection
            if (item.id !== id || item.locked || !connection?.bends.length) return item
            if (remove !== undefined && !connection.bends[remove]) return item
            const bends = remove === undefined ? [] : connection.bends.filter((_, index) => index !== remove)
            return {...item, connection: {...connection, bends, orthogonalBends: bends.length ? connection.orthogonalBends : undefined}}
        }))
    }

    function cancelConnection() {
        clearTimeout(connectionGesture.current?.hold)
        connectionGesture.current = null
        setConnectionDraft(undefined)
    }

    function startConnection(event: ReactPointerEvent, item: CanvasItem, drag: ConnectionDrag) {
        if (!canEditIdeation || event.button!==0 || !event.isPrimary || item.locked || panningMode || connectionGesture.current) return
        const connection = item.connection!
        if (drag.mode === "bend" && drag.insert && connection.bends.length >= umlWaypointLimit) return
        event.preventDefault();event.stopPropagation()
        canvasRef.current?.focus({preventScroll:true})
        canvasRef.current?.setPointerCapture(event.pointerId)
        const gesture: ActiveConnectionDrag = {...drag, pointerId: event.pointerId, original: item, draft: item,
            point: worldPoint(event), clientX: event.clientX, clientY: event.clientY, moved: false, blocked: false}
        if (drag.mode === "segment" && connection.bends.length) gesture.hold = setTimeout(() => {
            if (connectionGesture.current !== gesture || gesture.moved) return
            changeLineJoints(item.id)
            cancelConnection()
            if (canvasRef.current?.hasPointerCapture(event.pointerId)) canvasRef.current.releasePointerCapture(event.pointerId)
        }, 650)
        connectionGesture.current = gesture
        setConnectionDraft(item);setEditingLabelId(undefined)
    }
    function beginEdge(event: ReactPointerEvent, item:CanvasItem, side:UmlSide, offset=.5) {
        const start={shapeId:item.id,side,offset}
        if (!canUseUmlPort(circlePorts, start)) {
            event.preventDefault()
            event.stopPropagation()
            if (event.button === 0 && event.isPrimary) workshopToast.info(occupiedCirclePortMessage)
            return
        }
        const added=newUmlConnection(itemsRef.current,start,umlEndpointPoint(itemsRef.current,start),connectionSymbol,defaultConnectionRouting)
        if (diagram.type==="sequence"||diagram.type==="communication") added.connection!.number=Math.min(10000,1+Math.max(0,...itemsRef.current.map(n=>n.connection?.number??0)))
        startConnection(event, added, {mode: "new"})
    }

    function connectWithKeyboard(item: CanvasItem, side: UmlSide) {
        const start = {shapeId: item.id, side, offset: .5}
        if (!canUseUmlPort(circlePorts, start)) return
        const point = umlEndpointPoint(itemsRef.current, start)
        const end = isCircularUmlShape(item) ? umlPointOutsidePort(item, side, 100) : {x: point.x + 100, y: point.y + 60}
        const link = newUmlConnection(itemsRef.current, start, end, connectionSymbol, defaultConnectionRouting)
        setItems(current => [...current, link])
        setSelectedIds([link.id])
        setPropertyItemId(link.id)
    }

    function moveConnection(event: ReactPointerEvent) {
        const gesture=connectionGesture.current
        if (!gesture || gesture.pointerId!==event.pointerId) return false
        event.preventDefault();event.stopPropagation()
        gesture.moved ||= Math.hypot(event.clientX-gesture.clientX,event.clientY-gesture.clientY)>4
        if (!gesture.moved) return true
        clearTimeout(gesture.hold)
        const point=worldPoint(event), c=gesture.original.connection!
        let connection:UmlConnection
        if (gesture.mode === "segment") {
            const bends = moveUmlLineSegment(gesture.points, gesture.index, {x: point.x - gesture.point.x, y: point.y - gesture.point.y}, gesture.quarter)
            gesture.draft = bends ? {...gesture.original, connection: {...c, bends, orthogonalBends: true}} : gesture.original
            setConnectionDraft(gesture.draft)
            return true
        }
        if (gesture.mode==="bend") {
            if (!validUmlEndpoint(point)) return true
            const bends = [...c.bends]
            bends.splice(gesture.index, gesture.insert ? 0 : 1, point)
            connection = {...c, bends}
        }
        else {
            const end = gesture.mode === "start" ? "start" : "end"
            const endpoint = event.ctrlKey || event.metaKey ? point : umlEndpointAt(itemsRef.current, point, 14 / getZoom()) ?? point
            const other = c[end === "start" ? "end" : "start"]
            gesture.blocked = !canUseUmlPort(circlePorts, endpoint, other, gesture.mode === "new" ? undefined : c[end])
            if (gesture.blocked) {
                setConnectionDraft(undefined)
                return true
            }
            connection = {...c, [end]: endpoint}
        }
        gesture.draft={...gesture.original,connection};setConnectionDraft(gesture.draft)
        return true
    }
    function finishConnection(event: ReactPointerEvent) {
        if (!connectionGesture.current || connectionGesture.current.pointerId!==event.pointerId) return
        moveConnection(event)
        const gesture=connectionGesture.current
        if (gesture.moved && gesture.blocked) {
            workshopToast.info(occupiedCirclePortMessage)
        } else if (gesture.moved && gesture.draft !== gesture.original && canEditIdeation && !itemsRef.current.find(n=>n.id===gesture.original.id)?.locked) {
            const beforeDrop=itemsRef.current
            setItems(current=>gesture.mode==="new" ? [...current,gesture.draft] : current.map(item=>item.id===gesture.original.id ? gesture.draft : item))
            setSelectedIds([gesture.original.id]);setPropertyItemId(gesture.original.id)
            if(gesture.mode!=="bend" && gesture.mode!=="segment" && !event.ctrlKey && !event.metaKey) offerConnectionSuggestions(gesture.draft,gesture.mode==="start" ? "start" : "end",beforeDrop)
        }
        cancelConnection()
        if(canvasRef.current?.hasPointerCapture(event.pointerId))canvasRef.current.releasePointerCapture(event.pointerId)
    }
    useEffect(()=>{const cancel=()=>cancelConnection();window.addEventListener("blur",cancel);return()=>{window.removeEventListener("blur",cancel);clearTimeout(connectionGesture.current?.hold)}},[])
    useEffect(()=>{if(!canEditIdeation)cancelConnection()},[canEditIdeation])

    useEffect(() => {
        function keyDown(event: globalThis.KeyboardEvent) {
            if (event.code !== "Space" || event.repeat || isHotkeysOpen || isEditingText(event.target) || event.target instanceof Element && event.target.closest("button, [role=dialog], [role=combobox], [role=listbox], [data-uml-connection-suggestions]")) return
            event.preventDefault()
            setSpacePanning(true)
        }

        function releaseSpace(event: globalThis.KeyboardEvent) {
            if (event.code === "Space") setSpacePanning(false)
        }

        function releaseOnBlur() {
            setSpacePanning(false)
            endPan()
            finishWheel()
            clearTimeout(navigationPreviewTimer.current)
            setNavigationPreviewing(false)
        }

        window.addEventListener("keydown", keyDown, true)
        window.addEventListener("keyup", releaseSpace, true)
        window.addEventListener("blur", releaseOnBlur)
        return () => {
            window.removeEventListener("keydown", keyDown, true)
            window.removeEventListener("keyup", releaseSpace, true)
            window.removeEventListener("blur", releaseOnBlur)
        }
    }, [isHotkeysOpen, endPan, finishWheel])

    useEffect(() => {
        if (!contextMenu) return

        function close(event: globalThis.PointerEvent) {
            if (event.target instanceof Element && event.target.closest(".workshop-canvas-context-menu")) return
            setContextMenu(undefined)
        }

        function closeOnEscape(event: globalThis.KeyboardEvent) {
            if (event.key !== "Escape") return
            event.preventDefault()
            event.stopPropagation()
            setContextMenu(undefined)
        }

        function closeOnBlur() {
            setContextMenu(undefined)
        }

        window.addEventListener("pointerdown", close, true)
        window.addEventListener("keydown", closeOnEscape, true)
        window.addEventListener("blur", closeOnBlur)
        return () => {
            window.removeEventListener("pointerdown", close, true)
            window.removeEventListener("keydown", closeOnEscape, true)
            window.removeEventListener("blur", closeOnBlur)
        }
    }, [contextMenu])

    function scheduleNavigationPreviewEnd() {
        clearTimeout(navigationPreviewTimer.current)
        navigationPreviewTimer.current = setTimeout(() => setNavigationPreviewing(false), navigationPreviewIdleMs)
    }

    function previewNavigation() {
        setNavigationPreviewing(true)
        scheduleNavigationPreviewEnd()
    }

    function setViewZoom(value: number, anchor = {x: viewportSize.width / 2, y: viewportSize.height / 2}) {
        // Guard numerical overflow only; there are no product-level zoom limits.
        const {zoom, pan} = navigation.displayed.current
        if (!Number.isFinite(value) || value <= 0 || value === zoom) return
        const nextPan = zoomAt(zoom, pan, value, anchor)
        if (!Number.isFinite(nextPan.x) || !Number.isFinite(nextPan.y) || !Number.isFinite(viewportSize.width / value)) return
        previewNavigation()
        navigation.setView({zoom: value, pan: nextPan})
    }

    function beginPan(event: ReactPointerEvent<HTMLDivElement>) {
        if (!event.isPrimary || connectionGesture.current) return
        event.currentTarget.focus({preventScroll: true})
        if (event.button === 0 && !panningMode && event.pointerType !== "touch") {
            event.preventDefault()
            const base = event.shiftKey || event.ctrlKey || event.metaKey ? selectedIds : []
            selectionStart.current = {
                pointerId: event.pointerId,
                ...worldPoint(event),
                base
            }
            setSelectedIds(base)
            event.currentTarget.setPointerCapture(event.pointerId)
            return
        }
        const isMiddleMouse = event.button === 1
        const isPrimaryPan = event.button === 0 && (panningMode || event.pointerType === "touch")
        if (!isMiddleMouse && !isPrimaryPan) return

        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        const {pan} = navigation.displayed.current
        panStart.current = {
            pointerId: event.pointerId, pointerX: event.clientX, pointerY: event.clientY, panX: pan.x, panY: pan.y,
            clearSelectionOnTap: event.pointerType === "touch" && event.button === 0 && !panningMode,
        }
        setIsPanning(true)
    }

    function movePan(event: ReactPointerEvent<HTMLDivElement>) {
        if (moveConnection(event)) return
        const start = selectionStart.current
        if (start && start.pointerId === event.pointerId) {
            const {x, y} = worldPoint(event)
            const box = {
                x: Math.min(x, start.x),
                y: Math.min(y, start.y),
                width: Math.abs(x - start.x),
                height: Math.abs(y - start.y)
            }
            setMarquee(box)
            const hits = items.filter((item) => {
                if (item.hidden) return false
                const bounds = axisAlignedBounds(item)
                return bounds.x <= box.x + box.width && bounds.x + bounds.width >= box.x
                    && bounds.y <= box.y + box.height && bounds.y + bounds.height >= box.y
            }).map((item) => item.id)
            setSelectedIds(expandGroupedIds(items, [...new Set([...start.base, ...hits])]))
            return
        }
        const panGesture = panStart.current
        if (panGesture?.pointerId !== event.pointerId) return
        const dx = event.clientX - panGesture.pointerX
        const dy = event.clientY - panGesture.pointerY
        if (panGesture.clearSelectionOnTap) {
            if (Math.hypot(dx, dy) < 6) return
            panGesture.clearSelectionOnTap = false
        }
        const nextPan = {
            x: panGesture.panX + dx,
            y: panGesture.panY + dy,
        }
        if (navigation.panTo(nextPan) && !panPreviewing) setPanPreviewing(true)
    }

    function handleWheel(event: WheelEvent<HTMLDivElement>) {
        event.preventDefault()
        if (connectionGesture.current || selectionStart.current || panStart.current || groupStart.current.length) return
        finishPan()
        const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewportSize.height : 1)
        const bounds = event.currentTarget.getBoundingClientRect()
        const anchor = {x: event.clientX - bounds.left, y: event.clientY - bounds.top}
        if (navigation.wheelZoom(delta, anchor, viewportSize, scheduleNavigationPreviewEnd)) {
            clearTimeout(navigationPreviewTimer.current)
            setNavigationPreviewing(true)
        }
    }

    function addRectangle(at?: { x: number; y: number }) {
        addPreset(prioritizedUmlPresets(diagram.type)[0], at)
    }

    function addPreset(preset: ShapePreset, at?: { x: number; y: number }) {
        if (!canEditIdeation) return
        const symbol=preset.changes?.umlSymbol
        if (symbol && umlConnectorSymbols.includes(symbol as UmlConnectorSymbol)) {
            setConnectionSymbol(symbol as UmlConnectorSymbol);setConnecting(true);setTool("select")
            if(at){
                const source=selectedItem && canConnectUmlShape(selectedItem) ? selectedItem : undefined
                const start = source ? umlFacingEndpoint(source, at) : {x: at.x - 200, y: at.y}
                const end = umlEndpointAt(itemsRef.current, at, 14 / getZoom()) ?? at
                if (!canUseUmlPort(circlePorts, start, end) || !canUseUmlPort(circlePorts, end, start)) {
                    workshopToast.info(occupiedCirclePortMessage)
                    return
                }
                const added = newUmlConnection(itemsRef.current, start, end, symbol as UmlConnectorSymbol, defaultConnectionRouting)
                if(diagram.type==="sequence"||diagram.type==="communication") added.connection!.number=Math.min(10000,1+Math.max(0,...itemsRef.current.map(n=>n.connection?.number??0)))
                setEditingLabelId(undefined)
                const beforeDrop=itemsRef.current
                setItems(current=>[...current,added])
                setSelectedIds([added.id]);setPropertyItemId(added.id)
                offerConnectionSuggestions(added,"end",beforeDrop)
            }
            return
        }
        const shapes=createUmlPresetItems(preset,{x:0,y:0},createClientId),bounds=combinedBounds(shapes)
        const origin=at??{x:(viewportSize.width/2-pan.x)/zoom-bounds.width/2,y:(viewportSize.height/2-pan.y)/zoom-bounds.height/2}
        const added=translateUmlItems(shapes,origin)
        setItems(current => [...current, ...added])
        setTool("select");setConnecting(false)
        setSelectedIds(added.map(item => item.id))
    }

    function resetView() {
        if (!items.some(n=>!n.hidden)) {
            navigation.setView({zoom: 1, pan: {x: viewportSize.width / 2, y: viewportSize.height / 2}})
            return
        }
        const view = fitBounds(combinedBounds(visibleUmlItems(items)), viewportSize)
        if (view.zoom === zoom && view.pan.x === pan.x && view.pan.y === pan.y) return
        previewNavigation()
        navigation.setView(view)
    }

    function viewCenteredOn(x: number, y: number) {
        const {zoom} = navigation.displayed.current
        return {zoom, pan: {x: viewportSize.width / 2 - x * zoom, y: viewportSize.height / 2 - y * zoom}}
    }

    function updateShapeStyle(changes: ShapeStyleChanges) {
        setItems((current) => current.map((item) => propertyTargetIds.has(item.id) && !item.locked ? updateUmlShapeStyle(item, umlTheme, changes) : item))
    }

    function updateSelectedTextStyle(changes: CharacterStyleChanges) {
        if (!activeTextSelection) return
        setTextStyleCommand({...activeTextSelection, changes, id: ++textStyleCommandId.current})
    }

    function changeShapeOrder(position: "front" | "back") {
        setItems((current) => {
            const selected = current.filter((item) => selectedIds.includes(item.id))
            if (!selected) return current
            const others = current.filter((item) => !selectedIds.includes(item.id) || item.locked)
            return position === "front" ? [...others, ...selected] : [...selected, ...others]
        })
    }

    function groupSelection() {
        if (selectedItems.length < 2) return
        const groupId = createClientId()
        setItems((current) => groupShapes(current, selectedIds, groupId))
        setSelectedIds(expandGroupedIds(items.map((item) => selectedIds.includes(item.id) ? {
            ...item,
            groupId
        } : item), selectedIds))
    }

    function ungroupSelection() {
        if (!selectedItems.some((item) => item.groupId)) return
        setItems((current) => ungroupShapes(current, selectedIds))
    }

    function insertCopies(source: CanvasItem[], offset: number) {
        if(source.every(n=>itemsRef.current.includes(n))) source = umlSelectionWithConnections(itemsRef.current,source.map(n=>n.id))
        if (!source.length) return
        const copies = cloneShapes(source, offset, createClientId)
        setItems((current) => [...current, ...copies])
        setSelectedIds(copies.map((item) => item.id))
        setSnapGuides([])
    }

    async function copySelection(source = umlSelectionWithConnections(itemsRef.current,selectedIds)) {
        if (!source.length) return
        const text = encodeShapes(source)
        contextClipboard.current = source.map((item) => ({...item}))
        lastPaste.current = {text, count: 0}
        try {
            await navigator.clipboard.writeText(text)
        } catch { /* The internal canvas clipboard remains available. */
        }
    }

    async function pasteFromClipboard(at?: { x: number; y: number }) {
        let text = ""
        try {
            text = await navigator.clipboard.readText()
        } catch { /* Fall back to the internal canvas clipboard. */
        }
        const decoded = decodeShapes(text)
        const source = decoded.length ? decoded : contextClipboard.current
        if (!source.length) return
        if (at) {
            const copies = cloneShapes(source, 0, createClientId)
            const bounds = combinedBounds(copies)
            const positioned = translateUmlItems(copies,{x:at.x-bounds.x,y:at.y-bounds.y})
            setItems((current) => [...current, ...positioned])
            setSelectedIds(positioned.map((item) => item.id))
            return
        }
        const encoded = text || encodeShapes(source)
        const count = lastPaste.current.text === encoded ? lastPaste.current.count + 1 : 1
        lastPaste.current = {text: encoded, count}
        insertCopies(source, 24 * count / zoom)
    }

    function deleteSelection() {
        setItems((current) => current.filter((item) => !selectedIds.includes(item.id) || item.locked))
        setSelectedIds([])
    }

    function openContextMenu(event: ReactMouseEvent<HTMLDivElement>) {
        if (isEditingText(event.target) || event.target instanceof Element && event.target.closest(".uml-canvas-navigation, [role=dialog]")) return
        event.preventDefault()
        if (connectionGesture.current?.mode === "segment") return
        const canvas = event.currentTarget
        const bounds = canvas.getBoundingClientRect()
        const shapeElement = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-canvas-item-id]") : null
        const selectionBounds = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-canvas-selection]") : null
        const shapeId = shapeElement?.dataset.canvasItemId
        const shape = items.find(item => item.id === shapeId)
        if (shapeId) {
            if (shape && !selectedIdSet.has(shapeId)) {
                const ids = shape.groupId ? items.filter((item) => item.groupId === shape.groupId).map((item) => item.id) : [shapeId]
                setSelectedIds(ids)
                setPropertyItemId(shapeId)
            }
        }
        const x = Math.max(8, Math.min(event.clientX - bounds.left, canvas.clientWidth - 228))
        const selectionTarget = !!shapeId || !!selectionBounds
        const y = Math.max(8, Math.min(event.clientY - bounds.top, canvas.clientHeight - (selectionTarget ? 460 : 220)))
        const point = worldPoint(event)
        const joint = event.target instanceof Element ? event.target.closest("[data-uml-joint]")?.getAttribute("data-uml-joint") : undefined
        setContextMenu({
            x,
            y,
            worldX: point.x,
            worldY: point.y,
            target: selectionTarget ? "selection" : "canvas",
            line: shape?.connection && !shape.locked ? {id: shape.id, joint: joint ? Number(joint) : undefined, hasJoints: !!shape.connection.bends.length} : undefined,
        })
    }

    async function runContextAction(action: CanvasContextAction) {
        const menu = contextMenu
        setContextMenu(undefined)
        if (!menu) return
        if (action === "reset-line" && menu.line) changeLineJoints(menu.line.id)
        else if (action === "remove-joint" && menu.line?.joint !== undefined) changeLineJoints(menu.line.id, menu.line.joint)
        else if (action === "copy") await copySelection()
        else if (action === "cut") {
            await copySelection();
            deleteSelection()
        } else if (action === "paste") await pasteFromClipboard({x: menu.worldX, y: menu.worldY})
        else if (action === "duplicate") insertCopies(selectedItems, 24 / zoom)
        else if (action === "flip-horizontal") flipSelection("horizontal")
        else if (action === "flip-vertical") flipSelection("vertical")
        else if (action === "delete") deleteSelection()
        else if (action === "group") groupSelection()
        else if (action === "ungroup") ungroupSelection()
        else if (action === "front") changeShapeOrder("front")
        else if (action === "back") changeShapeOrder("back")
        else if (action === "select-all") setSelectedIds(visibleUmlItems(items).map((item) => item.id))
        else if (action === "fit") resetView()
        else if (action === "add-rectangle") addRectangle({x: menu.worldX, y: menu.worldY})
    }

    function flipSelection(axis: "horizontal" | "vertical") {
        setItems((current) => current.map((item) => !selectedIds.includes(item.id) || item.locked || item.connection ? item : axis === "horizontal"
            ? {...item, flipHorizontal: !item.flipHorizontal}
            : {...item, flipVertical: !item.flipVertical}))
    }

    function isEditingText(target: EventTarget | null) {
        return target instanceof HTMLElement && !!target.closest("input, select, textarea, [contenteditable]:not([contenteditable=false])")
    }

    function changeSelectionSize(next: CanvasItem, direction?: ResizeDirection, bypass = true, keyboard = false) {
        const source = (keyboard ? selectedItems : groupStart.current).filter(n=>!n.connection&&!n.locked)
        if (source.length < 2) return
        const original = combinedBounds(source)
        const constrained = resizeSelection(source, original, next)
        const targets = items.filter((item) => !source.some((member) => member.id === item.id))
        const snapped = snapping && !bypass ? snapShape({...next, ...constrained.bounds}, targets, zoom, direction) : {
            shape: {...next, ...constrained.bounds},
            guides: []
        }
        const resized = resizeSelection(source, original, snapped.shape)
        setSnapGuides(snapped.guides.filter((guide) => guide.axis === "x"
            ? resized.bounds.x === snapped.shape.x && resized.bounds.width === snapped.shape.width
            : resized.bounds.y === snapped.shape.y && resized.bounds.height === snapped.shape.height))
        setItems((current) => current.map((item) => resized.items.find((member) => member.id === item.id) ?? item))
    }

    function changeSelectionRotation(degrees: number) {
        const source = (groupStart.current.length ? groupStart.current : selectedItems).filter(n=>!n.connection&&!n.locked)
        if (source.length < 2) return
        const rotated = rotateSelection(source, degrees)
        setItems((current) => current.map((item) => rotated.find((member) => member.id === item.id) ?? item))
    }

    if (!project) {
        return <WorkshopNoProject icon={Lightbulb}/>
    }

    const canvas = (
        <div
            ref={canvasRef}
            tabIndex={0}
            aria-label={`${diagram.name} UML canvas`}
            onDragOver={event => {if (canEditIdeation && event.dataTransfer.types.includes("application/x-zevont-uml-preset")) {event.preventDefault(); event.dataTransfer.dropEffect = "copy"}}}
            onDrop={event => {if (!canEditIdeation) return; const preset = umlPresets.find(p => p.id === event.dataTransfer.getData("application/x-zevont-uml-preset")); if (!preset || !canvasRef.current) return; event.preventDefault(); addPreset(preset, worldPoint(event))}}
            onCopy={(event) => {
                if (isEditingText(event.target) || tool !== "select" || !canEditIdeation || !selectedItems.length || groupStart.current.length) return
                event.preventDefault()
                const copied = umlSelectionWithConnections(itemsRef.current,selectedIds)
                const text = encodeShapes(copied)
                event.clipboardData.setData("text/plain", text)
                lastPaste.current = {text, count: 0}
                contextClipboard.current = copied
            }}
            onCut={(event) => {
                if (isEditingText(event.target) || tool !== "select" || !canEditIdeation || !selectedItems.length || groupStart.current.length) return
                event.preventDefault()
                const copied = umlSelectionWithConnections(itemsRef.current,selectedIds)
                const text = encodeShapes(copied)
                event.clipboardData.setData("text/plain", text)
                lastPaste.current = {text, count: 0}
                contextClipboard.current = copied
                deleteSelection()
            }}
            onPaste={(event) => {
                if (isEditingText(event.target) || tool !== "select" || !canEditIdeation || groupStart.current.length || selectionStart.current) return
                const text = event.clipboardData.getData("text/plain")
                const source = decodeShapes(text)
                if (!source.length) return
                event.preventDefault()
                const count = lastPaste.current.text === text ? lastPaste.current.count + 1 : 1
                lastPaste.current = {text, count}
                insertCopies(source, 24 * count / zoom)
                canvasRef.current?.focus({preventScroll: true})
            }}
            onKeyDown={(event) => {
                if(event.key==="Escape" && connectionGesture.current){event.preventDefault();cancelConnection();return}
                if (!isEditingText(event.target) && canEditIdeation && (event.ctrlKey || event.metaKey)) {
                    const key = event.key.toLowerCase()
                    const isUndo = key === "z" && !event.shiftKey
                    const isRedo = key === "y" || key === "z" && event.shiftKey
                    if (isUndo || isRedo) {
                        event.preventDefault()
                        if (!event.repeat && !groupStart.current.length && !selectionStart.current) {
                            changeHistory(isUndo ? "past" : "future")
                        }
                        return
                    }
                }
                if (!isEditingText(event.target) && tool === "select" && canEditIdeation && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "d") {
                    event.preventDefault()
                    if (!event.repeat && !groupStart.current.length && !selectionStart.current) insertCopies(selectedItems, 24 / zoom)
                    return
                }
                if (!isEditingText(event.target) && tool === "select" && canEditIdeation && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "g") {
                    event.preventDefault()
                    if (!event.repeat) {
                        if (event.shiftKey) ungroupSelection()
                        else groupSelection()
                    }
                    return
                }
                if ((event.target as HTMLElement).closest("input, select, textarea, button, [contenteditable=true]")) return
                if (event.key === "Escape") {
                    setSelectedIds([]);setConnecting(false);
                    setSnapGuides([]);
                    return
                }
                if (tool !== "select" || !canEditIdeation) return
                if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
                    event.preventDefault();
                    setSelectedIds(visibleUmlItems(items).map((item) => item.id))
                } else if (event.key === "Delete" || event.key === "Backspace") {
                    event.preventDefault();
                    setItems((current) => current.filter((item) => !selectedIds.includes(item.id) || item.locked));
                    setSelectedIds([])
                } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
                    event.preventDefault()
                    const step = event.shiftKey ? 10 : 1
                    const offset={x:event.key==="ArrowLeft"?-step:event.key==="ArrowRight"?step:0,y:event.key==="ArrowUp"?-step:event.key==="ArrowDown"?step:0}
                    setItems(current=>current.map(item=>selectedIds.includes(item.id)&&!item.locked?translateUmlItems([item],offset)[0]:item))
                }
            }}
            className={`workshop-ideation uml-canvas${connecting ? " uml-connecting" : ""}${panningMode ? " hand-tool" : ""}${isPanning ? " panning" : ""}`}
            data-navigating={simplifyText || undefined}
            onAuxClick={(event) => {
                if (event.button === 1) event.preventDefault()
            }}
            onDoubleClick={event=>{
                if(!canEditIdeation || panningMode || isEditingText(event.target)) return
                const target=event.target instanceof Element ? event.target : null
                if(target?.closest(".uml-canvas-navigation, [role=dialog]")) return
                const shapeId=target?.closest<HTMLElement>("[data-canvas-item-id]")?.dataset.canvasItemId
                if(shapeId && !items.find(item=>item.id===shapeId)?.connection) return
                const point=worldPoint(event)
                const link=visibleUmlItems(items).find(item=>{
                    if(!item.connection || item.locked || !selectedIdSet.has(item.id)) return false
                    const center=umlConnectionRoute(items,item).label
                    return Math.hypot(point.x-center.x,point.y-center.y)<=14/zoom
                })
                if(link){event.preventDefault();event.stopPropagation();editConnectionLabel(link.id)}
            }}
            onPointerDown={beginPan}
            onPointerOver={event => {
                if (!canEditIdeation || panningMode || event.pointerType === "touch" || !(event.target instanceof Element) || !event.currentTarget.contains(event.target)) return
                setHoveredShapeId(event.target.closest<HTMLElement>(".workshop-diagram-node, .uml-port-group")?.dataset.canvasItemId)
            }}
            onPointerLeave={() => setHoveredShapeId(undefined)}
            {...touch}
            onPointerDownCapture={event => {
                if (!event.currentTarget.contains(event.target as Node)) return
                touch.onPointerDownCapture?.(event)
                if (event.defaultPrevented || panStart.current || selectionStart.current || connectionGesture.current) return
                finishPan()
                finishWheel()
                if (!event.isPrimary || !(event.button === 1 || event.button === 0 && panningMode)) return
                if (isEditingText(event.target) || (event.target as Element).closest(
                    ".uml-canvas-navigation, .workshop-inline-text-toolbar, [data-uml-connection-suggestions], [role=dialog], .workshop-ideas-limit-notice",
                )) return
                event.stopPropagation()
                beginPan(event)
            }}
            onPointerCancel={()=>{cancelConnection();endPan()}}
            onLostPointerCapture={event => {
                if (event.target !== event.currentTarget) return
                if (connectionGesture.current?.pointerId === event.pointerId) cancelConnection()
                if (panStart.current?.pointerId === event.pointerId || selectionStart.current?.pointerId === event.pointerId) endPan()
            }}
            onPointerMove={movePan}
            onPointerUp={event => {
                finishConnection(event)
                if (panStart.current?.pointerId === event.pointerId) {
                    if (panStart.current.clearSelectionOnTap) setSelectedIds([])
                    endPan(true)
                }
                else if (selectionStart.current?.pointerId === event.pointerId) endPan()
            }}
            onContextMenu={openContextMenu}
            onWheel={handleWheel}
        >
            <div ref={navigation.grid} className="uml-canvas-grid" aria-hidden="true"/>
            <div className="workshop-ideas-limit-notice" onPointerDown={event => event.stopPropagation()}><WorkshopCanvasNotice tool="ideas" document={items}/></div>
            {(["error", "load-error", "conflict"].includes(saveStatus) || saveError) &&
                <WorkshopToast variant="error" onPointerDown={(event) => event.stopPropagation()}>
                    <span>{saveStatus === "saving" ? "Retrying save… Your draft is kept locally." : saveStatus === "conflict" ? "Another session changed this canvas. Your draft is kept locally. Reloading replaces it with the saved version." : saveStatus === "load-error" ? "The canvas could not be loaded. Editing is disabled until it loads." : saveError}</span>
                    {saveStatus === "conflict" ? <Button size="sm" type="button" onClick={() => {
                            if (window.confirm("Replace your local draft with the latest saved canvas?")) {
                                setSelectedIds([]);
                                reload()
                            }
                        }}>Reload saved version</Button> :
                        <Button disabled={saveStatus === "saving"} size="sm" type="button"
                                onClick={retry}>{saveStatus === "saving" ? "Retrying…" : "Retry"}</Button>}
                </WorkshopToast>}

            {pendingConnection && <UmlConnectionSuggestions key={pendingConnection.connectionId} anchor={{x:pan.x+pendingConnection.point.x*zoom,y:pan.y+pendingConnection.point.y*zoom}} viewport={viewportSize} umlType={diagram.type} onChoose={chooseSuggestedElement} onClose={restoreFocus=>{setPendingConnection(undefined);if(restoreFocus)canvasRef.current?.focus({preventScroll:true})}}/>}
            {contextMenu &&
                <CanvasContextMenu canEdit={canEditIdeation} hasClipboard={contextClipboard.current.length > 0}
                                   hasGroupedItems={selectedItems.some((item) => item.groupId)}
                                   selectionCount={selectedItems.length} target={contextMenu.target} line={contextMenu.line} x={contextMenu.x}
                                   y={contextMenu.y} onAction={runContextAction}/>}
            <div ref={navigation.world} className="workshop-canvas-world" aria-label="Infinite UML canvas">
                {visibleShapes.map(({item, layer}) => (
                    <CanvasCard canDrag={canEditIdeation && tool === "select" && !spacePanning && !item.locked && !connecting}
                                showResizeHandles={selectedItems.length < 2} item={item} umlTheme={umlTheme} layer={layer} key={item.id}
                                simplifyText={simplifyText}
                                remoteSelectors={selectorsByShape.get(item.id)} selected={selectedIdSet.has(item.id)}
                                textStyleCommand={textStyleCommand} onTextSelectionChange={(selection) => {
                        setActiveTextSelection(selection)
                        if (selection) setPropertyItemId(selection.itemId)
                    }} onSelect={(toggle, resizing) => {
                        canvasRef.current?.focus({preventScroll: true})
                        const itemIds = item.groupId ? items.filter((candidate) => candidate.groupId === item.groupId).map((candidate) => candidate.id) : [item.id]
                        const groupSelected = itemIds.every((id) => selectedIds.includes(id))
                        const ids = toggle
                            ? groupSelected ? selectedIds.filter((id) => !itemIds.includes(id)) : expandGroupedIds(items, [...selectedIds, ...itemIds])
                            : groupSelected ? selectedIds : itemIds
                        setSelectedIds(ids)
                        groupStart.current = items.filter((candidate) => !candidate.connection&&!candidate.locked&&(resizing ? candidate.id === item.id : ids.includes(candidate.id)))
                        if (toggle) {
                            groupStart.current = [];
                            return false
                        }
                        beginHistoryTransaction()
                        return true
                    }}
                                onChange={(next) => setItems((current) => current.map((candidate) => candidate.id === item.id ? {...candidate, ...next} : candidate))}
                                onDragChange={(next, direction, bypass) => {
                                    const moving = groupStart.current
                                    const targets = items.filter((candidate) => !moving.some((member) => member.id === candidate.id))
                                    const snapped = snapping && !bypass ? snapShape(next, targets, zoom, direction) : {
                                        shape: next,
                                        guides: []
                                    }
                                    setSnapGuides(snapped.guides)
                                    const origin = moving.find((member) => member.id === item.id)
                                    setItems((current) => current.map((candidate) => {
                                        if (direction) return candidate.id === item.id ? snapped.shape : candidate
                                        const start = moving.find((member) => member.id === candidate.id)
                                        return start && origin ? {
                                            ...candidate,
                                            x: start.x + snapped.shape.x - origin.x,
                                            y: start.y + snapped.shape.y - origin.y
                                        } : candidate
                                    }))
                                }} onDragEnd={() => {
                        setSnapGuides([]);
                        groupStart.current = [];
                        endHistoryTransaction()
                    }} zoom={zoom} getZoom={getZoom}>
                        {(item.locked || !canEditIdeation || connecting) && <div className="uml-node-hit" data-locked={item.locked || !canEditIdeation} onPointerDown={event => {
                            if (!event.isPrimary || event.button !== 0 || panningMode) return
                            if (item.locked || !canEditIdeation) {
                                event.stopPropagation()
                                setSelectedIds([item.id])
                                setPropertyItemId(item.id)
                                canvasRef.current?.focus({preventScroll: true})
                            } else if (connecting) {
                                const endpoint = umlEndpointAt([item], worldPoint(event), 14 / getZoom())
                                if (endpoint && "shapeId" in endpoint) beginEdge(event, item, endpoint.side, endpoint.offset)
                            }
                        }}/>}
                    </CanvasCard>
                ))}
                {editingLabel && <UmlConnectionLabelEditor key={editingLabel.id} item={editingLabel} items={items} zoom={zoom} onCommit={commitConnectionLabel} onCancel={()=>setEditingLabelId(undefined)}/>}
                <UmlConnectionsLayer canInteract={!panningMode} items={themedItems} viewport={viewport} selectedIds={selectedIds}
                    canEdit={canEditIdeation && !panningMode} zoom={zoom} simplifyText={simplifyText} draft={connectionDraft && withUmlThemeColors(connectionDraft, umlTheme)}
                    onSelect={(id, additive) => {
                        setSelectedIds(current => additive ? (current.includes(id) ? current.filter(n => n !== id) : [...current, id]) : [id])
                        setPropertyItemId(id); setEditingLabelId(undefined); canvasRef.current?.focus({preventScroll: true})
                    }} onEditLabel={editConnectionLabel} editingLabelId={editingLabel?.id}
                    onEndpoint={(event, id, mode) => {const item = itemsRef.current.find(n => n.id === id); if (item) startConnection(event, item, {mode})}}
                    onBend={(event, id, index, insert) => {const item = itemsRef.current.find(n => n.id === id); if (item) startConnection(event, item, {mode: "bend", index, insert})}}
                    onSegment={(event, id, index, quarter, points) => {const item = itemsRef.current.find(n => n.id === id); if (item) startConnection(event, item, {mode: "segment", index, quarter, points})}}/>
                {canEditIdeation && !panningMode && <div className="uml-port-layer" style={{zIndex: items.length + 4, "--canvas-ui-scale": 1 / zoom} as CSSProperties}>
                    {visibleShapes.map(({item}) => {
                        const selected = selectedIdSet.has(item.id)
                        if (item.locked || !canConnectUmlShape(item) || (simplifyText && !connecting && !selected)) return null
                        const ports = umlSides.filter(side => !circlePorts.get(item.id)?.has(side))
                        if (!ports.length) return null
                        return <div key={item.id} className="uml-port-group" data-canvas-item-id={item.id}
                            data-selected={selected} data-hovered={hoveredShapeId === item.id}
                            style={{left: item.x, top: item.y, width: item.width, height: item.height, transform: canvasItemTransform(item)}}>
                            {ports.map(side => {
                                const halfSize = (side === "left" || side === "right" ? item.width : item.height) / 2
                                const style = isCircularUmlShape(item) ? {"--uml-port-inset": `${halfSize - umlCircleOutlineRadius(item)}px`} as CSSProperties : undefined
                                return <button key={side} type="button" className="uml-edge-handle" data-side={side} style={style}
                                    data-tooltip={`Drag to connect from ${side}`} aria-label={`Connect from ${side} edge`}
                                    onClick={event => {if (event.detail === 0) connectWithKeyboard(item, side)}}
                                    onPointerDown={event => beginEdge(event, item, side)} onDoubleClick={event => event.stopPropagation()}/>
                            })}
                        </div>
                    })}
                </div>}
                {canEditIdeation && tool === "select" && selectedItems.length > 1 && selectedItems.every(n=>!n.connection&&!n.locked) && selectedItem && (
                    <CanvasCard
                        selectionBox
                        canDrag={!spacePanning}
                        selected
                        item={{
                            ...selectedItem, ...combinedBounds(selectedItems),
                            id: "selection-bounds",
                            appearance: "outlined",
                            outlineStyle: "dashed",
                            outlineWidth: 1 / zoom,
                            outlineColor: "#818cf8",
                            cornerRadius: 0,
                            rotation: 0,
                            flipHorizontal: false,
                            flipVertical: false,
                        }}
                        layer={items.length + 2}
                        zoom={zoom}
                        getZoom={getZoom}
                        onSelect={() => {
                            groupStart.current = selectedItems.map((item) => ({...item}));
                            beginHistoryTransaction();
                            canvasRef.current?.focus({preventScroll: true});
                            return true
                        }}
                        onChange={(next) => changeSelectionSize(next, undefined, true, true)}
                        onRotateChange={(next) => changeSelectionRotation(next.rotation)}
                        onDragChange={changeSelectionSize}
                        onDragEnd={() => {
                            groupStart.current = [];
                            setSnapGuides([]);
                            endHistoryTransaction()
                        }}
                    />
                )}
                {marquee && <i className="workshop-selection-marquee" aria-hidden="true" style={{
                    left: marquee.x,
                    top: marquee.y,
                    width: marquee.width,
                    height: marquee.height,
                    borderWidth: 1 / zoom,
                    zIndex: items.length + 2
                }}/>}
                {snapGuides.map((guide) => <i aria-hidden="true" className="workshop-snap-guide" key={guide.axis}
                                              style={{
                                                  left: guide.axis === "x" ? guide.position : guide.start - 12 / zoom,
                                                  top: guide.axis === "y" ? guide.position : guide.start - 12 / zoom,
                                                  width: guide.axis === "x" ? 1 / zoom : guide.end - guide.start + 24 / zoom,
                                                  height: guide.axis === "y" ? 1 / zoom : guide.end - guide.start + 24 / zoom,
                                                  zIndex: items.length + 1,
                                              }}/>)}
            </div>

            <div className="uml-canvas-navigation" onPointerDown={event => event.stopPropagation()}
                onWheel={event => event.stopPropagation()}>
                <ZoomControls zoom={zoom} onZoom={setViewZoom} onFit={resetView}/>
                <CanvasMinimap items={visibleItems} navigating={simplifyText} observeViewport={observeMinimapViewport} viewport={{
                    x: -pan.x / zoom,
                    y: -pan.y / zoom,
                    width: viewportSize.width / zoom,
                    height: viewportSize.height / zoom
                }} onNavigate={(x, y) => {
                    previewNavigation()
                    navigation.previewView(viewCenteredOn(x, y))
                }} onNavigateEnd={navigation.commitPreview} onFit={resetView}/>
            </div>
        </div>
    )

    const layersPanel = showLayers && <UmlLayersPanel diagramId={diagram.id} items={items} selectedIds={selectedIds} canEdit={canEditIdeation}
        onSelect={id => {setSelectedIds([id]); setPropertyItemId(id); if (compact) closeLayers()}}
        onUpdate={item => setItems(current => current.map(candidate => candidate.id === item.id ? item : candidate))}
        onClose={closeLayers}/>

    function renameDiagram() {
        setShapesCollapsed(false)
        setNameDraft(diagram.name)
    }
    const backButton = <Button type="button" size="icon-sm" variant="ghost" className="uml-panel-back"
        aria-label="Back to UML diagrams" data-tooltip="Back to UML diagrams" onClick={onBack}><ArrowLeft/></Button>
    const diagramTitle = <button type="button" ref={restoreNameButton} className="uml-diagram-name"
        aria-label={`Rename diagram: ${diagram.name}`} data-tooltip={diagram.name} onClick={renameDiagram}>{diagram.name}</button>
    const toolbarTitle = railCollapsed ? <Button type="button" size="icon-sm" variant="ghost" aria-label={`Rename diagram: ${diagram.name}`}
        data-tooltip={`Rename ${diagram.name}`} onClick={renameDiagram}><FileText/></Button> : !canEditIdeation &&
        <span className="uml-toolbar-document" data-tooltip={diagram.name}><FileText aria-hidden="true"/><span className="sr-only">{diagram.name}</span></span>
    const panelTitle = nameDraft === undefined ? diagramTitle : <input className="uml-diagram-name uml-diagram-name-input"
        aria-label="Diagram name" autoFocus maxLength={150} value={nameDraft}
        onFocus={event => event.currentTarget.select()}
        onChange={event => setNameDraft(event.target.value)} onBlur={commitDiagramName}
        onKeyDown={event => {
            if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return
            event.preventDefault()
            restoreNameFocus.current = true
            if (event.key === "Escape") setNameDraft(undefined)
            else commitDiagramName()
        }}/>

    return (
        <div className="uml-editor">
            <IdeasShortcutsDialog open={isHotkeysOpen} onOpenChange={setIsHotkeysOpen}/>
            <div className="uml-editor-body" ref={editorBody}>
                {showRail && <div id={shapesPanelId} className="uml-editor-rail" data-compact={compact || undefined} data-collapsed={railCollapsed || undefined}
                    style={railCollapsed ? {width: collapsedPanelWidth} : compact ? undefined : {width: panels.library}}>
                    {canEditIdeation && <ShapeSelector umlType={diagram.type} allowDrag={!compact} onAdd={addPreset} headerTitle={railCollapsed ? undefined : panelTitle}
                        headerLeading={backButton}
                        headerAction={<UmlPanelToggle label="Shapes" side="left" expanded={!railCollapsed} controls={shapesPanelId}
                            onToggle={() => setShapesCollapsed(value => !value)}/>}/>}
                    {!compact && layersPanel}
                    {!compact && !railCollapsed && <WorkshopPanelResizer side="left" label={canEditIdeation ? "Shapes panel" : "Layers panel"}
                        width={panels.library} minimum={umlPanelMinimums.library} maximum={panels.limits.library} onResize={width => resizePanel("library", width)}/>}
                </div>}
                {compact && <ResponsiveWorkshopPanel compact open={showLayers} onOpenChange={open => {if (!open) closeLayers()}} title="Layers" side="left">
                    {layersPanel && <div className="uml-editor-rail">{layersPanel}</div>}
                </ResponsiveWorkshopPanel>}
                <CanvasToolbar tool={tool} backButton={canEditIdeation ? undefined : backButton} diagramTitle={toolbarTitle || undefined} onSelectTool={() => {
                    setTool("select")
                    setConnecting(false)
                    canvasRef.current?.focus({preventScroll: true})
                }} onHandTool={() => {setTool("hand"); setConnecting(false)}}>
                    <div className="uml-toolbar-scroll">
                        <div className="uml-toolbar-group">
                            <Button size="icon-sm" variant="ghost" aria-label="Layers" data-tooltip="Layers" aria-expanded={showLayers} onClick={toggleLayers}><Layers/></Button>
                            {canEditIdeation && <Button type="button" size="icon-sm" variant="ghost" aria-label="Snap to shapes"
                                aria-pressed={snapping} data-tooltip={`Snap to shapes ${snapping ? "on" : "off"}. Hold Alt to bypass while dragging.`}
                                onClick={() => {setSnapping(value => !value); setSnapGuides([])}}><Magnet/></Button>}
                        </div>
                        <div className="uml-toolbar-group">
                            <UmlCanvasActions diagram={{...diagram, items}} theme={umlTheme} canEdit={canEditIdeation} onItems={setItems}/>
                        </div>
                    </div>
                    <div className="uml-toolbar-group uml-toolbar-actions">
                        {canEditIdeation && <>
                            <Button size="icon-sm" variant="ghost" aria-label="Undo diagram change" data-tooltip="Undo" disabled={!history.current.past.length} onClick={() => changeHistory("past")}><Undo2/></Button>
                            <Button size="icon-sm" variant="ghost" aria-label="Redo diagram change" data-tooltip="Redo" disabled={!history.current.future.length} onClick={() => changeHistory("future")}><Redo2/></Button>
                        </>}
                        <Button aria-label="Show keyboard shortcuts" data-tooltip="Keyboard shortcuts" onClick={() => setIsHotkeysOpen(true)} size="icon-sm" type="button" variant="ghost"><Keyboard/></Button>
                        {canEditIdeation && <Button size="icon-sm" variant="secondary" type="button" aria-label="Save" data-tooltip="Save diagram" disabled={saveStatus === "saving"} onClick={saveDiagram}><Save/></Button>}
                        <span role="status" className="sr-only">{({
                            loading: "Loading diagram", saved: "Diagram saved", unsaved: "Unsaved changes", saving: "Saving diagram",
                            error: "Save failed", conflict: "Save conflict", "load-error": "Could not load diagram",
                        })[saveStatus]}</span>
                    </div>
                </CanvasToolbar>
                {canvas}
                {selectedItem && <div className="uml-editor-inspector" role="region" aria-label="Properties"
                        data-compact={compact || undefined} data-collapsed={inspectorCollapsed || undefined}
                        style={compact ? undefined : {width: inspectorCollapsed ? collapsedPanelWidth : panels.inspector}}>
                        {!compact && !inspectorCollapsed && <WorkshopPanelResizer side="right" label="Properties panel"
                            width={panels.inspector} minimum={umlPanelMinimums.inspector} maximum={panels.limits.inspector} onResize={width => resizePanel("inspector", width)}/>}
                        <header className="uml-properties-heading connection-node-anchor">
                            {!inspectorCollapsed && <>
                                <span className="connection-node-title">Properties{selectedGroupId ? " · Group" : selectedIds.length > 1 ? ` · ${selectedIds.length} selected` : ""}</span>
                                {canEditIdeation && <ConnectionLightning key={selectedItem.id} node={selectedItem.connection ? {
                                    kind: "uml-relationship", id: selectedItem.id, parentId: diagram.id,
                                    label: selectedItem.text.split("\n")[0] || "UML relationship",
                                } : {
                                    kind: "uml-element", id: selectedItem.id, parentId: diagram.id,
                                    label: selectedItem.umlDetails?.name || selectedItem.text.split("\n")[0] || "UML element",
                                }}/>}
                                {canEditIdeation && arrangeableShapeCount > 1 && <UmlShapeArrangement shapeCount={arrangeableShapeCount}
                                    onArrange={mode => setItems(current => arrangeUmlItems(current, selectedIds, mode))}/>}
                            </>}
                            <UmlPanelToggle label="Properties" side="right" expanded={!inspectorCollapsed} controls={inspectorPanelId}
                                onToggle={() => setInspectorCollapsed(value => !value)}/>
                        </header>
                        <div id={inspectorPanelId} className="uml-inspector-content" hidden={inspectorCollapsed}>
                            {!inspectorCollapsed && (canEditIdeation ? (
                                selectedItem.connection ? <UmlConnectorPanel key={selectedItem.id}
                                    item={selectedItem} theme={umlTheme} items={items}
                                    onChange={next => setItems(current => current.map(item => item.id === next.id ? next : item))}
                                    onDelete={deleteSelection}/> : (
                                    <ShapePropertiesPanel
                                        key={selectedItem.id}
                                        extra={<UmlElementFields item={selectedItem} onChange={next => setItems(current => current.map(item => item.id === next.id ? next : item))}/>}
                                        disabled={selectedItem.locked}
                                        allItemsCount={items.length}
                                        selectedGroupId={selectedGroupId}
                                        selectedIds={selectedIds}
                                        selectedItem={withUmlThemeColors(selectedItem, umlTheme)}
                                        selectedItems={selectedItems}
                                        propertyItems={propertyItems}
                                        onPropertyItemChange={setPropertyItemId}
                                        onUpdate={updateShapeStyle}
                                        activeTextPart={activeTextSelection?.itemId === selectedItem.id ? activeTextSelection.part : undefined}
                                        selectedTextStyle={selectedTextStyle}
                                        onTextStyleUpdate={updateSelectedTextStyle}
                                        onChangeOrder={changeShapeOrder}
                                        onGroup={groupSelection}
                                        onUngroup={ungroupSelection}
                                    />
                                )
                            ) : <p className="uml-inspector-readonly">
                                {selectedItem.umlDetails?.name || selectedItem.text.split("\n")[0] || (selectedItem.connection ? "Connection" : "Element")}
                            </p>)}
                        </div>
                    </div>}
            </div>
        </div>
    )
}
