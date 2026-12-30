import {WorkshopSkeleton} from "@/features/workshop/workshop-skeleton"
import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState} from "react"
import {
    ArrowLeft,
    Building2,
    Check,
    ChevronDown,
    Link2,
    LoaderCircle,
    LogOut,
    Maximize,
    Menu,
    Minimize,
    Plus,
    Settings,
    Workflow,
    X,
} from "lucide-react"
import {ArrowSquareOutIcon} from "@phosphor-icons/react/dist/csr/ArrowSquareOut"
import {CaretLeftIcon} from "@phosphor-icons/react/dist/csr/CaretLeft"
import {CaretRightIcon} from "@phosphor-icons/react/dist/csr/CaretRight"
import {FolderSimpleIcon} from "@phosphor-icons/react/dist/csr/FolderSimple"
import {QRCodeCanvas} from "qrcode.react"
import {Link, Navigate, NavLink, Outlet, useLocation, useNavigate, useParams,} from "react-router-dom"

import {useAppSelector} from "@/app/hooks"
import {ChatDialog} from "@/features/chat/chat-dialog"
import {WorkshopNotifications} from "@/features/workshop/workshop-notifications"
import {isNativeWorkshop, NativeWorkspaceDetails} from "@/features/workshop/native-workshop"
import {ConnectionLightning, ConnectionLightningProvider} from "@/features/workshop/connections/connection-lightning"
import {WorkshopStorageNotice} from "@/features/workshop/workshop-limit-notices"
import {WorkshopNotePins} from "@/features/workshop/workshop-note-pins"
import {ThemeToggle} from "@/components/theme-toggle"
import {UserAvatar} from "@/components/user-avatar"
import {WorkspaceAvatar} from "@/features/workshop/workspace-avatar"
import {Avatar, AvatarFallback, AvatarImage} from "@/components/ui/avatar"
import {Button} from "@/components/ui/button"
import {Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle,} from "@/components/ui/dialog"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {Input} from "@/components/ui/input"
import {Label} from "@/components/ui/label"
import {Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select"
import {Tooltip} from "@/components/ui/tooltip"
import {TooltipHost} from "@/components/ui/tooltip-host"
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuLabel,
    ContextMenuSeparator,
    ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {useOrganizationColorScheme} from "@/features/workshop/appearance/use-organization-color-scheme"
import {OrganizationSetupDialog} from "@/features/workshop/organization-setup-dialog"
import {useCreateOrJoinOrganization} from "@/features/workshop/use-create-or-join-organization"
import {extractInviteToken} from "@/features/workshop/organization-invite-code"
import {useWorkshop} from "@/features/workshop/workshop-context"
import {hasWorkshopPermission} from "@/features/workshop/workshop-access"
import {mapApiProject, mapWorkshopMember} from "@/features/workshop/workshop-data"
import {useWorkshopPresence} from "@/features/workshop/use-workshop-presence"
import {useSignOut} from "@/features/auth/use-sign-out"
import {MemberSidebarEntry} from "@/features/workshop/member-sidebar-entry"
import {MemberPageNavigation} from "@/features/workshop/workshop-member-page"
import {
    clearWorkshopResumePath,
    getSelectedProjectId,
    setSelectedOrganizationId,
    setSelectedProjectId,
} from "@/features/workshop/workshop-storage"
import type {
    ColorScheme,
    WorkshopMember,
    WorkshopOrganization,
    WorkshopPresenceStatus,
    WorkshopProject,
    WorkshopTeam,
} from "@/features/workshop/workshop-types"
import {cn} from "@/lib/utils"
import {ProjectToolsNavigation} from "@/features/workshop/project-tools-navigation"
import {WorkshopNavigationGroup} from "@/features/workshop/workshop-navigation-group"
import {WorkshopHistoryButtons} from "@/features/workshop/workshop-history-buttons"
import {organizationNavigation} from "@/features/workshop/workshop-navigation"
import {calendarView} from "@/features/workshop/calendar-view"
import {projectNavigationCategories, projectToolLabels} from "@/features/workshop/project-tools"
import {useCompactWorkshop, useWorkshopTouchLandscape, WorkshopContentWidthContext} from "@/hooks/use-compact-workshop"
import "@/features/workshop/workshop-responsive.css"
import {ResponsiveWorkshopPanel} from "@/features/workshop/responsive-workshop-panel"
import {
    useCreateOrganizationInviteMutation,
    useListOrganizationMemberPageQuery,
    useListOrganizationMembersQuery,
    useListOrganizationRolesQuery,
    useListProjectsQuery,
    useListTeamsQuery,
} from "@/services/api"

export type WorkshopOutletContext = {
    organization: WorkshopOrganization
    project?: WorkshopProject
    projectsLoading?: boolean
    selectProject: (projectId: string) => void
    isPersistedOrganization: boolean
    canInvite: boolean
    openInviteDialog: () => void
    /** Previews a color scheme without saving it; pass nothing to restore the saved one. */
    previewColorScheme: (scheme?: ColorScheme) => void
    setDashboardEditing?: (editing: boolean) => void
    dashboardPickerDock?: HTMLElement | null
    pageFullscreen?: boolean
    presenceByUserId?: ReadonlyMap<string, WorkshopPresenceStatus>
}

const teamColors = ["#a78bfa", "#38bdf8", "#fb7185", "#34d399", "#fbbf24"]
const statusLabels: Record<Exclude<WorkshopPresenceStatus, "offline">, string> = {
    online: "Online",
    away: "Away",
    dnd: "Do Not Disturb",
    invisible: "Invisible",
}
const guidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const pageTitles: Record<string, string> = {
    ...projectToolLabels,
    dashboard: "Dashboard",
    connections: "Connections",
    projects: "Projects",
    "project-detail": "Project details",
    teams: "Teams",
    "org-chart": "Organization chart",
    settings: "Settings",
}
const connectableTools: Record<string, string> = {
    todo: "todo", calendar: "calendar", "bug-reports": "bug-reports", sdlc: "sdlc", erd: "erd",
    uml: "uml", "project-wiki": "wiki", notes: "notes",
}

export function WorkshopLayout() {
    const nativeShell = isNativeWorkshop()
    const {organizationId} = useParams()
    const {organizationById, organizations, isLoading: areOrganizationsLoading} = useWorkshop()
    const location = useLocation()
    const navigate = useNavigate()
    const user = useAppSelector((state) => state.auth.user)
    const setup = useCreateOrJoinOrganization(openOrganization)

    function openOrganization(organizationId: string) {
        setSelectedOrganizationId(organizationId)
        navigate(`/workshop/${organizationId}/dashboard`)
    }

    const [membersOpen, setMembersOpen] = useState(true)
    const [pageFullscreen, setPageFullscreen] = useState(false)
    const enterFullscreenButton = useRef<HTMLButtonElement>(null)
    const exitFullscreenButton = useRef<HTMLButtonElement>(null)
    const [dashboardEditing, setDashboardEditing] = useState(false)
    const [dashboardPickerDock, setDashboardPickerDock] = useState<HTMLElement | null>(null)
    const mainColumn = useRef<HTMLElement>(null)
    const [contentWidth, setContentWidth] = useState<number | null>(null)
    const compactViewport = useCompactWorkshop()
    const touchLandscape = useWorkshopTouchLandscape()
    const compact = compactViewport || touchLandscape
    const compactChatViewport = useCompactWorkshop(760)
    const chatInHeader = compactChatViewport || touchLandscape
    const [chatHeaderAnchor, setChatHeaderAnchor] = useState<HTMLSpanElement | null>(null)
    const compactMembersViewport = useCompactWorkshop(1400)
    const compactMembers = nativeShell || compactMembersViewport
    const stackMemberOverview = useCompactWorkshop(640)
    const [navigationOpen, setNavigationOpen] = useState(false)
    const [compactMembersOpen, setCompactMembersOpen] = useState(false)
    useEffect(() => {setNavigationOpen(false); setCompactMembersOpen(false)}, [location.pathname, compact, compactMembers])
    useEffect(() => {
        if (!pageFullscreen) return
        const enterButton = enterFullscreenButton.current
        exitFullscreenButton.current?.focus({preventScroll: true})

        function exitOnEscape(event: KeyboardEvent) {
            if (event.key !== "Escape" || event.defaultPrevented || event.repeat) return
            event.preventDefault()
            setPageFullscreen(false)
        }

        window.addEventListener("keydown", exitOnEscape)
        return () => {
            window.removeEventListener("keydown", exitOnEscape)
            enterButton?.focus({preventScroll: true})
        }
    }, [pageFullscreen])
    const [projectGroupsOpen, setProjectGroupsOpen] = useState<Record<string, boolean>>({planning: true, design: true, knowledge: true})
    const [projectsOpen, setProjectsOpen] = useState(true)
    const projectsSubmenuId = useId()
    const [memberQuery, setMemberQuery] = useState("")
    const [memberPageRequest, setMemberPageRequest] = useState({organizationId, page: 0})
    const memberPage = memberPageRequest.organizationId === organizationId ? memberPageRequest.page : 0
    const memberSearch = useDeferredValue(memberQuery.trim())
    const [inviteOpen, setInviteOpen] = useState(false)
    const [inviteLink, setInviteLink] = useState("")
    const [inviteExpiresAt, setInviteExpiresAt] = useState("")
    const [inviteError, setInviteError] = useState("")
    const [copied, setCopied] = useState<"code" | "link" | null>(null)
    const inviteCode = extractInviteToken(inviteLink) ?? ""
    const {isSigningOut, signOut} = useSignOut()
    const [createOrganizationInvite, {isLoading: isCreatingInvite}] = useCreateOrganizationInviteMutation()
    const baseOrganization = organizationId ? organizationById(organizationId) : undefined
    const isPersistedOrganization = Boolean(organizationId && guidPattern.test(organizationId))
    const {currentData: apiTeams, isError: areTeamsUnavailable} = useListTeamsQuery(organizationId ?? "", {
        skip: !isPersistedOrganization || !baseOrganization,
    })
    const teamsStatus = isPersistedOrganization && !apiTeams
        ? (areTeamsUnavailable ? "unavailable" : "loading")
        : undefined
    const memberPageScope = {organizationId: organizationId ?? ""}
    const {currentData: firstMemberPage, error: membershipError, isLoading: areMembersLoading} =
        useListOrganizationMemberPageQuery(memberPageScope, {skip: !isPersistedOrganization})
    const browseMembers = memberPage !== 0 || memberSearch !== ""
    const sidebarPage = useListOrganizationMemberPageQuery({...memberPageScope, page: memberPage, search: memberSearch}, {
        skip: !isPersistedOrganization || !browseMembers || !(compactMembers ? compactMembersOpen : membersOpen),
    })
    const displayedMemberPage = browseMembers ? sidebarPage.currentData : firstMemberPage
    // Existing editors with full-roster pickers subscribe only on the routes that use them.
    const rosterPath = /\/(?:projects(?:\/[^/]+)?|teams|org-chart|todo|sdlc|project-wiki|settings\/(?:roles|invites))\/?$/i
    const {currentData: apiMembers} = useListOrganizationMembersQuery(organizationId ?? "", {
        skip: !isPersistedOrganization || !rosterPath.test(location.pathname),
    })
    const {currentData: apiRoles} = useListOrganizationRolesQuery(organizationId ?? "", {
        skip: !isPersistedOrganization,
    })
    const {currentData: apiProjects, isFetching: areProjectsFetching} = useListProjectsQuery(organizationId ?? "", {
        skip: !isPersistedOrganization,
    })
    const {presenceByUserId, status: currentStatus, setStatus} = useWorkshopPresence(
        organizationId ?? "",
        isPersistedOrganization,
    )
    const {previewColorScheme} = useOrganizationColorScheme(organizationId ?? "", isPersistedOrganization)
    const organization = useMemo(() => {
        if (!baseOrganization) return undefined

        const roles = apiRoles
            ? apiRoles.map((role) => ({
                id: role.id,
                name: role.name,
                color: role.color,
                order: role.position,
                permissions: role.permissions,
                isOwnerRole: role.isOwnerRole,
                isDefaultRole: role.isDefaultRole,
                memberCount: role.memberCount,
            }))
            : baseOrganization.roles

        const members = apiMembers ?? (firstMemberPage
            ? [firstMemberPage.viewer, ...firstMemberPage.items.filter(member => member.id !== firstMemberPage.viewer.id)]
            : undefined)
        return {
            ...baseOrganization,
            roles,
            members: members
                ? members.map(member => mapWorkshopMember(member, roles, presenceByUserId.get(member.id.toLowerCase())))
                : baseOrganization.members.map((member) => ({
                    ...member,
                    presenceStatus: member.presenceStatus ?? (member.online ? "online" : "offline"),
                })),
            teams: apiTeams
                ? apiTeams.map((team, index): WorkshopTeam => ({
                    id: team.id,
                    name: team.name,
                    description: team.description ?? "",
                    avatarUrl: team.avatarUrl,
                    color: teamColors[index % teamColors.length],
                    leaderId: team.leaderUserId,
                    memberIds: team.memberIds ?? [team.leaderUserId],
                    memberCount: team.memberCount,
                }))
                : baseOrganization.teams,
            projects: apiProjects
                ? apiProjects.map(mapApiProject)
                : baseOrganization.projects,
        }
    }, [apiMembers, apiProjects, apiRoles, apiTeams, baseOrganization, firstMemberPage, presenceByUserId])
    const [projectId, setProjectId] = useState(() =>
        new URLSearchParams(location.search).get("project") ?? (organizationId ? getSelectedProjectId(user?.id, organizationId) : null),
    )

    const visibleProjects = useMemo(() => {
        if (!organization) return []
        if (isPersistedOrganization) return organization.projects

        const currentMember = organization.members.find((member) =>
            member.id === user?.id || member.id === "current",
        )
        const canViewAll = hasWorkshopPermission(
            organization,
            user?.id ?? currentMember?.id,
            "View all projects",
        )

        return organization.projects.filter((project) =>
            canViewAll || currentMember?.teamIds.some((teamId) => project.teamIds.includes(teamId)),
        )
    }, [isPersistedOrganization, organization, user?.id])

    const selectedProject = visibleProjects.find((candidate) => candidate.id === projectId)
    const projectsLoading = isPersistedOrganization && apiProjects === undefined && areProjectsFetching
    const shouldUseFirstProject = !projectId || !projectsLoading
    const project = selectedProject ?? (shouldUseFirstProject ? visibleProjects[0] : undefined)

    useEffect(() => {
        const linkedProject = new URLSearchParams(location.search).get("project")
        if (linkedProject && linkedProject !== projectId && visibleProjects.some(candidate => candidate.id === linkedProject)) setProjectId(linkedProject)
    }, [location.pathname, location.search, projectId, visibleProjects])

    useEffect(() => {
        if (!organization || !project) return
        if (project.id !== projectId) setProjectId(project.id)
        setSelectedOrganizationId(organization.id)
        setSelectedProjectId(user?.id, organization.id, project.id)
    }, [organization, project, projectId, user?.id])

    const memberGroups = useMemo(() => {
        if (!organization || !membersOpen && !compactMembersOpen) return []
        const query = memberQuery.trim().toLowerCase()
        const groups = new Map<string, WorkshopMember[]>()
        const members = isPersistedOrganization
            ? displayedMemberPage?.items.map(member => mapWorkshopMember(member, organization.roles, presenceByUserId.get(member.id.toLowerCase()))) ?? []
            : organization.members.filter(member => !query || `${member.name} ${member.username}`.toLowerCase().includes(query))
        for (const member of members) {
            const group = groups.get(member.roleId)
            if (group) group.push(member)
            else groups.set(member.roleId, [member])
        }
        return [...organization.roles].sort((a, b) => a.order - b.order)
            .map(role => ({role, members: groups.get(role.id) ?? []}))
            .filter(group => group.members.length > 0)
    }, [organization, membersOpen, compactMembersOpen, memberQuery, displayedMemberPage, isPersistedOrganization, presenceByUserId])

    const activePath = location.pathname.includes("/projects/")
        ? "project-detail"
        : location.pathname.includes("/settings")
            ? "settings"
            : location.pathname.split("/").at(-1) ?? "dashboard"
    const personalCalendar = activePath === "calendar" && calendarView(new URLSearchParams(location.search).get("view")) === "personal"
    const pageTitle = personalCalendar ? "Personal Calendar" : pageTitles[activePath] ?? "Workshop"
    const activeToolCategory = projectNavigationCategories.find(category => category.tools.some(path => path === activePath))

    useEffect(() => {
        if (activeToolCategory) setProjectGroupsOpen(current => ({...current, [activeToolCategory.id]: true}))
        if (activePath === "project-detail") setProjectsOpen(true)
    }, [activePath, activeToolCategory])

    const accessDenied = membershipError && "status" in membershipError &&
        (membershipError.status === 403 || membershipError.status === 404)
    useLayoutEffect(() => {
        const column = mainColumn.current
        if (!column) return
        const measure = () => setContentWidth(column.clientWidth)
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(column)
        return () => observer.disconnect()
    }, [organization?.id, areOrganizationsLoading, areMembersLoading, accessDenied])
    if (isPersistedOrganization && accessDenied) return <Navigate replace to="/workshop?choose=1"/>

    if (isPersistedOrganization && (areOrganizationsLoading || areMembersLoading)) {
        return <WorkshopSkeleton layout="shell" label="Loading workshop…"/>
    }

    if (!organizationId || !organization) return <Navigate replace to="/workshop"/>

    const activeOrganizationId = organization.id
    function selectProject(nextProjectId: string) {
        setProjectId(nextProjectId)
        setSelectedProjectId(user?.id, activeOrganizationId, nextProjectId)
        const params = new URLSearchParams(location.search)
        if (params.has("project") || location.pathname.endsWith("/project-wiki")) {
            params.set("project", nextProjectId)
            for (const key of ["page", "report", "todo", "todoProject", "task"]) params.delete(key)
            navigate({pathname: location.pathname, search: params.toString()}, {replace: true})
        }
    }

    const canInvite = isPersistedOrganization &&
        hasWorkshopPermission(organization, user?.id, "Create invites")

    async function openInviteDialog() {
        setInviteOpen(true)
        setInviteLink("")
        setInviteExpiresAt("")
        setInviteError("")
        setCopied(null)

        try {
            const invite = await createOrganizationInvite(activeOrganizationId).unwrap()
            setInviteLink(`${window.location.origin}/workshop?invite=${invite.token}`)
            setInviteExpiresAt(invite.expiresAtUtc)
        } catch {
            setInviteError("The invite link could not be created. Please try again.")
        }
    }

    async function copyInvite(kind: "code" | "link") {
        try {
            await navigator.clipboard.writeText(kind === "code" ? inviteCode : inviteLink)
            setCopied(kind)
        } catch {
            setInviteError("Copying was blocked by your browser. Select and copy the code manually.")
        }
    }

    const outletContext: WorkshopOutletContext = {
        presenceByUserId,
        organization,
        project,
        projectsLoading,
        selectProject,
        isPersistedOrganization,
        canInvite,
        openInviteDialog: () => void openInviteDialog(),
        previewColorScheme,
        setDashboardEditing,
        dashboardPickerDock,
        pageFullscreen,
    }
    const sidebarMembers = memberGroups.flatMap(group => group.members)
    const sidebarOrganization = {...organization, members: [
        ...organization.members.filter(member => !sidebarMembers.some(candidate => candidate.id === member.id)),
        ...sidebarMembers,
    ]}

    return <ConnectionLightningProvider organizationId={activeOrganizationId} projectId={isPersistedOrganization ? project?.id : undefined}
        todoCalendarEnabled={project?.todoCalendarEnabled !== false}>
        <div className={cn("workshop-shell", (compactMembers || !membersOpen) && "members-collapsed")} data-page-fullscreen={pageFullscreen || undefined}
             data-native-shell={nativeShell || undefined}
             data-compact-navigation={compact || undefined}>
            {nativeShell && <NativeWorkspaceDetails organization={organization} projects={visibleProjects} project={project} title={pageTitle}
                chatAvailable={isPersistedOrganization && !!user?.id} selectProject={selectProject} openMembers={() => setCompactMembersOpen(true)}/>}
            <TooltipHost key={location.pathname}/>
            {!nativeShell && <ResponsiveWorkshopPanel compact={compact} open={navigationOpen} onOpenChange={setNavigationOpen} title="Zphiro" side="left">
            <aside className="workshop-sidebar">
                <div className="workshop-org-header">
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button className="workshop-org-switcher h-auto" type="button" variant="ghost">
                                <WorkspaceAvatar className="workshop-org-mark" name={organization.name} avatarUrl={organization.avatarUrl} kind="organization"/>
                                <span><strong>{organization.name}</strong><small>Switch organization</small></span>
                                <ChevronDown/>
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="workshop-org-menu">
                            {organizations.map((candidate) => (
                                <DropdownMenuItem key={candidate.id} onSelect={() => openOrganization(candidate.id)}>
                                    <WorkspaceAvatar className="workshop-org-mark" name={candidate.name} avatarUrl={candidate.avatarUrl} kind="organization"/>
                                    <span>{candidate.name}</span>
                                    {candidate.id === activeOrganizationId && <Check className="ml-auto"/>}
                                </DropdownMenuItem>
                            ))}
                            <DropdownMenuSeparator/>
                            <DropdownMenuItem onSelect={() => navigate(`/workshop/${activeOrganizationId}/settings`)}>
                                <Settings aria-hidden="true"/> Settings
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                                <NavLink to="connections"><Workflow aria-hidden="true"/> Connections</NavLink>
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => navigate("/workshop?choose=1")}><Building2/> Organization
                                Selector</DropdownMenuItem>
                            <DropdownMenuItem disabled={!canInvite}
                                              onSelect={() => void openInviteDialog()}><Link2/> Invite
                                members</DropdownMenuItem>
                            <DropdownMenuItem onSelect={setup.openCreate}><Plus/> Create an
                                organization</DropdownMenuItem>
                            <DropdownMenuItem onSelect={setup.openJoin}><Link2/> Join Org</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>

                <nav aria-label="Workshop navigation" className="workshop-nav">
                    <WorkshopNavigationGroup title="Organization" items={organizationNavigation} activePath={activePath} dashboardEditing={dashboardEditing}/>
                    {projectNavigationCategories.map(category => <ProjectToolsNavigation key={`${user?.id}:${activeOrganizationId}:${category.id}`} userId={user?.id ?? "current"}
                        organizationId={activeOrganizationId} projectId={project?.id} isPersistedOrganization={isPersistedOrganization}
                        category={category} active={category === activeToolCategory} expanded={projectGroupsOpen[category.id] ?? true}
                        onToggle={() => setProjectGroupsOpen(current => ({...current, [category.id]: !current[category.id]}))}/>)}
                    <div className={cn("workshop-nav-group workshop-projects-group", projectsOpen && "open")}>
                        <div className="workshop-projects-heading">
                            <NavLink
                                className={cn(
                                    "workshop-nav-group-trigger workshop-projects-link",
                                    (activePath === "projects" || activePath === "project-detail") && "active",
                                )}
                                end to="projects"
                            >
                                Projects
                            </NavLink>
                            <button
                                aria-label={projectsOpen ? "Collapse projects" : "Expand projects"}
                                aria-expanded={projectsOpen}
                                aria-controls={projectsSubmenuId}
                                className="workshop-projects-toggle"
                                onClick={() => setProjectsOpen((open) => !open)}
                                type="button"
                            >
                                <CaretRightIcon aria-hidden="true" className="workshop-nav-chevron"/>
                            </button>
                        </div>
                        <div className="workshop-nav-submenu" id={projectsSubmenuId}>
                            {visibleProjects.map((candidate) => {
                                const isCurrent = candidate.id === project?.id
                                return (
                                    <ContextMenu key={candidate.id}>
                                        <ContextMenuTrigger className="workshop-project-context-trigger">
                                            <NavLink
                                                aria-label={`${candidate.name}${isCurrent ? ", current project" : ""}`}
                                                className={({isActive}) => cn(
                                                    "workshop-nav-link workshop-project-entry",
                                                    isActive && "active",
                                                    isCurrent && "current",
                                                )}
                                                data-tooltip={`${candidate.name}${isCurrent ? " — current project" : ""}`}
                                                to={`projects/${candidate.id}`}
                                            >
                                                <span>{candidate.name}</span>
                                                {isCurrent && <i aria-hidden="true" className="workshop-current-project-dot"/>}
                                            </NavLink>
                                        </ContextMenuTrigger>
                                        <ContextMenuContent className="workshop-project-context-menu">
                                            <ContextMenuLabel className="workshop-project-context-header">
                                                <span><FolderSimpleIcon weight="duotone"/></span>
                                                <span>
                                                    <strong data-tooltip={candidate.name}>{candidate.name}</strong>
                                                    <small>{isCurrent ? "Current project" : "Project actions"}</small>
                                                </span>
                                            </ContextMenuLabel>
                                            <ContextMenuSeparator/>
                                            <ContextMenuItem
                                                className="workshop-project-context-item"
                                                onSelect={() => navigate(`/workshop/${activeOrganizationId}/projects/${candidate.id}`)}
                                            >
                                                <ArrowSquareOutIcon/><span>Open project</span>
                                            </ContextMenuItem>
                                            <ContextMenuItem
                                                className="workshop-project-context-item"
                                                disabled={isCurrent}
                                                onSelect={() => selectProject(candidate.id)}
                                            >
                                                <Check/>
                                                <span>{isCurrent ? "Selected as current" : "Set as current project"}</span>
                                                {isCurrent && <span className="workshop-project-context-status">Active</span>}
                                            </ContextMenuItem>
                                        </ContextMenuContent>
                                    </ContextMenu>
                                )
                            })}
                        </div>
                    </div>
                </nav>

                <div className="workshop-sidebar-footer">
                    <Link onClick={clearWorkshopResumePath} to="/"><ArrowLeft aria-hidden="true"/><span>Back to Zphiro</span></Link>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button className="workshop-sidebar-user h-auto" type="button" variant="ghost"
                                    data-presence-status={currentStatus}>
                <span className="workshop-sidebar-user-avatar">
                  {user ? <UserAvatar className="size-8" user={user}/> :
                      <span className="workshop-user-fallback">YO</span>}
                    <i className={`presence-${currentStatus}`}/>
                </span>
                                <span><strong>{user ? `${user.firstName} ${user.lastName}` : "You"}</strong><small>{statusLabels[currentStatus]}</small></span>
                                <ChevronDown className="workshop-status-chevron"/>
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="workshop-presence-menu" side="top">
                            <DropdownMenuRadioGroup
                                onValueChange={(value) => setStatus(value as Exclude<WorkshopPresenceStatus, "offline">)}
                                value={currentStatus}
                            >
                                {(Object.entries(statusLabels) as [Exclude<WorkshopPresenceStatus, "offline">, string][]).map(([value, label]) => (
                                    <DropdownMenuRadioItem key={value} value={value} data-presence-status={value}>
                                        <i className={`workshop-status-dot presence-${value}`}/>
                                        <span><strong>{label}</strong>{value === "invisible" &&
                                            <small>Appear offline</small>}</span>
                                    </DropdownMenuRadioItem>
                                ))}
                            </DropdownMenuRadioGroup>
                            <DropdownMenuSeparator/>
                            <DropdownMenuItem
                                className="workshop-presence-logout"
                                disabled={isSigningOut}
                                onSelect={() => void signOut()}
                                variant="destructive"
                            >
                                <LogOut/>
                                {isSigningOut ? "Signing out…" : "Log out"}
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </aside>
            </ResponsiveWorkshopPanel>}

            <section ref={mainColumn} className="workshop-main-column">
                {!nativeShell && <header className="workshop-topbar">
                    {compact && <Tooltip label="Open workshop navigation">
                        <Button variant="outline" size="icon" className="workshop-navigation-toggle" aria-label="Open workshop navigation" aria-expanded={navigationOpen} onClick={() => setNavigationOpen(true)}><Menu aria-hidden="true"/></Button>
                    </Tooltip>}
                    <div className="workshop-topbar-title connection-node-anchor">
                        <div className="workshop-topbar-heading">
                            <WorkshopHistoryButtons/>
                            <h1 data-tooltip={pageTitle}>
                                <span>{pageTitle}</span>
                                {!personalCalendar && connectableTools[activePath] && <ConnectionLightning key={`${project?.id}:${activePath}`}
                                    node={{kind: connectableTools[activePath], label: pageTitle}}
                                    scope={{organizationId: activeOrganizationId, projectId: project?.id, isPersistedOrganization}}/>}
                            </h1>
                        </div>
                    </div>
                    <div className="workshop-topbar-actions">
                        <div className="workshop-project-select">
                            <span>Current project</span>
                            <Select
                                disabled={visibleProjects.length === 0}
                                onValueChange={selectProject}
                                value={project?.id}
                            >
                                <SelectTrigger
                                    aria-label="Current project"
                                    className="w-full min-w-0 border-0 bg-secondary text-secondary-foreground dark:bg-secondary dark:hover:bg-secondary [&_[data-slot=select-value]]:min-w-0 [&_[data-slot=select-value]]:flex-1 [&_[data-slot=select-value]]:text-left"
                                    data-tooltip={project?.name}
                                >
                                    <SelectValue placeholder="No project yet"/>
                                </SelectTrigger>
                                <SelectContent position="popper" align="start"
                                               className="w-(--radix-select-trigger-width) min-w-0">
                                    <SelectGroup className="grid grid-cols-1 gap-0.5">
                                        {visibleProjects.map((candidate) => (
                                            <SelectItem className="py-2 [&>span:last-child]:min-w-0" key={candidate.id}
                                                        value={candidate.id}>
                                                <span className="truncate" data-tooltip={candidate.name}>{candidate.name}</span>
                                            </SelectItem>
                                        ))}
                                    </SelectGroup>
                                </SelectContent>
                            </Select>
                        </div>
                        <WorkshopNotifications key={`${user?.id}:${activeOrganizationId}`} organizationId={activeOrganizationId} userId={user?.id ?? "current"} enabled={isPersistedOrganization && !!user?.id}/>
                        {chatInHeader && isPersistedOrganization && <span className="workshop-chat-header-slot" ref={setChatHeaderAnchor}/>}
                        <ThemeToggle/>
                        <Tooltip label="Enter full screen">
                            <Button ref={enterFullscreenButton} className="workshop-icon-button" type="button" variant="ghost" size="icon-sm"
                                aria-label="Enter full screen" onClick={() => setPageFullscreen(true)}>
                                <Maximize aria-hidden="true"/>
                            </Button>
                        </Tooltip>
                        {(compactMembers || !membersOpen) && (
                            <Tooltip label="Open members" align="end">
                                <Button aria-label="Open members" className="workshop-icon-button"
                                    onClick={() => compactMembers ? setCompactMembersOpen(true) : setMembersOpen(true)} size="icon" type="button" variant="ghost">
                                    <CaretLeftIcon aria-hidden="true" className="size-3.5" weight="bold"/>
                                </Button>
                            </Tooltip>
                        )}
                    </div>
                </header>}
                {nativeShell && <div className="workshop-native-notification-anchor">
                    <WorkshopNotifications native organizationId={activeOrganizationId} userId={user?.id ?? "current"} enabled={isPersistedOrganization && !!user?.id}/>
                </div>}

                {!pageFullscreen && <WorkshopStorageNotice organizationId={activeOrganizationId} persisted={isPersistedOrganization}/>}
                <WorkshopNotePins accountId={user?.id} organizationId={activeOrganizationId} projectId={project?.id}
                    persisted={isPersistedOrganization} aboveChat={isPersistedOrganization && !chatInHeader && !nativeShell && !pageFullscreen}>
                    <main className={cn("workshop-content", ["erd", "sdlc", "uml"].includes(activePath) && "workshop-content-canvas")}>
                        <WorkshopContentWidthContext value={contentWidth}>
                            <Outlet key={activeOrganizationId} context={outletContext}/>
                        </WorkshopContentWidthContext>
                    </main>
                </WorkshopNotePins>
                {pageFullscreen && <Tooltip label="Exit full screen" shortcut="Esc" align="end" onEscapeKeyDown={event => {
                    if (!event.defaultPrevented && !event.repeat) setPageFullscreen(false)
                }}>
                    <Button ref={exitFullscreenButton} type="button" variant="outline" size="icon" className="workshop-fullscreen-exit"
                        aria-label="Exit full screen" aria-keyshortcuts="Escape" onClick={() => setPageFullscreen(false)}>
                        <Minimize aria-hidden="true"/>
                    </Button>
                </Tooltip>}
            </section>

            {isPersistedOrganization &&
                <ChatDialog key={activeOrganizationId} currentUserId={user?.id} members={organization.members}
                            organizationId={activeOrganizationId} native={nativeShell}
                            headerAnchor={chatInHeader ? chatHeaderAnchor : undefined}/>}

            {(compactMembers || membersOpen) && (
                <ResponsiveWorkshopPanel compact={compactMembers} open={compactMembersOpen} onOpenChange={setCompactMembersOpen} title="Members" side="right">
                <aside className="workshop-members">
                    <header>
                        <div>
                            <Tooltip label="Collapse members" align="start">
                                <Button aria-label="Collapse members" className="workshop-members-collapse"
                                    onClick={() => compactMembers ? setCompactMembersOpen(false) : setMembersOpen(false)} size="icon" type="button" variant="ghost">
                                    <CaretRightIcon aria-hidden="true" className="size-3.5" weight="bold"/>
                                </Button>
                            </Tooltip>
                            <strong>Members</strong><span>{organization.memberCount ?? organization.members.length}</span>
                        </div>
                        <label><Input aria-label="Search members"
                                               className="border-0 bg-transparent focus-visible:ring-0 dark:bg-transparent"
                                               maxLength={100} onChange={(event) => {
                                                   setMemberQuery(event.target.value)
                                                   setMemberPageRequest({organizationId, page: 0})
                                               }}
                                               placeholder="Search" value={memberQuery}/></label>
                    </header>
                    <div className="workshop-member-list">
                        {memberGroups.map(({role, members}) => {
                            return (
                                <section key={role.id}>
                                    <h2 style={{color: role.color}}>{role.name} — {members.length}</h2>
                                    {members.map((member) => (
                                        <MemberSidebarEntry key={member.id} member={member} organization={sidebarOrganization}
                                                            overviewSide={stackMemberOverview ? "bottom" : "left"} teamsStatus={teamsStatus}>
                                            <Button className="workshop-member h-auto" type="button" variant="ghost">
                        <span className="workshop-member-avatar">
                          <Avatar className="size-8">
                            {member.avatarUrl && <AvatarImage alt={member.name} src={member.avatarUrl}/>}
                              <AvatarFallback style={{
                                  background: `${role.color}24`,
                                  color: "var(--foreground)"
                              }}>{member.initials}</AvatarFallback>
                          </Avatar>
                          <i className={`presence-${member.presenceStatus ?? (member.online ? "online" : "offline")}`}/>
                        </span>
                                                <span><strong>{member.name}</strong><small className="workshop-member-handle">{member.status ?? `@${member.username}`}</small></span>
                                            </Button>
                                        </MemberSidebarEntry>
                                    ))}
                                </section>
                            )
                        })}
                        {isPersistedOrganization && sidebarPage.isError &&
                            <Button variant="ghost" size="sm" onClick={() => void sidebarPage.refetch()}>Retry members</Button>}
                        {isPersistedOrganization && displayedMemberPage?.items.length === 0 &&
                            <p className="px-3 py-2 text-sm text-muted-foreground">No members found.</p>}
                    </div>
                    {isPersistedOrganization && <MemberPageNavigation page={memberPage} hasMore={!!displayedMemberPage?.hasMore}
                        busy={sidebarPage.isFetching || memberSearch !== memberQuery.trim()}
                        onPageChange={page => setMemberPageRequest({organizationId, page})}/>}
                </aside>
                </ResponsiveWorkshopPanel>
            )}

            <aside aria-label="Widget picker" className="workshop-dashboard-picker-slot" ref={setDashboardPickerDock}/>

            <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
                <DialogContent className="workshop-modal max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain sm:max-w-md" showCloseButton={false}>
                    <DialogHeader>
                        <div className="flex items-center justify-between gap-3">
                            <DialogTitle className="mt-0">Invite members</DialogTitle>
                            <DialogClose asChild>
                                <Button type="button" size="icon-sm" variant="ghost" aria-label="Close"><X aria-hidden="true"/></Button>
                            </DialogClose>
                        </div>
                        <DialogDescription>Anyone with this code or its invite link can join {organization.name}. It expires after 7
                            days.</DialogDescription>
                    </DialogHeader>
                    <div className="workshop-invite-content">
                        {isCreatingInvite ? (
                            <div className="workshop-loading"><LoaderCircle className="animate-spin"/> Creating a secure
                                link…</div>
                        ) : inviteLink ? (
                            <>
                                <figure className="grid justify-items-center gap-2 pb-3">
                                    <QRCodeCanvas value={inviteLink} size={168} marginSize={4} level="M" role="img" aria-label="Organization invite QR code"/>
                                    <figcaption className="text-center text-xs text-muted-foreground">Scan to join {organization.name}.</figcaption>
                                </figure>
                                <Label>Invite code</Label>
                                <div className="workshop-invite-copy-row">
                                    <Input aria-label="Invite code" readOnly value={inviteCode}/>
                                    <Button onClick={() => void copyInvite("code")} type="button">{copied === "code" ? <Check/> :
                                        <Link2/>}{copied === "code" ? "Copied" : "Copy code"}</Button>
                                </div>
                                <Button variant="ghost" size="sm" onClick={() => void copyInvite("link")} type="button">{copied === "link" ? <Check/> : <Link2/>}{copied === "link" ? "Link copied" : "Copy invite link"}</Button>
                                {inviteExpiresAt && <p>Expires {new Date(inviteExpiresAt).toLocaleString()}.</p>}
                            </>
                        ) : null}
                        {inviteError && <WorkshopToast variant="error" onDismiss={() => setInviteError("")}>{inviteError}</WorkshopToast>}
                    </div>
                </DialogContent>
            </Dialog>

            <OrganizationSetupDialog
                busy={setup.isCreating || setup.isJoining}
                error={setup.error}
                mode={setup.mode}
                onClose={setup.close}
                onSubmitCreate={setup.handleCreate}
                onSubmitJoin={setup.handleJoin}
            />
        </div>
    </ConnectionLightningProvider>
}
