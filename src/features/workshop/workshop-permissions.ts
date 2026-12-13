import type {WorkshopPermission} from "./workshop-types"

export const permissionGroups: {title: string; permissions: WorkshopPermission[]}[] = [
    {title: "Administration", permissions: ["Administrator", "Manage organization", "Manage dashboard", "Manage connection defaults", "Manage roles", "Manage members", "Change nicknames"]},
    {title: "Invitations & teams", permissions: ["Create invites", "Manage invites", "Manage teams"]},
    {title: "Projects", permissions: ["View all projects", "Manage projects", "Manage connections"]},
    {title: "Tracking", permissions: ["Manage tasks", "Manage calendar", "Manage roadmap", "Report issues", "Manage bug reports", "Manage issue portal"]},
    {title: "Design", permissions: ["Edit ERD", "Edit UML diagrams"]},
    {title: "Resources", permissions: ["Manage notes", "Manage wiki"]},
]
export const availablePermissions = permissionGroups.flatMap(group => group.permissions)
export const legacyPermissionGroup = {title: "Legacy access", permissions: ["Edit ideation"] satisfies WorkshopPermission[]}
export const permissionLabels: Partial<Record<WorkshopPermission, string>> = {
    "Manage bug reports": "Manage issues",
    "Edit ideation": "Legacy project editing",
}
export const permissionDescriptions: Record<WorkshopPermission, string> = {
    Administrator: "All regular permissions. Role hierarchy and owner-only actions still apply.",
    "Manage organization": "Edit the organization profile and manage its dashboard.",
    "Manage dashboard": "Customize and publish the organization dashboard without changing its profile.",
    "Manage roles": "Create and edit roles, and assign roles to members below your highest role. When editing roles, you can only select permissions you hold.",
    "Manage members": "Remove members below your highest role. Team leadership must be reassigned first.",
    "Change nicknames": "Set organization-specific display names for members.",
    "Create invites": "Create invitation links and view or revoke links you created.",
    "Manage invites": "Create invitations and view or revoke any active organization invitation link.",
    "Manage teams": "Create, rename, delete, and change team membership or leadership.",
    "View all projects": "See projects belonging to teams you have not joined. Editing still needs its own permission.",
    "Manage projects": "Create, edit, move, archive, and delete projects. Includes roadmap and project connection management.",
    "Manage connections": "Manage built-in project links and automation rules. Rules also require access to their action targets.",
    "Manage connection defaults": "Choose which built-in links are enabled by default when setting up projects and roadmaps.",
    "Manage tasks": "Create and customize To-do boards and manage their tasks.",
    "Manage calendar": "Create, edit, and delete project calendar events.",
    "Edit ERD": "Edit database diagrams and apply SQL or imported drafts to accessible projects.",
    "Edit UML diagrams": "Create, name, edit, and delete UML diagrams in accessible projects.",
    "Manage notes": "Create, edit, and delete notes in accessible projects.",
    "Manage wiki": "Create, edit, restore, and delete wiki pages in accessible projects.",
    "Report issues": "File issue reports from inside accessible projects.",
    "Manage bug reports": "File and triage issue reports and manage issue categories.",
    "Manage issue portal": "View, enable, disable, or replace the public issue reporting link.",
    "Manage roadmap": "Update phases, ownership, deliverables, and cycle or release progress without managing project details.",
    "Edit ideation": "Existing access to ERD, UML diagrams, Notes, and archived Playground content.",
}
export const impliedPermissionSources: Partial<Record<WorkshopPermission, WorkshopPermission[]>> = {
    "Edit ERD": ["Edit ideation"], "Edit UML diagrams": ["Edit ideation"], "Manage notes": ["Edit ideation"],
    "Manage roadmap": ["Manage projects"], "Manage connections": ["Manage projects"], "Manage dashboard": ["Manage organization"], "Create invites": ["Manage invites"],
    "Report issues": ["Manage bug reports"],
}
export function grantsWorkshopPermission(permissions: readonly WorkshopPermission[], permission: WorkshopPermission) {
    return permissions.includes("Administrator") || permissions.includes(permission) || (impliedPermissionSources[permission] ?? []).some(source => permissions.includes(source))
}
