export type WorkshopPermission =
    | "Administrator"
    | "Manage organization"
    | "Manage roles"
    | "Manage members"
    | "Change nicknames"
    | "Create invites"
    | "Manage teams"
    | "View all projects"
    | "Manage projects"
    | "Manage connections"
    | "Manage connection defaults"
    | "Manage tasks"
    | "Manage calendar"
    | "Edit ideation"
    | "Edit ERD"
    | "Edit UML diagrams"
    | "Manage notes"
    | "Manage wiki"
    | "Manage bug reports"
    | "Report issues"
    | "Manage issue portal"
    | "Manage roadmap"
    | "Manage dashboard"
    | "Manage invites"

export type WorkshopRole = {
    id: string
    name: string
    color: string
    order: number
    permissions: WorkshopPermission[]
    isOwnerRole?: boolean
    isDefaultRole?: boolean
    memberCount?: number
}

export type WorkshopPresenceStatus = "online" | "away" | "dnd" | "invisible" | "offline"

export type WorkshopMember = {
    id: string
    name: string
    username: string
    initials: string
    avatarUrl?: string
    roleId: string
    roleIds?: string[]
    isOwner?: boolean
    joinedAtUtc?: string
    teamIds: string[]
    online: boolean
    presenceStatus?: WorkshopPresenceStatus
    status?: string
    nickname?: string
    profileName?: string
}

export type WorkshopTeam = {
    id: string
    name: string
    description: string
    avatarUrl?: string | null
    color: string
    leaderId: string
    memberIds: string[]
    memberCount?: number
}

export type WorkshopProject = {
    githubRepositories?: import("./github-api").GitHubRepository[]
    todoCalendarEnabled?: boolean
    id: string
    name: string
    summary: string
    status: ProjectStatus
    teamIds: string[]
    leadUserId: string
    techStack: string[]
    repository: string
    sdlc: string
    database: string
    documentationUrl?: string
    designUrl?: string
    liveUrl?: string
    environments: string[]
    startDate?: string
    targetDate?: string
    updatedAt: string
}

export type ProjectStatus =
    | "Planning"
    | "In development"
    | "Review"
    | "On hold"
    | "Shipped"
    | "Archived"

export type WorkshopTaskStatus = "pending" | "progress" | "done"

export type WorkshopTask = {
    id: string
    projectId: string
    title: string
    description: string
    status: WorkshopTaskStatus
    priority: "Low" | "Medium" | "High"
    assigneeId?: string
    label: string
}

export type WorkshopConnectionDefaults = {
    todoCalendarEnabled: boolean
    sdlcTodoEnabled: boolean
}

export type WorkshopOrganization = {
    id: string
    ownerUserId: string
    name: string
    description: string
    initials: string
    avatarUrl?: string | null
    roles: WorkshopRole[]
    members: WorkshopMember[]
    teams: WorkshopTeam[]
    projects: WorkshopProject[]
    tasks: WorkshopTask[]
    memberCount?: number
    teamCount?: number
    connectionDefaults?: WorkshopConnectionDefaults
}

export type ApiOrganization = {
    id: string
    ownerUserId: string
    name: string
    description?: string | null
    avatarUrl?: string | null
    createdAtUtc: string
    updatedAtUtc?: string | null
    memberCount: number
    teamCount: number
    connectionDefaults?: WorkshopConnectionDefaults
}

export type ApiOrganizationInvite = {
    token: string
    expiresAtUtc: string
}
export type ActiveOrganizationInvite = {id: string; createdByUserId: string; createdAtUtc: string; expiresAtUtc: string}

export type ApiOrganizationRole = {
    id: string
    name: string
    color: string
    position: number
    isOwnerRole: boolean
    isDefaultRole: boolean
    permissions: WorkshopPermission[]
    memberCount: number
}

export type ApiOrganizationMember = {
    id: string
    email: string
    firstName: string
    lastName: string
    createdAtUtc: string
    username?: string
    dateOfBirth?: string | null
    avatarUrl?: string
    isOwner: boolean
    roleIds: string[]
    joinedAtUtc?: string
    nickname?: string | null
}

export type DirectoryMember = Omit<ApiOrganizationMember, "email" | "createdAtUtc" | "dateOfBirth" | "username"> & {
    username: string
}

export type OrganizationMemberPage = {items: DirectoryMember[]; hasMore: boolean; viewer: DirectoryMember}

export type ColorSchemeMode = "light" | "dark"

export type ColorSchemeGradient = {
    layout: "aurora" | "horizon" | "corners"
    /** Comma-separated surface names. Older palettes may use "both" for background and buttons. */
    placement: string
    first: string
    second: string
    third: string
}

export type ColorSchemePalette = {
    accent: string
    background: string
    surface: string
    sidebar: string
    text: string
    gradient?: ColorSchemeGradient | null
}

export type ColorScheme = {
    id: string
    name: string
    isPreset: boolean
    light: ColorSchemePalette
    dark: ColorSchemePalette
    updatedAtUtc?: string | null
}

/** The signed-in member's own workshop colors; other members never see them. */
export type MemberAppearance = {
    activeSchemeId: string
    maxCustomSchemes: number
    presets: ColorScheme[]
    customSchemes: ColorScheme[]
}

export type SaveColorSchemeInput = {
    name: string
    light: ColorSchemePalette
    dark: ColorSchemePalette
}

export type SaveOrganizationRoleInput = {
    name: string
    color: string
    position: number
    permissions: WorkshopPermission[]
}

export type ApiTeam = {
    id: string
    organizationId: string
    leaderUserId: string
    name: string
    description?: string | null
    avatarUrl?: string | null
    createdAtUtc: string
    updatedAtUtc?: string | null
    memberCount: number
    memberIds: string[]
}

export type ApiProject = {
    gitHubRepositories?: import("./github-api").GitHubRepository[] | null
    todoCalendarEnabled?: boolean
    id: string
    organizationId: string
    teamId: string
    leadUserId: string
    name: string
    summary: string
    status: ProjectStatus
    techStack: string[]
    repositoryUrl?: string | null
    documentationUrl?: string | null
    designUrl?: string | null
    liveUrl?: string | null
    sdlcMethod?: string | null
    databaseDetails?: string | null
    environments: string[]
    startDate?: string | null
    targetDate?: string | null
    createdAtUtc: string
    updatedAtUtc?: string | null
}

export type SaveProjectInput = {
    gitHubRepositories?: import("./github-api").GitHubSelection[]
    name: string
    summary: string
    status: ProjectStatus
    teamId: string
    leadUserId: string
    techStack: string[]
    repositoryUrl?: string
    documentationUrl?: string
    designUrl?: string
    liveUrl?: string
    sdlcMethod?: string
    databaseDetails?: string
    environments: string[]
    startDate?: string
    targetDate?: string
}

export type DashboardQuickLink = "teams" | "org-chart" | "sdlc" | "todo" | "calendar" | "bug-reports" | "erd" | "uml" | "project-wiki" | "project"
export type DashboardImageFrame = "top" | "top-inset" | "left" | "right" | "left-inset" | "right-inset" | "full"
export type DashboardGraph = "tasks" | "todos" | "bugs" | "bug-status" | "todo-activity" | "task-activity"
export type DashboardInfo = "org-todos" | "team-todos" | "personal-todos" | "org-tasks" | "team-tasks" | "personal-tasks" | "schedule" | "org-teams" | "org-members" | "team-members"
export type DashboardNewWidgetType = `link-${DashboardQuickLink}-${"card" | "chip"}` | `text-rows-${1 | 2 | 3}`
    | `image-${DashboardImageFrame}` | `graph-${DashboardGraph}` | `info-${DashboardInfo}`

export type DashboardWidgetType =
    | "welcome"
    | "quick-actions"
    | "quick-action-project"
    | "quick-action-tasks"
    | "quick-action-idea"
    | "quick-action-team"
    | "assigned-tasks"
    | "project-stats"
    | "recent-activity"
    | "online-members"
    | "project-overview"
    | "team-distribution"
    | "text"
    | "image-rounded"
    | DashboardNewWidgetType

export type DashboardWidgetSize = "full" | "two-thirds" | "half" | "third" | "sixth"
export type DashboardWidgetWidth = 0.5 | 1 | 1.25 | 1.5 | 2 | 2.5 | 3 | 3.5 | 4 | 4.5 | 5
export type DashboardWidgetHeight = 0.5 | 1 | 1.5 | 2 | 2.5 | 3 | 3.5 | 4
export type DashboardWidgetThemeColor = "primary" | "secondary" | "accent" | "muted" | "background" | "card" | "popover" | "sidebar"
export type DashboardWidgetAppearance = {
    radius?: number | null
    color?: DashboardWidgetThemeColor | `#${string}` | null
    opacity?: number | null
}

export type DashboardWidget = {
    id: string
    column?: number | null
    row?: number | null
    type: DashboardWidgetType
    sectionId?: string | null
    size?: DashboardWidgetSize
    width?: DashboardWidgetWidth
    height?: DashboardWidgetHeight
    content?: string | null
    appearance?: DashboardWidgetAppearance | null
}

export type OrganizationDashboard = {
    widgets: DashboardWidget[]
    publishedAtUtc?: string | null
    widgetGap?: number | null
}

export type PersonalDashboard = {
    widgets: DashboardWidget[]
    savedAtUtc?: string | null
    widgetGap?: number | null
}
