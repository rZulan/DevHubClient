import {WorkshopSkeleton} from "@/features/workshop/workshop-skeleton"
import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode} from "react"
import {skipToken} from "@reduxjs/toolkit/query"
import {Link, useNavigate} from "react-router-dom"
import {ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight, Link2, Pencil, Plus, Search, Trash2, Workflow} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {Input} from "@/components/ui/input"
import {WorkshopSelect} from "../workshop-select"
import {WorkshopPanelResizer} from "../workshop-panel-resizer"
import {useConnectionAccessQuery, useConnectionCatalogQuery, useConnectionNodesQuery, useDeleteConnectionMutation, useListConnectionsQuery, useSaveConnectionMutation, useValidateConnectionMutation, type ConnectionAnchor, type ConnectionCapability, type ConnectionDefinition, type ConnectionDraft, type ConnectionNode, type ConnectionScope, type ConnectionValidation} from "./connections-api"
import {ConnectionEditor} from "./connection-editor"
import {ConnectionGraph} from "./connection-graph"
import {overviewGraph, previewGraph} from "./connection-graph-layout"
import {projectConnectionGraph, type ProjectMapSelection} from "./connection-project-graph"
import {connectionError} from "./connection-errors"
import {ConnectionLoadError} from "./connection-load-error"
import {useGetToolDocumentQuery} from "../tool-documents-api"
import {anchorNode, connectionNodeLink, connectionPageLink, findCapability, findNode, isSdlcTodoConnected, newConnectionDraft, nodeKey, sameNode, sdlcTodoConnection, todoCalendarConnection, type ConnectionSummary} from "./connections-model"
import {TodoCalendarConnectionSettings} from "./todo-calendar-connection-settings"
import "./connections.css"
import "./connection-dialog.css"

export type ConnectionCarry = {draft: ConnectionDraft; projectId: string}
export type ConnectionPanelView = {id: "catalog" | "runs"; content: ReactNode}

const validationLabels = {ready: "Conditions pass", "conditions-unmet": "Conditions do not pass", "condition-unavailable": "Condition unavailable"}
const connectionStateLabels = {enabled: "Enabled", triggered: "Triggered once", paused: "Paused", draft: "Draft", removed: "Removed"}
const connectionPanelMaximum = 480
const connectionCanvasMinimum = 320
const connectionPageSize = 20

type ConnectionState = keyof typeof connectionStateLabels
type ConnectionIndexRow = {connection: ConnectionSummary; state: ConnectionState; builtIn: boolean}

function connectionState({rules, triggeredRuleIds}: ConnectionDefinition): ConnectionState {
    if (rules.some(rule => rule.enabled && !(rule.runOnce && triggeredRuleIds?.includes(rule.id)))) return "enabled"
    if (triggeredRuleIds?.length) return "triggered"
    return rules.length ? "paused" : "draft"
}

function DraftValidation({result, draft, catalog}: {result: ConnectionValidation; draft: ConnectionDraft; catalog: ConnectionCapability[]}) {
    return <section className="connection-notice connection-validation-result" aria-live="polite">
        <h3>Draft check</h3>
        {result.rules.length === 0 && <p>The selected nodes are valid. Add a rule to check its conditions.</p>}
        {result.rules.map(rule => <div key={rule.ruleId}>
            <strong>{draft.rules.find(item => item.id === rule.ruleId)?.title ?? "Rule"}</strong>{" · "}{validationLabels[rule.status]}
            {rule.conditions.length > 0 && <ul>{rule.conditions.map((condition, index) => {
                const node = findNode(draft.nodes, condition.node)
                const check = findCapability(catalog, condition.node)?.conditionChoices.find(choice => choice.kind === condition.kind)
                return <li key={index}>{node?.label ?? "Unavailable node"} · {check?.label ?? condition.kind} · {condition.passed === null ? "Unavailable" : condition.passed ? "Passed" : "Failed"}{condition.detail && ` · ${condition.detail}`}</li>
            })}</ul>}
        </div>)}
    </section>
}

function ConnectionIndexResults({rows, selectedId, onOpen}: {
    rows: ConnectionIndexRow[]; selectedId: string | null
    onOpen: (id: string, builtIn: boolean, trigger: HTMLButtonElement) => void
}) {
    const [visibleCount, setVisibleCount] = useState(connectionPageSize)
    const results = useRef<HTMLDivElement>(null)
    const nextPage = useRef<HTMLDivElement>(null)
    const hasMore = visibleCount < rows.length
    const canObserve = typeof IntersectionObserver !== "undefined"

    useEffect(() => {
        const root = results.current
        const target = nextPage.current
        if (!canObserve || !hasMore || !root || !target) return
        const observer = new IntersectionObserver(([entry]) => {
            if (!entry.isIntersecting || !root.clientHeight) return
            observer.disconnect()
            setVisibleCount(visibleCount + connectionPageSize)
        }, {root, rootMargin: "0px 0px 120px"})
        observer.observe(target)
        return () => observer.disconnect()
    }, [canObserve, hasMore, visibleCount])

    return <div ref={results} className="connection-index-results" role="region" aria-label="Connection results" tabIndex={0}>
        {rows.length ? <ul className="connection-index-list" aria-label="Project connections">
            {rows.slice(0, visibleCount).map(({connection, state, builtIn}) => {
                const details = builtIn ? "Built-in" : connection.nodes.map(node => node.label).join(" · ")
                return <li key={connection.id}>
                    <button type="button" aria-pressed={selectedId === connection.id} onClick={event => onOpen(connection.id, builtIn, event.currentTarget)}>
                        <span className="connection-index-icon" data-builtin={builtIn} aria-hidden="true">
                            {builtIn ? <Link2/> : <Workflow/>}
                        </span>
                        <span className="connection-index-label">
                            <strong title={connection.title}>{connection.title}</strong>
                            <small title={details}>{details}</small>
                        </span>
                        <span className="connection-index-status" data-status={state}>{connectionStateLabels[state]}</span>
                    </button>
                </li>
            })}
        </ul> : <p className="connection-muted" role="status">No matching connections.</p>}
        {hasMore && (canObserve ? <div ref={nextPage} className="h-px" aria-hidden="true"/> :
            <Button type="button" size="sm" variant="ghost" onClick={() => setVisibleCount(visibleCount + connectionPageSize)}>Load more connections</Button>)}
    </div>
}

function ConnectionMapPanel({navigation, view, children}: {navigation?: ReactNode; view?: ConnectionPanelView; children: ReactNode}) {
    const viewId = view?.id
    const [panel, setPanel] = useState(() => ({viewId, expanded: !!viewId || !window.matchMedia("(max-width: 640px)").matches}))
    const expanded = panel.viewId !== viewId && viewId ? true : panel.expanded
    if (panel.viewId !== viewId) setPanel({viewId, expanded})
    const panelId = useId()
    const minimumSize = useRef<HTMLDivElement>(null)
    const [limits, setLimits] = useState<{minimum: number; maximum: number}>()
    const [requestedWidth, setRequestedWidth] = useState<number>()

    useLayoutEffect(() => {
        const baseline = minimumSize.current
        const map = baseline?.closest(".connections-page-map")
        if (!baseline || !map) return

        const measure = () => {
            const minimum = baseline.getBoundingClientRect().width
            const maximum = Math.max(minimum, Math.min(connectionPanelMaximum, map.clientWidth - connectionCanvasMinimum))
            setLimits(current => current?.minimum === minimum && current.maximum === maximum ? current : {minimum, maximum})
        }
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(baseline)
        observer.observe(map)
        return () => observer.disconnect()
    }, [])

    const width = limits && Math.max(limits.minimum, Math.min(limits.maximum, requestedWidth ?? limits.minimum))

    return <aside className="connection-map-panel" aria-label="Connections panel" data-expanded={expanded}
        style={expanded && requestedWidth !== undefined ? {inlineSize: width} : undefined}>
        <div className="connection-map-panel-minimum" ref={minimumSize} aria-hidden="true"/>
        <Button type="button" className="connection-map-panel-toggle" variant="ghost" size="icon"
            aria-controls={panelId} aria-expanded={expanded} aria-label={expanded ? "Hide connections panel" : "Show connections panel"}
            data-tooltip={expanded ? "Hide panel" : "Show connections"} onClick={() => setPanel({viewId, expanded: !expanded})}>
            {expanded ? <ChevronLeft aria-hidden="true"/> : <ChevronRight aria-hidden="true"/>}
        </Button>
        {!expanded && <span className="connection-map-panel-label" aria-hidden="true">Connections</span>}
        <div id={panelId} className="connection-map-panel-content" hidden={!expanded}>
            {navigation}
            {view ? <div key={view.id} className="connection-map-panel-view">{view.content}</div> : children}
        </div>
        {expanded && limits && width !== undefined && limits.maximum > limits.minimum &&
            <WorkshopPanelResizer side="left" label="Connections panel" width={width} {...limits}
                onResize={next => setRequestedWidth(next === limits.minimum ? undefined : next)}/>}
    </aside>
}

export function ConnectionLibrary({scope, anchor, initialDraft, selection, onSelect, onClose, todoCalendarEnabled, panelNavigation, panelView}: {
    scope: ConnectionScope; anchor?: ConnectionAnchor; initialDraft?: ConnectionDraft; selection?: string | null; todoCalendarEnabled: boolean
    onSelect?: (id: string | null) => void; onClose?: () => void; panelNavigation?: ReactNode; panelView?: ConnectionPanelView
}) {
    const navigate = useNavigate()
    const [focusedNode, setFocusedNode] = useState<ConnectionNode | null>(null)
    const [localSelection, setLocalSelection] = useState<string | null>(null)
    const selectedId = selection === undefined ? localSelection : selection
    const list = useListConnectionsQuery(scope, {refetchOnFocus: true, refetchOnMountOrArgChange: true})
    const access = useConnectionAccessQuery(scope)
    const catalog = useConnectionCatalogQuery(scope)
    const anchorLookup = useConnectionNodesQuery({...scope, kind: anchor?.kind,
        id: anchor?.id ?? undefined, parentId: anchor?.parentId ?? undefined, page: 1}, {skip: !anchor})
    const roadmapAnchor = focusedNode?.reference ?? anchor
    const showRoadmapConnection = selectedId === sdlcTodoConnection.id || !roadmapAnchor || sdlcTodoConnection.nodes.some(node => sameNode(node.reference, roadmapAnchor))
    const roadmap = useGetToolDocumentQuery(showRoadmapConnection ? {...scope, tool: "sdlc"} : skipToken,
        {refetchOnFocus: true, refetchOnMountOrArgChange: true})
    const sdlcTodoEnabled = isSdlcTodoConnected(roadmap.currentData?.document)
    const builtIns = useMemo(() => [
        ...(todoCalendarEnabled ? [todoCalendarConnection] : []),
        ...(sdlcTodoEnabled ? [sdlcTodoConnection] : []),
    ], [sdlcTodoEnabled, todoCalendarEnabled])
    const [save, saveResult] = useSaveConnectionMutation()
    const [validate, validationResult] = useValidateConnectionMutation()
    const [remove, removeResult] = useDeleteConnectionMutation()
    const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
    const [editing, setEditing] = useState<ConnectionDraft | null>(initialDraft ?? null)
    const [search, setSearch] = useState("")
    const [stateFilter, setStateFilter] = useState("")
    const [problem, setProblem] = useState("")
    const [notice, setNotice] = useState("")
    const [validation, setValidation] = useState<{draft: ConnectionDraft; result: ConnectionValidation} | null>(null)
    const [confirmRemove, setConfirmRemove] = useState(false)
    const [showEditor, setShowEditor] = useState(() => !anchor && !!initialDraft)
    const [previewRuleId, setPreviewRuleId] = useState("")
    const editorTrigger = useRef<HTMLButtonElement>(null)
    const q = useDeferredValue(search.trim().toLocaleLowerCase())
    const selectedTodoCalendar = selectedId === todoCalendarConnection.id
    const selectedSdlcTodo = sdlcTodoEnabled && selectedId === sdlcTodoConnection.id
    const selectedBuiltIn = selectedTodoCalendar ? todoCalendarConnection : selectedSdlcTodo ? sdlcTodoConnection : undefined
    const connections = useMemo(() => (list.currentData ?? []).filter(item => !anchor || item.nodes.some(node => sameNode(node.reference, anchor))),
        [list.currentData, anchor])
    const selected = list.currentData?.find(item => item.id === selectedId)
    const sourceDraft = editing ?? selected
    const liveAnchor = anchorLookup.currentData?.find(node => anchor && sameNode(node.reference, anchor))
    const draft = sourceDraft && liveAnchor ? {...sourceDraft, nodes: sourceDraft.nodes.map(node => sameNode(node.reference, liveAnchor.reference) ? liveAnchor : node)} : sourceDraft
    const writable = access.currentData?.canManage === true
    function matchesFilter(connection: ConnectionSummary, state: string) {
        return (!stateFilter || state === stateFilter) && (!q || [connection.title, ...connection.nodes.flatMap(node => [node.label, node.path])]
            .some(value => value.toLocaleLowerCase().includes(q)))
    }
    const filtered = connections.filter(connection => matchesFilter(connection, connectionState(connection)))
    const todoCalendarState = todoCalendarEnabled ? "enabled" : "removed"
    const showTodoCalendar = matchesFilter(todoCalendarConnection, todoCalendarState)
    const showSdlcTodo = sdlcTodoEnabled && matchesFilter(sdlcTodoConnection, "enabled")

    const select = useCallback((id: string | null) => {
        if (onSelect) onSelect(id)
        else setLocalSelection(id)
    }, [onSelect])
    const open = useCallback((itemId: string | null) => {
        setSelectedNodeId(null)
        setFocusedNode(null)
        setEditing(null)
        setPreviewRuleId("")
        setProblem("")
        setNotice("")
        setValidation(null)
        setConfirmRemove(false)
        select(itemId)
    }, [select])
    const clearMapSelection = useCallback(() => {
        if (selectedId) open(null)
        else setSelectedNodeId(null)
    }, [open, selectedId])
    const selectMapItem = useCallback((item: ProjectMapSelection) => {
        if ("connectionId" in item) open(item.connectionId)
        else {
            if (selectedId) open(null)
            setSelectedNodeId(item.nodeId)
        }
    }, [open, selectedId])
    const map = useMemo(() => {
        if (anchor) return null
        const connectionId = selected?.id ?? builtIns.find(connection => connection.id === selectedBuiltIn?.id)?.id
        const selection = connectionId ? {connectionId} : selectedNodeId ? {nodeId: selectedNodeId} : null
        return projectConnectionGraph([...builtIns, ...connections], selection, selectMapItem)
    }, [anchor, builtIns, connections, selected, selectedBuiltIn, selectedNodeId, selectMapItem])
    const hasMapSelection = !!selectedBuiltIn || !!selected || !!map?.vertices.some(node => node.emphasis === "selected")
    useEffect(() => {
        if (anchor || !hasMapSelection || showEditor) return
        function handleEscape(event: KeyboardEvent) {
            if (event.key !== "Escape" || event.defaultPrevented || event.repeat) return
            event.preventDefault()
            clearMapSelection()
        }
        document.addEventListener("keydown", handleEscape)
        return () => document.removeEventListener("keydown", handleEscape)
    }, [anchor, clearMapSelection, hasMapSelection, showEditor])
    function create() {
        select(null)
        setFocusedNode(null)
        setPreviewRuleId("")
        setConfirmRemove(false)
        setProblem("")
        setNotice("")
        setValidation(null)
        setEditing(newConnectionDraft(anchor))
    }
    async function saveDraft() {
        if (!draft || !sourceDraft) return
        setProblem("")
        setNotice("")
        setValidation(null)
        try {
            const saved = await save({...scope, draft: {...draft, title: draft.title.trim()}}).unwrap()
            select(saved.id)
            setEditing(null)
            setNotice("Connection saved.")
        } catch (error) {setProblem(connectionError(error, "Could not save this connection."))}
    }
    async function checkDraft() {
        if (!draft || !sourceDraft) return
        setProblem("")
        setNotice("")
        setValidation(null)
        try {setValidation({draft: sourceDraft, result: await validate({...scope, draft: {...draft, title: draft.title.trim()}}).unwrap()})}
        catch (error) {setProblem(connectionError(error, "Could not check this draft."))}
    }
    async function deleteCurrent() {
        if (!draft?.id) return
        setProblem("")
        setNotice("")
        setValidation(null)
        try {
            await remove({...scope, id: draft.id, revision: draft.revision}).unwrap()
            setEditing(null)
            setConfirmRemove(false)
            setShowEditor(false)
            select(null)
            setNotice("Connection deleted.")
        } catch (error) {setProblem(connectionError(error, "Could not delete this connection."))}
    }

    const failedQueries = [list, access, catalog].filter(query => query.isError)
    if (failedQueries.length || !list.currentData || !catalog.currentData || !access.currentData) {
        const status = failedQueries.length ? <ConnectionLoadError error={failedQueries[0].error} fallback="Could not load project connections."
            retry={() => {for (const query of failedQueries) void query.refetch()}}/>
            : <WorkshopSkeleton label="Loading connections…" layout="rows"/>
        return anchor ? status : <><ConnectionMapPanel navigation={panelNavigation} view={panelView}>
            <div className="connection-index-message">{status}</div>
        </ConnectionMapPanel></>
    }

    const capabilities = catalog.currentData
    const updateDraft = (next: ConnectionDraft) => {setEditing(next); setNotice(""); setProblem(""); setValidation(null)}
    const builtInDetails = selectedSdlcTodo ? <div className="connection-editor-footer">
        <Button asChild variant="outline"><Link to={connectionNodeLink(scope, {kind: "sdlc"})} onClick={onClose}>Open roadmap<ArrowUpRight/></Link></Button>
        <Button asChild><Link to={connectionNodeLink(scope, {kind: "todo"})} onClick={onClose}>Open TODOs<ArrowUpRight/></Link></Button>
    </div> : selectedTodoCalendar ? <TodoCalendarConnectionSettings scope={scope} enabled={todoCalendarEnabled} writable={writable}/> : null

    if (anchor) {
        const source = liveAnchor ?? anchorNode(anchor)
        const activeConnection = selectedBuiltIn ?? draft
        const hasSelection = connections.length > 0 || !!activeConnection
        const linkedBuiltIns = builtIns.filter(connection => connection.nodes.some(node => sameNode(node.reference, anchor)))
        function openConnection(id: string) {
            if (linkedBuiltIns.some(connection => connection.id === id)) {
                onClose?.()
                navigate(connectionPageLink(scope, id))
                return
            }
            if (draft?.id !== id) open(id)
            setShowEditor(true)
        }
        function editConnections() {
            const first = connections[0]
            if (!activeConnection && first) open(first.id)
            else if (!activeConnection) create()
            setShowEditor(true)
        }

        if (!showEditor || !activeConnection) {
            const label = hasSelection ? writable ? "Edit connections" : "View connections" : writable ? "New connection" : "Open Connections"
            const Icon = hasSelection ? writable ? Pencil : Link2 : writable ? Plus : ArrowUpRight
            const action = <><Icon aria-hidden="true"/><span className="connection-overview-action-label" aria-hidden="true"><span>{label}</span></span></>

            return <ConnectionGraph key="overview" title="Source graph" hideTitle
                graph={overviewGraph(source, [...linkedBuiltIns, ...connections], {open: openConnection})}
                toolbar={hasSelection || writable
                    ? <Button type="button" variant="outline" size="icon" className="connection-overview-action" aria-label={label} onClick={editConnections}>{action}</Button>
                    : <Button variant="outline" size="icon" className="connection-overview-action" asChild>
                        <Link to={connectionPageLink(scope)} aria-label={label} onClick={onClose}>{action}</Link>
                    </Button>}/>
        }

        const activeId = activeConnection.id ?? ""
        const previewSource = findNode(activeConnection.nodes, anchor) ?? activeConnection.nodes[0] ?? source
        const rule = activeConnection.rules.find(item => item.id === previewRuleId)
        const graphConnections = [...builtIns, ...list.currentData.filter(connection => connection.id !== draft?.id)]
        if (draft) graphConnections.push({...draft, id: draft.id ?? "", title: draft.title.trim() || "New connection"})
        const sidebarConnections = graphConnections.filter(connection => connection.id &&
            (connection.id === activeId || findNode(connection.nodes, (focusedNode ?? source).reference)))
        if (selectedBuiltIn && !sidebarConnections.some(connection => connection.id === activeId)) sidebarConnections.push(selectedBuiltIn)
        function selectInSidebar(id: string, node: ConnectionNode | null) {
            if (saveResult.isLoading) return
            if (id !== activeId) open(id)
            setFocusedNode(node)
        }
        const focusedGraph = focusedNode && overviewGraph(focusedNode, graphConnections, {focus: (node, matches) => {
            const connection = matches.find(item => item.id === activeId) ?? matches.find(item => !builtIns.some(builtIn => builtIn.id === item.id)) ?? matches[0]
            selectInSidebar(connection.id, node)
        }})
        return <div className="connection-dialog-workspace">
            <div className="connection-dialog-sidebar">
                <div className="connection-dialog-sidebar-heading">
                    <Button type="button" variant="ghost" size="sm" disabled={saveResult.isLoading} onClick={() => {
                        setFocusedNode(null)
                        setShowEditor(false)
                    }}><ArrowLeft/>All connections</Button>
                </div>
                <div className="connection-dialog-sidebar-body">
                    <div className="connection-dialog-picker">
                        <label className="connection-field"><span>Connection</span>
                            <WorkshopSelect aria-label="Connection" menuClassName="connection-dialog-picker-menu"
                                disabled={saveResult.isLoading} value={activeId} onValueChange={id => selectInSidebar(id, focusedNode)}>
                                {!activeId && <option value="" disabled>New connection</option>}
                                {sidebarConnections.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                            </WorkshopSelect>
                        </label>
                        {writable && <Button type="button" size="icon-sm" variant="outline" data-tooltip="New connection" aria-label="New connection"
                            disabled={!activeId || saveResult.isLoading} onClick={create}><Plus/></Button>}
                    </div>
                    {notice && <p className="connection-notice" role="status">{notice}</p>}
                    {selectedBuiltIn ? builtInDetails : draft && <fieldset className="connection-dialog-fields" disabled={saveResult.isLoading}>
                        <ConnectionEditor key={draft.id ?? "new"} scope={scope} draft={draft} catalog={capabilities} writable={writable} busy={saveResult.isLoading}
                            checking={validationResult.isLoading} problem={problem} anchor={anchor} onChange={updateDraft}
                            ruleSelection={{rule, onSelect: id => {setFocusedNode(null); setPreviewRuleId(id)}}} onSave={() => void saveDraft()} onCheck={() => void checkDraft()}/>
                    </fieldset>}
                    {draft && validation && validation.draft === sourceDraft && <DraftValidation result={validation.result} draft={draft} catalog={capabilities}/>}
                    <div className="connection-editor-footer">
                        <Button variant="ghost" size="sm" asChild><Link to={connectionPageLink(scope, activeConnection.id)} state={draft ? {draft, projectId: scope.projectId} satisfies ConnectionCarry : undefined}
                            onClick={onClose}>Open in Connections<ArrowUpRight/></Link></Button>
                        {draft?.id && <Button variant="ghost" size="sm" asChild><Link to={connectionPageLink(scope, draft.id, "runs")} onClick={onClose}>View run history</Link></Button>}
                    </div>
                </div>
            </div>
            {focusedNode && focusedGraph ? <ConnectionGraph key={nodeKey(focusedNode.reference)} title="Connections" graph={focusedGraph} centerOnRoot recenterOnDrop={false}
                toolbar={<Button type="button" variant="outline" size="sm" autoFocus onClick={() => setFocusedNode(null)}><ArrowLeft/>Back to preview</Button>}/>
                : <ConnectionGraph key={activeConnection.id ?? "new"} title={rule ? rule.title.trim() || "Rule preview" : "Connection preview"}
                graph={previewGraph(previewSource, activeConnection.nodes, capabilities, rule, saveResult.isLoading ? undefined : setFocusedNode)}
                toolbar={rule && <Button type="button" variant="outline" size="sm" onClick={() => setPreviewRuleId("")}>Show all nodes</Button>}
                message={activeConnection.nodes.length < 2 && <p>Add a node to preview its link to {previewSource.label}.</p>}
                legend={rule ? <><span data-tone="source">Trigger</span><span data-tone="condition">Condition</span><span data-tone="action">Action</span></>
                    : <><span data-tone="source">Source</span><span>{Math.max(0, activeConnection.nodes.length - 1)} linked {activeConnection.nodes.length === 2 ? "node" : "nodes"}</span></>}/>}
        </div>
    }

    if (!map) return null
    const indexRows: ConnectionIndexRow[] = [
        ...(showTodoCalendar ? [{connection: todoCalendarConnection, state: todoCalendarState, builtIn: true} as const] : []),
        ...(showSdlcTodo ? [{connection: sdlcTodoConnection, state: "enabled" as const, builtIn: true}] : []),
        ...filtered.map(connection => ({connection, state: connectionState(connection), builtIn: false})),
    ]

    return <>
        <ConnectionMapPanel navigation={panelNavigation} view={panelView}>
            <div className="connection-index">
                <div className="connection-index-controls">
                    <label className="connection-search"><Search aria-hidden="true"/><Input aria-label="Filter connections"
                        placeholder="Search connections or nodes" value={search} onChange={event => setSearch(event.target.value)}/></label>
                    <div className="connection-index-filter">
                        <select aria-label="Filter connection status" value={stateFilter} onChange={event => setStateFilter(event.target.value)}>
                            <option value="">All statuses</option>{Object.entries(connectionStateLabels).map(([state, label]) =>
                                <option key={state} value={state}>{label}</option>)}
                        </select>
                        {writable && <Button type="button" size="sm" onClick={event => {
                            editorTrigger.current = event.currentTarget
                            create()
                            setShowEditor(true)
                        }}><Plus/>New connection</Button>}
                    </div>
                </div>
                <ConnectionIndexResults key={JSON.stringify([q, stateFilter])} rows={indexRows} selectedId={selectedId} onOpen={(id, builtIn, trigger) => {
                    open(id)
                    if (builtIn) {
                        editorTrigger.current = trigger
                        setShowEditor(true)
                    }
                }}/>
            </div>
        </ConnectionMapPanel>
        {!showEditor && notice && <WorkshopToast variant="success" onDismiss={() => setNotice("")}>{notice}</WorkshopToast>}
        <ConnectionGraph graph={map} title="Project map" hideTitle recenterOnDrop={false}
            onBackgroundClick={hasMapSelection && !showEditor ? clearMapSelection : undefined}
            toolbar={(draft || hasMapSelection) && <div className="connection-map-actions">
                {hasMapSelection && <Button type="button" variant="ghost" size="sm" className="connection-map-clear-selection"
                    onClick={clearMapSelection}>Clear selection</Button>}
                {(draft || selectedBuiltIn) && <Button type="button" size="sm" onClick={event => {
                    editorTrigger.current = event.currentTarget
                    setShowEditor(true)
                }}>{writable && !selectedSdlcTodo && <Pencil/>}{writable && !selectedSdlcTodo ? selectedTodoCalendar ? "Manage connection" : draft?.id ? "Edit connection" : "Edit draft" : "View connection"}</Button>}
            </div>}/>
        <Dialog open={showEditor && (!!draft || !!selectedBuiltIn)} onOpenChange={setShowEditor}>
            {showEditor && (draft || selectedBuiltIn) && <DialogContent className={selectedBuiltIn ? undefined : "connection-page-editor-dialog"} onCloseAutoFocus={event => {
                const trigger = editorTrigger.current
                if (trigger?.isConnected) {event.preventDefault(); trigger.focus()}
            }}>
                <DialogHeader>
                    <DialogTitle>{selectedBuiltIn?.title ?? (draft?.id ? draft.title || "Connection details" : "New connection")}</DialogTitle>
                    <DialogDescription className={selectedBuiltIn ? undefined : "sr-only"}>
                        {selectedSdlcTodo ? "Each roadmap phase has a TODO board. Checking a deliverable moves its task to the final column, and roadmap target dates appear on the linked boards and tasks." :
                            selectedTodoCalendar ? "Show dated TODO boards and tasks in this project’s Calendar." : "Review the project nodes and rules for this connection."}
                    </DialogDescription>
                </DialogHeader>
                {selectedBuiltIn ? builtInDetails : draft && <div className="connection-main-editor">
                    {notice && <p className="connection-notice" role="status">{notice}</p>}
                    <ConnectionEditor key={draft.id ?? "new"} scope={scope} draft={draft} catalog={capabilities} writable={writable} busy={saveResult.isLoading}
                        checking={validationResult.isLoading} problem={problem} onChange={updateDraft}
                        onSave={() => void saveDraft()} onCheck={() => void checkDraft()}/>
                    {validation && validation.draft === sourceDraft && <DraftValidation result={validation.result} draft={draft} catalog={capabilities}/>}
                    <div className="connection-editor-footer">
                        {draft.id && <Button variant="ghost" asChild><Link to={connectionPageLink(scope, draft.id, "runs")} onClick={() => {
                            setShowEditor(false)
                            setEditing(null)
                        }}>View run history</Link></Button>}
                        {writable && draft.id && <Button type="button" variant="ghost" onClick={() => setConfirmRemove(true)}><Trash2/>Delete connection</Button>}
                    </div>
                    {confirmRemove && <div className="connection-inline-error connection-remove-confirm" role="alert">
                        <p>Delete {draft.title}? Its rules will stop running.</p>
                        <div className="connection-row">
                            <Button type="button" variant="outline" size="sm" onClick={() => setConfirmRemove(false)}>Keep connection</Button>
                            <Button type="button" variant="destructive" size="sm" disabled={removeResult.isLoading} onClick={() => void deleteCurrent()}>{removeResult.isLoading ? "Deleting…" : "Delete connection"}</Button>
                        </div>
                    </div>}
                </div>}
            </DialogContent>}
        </Dialog>
    </>
}
