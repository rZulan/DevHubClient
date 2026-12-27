import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {useDeferredValue, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent} from "react"
import {Tabs} from "radix-ui"
import {Check, ChevronDown, ChevronRight, ChevronUp, Database, FileCode, Palette, Plus, Search, X} from "lucide-react"
import {Button} from "@/components/ui/button"
import {DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem} from "@/components/ui/dropdown-menu"
import {ErdPanel} from "./erd-panel"
import {erdSql, type ErdDocument} from "./tool-documents"
import {prepareErdSql} from "./erd-sql-editor"
import {NoteCodeTokens} from "./note-code-highlight"
import {useCodeEditorScroll} from "./use-code-editor-scroll"
import {useNoteCodeHighlight} from "./use-note-code-highlight"
import {loadNoteCodeOptions, noteCodeTheme} from "./shiki-highlighter"
import "./erd-schema-sidebar.css"

type SqlDraft = {source: string; base: string}
const sqlThemeStorageKey = "devhub.erd.sql-theme"
const sqlEditorMaxLength = 4_000_000
const sqlMatchHighlight = "erd-sql-match"
const sqlExample = 'CREATE TABLE "users" (\n  "id" UUID NOT NULL PRIMARY KEY\n);'

export function ErdSchemaSidebar({document, canEdit, compact, collapsed, onToggle, selectedIds, onSelect, onAddTable, onApply, schemaIssues}: {
    document: ErdDocument; canEdit: boolean; compact: boolean; collapsed: boolean; onToggle: () => void; selectedIds: string[];
    onSelect: (id: string) => void; onAddTable: () => void; onApply: (document: ErdDocument) => void; schemaIssues: string[]
}) {
    const [tab, setTab] = useState("sql"), [width, setWidth] = useState(360)
    const drag = useRef<{x: number; width: number} | null>(null)
    const [draft, setDraft] = useState<SqlDraft | null>(null)
    const [error, setError] = useState(""), [notice, setNotice] = useState("")
    const [sqlTheme, setSqlTheme] = useState(() => {
        try {return localStorage.getItem(sqlThemeStorageKey) || noteCodeTheme.id}
        catch {return noteCodeTheme.id}
    })
    const generated = useMemo(() => {
        try {return {source: erdSql(document), error: ""}}
        catch (failure) {return {source: "", error: failure instanceof Error ? failure.message : "Resolve the schema issues to generate SQL."}}
    }, [document])
    const version = generated.error ? JSON.stringify({dialect: document.dialect, tables: document.tables.map(({x: _x, y: _y, ...table}) => table), relationships: document.relationships}) : generated.source
    const dirty = !!draft, stale = !!draft && draft.base !== version
    const source = draft?.source ?? generated.source
    const example = !dirty && !source ? sqlExample : undefined
    const resizeLimit = () => Math.min(640, Math.floor(window.innerWidth / 2))
    const resize = (next: number) => setWidth(Math.max(280, Math.min(resizeLimit(), next)))

    useEffect(() => {
        if (!dirty) return
        const leaving = (event: BeforeUnloadEvent) => event.preventDefault()
        window.addEventListener("beforeunload", leaving)
        return () => window.removeEventListener("beforeunload", leaving)
    }, [dirty])

    function change(next: string) {
        setDraft(next === generated.source ? null : {source: next, base: draft?.base ?? version})
        setError(""); setNotice("")
    }
    function apply() {
        if (!canEdit || !draft || stale) return
        setError(""); setNotice("")
        try {
            const {document: next} = prepareErdSql(source, document)
            onApply(next)
            setDraft(null)
            setNotice(`Applied SQL · ${next.tables.length} ${next.tables.length === 1 ? "table" : "tables"}`)
        } catch (failure) {setError(failure instanceof Error ? failure.message : "Could not apply SQL.")}
    }
    function useDiagramSql() {setDraft(null); setError(""); setNotice("")}
    function changeSqlTheme(theme: string) {
        setSqlTheme(theme)
        try {localStorage.setItem(sqlThemeStorageKey, theme)} catch { /* Keep the selection for this session when storage is unavailable. */ }
    }

    return <Tabs.Root className="erd-schema-tabs" value={tab} onValueChange={setTab}>
        <ErdPanel side="left" title="Schema" className="erd-schema-sidebar" style={{"--erd-sidebar-width": `${width}px`} as CSSProperties} compact={compact} collapsed={collapsed} onToggle={onToggle}
            heading={<Tabs.List className="erd-schema-tab-list" aria-label="Schema views">
                <Tabs.Trigger value="sql" aria-description={dirty ? "Unapplied SQL changes" : undefined}>
                    <FileCode aria-hidden="true"/>SQL{dirty && <span className="erd-schema-draft-dot" aria-hidden="true"/>}
                </Tabs.Trigger>
                <Tabs.Trigger value="tables">
                    <Database aria-hidden="true"/>Tables<span className="erd-schema-table-count">{document.tables.length}</span>
                </Tabs.Trigger>
            </Tabs.List>}>
            <Tabs.Content value="tables" className="erd-schema-tab erd-schema-tables">
                {!!schemaIssues.length && <details className="erd-schema-issues"><summary>{schemaIssues.length} SQL export {schemaIssues.length === 1 ? "issue" : "issues"}</summary><ul>{schemaIssues.map(issue => <li key={issue}>{issue}</li>)}</ul></details>}
                <div className="tool-layer-list erd-schema-table-list">{document.tables.map(table => <button type="button" className={selectedIds.includes(table.id) ? "active" : ""} key={table.id} onClick={() => onSelect(table.id)}><span>{table.name}</span><small>{table.fields.length}</small></button>)}</div>
                <footer className="erd-schema-table-actions"><Button size="sm" variant="secondary" disabled={!canEdit || document.tables.length >= 500} onClick={onAddTable}><Plus/>Add Table</Button></footer>
            </Tabs.Content>
            <Tabs.Content value="sql" className="erd-schema-tab erd-schema-code">
                {stale && <WorkshopToast variant="warning">The diagram changed. Your SQL draft is kept. <button type="button" onClick={useDiagramSql}>Use current diagram SQL</button></WorkshopToast>}
                {generated.error && !dirty && <WorkshopToast variant="error">{generated.error}</WorkshopToast>}
                <SqlSourceEditor source={source} example={example} theme={sqlTheme} onThemeChange={changeSqlTheme} readOnly={!canEdit} onChange={change} onApply={apply}/>
                {error && <WorkshopToast variant="error" onDismiss={() => setError("")}>{error}</WorkshopToast>}
                {notice && <WorkshopToast variant="success" onDismiss={() => setNotice("")}>{notice}</WorkshopToast>}
                <footer className="erd-schema-table-actions">
                    {example && <p className="erd-schema-example-label">Example SQL</p>}
                    <Button size="sm" disabled={!canEdit || !dirty || stale} onClick={apply}><Check/>Apply SQL</Button>
                </footer>
            </Tabs.Content>
        <div className="erd-schema-resizer" role="separator" tabIndex={0} aria-label="Resize schema sidebar" aria-orientation="vertical" aria-valuemin={280} aria-valuemax={resizeLimit()} aria-valuenow={Math.min(width, resizeLimit())}
            onPointerDown={event => {if (event.button !== 0) return; event.preventDefault(); drag.current = {x: event.clientX, width: event.currentTarget.closest("aside")!.getBoundingClientRect().width}; event.currentTarget.setPointerCapture(event.pointerId)}}
            onPointerMove={event => {if (drag.current) resize(drag.current.width + event.clientX - drag.current.x)}}
            onPointerUp={event => {drag.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)}}
            onPointerCancel={() => {drag.current = null}} onLostPointerCapture={() => {drag.current = null}}
            onKeyDown={event => {if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return; event.preventDefault(); resize(event.key === "Home" ? 280 : event.key === "End" ? resizeLimit() : width + (event.key === "ArrowRight" ? 24 : -24))}}/>
        </ErdPanel>
    </Tabs.Root>
}

function SqlSourceEditor({source, example, theme, onThemeChange, readOnly, onChange, onApply}: {source: string; example?: string; theme: string; onThemeChange: (theme: string) => void; readOnly: boolean; onChange: (source: string) => void; onApply: () => void}) {
    const {textarea, viewport, highlighted, onScroll} = useCodeEditorScroll()
    const caret = useRef<number | null>(null)
    const findInput = useRef<HTMLInputElement>(null)
    const [searchMode, setSearchMode] = useState<"find" | "replace" | null>(null)
    const [query, setQuery] = useState(""), [replacement, setReplacement] = useState("")
    const [searchOffset, setSearchOffset] = useState(0)
    const [themes, setThemes] = useState<Awaited<ReturnType<typeof loadNoteCodeOptions>>["themes"] | null>(null)
    const [themeLoadError, setThemeLoadError] = useState(false)
    const visibleSource = example ?? source
    const deferred = useDeferredValue(visibleSource)
    const selectedTheme = themes && !themes.some(item => item.id === theme) ? noteCodeTheme.id : theme
    const {tokens, palette} = useNoteCodeHighlight(deferred, visibleSource.length > 100_000 ? undefined : "sql", selectedTheme)
    const visibleTokens = deferred === visibleSource ? tokens : null
    const pattern = useMemo(() => searchMode && query ? new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi") : null, [query, searchMode])
    const matches = useMemo(() => pattern ? Array.from(source.matchAll(pattern), match => match.index) : [], [pattern, source])
    const following = useMemo(() => matches.findIndex(offset => offset >= searchOffset), [matches, searchOffset])
    const active = following < 0 ? 0 : following
    const matchStart = matches[active]
    const replacing = searchMode === "replace" && !readOnly
    const lengthDelta = replacement.length - query.length
    const canReplace = matches.length > 0 && source.length + lengthDelta <= sqlEditorMaxLength
    const canReplaceAll = matches.length > 0 && source.length + lengthDelta * matches.length <= sqlEditorMaxLength
    useEffect(() => {
        let current = true
        void loadNoteCodeOptions().then(options => {if (current) setThemes(options.themes)}, () => {if (current) setThemeLoadError(true)})
        return () => {current = false}
    }, [])
    useEffect(() => {
        if (caret.current !== null && textarea.current) {textarea.current.setSelectionRange(caret.current, caret.current); caret.current = null}
    }, [source, textarea])

    useLayoutEffect(() => {
        if (searchMode) {
            findInput.current?.focus({preventScroll: true})
            findInput.current?.select()
        }
    }, [searchMode])

    useLayoutEffect(() => {
        const input = textarea.current, code = highlighted.current
        if (matchStart === undefined || !input || !code) return
        const range = sqlMatchRange(code, matchStart, matchStart + query.length)
        if (!range) return
        if (document.activeElement !== input) revealSqlMatch(input, code, range)
        if (typeof Highlight === "undefined" || !CSS.highlights) return
        CSS.highlights.set(sqlMatchHighlight, new Highlight(range))
        return () => {CSS.highlights.delete(sqlMatchHighlight)}
    }, [highlighted, matchStart, query.length, source, textarea, visibleTokens])

    function openSearch(mode: "find" | "replace") {
        const input = textarea.current
        if (!searchMode && input) {
            const selected = source.slice(input.selectionStart, input.selectionEnd)
            if (selected && !/[\r\n]/.test(selected)) setQuery(selected)
            setSearchOffset(input.selectionStart)
        }
        setSearchMode(readOnly ? "find" : mode)
        findInput.current?.focus({preventScroll: true})
        findInput.current?.select()
    }

    function closeSearch() {
        setSearchMode(null)
        textarea.current?.focus({preventScroll: true})
        if (matchStart !== undefined) textarea.current?.setSelectionRange(matchStart, matchStart + query.length)
    }

    function moveMatch(direction: number) {
        if (matches.length) setSearchOffset(matches[(active + direction + matches.length) % matches.length])
    }

    function replaceMatch() {
        if (readOnly || !canReplace || matchStart === undefined) return
        setSearchOffset(matchStart + replacement.length)
        onChange(source.slice(0, matchStart) + replacement + source.slice(matchStart + query.length))
    }

    function replaceAll() {
        if (readOnly || !canReplaceAll || !pattern) return
        onChange(source.replace(pattern, () => replacement))
    }

    const findShortcut = useEffectEvent((event: HTMLElementEventMap["keydown"]) => {
        if (event.defaultPrevented || event.isComposing || !textarea.current?.getClientRects().length) return
        const key = event.key.toLowerCase()
        if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && (key === "f" || key === "h")) {
            event.preventDefault()
            event.stopPropagation()
            openSearch(key === "h" ? "replace" : "find")
        }
    })
    useEffect(() => {
        const sidebar = textarea.current?.closest<HTMLElement>(".erd-schema-sidebar")
        if (!sidebar) return
        const handleKey = (event: HTMLElementEventMap["keydown"]) => findShortcut(event)
        sidebar.addEventListener("keydown", handleKey)
        return () => sidebar.removeEventListener("keydown", handleKey)
    }, [textarea])

    function closeOnEscape(event: KeyboardEvent<HTMLDivElement>) {
        if (event.key === "Escape" && searchMode && !event.nativeEvent.isComposing && event.currentTarget.contains(event.target as Node)) {
            event.preventDefault()
            event.stopPropagation()
            closeSearch()
        }
    }
    function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
        // Keep the document's existing save shortcut available.
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") return
        if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {event.preventDefault(); event.stopPropagation(); onApply()}
        if (event.key === "Tab" && !event.shiftKey && !readOnly) {
            event.preventDefault()
            const {selectionStart: start, selectionEnd: end} = event.currentTarget
            caret.current = start + 2; onChange(source.slice(0, start) + "  " + source.slice(end))
        }
    }
    return <>
        {themeLoadError && <WorkshopToast variant="info">Editor themes could not load. Your SQL is still available.</WorkshopToast>}
        <div className="erd-sql-editor" data-handles-escape={searchMode ? "" : undefined} onKeyDown={closeOnEscape}>
            {searchMode && <div className="erd-sql-find" role="group" aria-label={replacing ? "Find and replace SQL" : "Find in SQL"}>
                <div className="erd-sql-find-row">
                    {!readOnly && <Button type="button" size="icon-sm" variant="ghost" aria-label={replacing ? "Hide replace" : "Show replace"}
                        aria-expanded={replacing} onClick={() => openSearch(replacing ? "find" : "replace")}>{replacing ? <ChevronDown/> : <ChevronRight/>}</Button>}
                    <input ref={findInput} aria-label="Find text" placeholder="Find" value={query} spellCheck={false} onChange={event => setQuery(event.target.value)}
                        onKeyDown={event => {if (event.key === "Enter" && !event.nativeEvent.isComposing) {event.preventDefault(); moveMatch(event.shiftKey ? -1 : 1)}}}/>
                    <output aria-live="polite">{query && (matches.length ? `${active + 1} of ${matches.length}` : "No matches")}</output>
                    <Button type="button" size="icon-sm" variant="ghost" aria-label="Previous match" disabled={!matches.length} onClick={() => moveMatch(-1)}><ChevronUp/></Button>
                    <Button type="button" size="icon-sm" variant="ghost" aria-label="Next match" disabled={!matches.length} onClick={() => moveMatch(1)}><ChevronDown/></Button>
                    <Button type="button" size="icon-sm" variant="ghost" aria-label="Close find" onClick={closeSearch}><X/></Button>
                </div>
                {replacing && <div className="erd-sql-find-row">
                    <input aria-label="Replacement text" placeholder="Replace with" value={replacement} spellCheck={false} onChange={event => setReplacement(event.target.value)}
                        onKeyDown={event => {if (event.key === "Enter" && !event.nativeEvent.isComposing) {event.preventDefault(); replaceMatch()}}}/>
                    <Button type="button" size="sm" variant="secondary" disabled={!canReplace} onClick={replaceMatch}>Replace</Button>
                    <Button type="button" size="sm" variant="secondary" disabled={!canReplaceAll} onClick={replaceAll}>Replace all</Button>
                </div>}
                {replacing && matches.length > 0 && !canReplaceAll && <p role="status">Replacing {canReplace ? "all matches" : "this match"} would exceed the editor limit.</p>}
            </div>}
            <div className="erd-sql-source" data-theme={palette.id} style={{background: palette.background, color: palette.foreground, colorScheme: palette.type, "--erd-sql-ink": palette.foreground, "--erd-sql-paper": palette.background} as CSSProperties}>
                <Button type="button" className="erd-sql-find-button" size="icon-sm" variant="ghost" aria-label="Find in SQL" aria-keyshortcuts="Control+F Meta+F" aria-expanded={!!searchMode}
                    data-tooltip="Find in SQL (Ctrl+F)" onClick={() => openSearch("find")}><Search/></Button>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild><button type="button" className="erd-sql-theme-button" aria-label="SQL editor theme" data-tooltip={`Theme: ${palette.label}`} disabled={!themes}><Palette size={16}/></button></DropdownMenuTrigger>
                    <DropdownMenuContent className="erd-sql-theme-menu" align="end">
                        <DropdownMenuLabel>Editor theme</DropdownMenuLabel>
                        <DropdownMenuRadioGroup value={selectedTheme} onValueChange={onThemeChange}>
                            {themes?.map(item => <DropdownMenuRadioItem key={item.id} value={item.id}>{item.label}</DropdownMenuRadioItem>)}
                        </DropdownMenuRadioGroup>
                    </DropdownMenuContent>
                </DropdownMenu>
                <pre ref={viewport} aria-hidden="true"><code ref={highlighted}><NoteCodeTokens tokens={visibleTokens} source={visibleSource}/>{"\n"}</code></pre>
                <textarea ref={textarea} aria-label="SQL schema" readOnly={readOnly} value={source} placeholder={example} spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" maxLength={sqlEditorMaxLength} onKeyDown={keyDown}
                    onChange={event => onChange(event.target.value)} onScroll={onScroll}/>
            </div>
        </div>
    </>
}

function sqlMatchRange(code: HTMLElement, start: number, end: number) {
    const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT)
    const range = document.createRange()
    let offset = 0
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const next = offset + (node.textContent?.length ?? 0)
        if (start >= offset && start < next) range.setStart(node, start - offset)
        if (end > offset && end <= next) {
            range.setEnd(node, end - offset)
            return range
        }
        offset = next
    }
}

function revealSqlMatch(input: HTMLTextAreaElement, code: HTMLElement, range: Range) {
    const match = range.getBoundingClientRect(), origin = code.getBoundingClientRect()
    const style = getComputedStyle(input)
    const left = match.left - origin.left + parseFloat(style.paddingLeft)
    const top = match.top - origin.top + parseFloat(style.paddingTop)
    if (top < input.scrollTop || top + match.height > input.scrollTop + input.clientHeight) {
        input.scrollTop = top - (input.clientHeight - match.height) / 2
    }
    if (left < input.scrollLeft || left + match.width > input.scrollLeft + input.clientWidth) {
        input.scrollLeft = left - parseFloat(style.paddingLeft)
    }
}
