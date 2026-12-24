import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {type FormEvent, type ReactNode, useId, useState} from "react"
import {UserMinus, X} from "lucide-react"
import {Popover} from "radix-ui"
import {useAppSelector} from "@/app/hooks"
import {Button} from "@/components/ui/button"
import {
    ContextMenu,
    ContextMenuCheckboxItem,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuLabel,
    ContextMenuSeparator,
    ContextMenuSub,
    ContextMenuSubContent,
    ContextMenuSubTrigger,
    ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {Input} from "@/components/ui/input"
import {Label} from "@/components/ui/label"
import {getApiErrorMessage} from "@/features/auth/api-error"
import {DirectoryAvatar, DirectoryPersonDetails} from "./organization-directory-ui"
import {
    canManageWorkshopMember,
    canManageWorkshopRole,
    hasWorkshopPermission,
    highestWorkshopRole
} from "./workshop-access"
import type {WorkshopMember, WorkshopOrganization} from "./workshop-types"
import {
    useAddTeamMemberMutation,
    useAssignOrganizationRoleMutation,
    useChangeOrganizationMemberNicknameMutation,
    useRemoveOrganizationMemberMutation,
    useRemoveTeamMemberMutation,
} from "@/services/api"
import "./member-sidebar-entry.css"

export function MemberSidebarEntry({organization, member, teamsStatus, overviewSide = "left", children}: {
    organization: WorkshopOrganization
    member: WorkshopMember
    teamsStatus?: "loading" | "unavailable"
    overviewSide?: "left" | "bottom"
    children: ReactNode
}) {
    const currentUserId = useAppSelector(state => state.auth.user?.id)
    const overviewHeadingId = useId()
    const [overviewOpen, setOverviewOpen] = useState(false)
    const [nicknameOpen, setNicknameOpen] = useState(false)
    const [kickOpen, setKickOpen] = useState(false)
    const [error, setError] = useState("")
    const [assignRole, roleState] = useAssignOrganizationRoleMutation()
    const [addTeamMember, addTeamState] = useAddTeamMemberMutation()
    const [removeTeamMember, removeTeamState] = useRemoveTeamMemberMutation()
    const [changeNickname, nicknameState] = useChangeOrganizationMemberNicknameMutation()
    const [removeMember, kickState] = useRemoveOrganizationMemberMutation()

    const canManageMember = canManageWorkshopMember(organization, currentUserId, member.id)
    const actor = organization.members.find(candidate => candidate.id === currentUserId)
    const actorRole = highestWorkshopRole(organization, currentUserId)
    const targetRole = highestWorkshopRole(organization, member.id)
    const targetIsBelow = Boolean(currentUserId && currentUserId !== member.id && !member.isOwner && (actor?.isOwner || actorRole && targetRole && actorRole.order < targetRole.order))
    const canChangeRoles = targetIsBelow && hasWorkshopPermission(organization, currentUserId, "Manage roles")
    const canChangeTeams = hasWorkshopPermission(organization, currentUserId, "Manage teams")
    const canChangeNickname = hasWorkshopPermission(organization, currentUserId, "Change nicknames")
    const roles = organization.roles.filter(role => !role.isOwnerRole && !role.isDefaultRole && canManageWorkshopRole(organization, currentUserId, role))
    const teams = organization.teams
    const showRoles = canChangeRoles && roles.length > 0
    const showTeams = canChangeTeams && teams.length > 0
    const hasMemberActions = showRoles || showTeams || canChangeNickname
    const hasActions = hasMemberActions || canManageMember
    const busy = roleState.isLoading || addTeamState.isLoading || removeTeamState.isLoading || nicknameState.isLoading || kickState.isLoading

    async function toggleRole(roleId: string, assigned: boolean) {
        setError("")
        try {
            await assignRole({organizationId: organization.id, roleId, userId: member.id, assigned}).unwrap()
        } catch (failure) {
            setError(getApiErrorMessage(failure))
        }
    }

    async function toggleTeam(teamId: string, assigned: boolean) {
        setError("")
        try {
            if (assigned) await addTeamMember({organizationId: organization.id, teamId, userId: member.id}).unwrap()
            else await removeTeamMember({organizationId: organization.id, teamId, userId: member.id}).unwrap()
        } catch (failure) {
            setError(getApiErrorMessage(failure))
        }
    }

    async function saveNickname(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const nickname = String(new FormData(event.currentTarget).get("nickname") ?? "").trim()
        setError("")
        try {
            await changeNickname({
                organizationId: organization.id,
                userId: member.id,
                nickname: nickname || null
            }).unwrap()
            setNicknameOpen(false)
        } catch (failure) {
            setError(getApiErrorMessage(failure))
        }
    }

    async function kick() {
        setError("")
        try {
            await removeMember({organizationId: organization.id, userId: member.id}).unwrap();
            setKickOpen(false)
        } catch (failure) {
            setError(getApiErrorMessage(failure));
            setKickOpen(false)
        }
    }

    const trigger = <Popover.Trigger asChild>{children}</Popover.Trigger>
    // Radix uses the menu direction for submenu placement and horizontal arrow keys.
    const memberMenu = hasActions ? <ContextMenu dir="rtl" onOpenChange={open => {if (open) setOverviewOpen(false)}}><ContextMenuTrigger asChild>{trigger}</ContextMenuTrigger><ContextMenuContent className="workshop-member-panel workshop-member-menu" collisionPadding={8}>
            <ContextMenuLabel className="workshop-member-panel-header">
                <DirectoryAvatar member={member}/>
                <div className="workshop-member-identity">
                    <strong className="workshop-member-name">{member.name}</strong>
                    <p className="workshop-member-handle">@{member.username}</p>
                </div>
            </ContextMenuLabel>
            {showRoles && <ContextMenuSub>
                <ContextMenuSubTrigger chevronSide="left"><span>Manage roles</span></ContextMenuSubTrigger>
                <ContextMenuSubContent className="workshop-member-panel workshop-member-menu workshop-member-submenu">
                    <ContextMenuLabel className="workshop-member-submenu-heading">Roles</ContextMenuLabel>
                    {roles.map(role => <ContextMenuCheckboxItem
                        checked={(member.roleIds ?? [member.roleId]).includes(role.id)} disabled={busy} key={role.id}
                        onCheckedChange={checked => void toggleRole(role.id, checked === true)}
                        onSelect={event => event.preventDefault()}>
                        <i className="workshop-member-menu-dot" style={{background: role.color}}/><span className="workshop-member-menu-name">{role.name}</span>
                    </ContextMenuCheckboxItem>)}
                </ContextMenuSubContent>
            </ContextMenuSub>}
            {showTeams && <ContextMenuSub>
                <ContextMenuSubTrigger chevronSide="left"><span>Manage teams</span></ContextMenuSubTrigger>
                <ContextMenuSubContent className="workshop-member-panel workshop-member-menu workshop-member-submenu">
                    <ContextMenuLabel className="workshop-member-submenu-heading">Teams</ContextMenuLabel>
                    {teams.map(team => {
                        const assigned = team.memberIds.includes(member.id)
                        const isLeader = team.leaderId === member.id
                        return <ContextMenuCheckboxItem className={isLeader ? "data-disabled:opacity-80" : undefined} checked={assigned} disabled={busy || isLeader} key={team.id}
                                                        onCheckedChange={checked => void toggleTeam(team.id, checked === true)}
                                                        onSelect={event => event.preventDefault()}>
                            <i className="workshop-member-menu-dot" style={{background: team.color}}/><span className="workshop-member-menu-name">{team.name}</span>{isLeader &&
                            <small className="workshop-member-menu-badge">Leader</small>}
                        </ContextMenuCheckboxItem>
                    })}
                </ContextMenuSubContent>
            </ContextMenuSub>}
            {canChangeNickname && <ContextMenuItem onSelect={() => {
                setError("");
                setNicknameOpen(true)
            }}><span>Change nickname</span></ContextMenuItem>}
            {canManageMember && <>{hasMemberActions && <ContextMenuSeparator className="workshop-member-menu-divider"/>}<ContextMenuItem variant="destructive" onSelect={() => {
                setError("");
                setKickOpen(true)
            }}><span>Kick member</span></ContextMenuItem></>}
    </ContextMenuContent></ContextMenu> : trigger

    return <>
        <Popover.Root open={overviewOpen} onOpenChange={setOverviewOpen}>
            {memberMenu}
            <Popover.Portal>
                <Popover.Content className="workshop-member-panel workshop-member-overview directory-profile" aria-labelledby={overviewHeadingId}
                                 side={overviewSide} align={overviewSide === "left" ? "start" : "end"} sideOffset={8} collisionPadding={8}>
                    <header className="workshop-member-panel-header">
                        <DirectoryAvatar member={member}/>
                        <div className="workshop-member-identity">
                            <h2 id={overviewHeadingId} className="workshop-member-name">{member.name}</h2>
                            <p className="workshop-member-handle">@{member.username}</p>
                        </div>
                        <Popover.Close asChild>
                            <Button aria-label="Close member overview" size="icon-xs" type="button" variant="ghost"><X/></Button>
                        </Popover.Close>
                    </header>
                    <DirectoryPersonDetails member={member} organization={organization} teamsStatus={teamsStatus}/>
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>

        <Dialog open={nicknameOpen} onOpenChange={setNicknameOpen}><DialogContent
            className="workshop-modal sm:max-w-md">
            <DialogHeader><DialogTitle>Change {member.name}’s nickname</DialogTitle><DialogDescription>This name is
                shown only inside {organization.name}. Leave it blank to use their profile
                name.</DialogDescription></DialogHeader>
            <form className="grid gap-4" onSubmit={saveNickname}><Label>Nickname<Input autoFocus
                                                                                       defaultValue={member.nickname ?? ""}
                                                                                       maxLength={80} name="nickname"
                                                                                       placeholder={member.profileName ?? member.name}/></Label>
                {error && <WorkshopToast variant="error" onDismiss={() => setError("")}>{error}</WorkshopToast>}
                <div className="flex justify-end gap-2"><Button type="button" variant="ghost"
                                                                onClick={() => setNicknameOpen(false)}>Cancel</Button><Button
                    disabled={nicknameState.isLoading} type="submit">Save nickname</Button></div>
            </form>
        </DialogContent></Dialog>

        <Dialog open={kickOpen} onOpenChange={setKickOpen}><DialogContent className="workshop-modal sm:max-w-md">
            <DialogHeader><DialogTitle>Kick {member.name}?</DialogTitle><DialogDescription>They will immediately lose
                access to {organization.name} and all of its teams. They can be invited again later.</DialogDescription></DialogHeader>
            {error && <WorkshopToast variant="error" onDismiss={() => setError("")}>{error}</WorkshopToast>}
            <div className="flex justify-end gap-2"><Button type="button" variant="ghost"
                                                            onClick={() => setKickOpen(false)}>Cancel</Button><Button
                disabled={kickState.isLoading} type="button" variant="destructive"
                onClick={() => void kick()}><UserMinus/> Kick member</Button></div>
        </DialogContent></Dialog>

        {error && !nicknameOpen && !kickOpen && <Dialog open onOpenChange={() => setError("")}><DialogContent
            className="workshop-modal sm:max-w-sm"><DialogHeader><DialogTitle>Couldn’t update
            member</DialogTitle><DialogDescription>{error}</DialogDescription></DialogHeader><Button
            onClick={() => setError("")}>Close</Button></DialogContent></Dialog>}
    </>
}
