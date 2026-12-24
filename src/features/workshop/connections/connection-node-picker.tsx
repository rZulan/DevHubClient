import {useEffect, useId, useMemo, useState} from "react"
import {Check, ChevronRight, File, Folder, FolderOpen, Minus, Plus, Search} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger} from "@/components/ui/dialog"
import {Input} from "@/components/ui/input"
import {WorkshopSkeleton} from "../workshop-skeleton"
import {workshopQueryPending} from "../workshop-query-pending"
import {ConnectionLoadError} from "./connection-load-error"
import {useConnectionNodesQuery, type ConnectionCapability, type ConnectionNode, type ConnectionScope} from "./connections-api"
import {nodeKey} from "./connections-model"
import {connectionNodePath} from "./connection-node-path"
import {buildConnectionNodeTree, type ConnectionTreeItem} from "./connection-node-tree"

const pageSize = 50
const maxPage = 1000

type TreeActions = {added: ReadonlySet<string>; onAdd: (node: ConnectionNode) => void}
type PickerProps = {scope: ConnectionScope; nodes: ConnectionNode[]; catalog: ConnectionCapability[]; onAdd: TreeActions["onAdd"]}

function NodeButton({node, added, onAdd, compact = false}: TreeActions & {node: ConnectionNode; compact?: boolean}) {
    const status = node.unavailable ? "Unavailable" : added.has(nodeKey(node.reference)) ? "Added" : undefined
    const Icon = node.unavailable ? Minus : status ? Check : Plus
    const action = <Icon className="connection-tree-action-icon" aria-hidden="true"/>
    return <button type="button" className={compact ? "connection-tree-add" : "connection-tree-row connection-tree-leaf"}
        aria-label={`${status ?? "Add"} ${node.label}`} aria-disabled={status ? true : undefined}
        data-tooltip={status} data-tooltip-breadcrumb={JSON.stringify(connectionNodePath(node.path, node.label))}
        onClick={() => {if (!status) onAdd(node)}}>
        {compact ? action : <><File aria-hidden="true"/><span className="connection-tree-label">{node.label}</span>
            <span className="connection-tree-leaf-action">{action}</span></>}
    </button>
}

function TreeItem({item, openInitially, root = false, ...actions}: TreeActions & {item: ConnectionTreeItem; openInitially: boolean; root?: boolean}) {
    const listId = useId()
    const [expanded, setExpanded] = useState(openInitially)
    const hasChildren = item.children.size > 0 || item.nodes.length > 1
    const ownNode = item.nodes.length === 1 ? item.nodes[0] : undefined
    if (!root && !hasChildren && ownNode) return <li><NodeButton node={ownNode} {...actions}/></li>

    const FolderIcon = hasChildren && expanded ? FolderOpen : Folder
    const label = <><FolderIcon className="connection-tree-folder-icon" aria-hidden="true"/><span className="connection-tree-label" title={item.label}>{item.label}</span></>
    return <li>
        <div className="connection-tree-folder">
            {hasChildren
                ? <button type="button" className="connection-tree-row" aria-expanded={expanded} aria-controls={listId} onClick={() => setExpanded(value => !value)}>
                    <ChevronRight className="connection-tree-chevron" aria-hidden="true"/>{label}
                </button>
                : <span className="connection-tree-row connection-tree-folder-label">{label}</span>}
            {ownNode && <NodeButton node={ownNode} {...actions} compact/>}
        </div>
        {hasChildren && <ul id={listId} className="connection-tree-children" hidden={!expanded}>
            {!ownNode && item.nodes.map(node => <li key={nodeKey(node.reference)}><NodeButton node={node} {...actions}/></li>)}
            {Array.from(item.children, ([key, child]) => <TreeItem key={key} item={child} openInitially={openInitially} {...actions}/>)}
        </ul>}
    </li>
}

function NodeResults({scope, q, kind, ...actions}: TreeActions & {scope: ConnectionScope; q: string; kind: string}) {
    const [page, setPage] = useState(1)
    const [earlierNodes, setEarlierNodes] = useState<ConnectionNode[]>([])
    const {currentData, isFetching, isError, error, refetch} = useConnectionNodesQuery({...scope, q: q || undefined, kind: kind || undefined, page})
    const tree = useMemo(() => buildConnectionNodeTree([...earlierNodes, ...(currentData ?? [])]), [earlierNodes, currentData])
    return <div className="connection-picker-results" aria-busy={isFetching}>
        {tree.size > 0 && <ul className="connection-node-tree" aria-label="Project nodes">
            {Array.from(tree, ([key, item]) => <TreeItem key={key} item={item} openInitially={Boolean(q || kind)} {...actions} root/>)}
        </ul>}
        {isError && <ConnectionLoadError error={error} fallback="Could not load project nodes." retry={() => void refetch()}/>}
        {!tree.size && workshopQueryPending({currentData, isFetching, isError}) && <WorkshopSkeleton label="Finding nodes…"/>}
        {!tree.size && currentData?.length === 0 && <p className="connection-muted">No matching nodes.</p>}
        {page < maxPage && (currentData?.length === pageSize || page > 1 && isFetching && !currentData) &&
            <Button className="connection-picker-more" type="button" variant="outline" size="sm" disabled={isFetching} onClick={() => {
                if (!currentData) return
                setEarlierNodes([...earlierNodes, ...currentData])
                setPage(page + 1)
            }}>{isFetching ? "Loading…" : "Load more nodes"}</Button>}
    </div>
}

function PickerContents({scope, nodes, catalog, onAdd}: PickerProps) {
    const [search, setSearch] = useState("")
    const [q, setQuery] = useState("")
    const [kind, setKind] = useState("")
    useEffect(() => {
        const timer = window.setTimeout(() => setQuery(search.trim()), 180)
        return () => window.clearTimeout(timer)
    }, [search])
    const added = useMemo(() => new Set(nodes.map(node => nodeKey(node.reference))), [nodes])
    return <>
        <div className="connection-picker-filter">
            <label className="connection-search"><Search aria-hidden="true"/><Input aria-label="Search project nodes" placeholder="Search project nodes" value={search}
                maxLength={150} onChange={event => setSearch(event.target.value)}/></label>
            <WorkshopSelect aria-label="Filter by node type" value={kind} onValueChange={setKind}>
                <option value="">All node types</option>
                {catalog.map(item => <option key={item.nodeKind} value={item.nodeKind}>{item.label}</option>)}
            </WorkshopSelect>
        </div>
        <NodeResults key={JSON.stringify([scope.organizationId, scope.projectId, q, kind])} scope={scope} q={q} kind={kind} added={added} onAdd={onAdd}/>
        <DialogFooter className="connection-picker-footer">
            <span className="connection-muted" role="status">{nodes.length} connected</span>
            <DialogClose asChild><Button type="button" size="sm">Done</Button></DialogClose>
        </DialogFooter>
    </>
}

export function ConnectionNodePicker(props: PickerProps) {
    return <Dialog>
        <DialogTrigger asChild><Button type="button" variant="outline" size="sm"><Plus aria-hidden="true"/>Add nodes</Button></DialogTrigger>
        <DialogContent className="connection-node-picker" overlayClassName="connection-node-picker-overlay">
            <DialogHeader><DialogTitle>Add nodes</DialogTitle><DialogDescription className="sr-only">Browse project folders and select nodes to add to the connection.</DialogDescription></DialogHeader>
            <PickerContents {...props}/>
        </DialogContent>
    </Dialog>
}
import {WorkshopSelect} from "../workshop-select"
