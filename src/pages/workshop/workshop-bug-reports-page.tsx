import {useEffect, useRef, useState} from "react"
import {useOutletContext, useSearchParams} from "react-router-dom"
import {Archive, Bug, ChevronRight, ListChecks, Paperclip, Plus, Search, Tags} from "lucide-react"
import {Tabs} from "radix-ui"
import {useAppDispatch, useAppSelector} from "@/app/hooks"
import {Button} from "@/components/ui/button"
import {Input} from "@/components/ui/input"
import {WorkshopSkeleton} from "@/features/workshop/workshop-skeleton"
import {workshopQueryPending} from "@/features/workshop/workshop-query-pending"
import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {WorkshopNoProject, WorkshopEmptyState} from "@/features/workshop/workshop-empty-state"
import {hasWorkshopPermission} from "@/features/workshop/workshop-access"
import {bugError, bugSortOptions, bugStatuses, type BugWorkflow} from "@/features/workshop/bug-reports"
import {bugReportsApi, useListBugReportsQuery, useSubmitTeamBugMutation} from "@/features/workshop/bug-reports-api"
import {BugCategoryManager, BugStatusManager} from "@/features/workshop/bug-report-settings"
import {BugReportDetail} from "@/features/workshop/bug-report-detail"
import {BugReportForm} from "@/features/workshop/bug-report-form"
import {IssueSelect} from "@/features/workshop/issue-select"
import {useProjectToolUpdates} from "@/features/workshop/use-project-tool-updates"
import {useConnectionNodeLink} from "@/features/workshop/connections/use-connection-node-link"
import type {WorkshopOutletContext} from "@/layouts/workshop-layout"
import "@/features/workshop/bug-reports.css"

const pageSize = 25

export function WorkshopBugReportsPage() {
    const {organization, project} = useOutletContext<WorkshopOutletContext>()
    const userId = useAppSelector(state => state.auth.user?.id) ?? "current"
    if (!project) return <WorkshopNoProject icon={Bug}/>
    return <BugReportsInbox key={`${userId}:${organization.id}:${project.id}`} projectId={project.id} userId={userId}/>
}

function BugReportsInbox({projectId, userId}: {projectId: string; userId: string}) {
    const {organization, isPersistedOrganization} = useOutletContext<WorkshopOutletContext>()
    const dispatch = useAppDispatch()
    const scope = {organizationId: organization.id, projectId}
    const canManage = hasWorkshopPermission(organization, userId, "Manage bug reports")
    const canReport = hasWorkshopPermission(organization, userId, "Report issues")
    const [status, setStatus] = useState(""), [categoryId, setCategoryId] = useState("")
    const [search, setSearch] = useState(""), [term, setTerm] = useState("")
    const [page, setPage] = useState(0), [sort, setSort] = useState("newest")
    const [params, setParams] = useSearchParams()
    const archived = params.get("view") === "archives"
    const selected = params.get("project") === projectId ? params.get("report") : null
    function setSelected(id: string | null) {
        setParams(current => {
            const next = new URLSearchParams(current)
            if (id) {next.set("project", projectId); next.set("report", id)}
            else next.delete("report")
            return next
        })
    }
    function selectView(view: string) {
        if (view !== "active" && view !== "archives") return
        setPage(0)
        setParams(current => {
            const next = new URLSearchParams(current)
            next.delete("report")
            if (view === "archives") next.set("view", "archives")
            else next.delete("view")
            return next
        })
    }

    const [categoriesOpen, setCategoriesOpen] = useState(false)
    const [statusDraft, setStatusDraft] = useState<BugWorkflow | null>(null)
    const [creating, setCreating] = useState(false), [formVersion, setFormVersion] = useState(0), [receipt, setReceipt] = useState("")
    const [focusedCategory, setFocusedCategory] = useState<string>()
    const categoryButton = useRef<HTMLButtonElement>(null), statusButton = useRef<HTMLButtonElement>(null)
    const createButton = useRef<HTMLButtonElement>(null)
    const issueSearch = useRef<HTMLInputElement>(null)
    const issueTrigger = useRef<HTMLButtonElement>(null)
    const detailPanel = useRef<HTMLElement>(null)
    useEffect(() => {
        if (!selected || !detailPanel.current) return
        detailPanel.current.focus({preventScroll: true})
        detailPanel.current.scrollIntoView({block: "start"})
    }, [selected])
    useEffect(() => {
        const timer = setTimeout(() => {setTerm(search.trim()); setPage(0)}, 300)
        return () => clearTimeout(timer)
    }, [search])
    const inbox = useListBugReportsQuery({...scope, status, categoryId, search: term, page, archived, sort},
        {pollingInterval: 30000, skipPollingIfUnfocused: true, refetchOnMountOrArgChange: true})
    useProjectToolUpdates({...scope, tool: "bug-reports"}, isPersistedOrganization, () => {
        dispatch(bugReportsApi.util.invalidateTags([{type: "BugReports", id: projectId}]))
    })
    const [submitTeam] = useSubmitTeamBugMutation()
    const data = inbox.currentData
    const categories = (data ?? inbox.data)?.categories ?? []
    const workflow = (data ?? inbox.data)?.workflow
    const statuses = workflow?.statuses ?? bugStatuses
    useConnectionNodeLink(projectId, ({kind, id}) => {
        if (kind !== "bug-category" || !categories.some(category => category.id === id)) return false
        setCategoryId(id)
        setPage(0)
        if (canManage) {setFocusedCategory(id); setCategoriesOpen(true)}
        return true
    })
    useEffect(() => {
        if (data && !inbox.isFetching && page > 0 && page * pageSize >= data.total) setPage(Math.max(0, Math.ceil(data.total / pageSize) - 1))
    }, [data, inbox.isFetching, page])
    useEffect(() => {
        if (workflow && status && !workflow.statuses.some(item => item.id === status)) {
            setStatus("")
            setPage(0)
        }
    }, [status, workflow])

    const hasFilters = Boolean(status || categoryId || term)
    function clearFilters() {
        setStatus("")
        setCategoryId("")
        setSearch("")
        setTerm("")
        setPage(0)
    }
    function issueCreated(reference: string) {
        setReceipt(reference)
        setCreating(false)
        setFormVersion(value => value + 1)
        clearFilters()
        setSort("newest")
        if (archived) selectView("active")
    }
    function closeIssue() {
        setSelected(null)
        const trigger = issueTrigger.current
        issueTrigger.current = null
        requestAnimationFrame(() => {
            if (trigger?.isConnected) trigger.focus()
            else issueSearch.current?.focus()
        })
    }

    const inboxPanel = (
        <div className={selected ? "bug-inbox-layout has-detail" : "bug-inbox-layout"}>
            <section className="bug-report-list" aria-label={archived ? "Archived issues" : "Project issues"}>
                {workshopQueryPending(inbox) ? (
                    <WorkshopSkeleton label="Loading issues…" className="workspace-skeleton"/>
                ) : inbox.error ? (
                    <WorkshopEmptyState className="workshop-empty-state-inset" icon={Bug} title="Could not load issues"
                        description={<span role="alert">{bugError(inbox.error)}</span>}
                        action={<Button variant="outline" onClick={() => void inbox.refetch()}>Try again</Button>}/>
                ) : !data?.items.length ? (
                    <div className="bug-list-empty">
                        <span>{archived ? <Archive aria-hidden="true"/> : <Bug aria-hidden="true"/>}</span>
                        <h3>{hasFilters ? "No matching issues" : archived ? "No archived issues" : "No issues yet"}</h3>
                        {hasFilters && <Button size="sm" variant="ghost" onClick={clearFilters}>Clear filters</Button>}
                    </div>
                ) : data.items.map(report => (
                    <button type="button" key={report.id} className="bug-report-row" aria-current={selected === report.id || undefined} onClick={event => {
                        issueTrigger.current = event.currentTarget
                        setSelected(report.id)
                    }}>
                        <span className="bug-report-row-title"><strong>{report.title}</strong><span className="bug-reference">{report.reference}</span></span>
                        <span className="bug-report-row-meta">
                            <span className="bug-category-tag">{categories.find(category => category.id === report.categoryId)?.name ?? "Uncategorized"}</span>
                            <span className={`bug-status ${report.status}`}>{statuses.find(item => item.id === report.status)?.name ?? report.status}</span>
                            {report.attachmentCount > 0 && <span className="bug-report-file-count" aria-label={`${report.attachmentCount} ${report.attachmentCount === 1 ? "attachment" : "attachments"}`}><Paperclip/>{report.attachmentCount}</span>}
                        </span>
                        <time dateTime={report.createdAtUtc}>{new Date(report.createdAtUtc).toLocaleDateString(undefined, {month: "short", day: "numeric", year: "numeric"})}</time>
                        <ChevronRight aria-hidden="true"/>
                    </button>
                ))}
                {data && data.total > pageSize && <footer className="bug-pagination" aria-label="Issue pages">
                    <Button variant="outline" size="sm" disabled={page === 0 || inbox.isFetching} onClick={() => setPage(value => value - 1)}>Previous</Button>
                    <span>Page {page + 1} of {Math.ceil(data.total / pageSize)}</span>
                    <Button variant="outline" size="sm" disabled={(page + 1) * pageSize >= data.total || inbox.isFetching} onClick={() => setPage(value => value + 1)}>Next</Button>
                </footer>}
            </section>
            {selected && <aside ref={detailPanel} className="bug-detail-panel" aria-label="Selected issue" tabIndex={-1}>
                <BugReportDetail scope={scope} reportId={selected} categories={categories} statuses={statuses}
                    canManage={canManage} onClose={closeIssue}/>
            </aside>}
        </div>
    )

    return <Tabs.Root className="workshop-page workshop-standard-page bug-page" value={archived ? "archives" : "active"} onValueChange={selectView} activationMode="manual">
        <header className="workshop-page-heading compact bug-page-heading">
            <div className="bug-heading-view">
                <h2>Issues</h2>
                <Tabs.List className="bug-view-tabs" aria-label="Issue views">
                    <Tabs.Trigger value="active">Active</Tabs.Trigger>
                    <Tabs.Trigger value="archives">Archives</Tabs.Trigger>
                </Tabs.List>
            </div>
            <div className="bug-actions">
                {canManage && <>
                    <Button ref={categoryButton} variant="outline" onClick={() => {setFocusedCategory(undefined); setCategoriesOpen(true)}} disabled={!inbox.data}>
                        <Tags/>Categories
                    </Button>
                    <Button ref={statusButton} variant="outline" onClick={() => setStatusDraft(workflow ?? null)} disabled={!workflow}>
                        <ListChecks/>Statuses
                    </Button>
                </>}
                {canReport && <Button ref={createButton} onClick={() => {setCreating(true); setReceipt("")}} disabled={!inbox.data}>
                    <Plus/>New issue
                </Button>}
            </div>
        </header>

        {receipt && <WorkshopToast variant="success" onDismiss={() => setReceipt("")}>Issue {receipt} submitted.</WorkshopToast>}
        {canReport && <BugReportForm key={formVersion} categories={categories}
            dialog={{open: creating, onOpenChange: setCreating, trigger: createButton}}
            onSubmit={form => submitTeam({...scope, form}).unwrap()}
            onSuccess={result => issueCreated(result.reference)}/>}

        <div className="bug-filter-bar">
            <label className="bug-search">
                <Search aria-hidden="true"/>
                <Input ref={issueSearch} aria-label="Search issues" type="search" maxLength={200} placeholder="Search issues…" value={search} onChange={event => setSearch(event.target.value)}/>
            </label>
            <IssueSelect label="Filter by category" value={categoryId} onChange={value => {setCategoryId(value); setPage(0)}}
                options={[{id: "", label: "All categories"}, ...categories.map(category => ({
                    id: category.id, label: category.archived ? `${category.name} (archived)` : category.name,
                }))]}/>
            <IssueSelect label="Filter by status" value={status} onChange={value => {setStatus(value); setPage(0)}}
                options={[{id: "", label: "All statuses"}, ...statuses.map(item => ({id: item.id, label: item.name}))]}/>
            <IssueSelect label="Sort issues" value={sort} onChange={value => {setSort(value); setPage(0)}} options={bugSortOptions}/>
        </div>

        <Tabs.Content value="active">{!archived && inboxPanel}</Tabs.Content>
        <Tabs.Content value="archives">{archived && inboxPanel}</Tabs.Content>
        {canManage && <BugCategoryManager scope={scope} categories={categories} focusedCategory={focusedCategory} open={categoriesOpen}
            onOpenChange={setCategoriesOpen} returnFocus={categoryButton}/>}
        {canManage && statusDraft && <BugStatusManager scope={scope} workflow={statusDraft} returnFocus={statusButton}
            onClose={() => setStatusDraft(null)} onReload={() => {setStatusDraft(null); void inbox.refetch()}}/>}
    </Tabs.Root>
}
