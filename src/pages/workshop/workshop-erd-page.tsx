import {WorkshopSkeleton} from "@/features/workshop/workshop-skeleton"
import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {workshopToast} from "@/features/workshop/workshop-toast-store"
import {WorkshopNoProject, WorkshopEmptyState} from "@/features/workshop/workshop-empty-state"
import {WorkshopSelect} from "@/features/workshop/workshop-select"
import {useCallback, useMemo, useRef, useState, type SetStateAction} from "react"
import {useOutletContext} from "react-router-dom"
import {Database, Download, FileCode, FileJson, FileUp, FlaskConical, GitFork, ImageDown, KeyRound, LayoutGrid, Link2, LoaderCircle, Plus, Save, Table2, Unlink2} from "lucide-react"
import {useAppSelector} from "@/app/hooks"
import {useCompactWorkshopContent} from "@/hooks/use-compact-workshop"
import {Button} from "@/components/ui/button"
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger} from "@/components/ui/dropdown-menu"
import {hasWorkshopPermission} from "@/features/workshop/workshop-access"
import {ToolCanvas} from "@/features/workshop/tool-canvas"
import {canvasViewKey} from "@/features/workshop/canvas-view-storage"
import {WorkshopCanvasNotice} from "@/features/workshop/workshop-limit-notices"
import {isNativeWorkshop} from "@/features/workshop/native-workshop"
import {ConnectionLightning} from "@/features/workshop/connections/connection-lightning"
import {useConnectionNodeLink} from "@/features/workshop/connections/use-connection-node-link"
import {useToolDocument} from "@/features/workshop/use-tool-document"
import {erdDialects, erdDialectLabels, downloadFile, erdSql, newField, removeField, removeTable, tableHeight, cardinalityForEnds, relationshipEnds, type ErdDocument, type ErdDialect, type ErdField, type ErdRelationship, type ErdTable} from "@/features/workshop/tool-documents"
import type {WorkshopOutletContext} from "@/layouts/workshop-layout"
import {createClientId} from "@/lib/create-client-id"
import {ErdImportDialog, type ErdImportDialogHandle} from "@/features/workshop/erd-import-dialog"
import {ErdRelationshipProperties} from "@/features/workshop/erd-relationship-properties"
import "@/features/workshop/erd-properties.css"
import {ErdConnections, type ErdReattachment} from "@/features/workshop/erd-connections"
import {useErdRoutePlan} from "@/features/workshop/use-erd-route-plan"
import {ErdEditableName} from "@/features/workshop/erd-editable-name"
import {ErdPanel} from "@/features/workshop/erd-panel"
import {ErdRelationshipDialog} from "@/features/workshop/erd-relationship-dialog"
import {erdRelationshipError, reattachErdEnd} from "@/features/workshop/erd-relationship-draft"
import {applyErdAutoArrange, arrangeErd} from "@/features/workshop/erd-layout"
import {createErdJunction, erdSchemaIssues, erdDisplayType} from "@/features/workshop/erd-schema"
import {ErdTableProperties, type ErdPropertiesTab} from "@/features/workshop/erd-table-properties"
import {exportErdPng} from "@/features/workshop/erd-image-export"
import {useExporting} from "@/features/exports/use-export-jobs"
import {erdRenderIndex} from "@/features/workshop/erd-render-index"
import {ErdSchemaSidebar} from "@/features/workshop/erd-schema-sidebar"
import {copyErdTables, insertErdTables, readErdClipboard} from "@/features/workshop/erd-clipboard"
import {ErdJunctionDialog} from "@/features/workshop/erd-junction-dialog"
import {ErdTableOverview} from "@/features/workshop/erd-table-overview"
import "@/features/workshop/erd-table-card.css"

export function WorkshopErdPage() {
    const {organization, project} = useOutletContext<WorkshopOutletContext>()
    const userId = useAppSelector(state => state.auth.user?.id) ?? "current"
    if (!project) return <WorkshopNoProject icon={Database}/>
    return <ErdEditor key={`${userId}:${organization.id}:${project.id}`}/>
}
function ErdEditor() {
    const {organization, project, isPersistedOrganization} = useOutletContext<WorkshopOutletContext>()
    const compactWorkspace = useCompactWorkshopContent()
    const compactPanels = compactWorkspace || isNativeWorkshop()
    const userId = useAppSelector(state => state.auth.user?.id) ?? "current"
    const canWrite = hasWorkshopPermission(organization, userId, "Edit ERD")
    const editor = useToolDocument({organizationId: organization.id, projectId: project!.id, tool: "erd"}, userId, canWrite, isPersistedOrganization)
    const {document, setDocument: applyDocument, canEdit, status} = editor
    const autoArrangeKey = `devhub.erd.auto-arrange:${userId}:${organization.id}:${project!.id}`
    const [autoArrange, setAutoArrange] = useState(() => {
        try {return localStorage.getItem(autoArrangeKey) === "true"} catch {return false}
    })
    const hideNotationsKey = `devhub.erd.hide-notations:${userId}:${organization.id}:${project!.id}`
    const [hideNotations, setHideNotations] = useState(() => {
        try {return localStorage.getItem(hideNotationsKey) === "true"} catch {return false}
    })
    const hideRelationshipsKey = `devhub.erd.hide-relationships:${userId}:${organization.id}:${project!.id}`
    const [hideRelationships, setHideRelationships] = useState(() => {
        try {return localStorage.getItem(hideRelationshipsKey) === "true"} catch {return false}
    })
    const setDocument = useCallback((action: SetStateAction<ErdDocument>) => applyDocument(current =>
        applyErdAutoArrange(current, typeof action === "function" ? action(current) : action, autoArrange)), [applyDocument, autoArrange])
    const dialect = document.dialect ?? "postgresql"
    const schemaIssues = useMemo(() => erdSchemaIssues(document), [document])
    const routePlan = useErdRoutePlan(document, !hideRelationships)
    const connectionBounds = useMemo(() => routePlan.connections.map(connection => connection.route.bounds), [routePlan.connections])
    const renderIndex = useMemo(() => erdRenderIndex(document), [document])
    const canvasNodes = useMemo(() => document.tables.map(table => ({...table, width: 300, height: tableHeight(table)})), [document.tables])
    const [selectedIds, setSelectedIds] = useState<string[]>([]), [fieldId, setFieldId] = useState("")
    const [selectedRelationId, setSelectedRelationId] = useState("")
    const [propertiesTab, setPropertiesTab] = useState<ErdPropertiesTab>("columns")
    const [reattaching, setReattaching] = useState<{draft: ErdRelationship; original: ErdRelationship} | null>(null)
    const [tablesCollapsed, setTablesCollapsed] = useState(false), [propertiesCollapsed, setPropertiesCollapsed] = useState(false)
    const [connecting, setConnecting] = useState<{fromId: string; toId: string} | null>(null)
    const [junctionDraft, setJunctionDraft] = useState<{relation: ErdRelationship; original?: ErdRelationship} | null>(null)
    const [relationError, setRelationError] = useState("")
    const [arrangement, setArrangement] = useState(0)
    const workspace = useRef<HTMLElement>(null)
    const importDialog = useRef<ErdImportDialogHandle>(null)
    const [exportError, setExportError] = useState("")
    const exportKey = `erd-png:${userId}:${organization.id}:${project!.id}`
    const exporting = useExporting(exportKey)
    function exportPng() {
        if (!workspace.current || exporting) return
        setExportError("")
        void exportErdPng(document, workspace.current, "erd-diagram.png", {showNotations: !hideNotations, showRelationships: !hideRelationships, taskKey: exportKey, projectName: project!.name}).catch(() => {})
    }
    const selected = renderIndex.tables.get(selectedIds[0])
    const relationshipSource = selected?.id ?? document.tables[0]?.id
    const selectedRelation = document.relationships.find(relation => relation.id === selectedRelationId)
    const visibleRelations = document.relationships.filter(relation => selectedRelation ? relation.id === selectedRelation.id : relation.fromTable === selected?.id || relation.toTable === selected?.id)
    const field = selected?.fields.find(item => item.id === fieldId) ?? selected?.fields[0]
    function selectTables(ids: string[]) {setSelectedIds(ids); setSelectedRelationId("")}
    function focusCanvas() {workspace.current?.querySelector<HTMLElement>(".tool-canvas")?.focus({preventScroll: true})}
    function pasteTables(text: string, offset: number) {
        if (!canEdit) return false
        try {
            const source = readErdClipboard(text)
            if (!source) return false
            const result = insertErdTables(document, source, offset)
            setDocument(result.document); selectTables(result.selectedIds); setFieldId(""); setExportError("")
        } catch (failure) {setExportError(failure instanceof Error ? failure.message : "Could not paste tables.")}
        return true
    }
    function selectRelation(id: string) {setSelectedRelationId(id); setSelectedIds([]); setFieldId(""); setPropertiesCollapsed(false); setRelationError("")}
    useConnectionNodeLink(project!.id, node => {
        if (node.kind === "erd-relationship") {
            if (!document.relationships.some(relation => relation.id === node.id)) return false
            selectRelation(node.id)
            setHideRelationships(false)
        } else {
            if (node.kind !== "erd-column" && node.kind !== "erd-table") return false
            const table = renderIndex.tables.get(node.kind === "erd-column" ? node.parentId ?? "" : node.id)
            if (!table || node.kind === "erd-column" && !table.fields.some(column => column.id === node.id)) return false
            selectTables([table.id])
            setFieldId(node.kind === "erd-column" ? node.id : "")
            setPropertiesTab(node.kind === "erd-column" ? "columns" : "table")
            setPropertiesCollapsed(false)
        }
        setArrangement(value => value + 1)
        return true
    })
    const updateTable = useCallback((id: string, changes: Partial<ErdTable>) => {
        const next = {...document, tables: document.tables.map(table => table.id === id ? {...table, ...changes} : table)}
        const invalidRelation = document.relationships.find(relation => !erdRelationshipError(document, relation) && erdRelationshipError(next, relation))
        if (invalidRelation) {setRelationError(erdRelationshipError(next, invalidRelation)); return}
        setDocument(next); setRelationError("")
    }, [document, setDocument])
    const addColumn = useCallback((table: ErdTable) => {
        if (!canEdit || table.fields.length >= 200) return
        const names = new Set(table.fields.map(field => field.name.toLowerCase()))
        let number = table.fields.length + 1
        while (names.has(`column_${number}`)) number++
        const item = newField(`column_${number}`)
        updateTable(table.id, {fields: [...table.fields, item]})
        setSelectedIds([table.id]); setSelectedRelationId(""); setFieldId(item.id); setPropertiesTab("columns"); setPropertiesCollapsed(false)
    }, [canEdit, updateTable])
    function updateField(changes: Partial<ErdField>) {
        if (!selected || !field) return
        updateTable(selected.id, {fields: selected.fields.map(item => item.id === field.id ? {...item, ...changes, ...(changes.primary || changes.autoIncrement ? {nullable: false} : {}), ...(changes.type && !["INT", "BIGINT"].includes(changes.type) ? {autoIncrement: false} : {}), ...(changes.autoIncrement ? {defaultValue: ""} : {})} : item)})
    }
    function addTable() {
        if (!canEdit || document.tables.length >= 500) return
        const id = createClientId()
        setDocument(current => {
            const names = new Set(current.tables.map(table => table.name.toLowerCase()))
            let number = current.tables.length + 1
            while (names.has(`table_${number}`)) number++
            const x = current.tables.length ? Math.max(...current.tables.map(table => table.x + 300)) + 80 : 80
            const y = current.tables.length ? Math.min(...current.tables.map(table => table.y)) : 80
            return {...current, tables: [...current.tables, {id, name: `table_${number}`, x, y, fields: [newField()]}]}
        })
        selectTables([id]); setFieldId(""); setArrangement(value => value + 1)
    }
    function addExample() {
        const users = {id: createClientId(), name: "users", x: 80, y: 80, fields: [newField(), {...newField("email"), unique: true}]}
        const orders = {id: createClientId(), name: "orders", x: 500, y: 260, fields: [newField(), {...newField("user_id"), type: "UUID" as const, length: ""}, {...newField("total"), type: "DECIMAL" as const, length: "10,2"}]}
        setDocument({...document, tables: [users, orders], relationships: [{id: createClientId(), fromTable: users.id, fromField: users.fields[0].id, toTable: orders.id, toField: orders.fields[1].id, cardinality: "1:N", onDelete: "RESTRICT"}]})
        selectTables([users.id])
    }
    function addRelation(draft: Omit<ErdRelationship, "id">) {
        if (!canEdit) return "Editing is currently unavailable. Close this dialog and try again."
        if (document.relationships.length >= 2000) return "This diagram has reached the relationship limit."
        const relation = {...draft, id: createClientId()}
        const error = erdRelationshipError(document, relation)
        if (error) return error
        if (relation.cardinality === "N:M") {setJunctionDraft({relation}); setRelationError(""); return ""}
        setDocument(current => ({...current, relationships: [...current.relationships, relation]})); setRelationError("")
        return ""
    }
    function updateRelation(relation: ErdRelationship, changes: Partial<ErdRelationship>) {
        const ends = changes.cardinality ? relationshipEnds({cardinality: changes.cardinality}) : {...relationshipEnds(relation), ...changes}
        const next = {...relation, ...changes, leftEnd: ends.leftEnd, rightEnd: ends.rightEnd, cardinality: cardinalityForEnds(ends.leftEnd, ends.rightEnd)}
        const error = erdRelationshipError(document, next)
        if (error) {setRelationError(error); return}
        if (next.cardinality === "N:M" && relation.cardinality !== "N:M") {setJunctionDraft({relation: next, original: relation}); setRelationError(""); return}
        setDocument(current => ({...current, relationships: current.relationships.map(item => item.id === relation.id ? next : item)})); setRelationError("")
    }
    function reattach(id: string, end: "from" | "to", target: ErdReattachment) {
        if (!canEdit) return
        const original = document.relationships.find(relation => relation.id === id)
        if (!original) return
        const draft = reattachErdEnd(document, original, end, target)
        if (!draft) return
        selectRelation(id); setRelationError("")
        if (draft.fromTable !== original.fromTable || draft.toTable !== original.toTable) {setReattaching({draft, original}); return}
        setDocument(current => ({...current, relationships: current.relationships.map(relation => relation.id === id ? draft : relation)}))
    }
    function saveReattachment(changes: Omit<ErdRelationship, "id">) {
        if (!canEdit || !reattaching) return "Editing is currently unavailable. Close this dialog and try again."
        const existing = document.relationships.find(relation => relation.id === reattaching.original.id)
        if (JSON.stringify(existing) !== JSON.stringify(reattaching.original)) return "This relationship changed while the dialog was open. Close it and drag the endpoint again."
        const next = {...changes, id: existing!.id}, error = erdRelationshipError(document, next)
        if (error) return error
        if (next.cardinality === "N:M" && (existing!.cardinality !== "N:M" || next.fromTable !== existing!.fromTable || next.toTable !== existing!.toTable)) {setJunctionDraft({relation: next, original: existing}); return ""}
        setDocument(current => ({...current, relationships: current.relationships.map(relation => relation.id === next.id ? next : relation)}))
        return ""
    }
    function confirmJunction(create: boolean, name: string) {
        if (!canEdit || !junctionDraft) return "Editing is currently unavailable."
        const {relation, original} = junctionDraft
        const existing = document.relationships.find(item => item.id === relation.id)
        if (original && JSON.stringify(existing) !== JSON.stringify(original)) return "This relationship changed. Cancel and reconnect the tables."
        const error = erdRelationshipError(document, relation)
        if (error) return error
        try {
            if (create) {
                const next = createErdJunction(document, relation, name)
                setDocument(next); selectTables([next.tables.at(-1)!.id]); setFieldId(""); setArrangement(value => value + 1)
            } else {
                if (!original && document.relationships.length >= 2000) return "An ERD can contain up to 2,000 relationships."
                setDocument(current => ({...current, relationships: original ? current.relationships.map(item => item.id === relation.id ? relation : item) : [...current.relationships, relation]}))
                selectRelation(relation.id)
            }
            setJunctionDraft(null); setRelationError(""); return ""
        } catch (failure) {return failure instanceof Error ? failure.message : "Could not create a junction table."}
    }
    function deleteSelected() {
        setDocument(current => selectedRelation ? {...current, relationships: current.relationships.filter(relation => relation.id !== selectedRelation.id)} : selectedIds.reduce(removeTable, current))
        selectTables([])
    }
    const renderedTables = useMemo(() => new Map(document.tables.map(table => [table.id, <div key={table.id} className="erd-table-card"><article className="erd-table">
                        <header className="connection-node-anchor">
                            <strong><ErdEditableName name={table.name} label={`Rename table ${table.name}`} canEdit={canEdit} onChange={name => updateTable(table.id, {name})}/></strong>
                            <span className="erd-table-card-meta">
                                <small>{table.fields.length} columns</small>
                                <ConnectionLightning node={{kind: "erd-table", id: table.id, label: table.name}}/>
                            </span>
                        </header>
                        {table.fields.map(item => <div key={item.id} className={`erd-field-row connection-node-anchor ${selected?.id === table.id && field?.id === item.id ? "active" : ""}`}
                            onPointerDown={event => event.stopPropagation()}
                            onClick={() => {selectTables([table.id]); setFieldId(item.id); setPropertiesTab("columns"); setPropertiesCollapsed(false)}}>
                            <button type="button" className="erd-field-key" aria-label={`Select column ${table.name}.${item.name}`}
                                    aria-pressed={selected?.id === table.id && field?.id === item.id}>
                                {item.primary ? <KeyRound/> : renderIndex.foreignKeys.get(table.id)?.has(item.id) ? <Link2/> : null}
                            </button>
                            <ErdEditableName name={item.name} label={`Rename column ${table.name}.${item.name}`} canEdit={canEdit} onChange={name => setDocument(current => ({...current, tables: current.tables.map(value => value.id === table.id ? {...value, fields: value.fields.map(column => column.id === item.id ? {...column, name} : column)} : value)}))}/>
                            <span className="erd-table-card-meta">
                                <small data-tooltip={item.autoIncrement ? "Generated ID" : undefined}>{erdDisplayType(item)}{item.autoIncrement ? " ↗" : ""}</small>
                                {item.nullable && <i>?</i>}
                                <ConnectionLightning node={{kind: "erd-column", id: item.id, parentId: table.id, label: `${table.name}.${item.name}`}}/>
                            </span>
                        </div>)}
                        {!table.fields.length && <p>No columns yet</p>}
                    </article>{canEdit && <button type="button" className="erd-add-column" aria-label={`Add column to ${table.name}`} disabled={table.fields.length >= 200} onPointerDown={event => event.stopPropagation()} onClick={() => addColumn(table)}><Plus/>Add column</button>}</div>])), [document, canEdit, selected?.id, field?.id, renderIndex, updateTable, setDocument, addColumn])
    const overviewTables = useMemo(() => new Map(document.tables.map(table => [table.id, <ErdTableOverview key={table.id} table={table}/>])), [document.tables])
    const saveStatusLabel = canWrite ? {
        loading: "Loading…", saved: isPersistedOrganization ? "All changes saved" : "Saved in this browser",
        unsaved: "Unsaved changes", saving: "Saving…", error: "Save failed", conflict: "Save conflict", "load-error": "Could not load",
    }[status] : "View only"
    const documentControls = <>
        <div className="tool-canvas-action-group" role="group" aria-label="Document actions">
            <Button type="button" size="icon-sm" variant="ghost" aria-haspopup="dialog" disabled={!canEdit}
                aria-label="Import ERD" data-tooltip="Import ERD" onClick={event => importDialog.current?.openPicker(event.currentTarget)}><FileUp/></Button>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button type="button" size="icon-sm" variant="ghost" disabled={exporting}
                        aria-label={exporting ? "Exporting diagram" : "Export ERD"} data-tooltip="Export ERD">
                        {exporting ? <LoaderCircle className="animate-spin"/> : <Download/>}
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="right" align="start" sideOffset={8} className="w-max min-w-44">
                    <DropdownMenuItem data-tooltip={schemaIssues.length ? "Resolve schema issues before exporting SQL" : `Export ${erdDialectLabels[dialect]} SQL`} disabled={!document.tables.length || !!schemaIssues.length} onSelect={() => {
                        setExportError("")
                        try {downloadFile(erdSql(document), `schema-${dialect}.sql`, "text/plain")}
                        catch (error) {setExportError(error instanceof Error ? error.message : "Could not export SQL.")}
                    }}><FileCode/>Export as SQL</DropdownMenuItem>
                    <DropdownMenuItem disabled={!document.tables.length} onSelect={exportPng}><ImageDown/>Export as PNG</DropdownMenuItem>
                    <DropdownMenuSeparator/>
                    <DropdownMenuItem onSelect={() => downloadFile(JSON.stringify(document, null, 2), "erd-draft.json", "application/json")}><FileJson/>Export draft (JSON)</DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
            {canWrite && <Button type="button" size="icon-sm" variant="secondary" aria-label="Save ERD" data-tooltip={`Save ERD · ${saveStatusLabel}`}
                disabled={["loading", "load-error", "saving", "conflict"].includes(status)} onClick={() => void editor.save()}>
                {status === "saving" ? <LoaderCircle className="animate-spin"/> : <Save/>}
            </Button>}
        </div>
        <div className="tool-canvas-action-group" role="group" aria-label="Diagram settings">
            <WorkshopSelect aria-label="Database target" title={`Database target · ${erdDialectLabels[dialect]}`} triggerIcon={<Database aria-hidden="true"/>}
                disabled={!canEdit} value={dialect} onValueChange={selectedValue => setDocument(current => ({...current, dialect: selectedValue as ErdDialect}))}>
                {erdDialects.map(value => <option key={value} value={value}>{erdDialectLabels[value]}</option>)}
            </WorkshopSelect>
            <Button type="button" size="icon-sm" variant={autoArrange ? "secondary" : "ghost"} aria-label="Auto arrange" aria-pressed={autoArrange}
                data-tooltip={`Auto arrange ${autoArrange ? "on" : "off"}`} disabled={!canEdit} onClick={() => {
                    const enabled = !autoArrange
                    setAutoArrange(enabled)
                    try {localStorage.setItem(autoArrangeKey, String(enabled))} catch { /* Keep the preference for this session when storage is unavailable. */ }
                    if (enabled) {applyDocument(arrangeErd); setArrangement(value => value + 1)}
                }}><LayoutGrid/></Button>
            <Button type="button" size="icon-sm" variant={hideNotations ? "secondary" : "ghost"} aria-label="Hide notations" aria-pressed={hideNotations}
                data-tooltip={hideNotations ? "Show notations" : "Hide notations"} onClick={() => {
                    const hidden = !hideNotations
                    setHideNotations(hidden)
                    try {localStorage.setItem(hideNotationsKey, String(hidden))} catch { /* Keep the view preference for this session when storage is unavailable. */ }
                }}><GitFork/></Button>
            <Button type="button" size="icon-sm" variant={hideRelationships ? "secondary" : "ghost"} aria-label="Hide relationships" aria-pressed={hideRelationships}
                data-tooltip={hideRelationships ? "Show relationships" : "Hide relationships"} onClick={() => {
                    const hidden = !hideRelationships
                    setHideRelationships(hidden)
                    try {localStorage.setItem(hideRelationshipsKey, String(hidden))} catch { /* Keep the view preference for this session when storage is unavailable. */ }
                }}><Unlink2/></Button>
        </div>
    </>
    return <section ref={workspace} className="project-tool-workspace erd-workspace" aria-label="Entity relationship diagram"
        data-compact-panels={compactPanels || undefined}>
        <span role="status" className="sr-only">{saveStatusLabel}</span>
        {editor.error && <WorkshopToast variant="error"><span>{editor.error}</span>
            {status === "conflict" ? <Button size="sm" variant="outline" onClick={editor.reload}>Discard draft & reload</Button>
                : <Button size="sm" variant="outline" onClick={editor.retry}>Retry</Button>}
        </WorkshopToast>}
        <WorkshopCanvasNotice tool="erd" document={document}/>
        {exportError && <WorkshopToast variant="error" onDismiss={() => setExportError("")}>{exportError}</WorkshopToast>}
        <div className="tool-editor-body">
            <ErdSchemaSidebar document={document} canEdit={canEdit} compact={compactPanels} collapsed={tablesCollapsed} onToggle={() => setTablesCollapsed(value => !value)} selectedIds={selectedIds} onSelect={id => {selectTables([id]); setFieldId(""); focusCanvas()}} onAddTable={() => {addTable(); focusCanvas()}} schemaIssues={schemaIssues} onApply={next => {
                setDocument(next); selectTables(selectedIds.filter(id => next.tables.some(table => table.id === id))); setFieldId(""); setConnecting(null); setReattaching(null); setRelationError("")
                if (next.tables.some(table => !renderIndex.tables.has(table.id))) setArrangement(value => value + 1)
            }}/>
            <div className="erd-canvas-layout"><ToolCanvas sideToolbar viewStorageKey={canvasViewKey(userId, organization.id, project!.id, "erd")} nodes={canvasNodes} cullNodes deferMoves selectedIds={selectedIds} onSelect={selectTables} {...editor} onDelete={deleteSelected} contentBounds={connectionBounds} fitViewKey={arrangement}
                fileDrop={{hint: "Drop a .sql or .json file to import", onDrop: files => {
                    if (files.length !== 1) {workshopToast.error("Drop one .sql or .json file at a time."); return}
                    importDialog.current?.openFile(files[0])
                }}}
                emptyState={editor.initialLoading ? <WorkshopSkeleton layout="canvas" className="canvas-skeleton" label="Loading database diagram…"/> : editor.status === "load-error" ? null : <WorkshopEmptyState className="workshop-empty-state-canvas pointer-events-none" icon={Database} title="No tables yet" description={canWrite ? "Add a table or drop a .sql or .json file here to get started." : "Tables shared by your team will appear here."}/>}
                onCopy={() => copyErdTables(document, selectedIds)} onPaste={pasteTables} onDuplicate={offset => {if (canEdit) pasteTables(copyErdTables(document, selectedIds), offset)}}
                onMove={positions => setDocument(current => {
                    const moved = new Map(positions.map(position => [position.id, position]))
                    let changed = false
                    const tables = current.tables.map(table => {
                        const position = moved.get(table.id)
                        if (!position || table.x === position.x && table.y === position.y) return table
                        changed = true; return {...table, x: position.x, y: position.y}
                    })
                    return changed ? {...current, tables} : current
                })}
                renderNode={(node, {panning, zooming}) => panning || zooming ? overviewTables.get(node.id) : renderedTables.get(node.id)}
                renderConnections={(positions, viewport) => <ErdConnections document={document} plan={routePlan} showNotations={!hideNotations} showRelationships={!hideRelationships} positions={positions} viewport={viewport} canEdit={canEdit} selectedId={selectedRelationId} onSelect={selectRelation} onReattach={reattach}/>}>
                <div className="tool-canvas-action-group" role="group" aria-label="Schema tools">
                    <Button type="button" size="icon-sm" variant="ghost" aria-label="Add table" data-tooltip="Add table" disabled={!canEdit} onClick={addTable}><Table2/></Button>
                    {canEdit && relationshipSource && document.relationships.length < 2000 && <Button type="button" size="icon-sm" variant="ghost" aria-label="Add relationship" data-tooltip="Add relationship" onClick={() => setConnecting({fromId: relationshipSource, toId: ""})}><Link2/></Button>}
                    {!document.tables.length && canEdit && <Button type="button" size="icon-sm" variant="ghost" aria-label="Load example" data-tooltip="Load example" onClick={addExample}><FlaskConical/></Button>}
                </div>
                {documentControls}
            </ToolCanvas></div>
            {(compactPanels || selected || selectedRelation) && <ErdPanel className="erd-properties-panel" side="right" title="Properties"
                detail={selectedRelation ? "Relationship" : undefined} compact={compactPanels} collapsed={propertiesCollapsed} onToggle={() => setPropertiesCollapsed(value => !value)}>
                {!selected && !selectedRelation && <p className="erd-properties-empty">Select a table or relationship to view its properties.</p>}
                {selectedIds.length > 1 && <p className="tool-help">{selectedIds.length} tables selected. Editing {selected?.name}.</p>}
                {(selected || selectedRelation) && !canEdit && <p className="tool-help">Read-only · editing is unavailable.</p>}
                {relationError && <WorkshopToast variant="error" onDismiss={() => setRelationError("")}>{relationError}</WorkshopToast>}
                {selected ? <ErdTableProperties table={selected} field={field} tab={propertiesTab} onTabChange={setPropertiesTab} canEdit={canEdit}
                    onSelectField={setFieldId} onAddColumn={() => addColumn(selected)} onUpdateField={updateField} onUpdateTable={changes => updateTable(selected.id, changes)}
                    onDeleteField={() => {if (field) setDocument(current => removeField(current, selected.id, field.id))}} onDeleteTable={() => {setDocument(current => removeTable(current, selected.id)); selectTables(selectedIds.filter(id => id !== selected.id))}}
                    relationships={<fieldset>
                        {!visibleRelations.length && <p className="erd-properties-empty">No relationships</p>}
                        {visibleRelations.map(relation => <ErdRelationshipProperties key={relation.id} document={document} relation={relation} canEdit={canEdit} initiallyOpen={false} onChange={changes => updateRelation(relation, changes)} onEditColumns={() => setReattaching({draft: relation, original: relation})} onCreateJunction={() => setJunctionDraft({relation, original: relation})} onDelete={() => setDocument(current => ({...current, relationships: current.relationships.filter(item => item.id !== relation.id)}))}/>)}
                    </fieldset>}/>
                    : selectedRelation && <fieldset><ErdRelationshipProperties key={selectedRelation.id} document={document} relation={selectedRelation} canEdit={canEdit} initiallyOpen onChange={changes => updateRelation(selectedRelation, changes)} onEditColumns={() => setReattaching({draft: selectedRelation, original: selectedRelation})} onCreateJunction={() => setJunctionDraft({relation: selectedRelation, original: selectedRelation})} onDelete={deleteSelected}/></fieldset>}

            </ErdPanel>}
        </div>
        <ErdImportDialog ref={importDialog} canEdit={canEdit} tableCount={document.tables.length} dialect={dialect} onRestoreFocus={focusCanvas} onImport={imported => {
            applyDocument(arrangeErd(imported)); selectTables(imported.tables[0] ? [imported.tables[0].id] : []); setFieldId(""); setConnecting(null); setReattaching(null); setRelationError("")
            setArrangement(value => value + 1)
        }}/>
        {connecting && <ErdRelationshipDialog document={document} {...connecting} canEdit={canEdit} onClose={() => setConnecting(null)} onSave={addRelation}/>}
        {reattaching && <ErdRelationshipDialog document={document} fromId={reattaching.draft.fromTable} toId={reattaching.draft.toTable} initial={reattaching.draft} canEdit={canEdit} onClose={() => setReattaching(null)} onSave={saveReattachment}/>}
        {junctionDraft && <ErdJunctionDialog document={document} relation={junctionDraft.relation} canEdit={canEdit} onClose={() => setJunctionDraft(null)} onConfirm={confirmJunction}/>}
    </section>
}
