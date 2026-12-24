import {UmlElementContent, UmlShapeTextPreview, UmlStateText} from "./uml-element-content"
import {ShapeGeometry} from "./shape-geometry"
import {shapeLabel} from "../shape-catalog"
import {canvasItemTransform} from "../canvas-view"
import {AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Italic, RotateCcw, Strikethrough, Underline} from "lucide-react"
import {
    type CSSProperties,
    type ReactNode,
    type FocusEvent,
    type FormEvent,
    type KeyboardEvent,
    type MouseEvent,
    type PointerEvent,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from "react"

import {type ResizeDirection, resizeRectangle} from "../resize-rectangle"
import {normalizeRotation, type CanvasItem, type CanvasTextAlignment} from "../shape-clipboard"
import {ensureGoogleFont, shapeFontStack} from "../shape-fonts"
import {RichTextContent} from "./rich-text-content"
import {
    type CharacterFormat,
    type CharacterStyleChanges,
    formatRunsRange,
    parseRichText,
    runsField,
    runsFor,
    styleRunsRange,
    type TextPart
} from "./rich-text"
import {shapeTextColor} from "./shape-presentation"
import {withUmlThemeColors, type UmlColorMode} from "../uml-colors"

type CanvasCardProps = {
    children?: ReactNode
    selectionBox?: boolean
    showResizeHandles?: boolean
    canDrag: boolean
    item: CanvasItem
    umlTheme?: UmlColorMode
    simplifyText?: boolean
    onChange: (next: CanvasItem) => void
    onRotateChange?: (next: CanvasItem) => void
    onDragChange: (next: CanvasItem, direction: ResizeDirection | undefined, bypass: boolean) => void
    onDragEnd: () => void
    onSelect: (toggle: boolean, resizing: boolean) => boolean
    selected: boolean
    layer: number
    zoom: number
    getZoom?: () => number
    remoteSelectors?: string[]
    textStyleCommand?: TextStyleCommand
    onTextSelectionChange?: (selection: TextSelection | undefined) => void
}

export type TextSelection = { itemId: string; part: TextPart; start: number; end: number }
export type TextStyleCommand = TextSelection & { id: number; changes: CharacterStyleChanges }

const textAlignmentButtons = [
    {value: "left", label: "Align left", icon: AlignLeft},
    {value: "center", label: "Align center", icon: AlignCenter},
    {value: "right", label: "Align right", icon: AlignRight},
    {value: "justify", label: "Justify", icon: AlignJustify},
] as const

export function CanvasCard({
                               children,
                               selectionBox = false,
                               showResizeHandles = true,
                               canDrag,
                               item,
                               umlTheme,
                               simplifyText = false,
                               onChange,
                               onRotateChange,
                               onDragChange,
                               onDragEnd,
                               onSelect,
                               selected,
                               layer,
                               zoom,
                               getZoom,
                               remoteSelectors = [],
                               textStyleCommand,
                               onTextSelectionChange
                           }: CanvasCardProps) {
    const dragStart = useRef<{
        pointerId: number;
        pointerX: number;
        pointerY: number;
        item: CanvasItem;
        zoom: number;
        direction?: ResizeDirection
    } | null>(null)
    const rotateStart = useRef<{
        pointerId: number;
        centerX: number;
        centerY: number;
        pointerAngle: number;
        rotation: number;
    } | null>(null)
    const editRef = useRef<HTMLElement | null>(null)
    const textToolbar = useRef<HTMLDivElement>(null)
    const editingInitialRuns = useRef(runsFor(item, "text"))
    const savedSelection = useRef<TextSelection | undefined>(undefined)
    const appliedTextStyleCommand = useRef(0)
    const [resizing, setResizing] = useState<ResizeDirection>()
    const [rotating, setRotating] = useState(false)
    const [rotationAngle, setRotationAngle] = useState(item.rotation)
    const [rotationGuideAngle, setRotationGuideAngle] = useState<number>()
    const [editingPart, setEditingPart] = useState<TextPart>()
    const screenScale = 1 / zoom
    const rotationGuideDiameter = Math.hypot(item.width, item.height) + 36 * screenScale

    useEffect(() => ensureGoogleFont(item.fontFamily), [item.fontFamily])
    useEffect(() => {
        if (item.kind !== "note") return
        ensureGoogleFont(item.noteHeaderStyle.fontFamily)
        ensureGoogleFont(item.noteBodyStyle.fontFamily)
    }, [item.kind, item.noteHeaderStyle.fontFamily, item.noteBodyStyle.fontFamily])
    useEffect(() => {
        for (const run of [...(item.textRuns ?? []), ...(item.noteHeaderRuns ?? []), ...(item.noteBodyRuns ?? [])]) {
            if (run.fontFamily) ensureGoogleFont(run.fontFamily)
        }
    }, [item.textRuns, item.noteHeaderRuns, item.noteBodyRuns])

    useLayoutEffect(() => {
        const editor = editRef.current
        if (!editingPart || !editor) return
        editor.focus({preventScroll: true})
        const selection = window.getSelection()
        const range = document.createRange()
        range.selectNodeContents(editor)
        range.collapse(false)
        selection?.removeAllRanges()
        selection?.addRange(range)
    }, [editingPart])

    useEffect(() => {
        if (!editingPart) return

        function captureSelection() {
            const editor = editRef.current
            const selection = window.getSelection()
            if (!editor || !selection?.rangeCount) return
            const offsets = textSelectionOffsets(editor, selection.getRangeAt(0))
            if (!offsets) return
            const next = {itemId: item.id, part: editingPart!, ...offsets}
            savedSelection.current = next
            onTextSelectionChange?.(next)
        }

        function closeWhenLeaving(event: globalThis.PointerEvent) {
            const target = event.target
            if (!(target instanceof Element) || target.closest("[data-shape-properties], .workshop-inline-text-toolbar") || editRef.current?.contains(target)) return
            setEditingPart(undefined)
            savedSelection.current = undefined
            onTextSelectionChange?.(undefined)
        }

        document.addEventListener("selectionchange", captureSelection)
        document.addEventListener("pointerdown", closeWhenLeaving, true)
        return () => {
            document.removeEventListener("selectionchange", captureSelection)
            document.removeEventListener("pointerdown", closeWhenLeaving, true)
        }
    }, [editingPart, item.id, onTextSelectionChange])

    useLayoutEffect(() => {
        const editor = editRef.current
        if (!editor || !editingPart || !textStyleCommand || textStyleCommand.id === appliedTextStyleCommand.current
            || textStyleCommand.itemId !== item.id || textStyleCommand.part !== editingPart) return
        appliedTextStyleCommand.current = textStyleCommand.id
        const parsed = parseRichText(editor, item, editingPart === "noteHeader" ? 10000 : 100000)
        const runs = styleRunsRange(parsed.runs, textStyleCommand.start, textStyleCommand.end, textStyleCommand.changes)
        editingInitialRuns.current = runs
        onChange({...item, [editingPart]: parsed.text, [runsField(editingPart)]: runs})
        requestAnimationFrame(() => restoreTextSelection(editor, textStyleCommand.start, textStyleCommand.end))
    }, [editingPart, item, onChange, textStyleCommand])

    function beginDrag(event: PointerEvent<HTMLElement>, direction?: ResizeDirection) {
        if (editingPart || event.button !== 0 || !event.isPrimary || !canDrag || dragStart.current) return
        event.preventDefault()
        event.stopPropagation()
        if (!onSelect(!direction && (event.shiftKey || event.ctrlKey || event.metaKey), !!direction)) return
        event.currentTarget.setPointerCapture(event.pointerId)
        dragStart.current = {
            pointerId: event.pointerId,
            pointerX: event.clientX,
            pointerY: event.clientY,
            item,
            zoom: getZoom?.() ?? zoom,
            direction
        }
        setResizing(direction)
    }

    function moveDrag(event: PointerEvent<HTMLElement>) {
        const start = dragStart.current
        if (!start || start.pointerId !== event.pointerId) return
        event.stopPropagation()
        const dx = (event.clientX - start.pointerX) / start.zoom
        const dy = (event.clientY - start.pointerY) / start.zoom
        onDragChange(start.direction
            ? {...start.item, ...resizeRectangle(start.item, start.direction, dx, dy)}
            : {...start.item, x: start.item.x + dx, y: start.item.y + dy}, start.direction, event.altKey)
    }

    function endDrag(event: PointerEvent<HTMLElement>) {
        if (dragStart.current?.pointerId !== event.pointerId) return
        event.stopPropagation()
        dragStart.current = null
        setResizing(undefined)
        onDragEnd()
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    }

    function beginRotate(event: PointerEvent<Element>) {
        if (editingPart || event.button !== 0 || !event.isPrimary || !canDrag || rotateStart.current) return
        event.preventDefault()
        event.stopPropagation()
        if (!onSelect(false, false)) return
        const shape = event.currentTarget.closest<HTMLElement>(".workshop-diagram-node")
        if (!shape) return
        const bounds = shape.getBoundingClientRect()
        const centerX = bounds.left + bounds.width / 2
        const centerY = bounds.top + bounds.height / 2
        event.currentTarget.setPointerCapture(event.pointerId)
        rotateStart.current = {
            pointerId: event.pointerId,
            centerX,
            centerY,
            pointerAngle: Math.atan2(event.clientY - centerY, event.clientX - centerX) * 180 / Math.PI,
            rotation: item.rotation,
        }
        updateRotationGuide(event, shape)
        setRotationAngle(item.rotation)
        setRotating(true)
    }

    function moveRotate(event: PointerEvent<Element>) {
        const start = rotateStart.current
        if (!start || start.pointerId !== event.pointerId) return
        event.preventDefault()
        event.stopPropagation()
        updateRotationGuide(event)
        const angle = Math.atan2(event.clientY - start.centerY, event.clientX - start.centerX) * 180 / Math.PI
        const unsnapped = normalizeRotation(start.rotation + angle - start.pointerAngle)
        const rotation = event.shiftKey ? Math.round(unsnapped / 15) * 15 : Math.round(unsnapped);
        setRotationAngle(normalizeRotation(rotation));
        (onRotateChange ?? onChange)({...item, rotation: normalizeRotation(rotation)})
    }

    function endRotate(event: PointerEvent<Element>) {
        if (rotateStart.current?.pointerId !== event.pointerId) return
        event.preventDefault()
        event.stopPropagation()
        rotateStart.current = null
        setRotating(false)
        setRotationGuideAngle(undefined)
        onDragEnd()
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    }

    function updateRotationGuide(event: PointerEvent<Element>, shape = event.currentTarget.closest<HTMLElement>(".workshop-diagram-node")) {
        if (!shape) return
        const bounds = shape.getBoundingClientRect()
        const screenAngle = Math.atan2(event.clientY - (bounds.top + bounds.height / 2), event.clientX - (bounds.left + bounds.width / 2)) * 180 / Math.PI
        const unrotated = (screenAngle - item.rotation) * Math.PI / 180
        const localX = Math.cos(unrotated) * (item.flipHorizontal ? -1 : 1)
        const localY = Math.sin(unrotated) * (item.flipVertical ? -1 : 1)
        const angle = Math.atan2(localY, localX) * 180 / Math.PI
        setRotationGuideAngle(previous => {
            if (previous === undefined) return angle
            let continuousAngle = angle
            while (continuousAngle - previous > 180) continuousAngle -= 360
            while (continuousAngle - previous < -180) continuousAngle += 360
            return continuousAngle
        })
    }

    const dragHandlers = {
        onLostPointerCapture: endDrag,
        onPointerCancel: endDrag,
        onPointerDown: (event: PointerEvent<HTMLElement>) => beginDrag(event),
        onPointerMove: moveDrag,
        onPointerUp: endDrag,
    }

    function beginEditing(part: TextPart, event: MouseEvent<HTMLElement>) {
        if (selectionBox || !canDrag) return
        event.preventDefault()
        event.stopPropagation()
        onSelect(false, false)
        onDragEnd()
        editingInitialRuns.current = runsFor(item, part).map((run) => ({...run}))
        savedSelection.current = undefined
        onTextSelectionChange?.(undefined)
        setEditingPart(part)
    }

    function beginEditingAtPoint(event: MouseEvent<HTMLElement>) {
        if (item.kind !== "note") {
            beginEditing("text", event)
            return
        }
        const header = event.currentTarget.querySelector<HTMLElement>("[data-note-part=header]")
        const shape = event.currentTarget.getBoundingClientRect()
        const headerBottom = header?.getBoundingClientRect().bottom ?? shape.top + shape.height * .3
        beginEditing(event.clientY <= headerBottom ? "noteHeader" : "noteBody", event)
    }

    function formatSelection(format: CharacterFormat) {
        if (!editingPart || !editRef.current) return
        const editor = editRef.current
        const selection = window.getSelection()
        if (!selection?.rangeCount) return
        const range = selection.getRangeAt(0)
        if (range.collapsed || !editor.contains(range.commonAncestorContainer)) return

        const before = range.cloneRange()
        before.selectNodeContents(editor)
        before.setEnd(range.startContainer, range.startOffset)
        const start = before.toString().length
        const end = start + range.toString().length
        const parsed = parseRichText(editor, item, editingPart === "noteHeader" ? 10000 : 100000)
        const runs = formatRunsRange(parsed.runs, start, end, format)
        editingInitialRuns.current = runs
        onChange({...item, [editingPart]: parsed.text, [runsField(editingPart)]: runs})
        requestAnimationFrame(() => restoreTextSelection(editor, start, end))
    }

    const editingNoteStyle = editingPart === "noteHeader" ? "noteHeaderStyle" : editingPart === "noteBody" ? "noteBodyStyle" : undefined
    const currentTextAlignment = editingNoteStyle ? item[editingNoteStyle].textAlign : item.textAlign

    function alignEditingText(textAlign: CanvasTextAlignment) {
        if (!editingPart || textAlign === currentTextAlignment) return
        onChange(editingNoteStyle ? {...item, [editingNoteStyle]: {...item[editingNoteStyle], textAlign}} : {...item, textAlign})
    }

    function onEditingBlur(event: FocusEvent<HTMLElement>) {
        const next = event.relatedTarget
        if (next instanceof Element && (editRef.current?.contains(next) || textToolbar.current?.contains(next) || next.closest("[data-shape-properties]"))) return
        setEditingPart(undefined)
        savedSelection.current = undefined
        onTextSelectionChange?.(undefined)
    }

    function editorProps(part: TextPart, maxLength: number) {
        const active = editingPart === part
        return {
            key: active ? `${part}-editing` : `${part}-display`,
            ref: active ? (element: HTMLElement | null) => {
                editRef.current = element
            } : undefined,
            contentEditable: active,
            suppressContentEditableWarning: true,
            "data-editing": active,
            onBlur: active ? onEditingBlur : undefined,
            onPointerDown: (event: PointerEvent<HTMLElement>) => {
                if (active) event.stopPropagation()
            },
            onBeforeInput: () => {
                if (!active || !editRef.current) return
                const selection = window.getSelection()
                if (!selection?.rangeCount || !selection.getRangeAt(0).collapsed) return
                const offsets = textSelectionOffsets(editRef.current, selection.getRangeAt(0))
                if (offsets) restoreTextSelection(editRef.current, offsets.start, offsets.start)
            },
            onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
                if (!active) return
                event.stopPropagation()
                if (event.key === "Escape") {
                    event.preventDefault();
                    event.currentTarget.blur()
                }
                if (part === "noteHeader" && event.key === "Enter") {
                    event.preventDefault();
                    event.currentTarget.blur()
                }
            },
            onInput: (event: FormEvent<HTMLElement>) => {
                if (!active) return
                const richText = parseRichText(event.currentTarget, item, maxLength)
                onChange({...item, [part]: richText.text, [runsField(part)]: richText.runs})
            },
        }
    }

    const isState = item.umlSymbol === "state"
    const showTextSkeleton = simplifyText && !editingPart
    const showStateCompartments = isState && editingPart !== "text"
    const showShapeText = item.kind !== "note" && (!item.umlDetails || isState)
        && Boolean(item.text || editingPart === "text" || (isState && item.umlDetails))
    const textAlignment = item.verticalAlign === "top" ? "flex-start" : item.verticalAlign === "bottom" ? "flex-end" : "center"
    const textInset = Math.max(8, item.outlineStyle === "none" ? 0 : item.outlineWidth + 4)

    const displayItem = useMemo(() => umlTheme ? withUmlThemeColors(item, umlTheme) : item, [item, umlTheme])
    const textPreview = useMemo(() => <UmlShapeTextPreview item={displayItem}/>, [displayItem])
    const geometry = useMemo(() => {
        if (!selectionBox && displayItem.umlSymbol) return <ShapeGeometry item={displayItem}/>
        if (selectionBox || ["rectangle", "note", "entity", "text"].includes(item.kind)) {
            return <span aria-hidden="true" className="workshop-shape-outline" style={{
                borderColor: item.outlineColor,
                borderWidth: item.outlineWidth,
                borderStyle: item.outlineStyle,
            }}/>
        }
        return <ShapeGeometry item={item}/>
    }, [displayItem, item, selectionBox])
    const style = {
        "--canvas-ui-scale": screenScale,
        left: item.x,
        top: item.y,
        width: item.width,
        height: item.height,
        borderRadius: item.cornerRadius,
        border: 0,
        background: (selectionBox || !item.umlSymbol && ["rectangle", "note", "entity", "text"].includes(item.kind)) && item.appearance === "fill" ? item.fillColor : "transparent",
        boxShadow: "none",
        zIndex: layer,
        transform: canvasItemTransform(item),
        transformOrigin: "center",
    } as CSSProperties

    return (
        <section aria-label={selectionBox ? "Selection bounds" : shapeLabel(item.kind,item.umlSymbol)}
                 aria-description={!selectionBox ? "Double-click text to edit" : undefined}
                 className={`workshop-diagram-node${selectionBox ? " workshop-group-bounds" : ""}${item.kind === "note" ? " workshop-note-shape" : ""}${editingPart ? " editing-text" : ""}`}
                 data-canvas-item-id={selectionBox ? undefined : item.id}
                 data-canvas-selection={selectionBox || undefined} data-shape="process"
                 data-selected={selected} {...dragHandlers} style={style} onDoubleClick={item.umlDetails ? undefined : beginEditingAtPoint}
                 onWheel={(event) => {
                     if (dragStart.current) event.stopPropagation()
                 }}>
            {editingPart &&
                <div ref={textToolbar} aria-label="Selected text formatting" className="workshop-inline-text-toolbar" role="toolbar"
                     onBlur={onEditingBlur} onDoubleClick={event => event.stopPropagation()}
                     style={{"--canvas-ui-scale": screenScale} as CSSProperties} onPointerDown={(event) => {
                    event.preventDefault();
                    event.stopPropagation()
                }}>
                    {([{format: "bold", label: "Bold", icon: Bold}, {
                        format: "italic",
                        label: "Italic",
                        icon: Italic
                    }, {format: "underline", label: "Underline", icon: Underline}, {
                        format: "strikethrough",
                        label: "Strikethrough",
                        icon: Strikethrough
                    }] as const).map(({format, label, icon: Icon}) => <button
                        aria-label={`${label} selected text`}
                        key={format}
                        onClick={(event) => {
                            if (event.detail === 0) formatSelection(format)
                        }}
                        onPointerDown={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            formatSelection(format)
                        }}
                        data-tooltip={`${label} selected text`}
                        type="button"
                    ><Icon/></button>)}
                    <div className="workshop-inline-text-alignment" role="group" aria-label="Text alignment">
                        {textAlignmentButtons.map(({value, label, icon: Icon}) => <button
                            key={value} type="button" aria-label={label} data-tooltip={label}
                            aria-pressed={currentTextAlignment === value} onClick={() => alignEditingText(value)}><Icon/></button>)}
                    </div>
                </div>}
            {children}
            {geometry}
            {!selectionBox && remoteSelectors.length > 0 &&
                <div className="workshop-remote-selectors" style={{"--canvas-ui-scale": screenScale} as CSSProperties}>
                    {remoteSelectors.map(username => <span key={username}>{username}</span>)}
                </div>}
            {!selectionBox && showTextSkeleton && textPreview}
            {!selectionBox && !showTextSkeleton && item.kind === "note" && <div className="workshop-note-content">
                <strong data-note-part="header" style={noteTextCss(item.noteHeaderStyle, displayItem.fillColor)}
                        onDoubleClick={(event) => beginEditing("noteHeader", event)} {...editorProps("noteHeader", 10000)}>
                    <RichTextContent runs={editingPart === "noteHeader" ? editingInitialRuns.current : runsFor(item, "noteHeader")}/>
                </strong>
                <p data-note-part="body" style={{...noteTextCss(item.noteBodyStyle, displayItem.fillColor), opacity: 1}}
                   onDoubleClick={(event) => beginEditing("noteBody", event)} {...editorProps("noteBody", 100000)}>
                    <RichTextContent runs={editingPart === "noteBody" ? editingInitialRuns.current : runsFor(item, "noteBody")}/>
                </p>
            </div>}
            {!selectionBox && !showTextSkeleton && item.umlDetails && !isState && <UmlElementContent item={displayItem}/>}
            {!selectionBox && !showTextSkeleton && showShapeText &&
                <div className={`workshop-shape-text${showStateCompartments ? " uml-state-text" : ""}`} style={{
                    textAlign: item.textAlign,
                    justifyContent: showStateCompartments && item.verticalAlign !== "top" ? `safe ${textAlignment}` : textAlignment,
                    color: item.textColor !== "auto" ? item.textColor : item.appearance === "fill" ? shapeTextColor(displayItem.fillColor) : "var(--foreground)",
                    fontFamily: shapeFontStack(item.fontFamily),
                    fontSize: item.fontSize,
                    letterSpacing: item.letterSpacing,
                    lineHeight: showStateCompartments ? Math.max(1, item.lineHeight) : item.lineHeight,
                    textIndent: item.textIndent,
                    fontWeight: item.bold ? 700 : 400,
                    fontStyle: item.italic ? "italic" : "normal",
                    textDecoration: [item.underline ? "underline" : "", item.strikethrough ? "line-through" : ""].filter(Boolean).join(" ") || "none",
                    padding: showStateCompartments ? `${textInset}px 0` : textInset,
                }}>{showStateCompartments ? <UmlStateText item={displayItem} inset={textInset}/> :
                    <span {...editorProps("text", 100000)}>
                        <RichTextContent runs={editingPart === "text" ? editingInitialRuns.current : runsFor(item, "text")}/>
                    </span>}
                </div>}
            {selected && canDrag && !editingPart && showResizeHandles && rotationGuideAngle !== undefined &&
                <svg aria-hidden="true" className="workshop-rotation-guide" viewBox="0 0 100 100" style={{
                    "--canvas-ui-scale": screenScale,
                    "--rotation-guide-angle": `${rotationGuideAngle + 90}deg`,
                    width: rotationGuideDiameter,
                    height: rotationGuideDiameter,
                } as CSSProperties}>
                    <circle className="workshop-rotation-track" cx="50" cy="50" r="48"/>
                    <line className="workshop-rotation-tracker" x1="44" y1="2" x2="56" y2="2"/>
                </svg>}
            {selected && canDrag && !editingPart && showResizeHandles && <button
                aria-label={`Rotate ${selectionBox ? "selection" : shapeLabel(item.kind, item.umlSymbol).toLowerCase()}`}
                className="workshop-rotate-corner"
                data-tooltip="Drag to rotate · Hold Shift to snap to 15°"
                type="button"
                onLostPointerCapture={endRotate}
                onPointerCancel={endRotate}
                onPointerDown={beginRotate}
                onPointerMove={moveRotate}
                onPointerUp={endRotate}
                onKeyDown={(event) => {
                    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
                    event.preventDefault()
                    event.stopPropagation()
                    const step = event.shiftKey ? 15 : 1;
                    (onRotateChange ?? onChange)({...item, rotation: normalizeRotation(item.rotation + (event.key === "ArrowLeft" ? -step : step))})
                }}><RotateCcw aria-hidden="true"/></button>}
            {selected && canDrag && !editingPart && showResizeHandles && resizeHandles.map(({direction, label}) => (
                <button
                    aria-label={`Resize ${selectionBox ? "selection" : shapeLabel(item.kind).toLowerCase()} ${label}`}
                    className="workshop-resize-handle" data-direction={direction} key={direction} type="button"
                    {...dragHandlers}
                    onPointerDown={(event) => beginDrag(event, direction)} onKeyDown={(event) => {
                    const offsets: Record<string, [number, number]> = {
                        ArrowLeft: [-1, 0],
                        ArrowRight: [1, 0],
                        ArrowUp: [0, -1],
                        ArrowDown: [0, 1]
                    }
                    const offset = offsets[event.key]
                    if (!offset) return
                    event.preventDefault()
                    event.stopPropagation()
                    const step = event.shiftKey ? 10 : 1
                    onChange({...item, ...resizeRectangle(item, direction, offset[0] * step, offset[1] * step)})
                }}/>
            ))}
            {resizing && <span className="workshop-resize-size"
                               style={{"--canvas-ui-scale": screenScale} as CSSProperties}>{Math.round(item.width)} × {Math.round(item.height)}</span>}
            {rotating && <span className="workshop-rotation-angle"
                              style={{"--canvas-ui-scale": screenScale} as CSSProperties}>{Math.round(rotationAngle)}°</span>}
        </section>
    )
}

const resizeHandles: { direction: ResizeDirection; label: string }[] = [
    {direction: "nw", label: "top left"}, {direction: "ne", label: "top right"},
    {direction: "sw", label: "bottom left"}, {direction: "se", label: "bottom right"},
]

function restoreTextSelection(root: HTMLElement, start: number, end: number) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    let cursor = 0
    let startNode: Node | undefined
    let endNode: Node | undefined
    let startOffset = 0
    let endOffset = 0
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const length = node.textContent?.length ?? 0
        if (!startNode && start <= cursor + length) {
            startNode = node;
            startOffset = start - cursor
        }
        if (end <= cursor + length) {
            endNode = node;
            endOffset = end - cursor;
            break
        }
        cursor += length
    }
    if (!startNode || !endNode) return
    const range = document.createRange()
    range.setStart(startNode, startOffset)
    range.setEnd(endNode, endOffset)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
}

function textSelectionOffsets(root: HTMLElement, range: Range) {
    if (!root.contains(range.commonAncestorContainer)) return undefined
    const before = range.cloneRange()
    before.selectNodeContents(root)
    before.setEnd(range.startContainer, range.startOffset)
    const start = before.toString().length
    return {start, end: start + range.toString().length}
}

function noteTextCss(style: CanvasItem["noteHeaderStyle"], fillColor: string): CSSProperties {
    return {
        color: style.textColor === "auto" ? shapeTextColor(fillColor) : style.textColor,
        fontFamily: shapeFontStack(style.fontFamily),
        fontSize: style.fontSize,
        fontWeight: style.bold ? 700 : 400,
        fontStyle: style.italic ? "italic" : "normal",
        textDecoration: [style.underline ? "underline" : "", style.strikethrough ? "line-through" : ""].filter(Boolean).join(" ") || "none",
        letterSpacing: style.letterSpacing,
        lineHeight: style.lineHeight,
        textIndent: style.textIndent,
        textAlign: style.textAlign,
    }
}
