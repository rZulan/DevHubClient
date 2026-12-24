import {useId, useRef, useState, type ReactNode} from "react"
import {Check, ChevronDown, ListFilter, MousePointer2, Plus, Search, Shapes, Type, X} from "lucide-react"
import {type ShapePreset, shapePresets} from "../shape-catalog"
import {prioritizedUmlPresets, umlTypes, type UmlType} from "../uml-catalog"
import {normalizeCanvasItem} from "../shape-clipboard"
import {WorkshopSelect} from "../workshop-select"
import {ShapeGeometry} from "./shape-geometry"
import "./shape-selector.css"

const umlShapeCategoryKey = "devhub:uml:shape-library-category"

function PresetPreview({preset}: {preset: ShapePreset}) {
    // Fit the original geometry into the thumbnail instead of reshaping it to fit.
    const square = ["ellipse", "triangle", "pentagon", "hexagon", "star", "diamond"].includes(preset.kind)
    const width = preset.changes?.width ?? (square ? 160 : 200)
    const height = preset.changes?.height ?? (square ? 160 : 120)
    const scale = Math.min(30 / width, 26 / height)
    return <span className="shape-library-artboard" aria-hidden="true">
        <span className="shape-library-art" style={{width: width * scale, height: height * scale}}>
            {preset.kind === "text" ? <Type/> : preset.id === "waterfall" ? <svg viewBox="0 0 64 44" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 4h24v10H4z M20 17h24v10H20z M36 30h24v10H36z"/>
            </svg> : preset.id === "erd" ? <svg viewBox="0 0 64 44" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M2 6h20v32H2z M42 6h20v32H42z M2 15h20 M42 15h20 M22 22h20"/>
            </svg> : preset.changes?.umlSymbol === "constraint" ? <span className="shape-library-constraint">{ "{…}" }</span> :
                <ShapeGeometry preview item={normalizeCanvasItem({
                    kind: preset.kind,
                    umlSymbol: preset.changes?.umlSymbol,
                    width, height,
                    outlineWidth: 1.5 / scale,
                    outlineColor: "currentColor",
                    outlineStyle: preset.changes?.outlineStyle ?? "solid",
                    appearance: "outlined",
                    cornerRadius: preset.changes?.cornerRadius ?? 0
                })}/>}
        </span>
    </span>
}

export function ShapeSelector({onAdd, onClose, headerLeading, headerTitle, headerAction, umlType, allowDrag = umlType !== undefined}: {
    onAdd: (preset: ShapePreset) => void;
    onClose?: () => void;
    headerLeading?: ReactNode;
    headerTitle?: ReactNode;
    headerAction?: ReactNode;
    umlType?: UmlType | null
    allowDrag?: boolean
}) {
    const isUml = umlType !== undefined
    const preferred = umlTypes.find(type => type.id === umlType)?.label
    const presets = isUml ? prioritizedUmlPresets(umlType) : shapePresets
    const categories = [...new Set(presets.map(preset => preset.category))]
    const [query, setQuery] = useState("")
    const [category, setCategory] = useState(() => {
        if (isUml) {
            try {
                const saved = localStorage.getItem(umlShapeCategoryKey)
                if (saved === "all" || (saved !== null && categories.includes(saved))) return saved
            } catch { /* Use the diagram's preferred category when storage is unavailable. */ }
        }
        return preferred ?? "all"
    })
    const [notice, setNotice] = useState("")
    const search = useRef<HTMLInputElement>(null)
    const content = useRef<HTMLDivElement>(null)
    const resultsId = useId()
    const term = query.trim().toLowerCase()
    // Searching the whole library keeps symbols discoverable across diagram types.
    const matches = presets.filter(preset => (term || category === "all" || preset.category === category)
        && `${preset.label} ${preset.category}`.toLowerCase().includes(term))
    const sections = categories.map(name => ({name, shapes: matches.filter(preset => preset.category === name)}))
        .filter(section => section.shapes.length)

    function updateCategory(value: string) {
        setCategory(value)
        if (isUml) {
            try {localStorage.setItem(umlShapeCategoryKey, value)}
            catch { /* Keep the selection for this session when storage is unavailable. */ }
        }
    }

    function updateSearch(value: string) {
        setQuery(value)
        content.current?.scrollTo(0, 0)
    }

    function clearSearch() {
        updateSearch("")
        search.current?.focus()
    }

    const categoryPicker = <WorkshopSelect aria-label="Shape category" className="shape-library-category-trigger" menuClassName="shape-library-category-menu"
        triggerIcon={isUml ? <><ListFilter aria-hidden="true"/><ChevronDown className="shape-library-category-chevron" aria-hidden="true"/></> : undefined}
        value={term ? "all" : category} onValueChange={value => {updateCategory(value); updateSearch("")}}>
        <option value="all">All categories</option>
        {categories.map(name => <option key={name} value={name}>{name}</option>)}
    </WorkshopSelect>

    return <aside aria-label="Shape selector" className="workshop-shape-menu workshop-shape-library"
        onPointerDown={event => event.stopPropagation()} onWheel={event => event.stopPropagation()}
        onKeyDown={event => {
            event.stopPropagation()
            if (event.key === "Escape" && !event.defaultPrevented && event.currentTarget.contains(event.target as Node)) {
                if (query) clearSearch()
                else onClose?.()
            }
        }}>
        <header className="shape-library-header">
            {headerLeading}
            <div>{headerTitle ?? <><Shapes aria-hidden="true"/><strong>Shapes</strong></>}</div>
            {headerAction ?? (onClose && <button className="shape-library-close" type="button" aria-label="Close shapes" data-tooltip="Close · Esc" onClick={onClose}><X/></button>)}
        </header>
        <div className="shape-library-tools">
            <div className="shape-library-search">
                <Search aria-hidden="true"/>
                <input ref={search} aria-label="Search shapes" aria-controls={resultsId} placeholder="Search shapes…" value={query}
                    onChange={event => updateSearch(event.target.value)}/>
                {query && <button className="shape-library-clear" type="button" aria-label="Clear search" onClick={clearSearch}><X/></button>}
                {isUml && categoryPicker}
            </div>
            {!isUml && <div className="shape-library-browse">
                <div className="shape-library-category">
                    {categoryPicker}
                    <ListFilter className="shape-library-filter-icon" aria-hidden="true"/>
                </div>
                <span className="shape-library-count" role="status">{matches.length} {matches.length === 1 ? "shape" : "shapes"}</span>
            </div>}
        </div>
        <div ref={content} id={resultsId} className="shape-library-content" role="region" aria-label="Available shapes">
            {sections.map(({name, shapes}) => <section className="shape-library-section" key={name}>
                {sections.length > 1 && <h3 className="shape-library-section-heading">{name}</h3>}
                <div className="shape-library-grid">{shapes.map(preset =>
                    <button className="shape-library-card" type="button" key={preset.id} aria-label={"Add " + preset.label.toLowerCase()}
                        data-tooltip={isUml ? preset.label : `${preset.label} · Click to add${allowDrag ? " or drag to canvas" : ""}`} draggable={allowDrag}
                        onDragStart={event => {event.dataTransfer.setData("application/x-zevont-uml-preset", preset.id); event.dataTransfer.effectAllowed = "copy"}}
                        onClick={() => {onAdd(preset); setNotice(preset.kind === "arrow" && isUml ? `${preset.label} connector selected` : `${preset.label} added to canvas`)}}>
                        <PresetPreview preset={preset}/>
                        {!isUml && <><span className="shape-library-name">{preset.label}</span>
                            <Plus className="shape-library-add" aria-hidden="true"/></>}
                    </button>)}</div>
            </section>)}
            {matches.length === 0 && <div className="shape-library-empty"><Search aria-hidden="true"/><strong>No shapes found</strong>
                <button type="button" onClick={() => {updateCategory("all"); clearSearch()}}>Browse all shapes</button>
            </div>}
        </div>
        {isUml ? <span className="sr-only" role="status">{notice}</span>
            : <footer className="shape-library-footer">{notice ? <Check aria-hidden="true"/> : <MousePointer2 aria-hidden="true"/>}<span aria-live="polite">{notice || (allowDrag ? "Click to add or drag to place" : "Click a shape to add it")}</span>{onClose && <kbd>Esc</kbd>}</footer>}
    </aside>
}
