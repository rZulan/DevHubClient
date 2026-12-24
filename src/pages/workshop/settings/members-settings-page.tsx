import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {useDeferredValue, useMemo, useState} from "react"
import {Crown, Link2, LoaderCircle, MoreHorizontal, Search, UserMinus} from "lucide-react"
import {useOutletContext} from "react-router-dom"

import {useAppSelector} from "@/app/hooks"
import {Avatar, AvatarFallback, AvatarImage} from "@/components/ui/avatar"
import {Button} from "@/components/ui/button"
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,} from "@/components/ui/dialog"
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {Input} from "@/components/ui/input"
import {getApiErrorMessage} from "@/features/auth/api-error"
import {canAssignWorkshopRole, canManageWorkshopMember} from "@/features/workshop/workshop-access"
import type {WorkshopMember, WorkshopRole} from "@/features/workshop/workshop-types"
import type {WorkshopOutletContext} from "@/layouts/workshop-layout"
import {OwnershipTransferDialog} from "@/features/workshop/ownership-transfer-dialog"
import {mapWorkshopMember} from "@/features/workshop/workshop-data"
import {MemberPageNavigation} from "@/features/workshop/workshop-member-page"
import {
    useAssignOrganizationRoleMutation,
    useListOrganizationMemberPageQuery,
    useTransferOrganizationOwnershipMutation,
    useRemoveOrganizationMemberMutation,
} from "@/services/api"

const joinedFormat = new Intl.DateTimeFormat(undefined, {month: "short", day: "numeric", year: "numeric"})

export function MembersSettingsPage() {
    const {organization, canInvite, openInviteDialog, isPersistedOrganization, presenceByUserId} = useOutletContext<WorkshopOutletContext>()
    const currentUserId = useAppSelector((state) => state.auth.user?.id)
    const [query, setQuery] = useState("")
    const [roleFilter, setRoleFilter] = useState("")
    const [page, setPage] = useState(0)
    const search = useDeferredValue(query.trim())
    const memberPage = useListOrganizationMemberPageQuery({
        organizationId: organization.id, page: page || undefined, search: search || undefined, roleId: roleFilter || undefined,
    }, {skip: !isPersistedOrganization})
    const [error, setError] = useState("")
    const [removing, setRemoving] = useState<WorkshopMember | null>(null)
    const [ownerCandidate, setOwnerCandidate] = useState<WorkshopMember | null>(null)
    const [assignRole, {isLoading: isAssigning}] = useAssignOrganizationRoleMutation()
    const [transferOwner] = useTransferOrganizationOwnershipMutation()
    const [removeMember, {isLoading: isRemoving}] = useRemoveOrganizationMemberMutation()

    const roles = useMemo(
        () => [...organization.roles].sort((left, right) => left.order - right.order),
        [organization.roles],
    )
    const currentMember = organization.members.find((member) => member.id === currentUserId)
    const onlineCount = presenceByUserId ? [...presenceByUserId.values()].filter(status => status !== "offline" && status !== "invisible").length
        : organization.members.filter(member => member.online).length
    const memberCount = organization.memberCount ?? organization.members.length
    const members = useMemo(() => {
        if (isPersistedOrganization) return memberPage.currentData?.items.map(member =>
            mapWorkshopMember(member, roles, presenceByUserId?.get(member.id.toLowerCase()))) ?? []
        const lower = search.toLowerCase()
        return organization.members
            .filter(member => (!roleFilter || (member.roleIds ?? [member.roleId]).includes(roleFilter)) &&
                (!lower || `${member.name} ${member.username} ${member.nickname ?? ""}`.toLowerCase().includes(lower)))
            .sort((left, right) =>
                Number(Boolean(right.isOwner)) - Number(Boolean(left.isOwner)) ||
                left.name.localeCompare(right.name))
    }, [organization.members, memberPage.currentData, isPersistedOrganization, roles, presenceByUserId, roleFilter, search])
    const permissionRoster = isPersistedOrganization && currentMember
        ? {...organization, members: [currentMember, ...members.filter(member => member.id !== currentMember.id)]}
        : organization

    async function toggleRole(member: WorkshopMember, role: WorkshopRole, assigned: boolean) {
        if (isAssigning || !isPersistedOrganization) return
        setError("")
        try {
            if (role.isOwnerRole) return
            await assignRole({
                organizationId: organization.id,
                roleId: role.id,
                userId: member.id,
                assigned
            }).unwrap()
        } catch (roleError) {
            setError(getApiErrorMessage(roleError))
        }
    }

    async function confirmRemove() {
        if (!removing) return
        setError("")
        try {
            await removeMember({organizationId: organization.id, userId: removing.id}).unwrap()
            setRemoving(null)
        } catch (removeError) {
            setError(getApiErrorMessage(removeError))
            setRemoving(null)
        }
    }

    return (
        <div className="workshop-settings-page">
            <header className="workshop-settings-heading with-actions">
                <div>
                    <h2>Members</h2>
                    <p>{memberCount} member{memberCount === 1 ? "" : "s"} · {onlineCount} online
                        now</p>
                </div>
                <Button disabled={!canInvite} onClick={openInviteDialog} type="button"><Link2/> Invite members</Button>
            </header>

            <div className="flex flex-wrap items-center gap-2">
                <label className="workshop-settings-search">
                    <Search/>
                    <Input aria-label="Search members" maxLength={100} onChange={event => {setQuery(event.target.value); setPage(0)}}
                           placeholder="Search by name or username" value={query}/>
                </label>
                <WorkshopSelect aria-label="Filter by role" className="min-h-9"
                        value={roleFilter} onValueChange={value => {setRoleFilter(value); setPage(0)}}>
                    <option value="">All roles</option>
                    {roles.map(role => <option value={role.id} key={role.id}>{role.name}</option>)}
                </WorkshopSelect>
            </div>

            {error && <WorkshopToast variant="error" onDismiss={() => setError("")}>{error}</WorkshopToast>}

            <section className="workshop-settings-card flush" aria-busy={memberPage.isFetching}>
                <div className="workshop-settings-member-head" aria-hidden="true">
                    <span>Member</span><span>Roles</span><span>Joined</span><span/>
                </div>
                {members.map((member) => {
                    const memberRoleIds = member.roleIds ?? [member.roleId]
                    const assignedRoles = roles.filter((role) => memberRoleIds.includes(role.id) && !role.isOwnerRole)
                    // Everyone holds the default role, so only surface it when it is the member's only role.
                    const customRoles = assignedRoles.filter((role) => !role.isDefaultRole)
                    const memberRoles = customRoles.length || member.isOwner ? customRoles : assignedRoles
                    const canRemove = isPersistedOrganization && canManageWorkshopMember(permissionRoster, currentUserId, member.id)
                    const canTransfer = isPersistedOrganization && currentMember?.isOwner && member.id !== currentUserId
                    const assignableRoles = roles.filter(role => isPersistedOrganization && !role.isOwnerRole && !role.isDefaultRole && canAssignWorkshopRole(permissionRoster, currentUserId, member.id, role))
                    const presence = member.presenceStatus ?? (member.online ? "online" : "offline")

                    return (
                        <article className="workshop-settings-member" key={member.id}>
                            <div className="workshop-settings-member-identity">
                <span className="workshop-member-avatar">
                  <Avatar className="size-9">
                    {member.avatarUrl &&
                        <AvatarImage alt={member.name} referrerPolicy="no-referrer" src={member.avatarUrl}/>}
                      <AvatarFallback>{member.initials}</AvatarFallback>
                  </Avatar>
                  <i className={`presence-${presence}`}/>
                </span>
                                <span>
                  <strong>{member.name}{member.id === currentUserId && <em>You</em>}</strong>
                  <small>@{member.username}</small>
                </span>
                            </div>
                            <div className="workshop-settings-role-chips">
                                {member.isOwner && <span
                                    style={{"--role-color": "#f59e0b"} as React.CSSProperties}>Owner</span>}
                                {memberRoles.map((role) => (
                                    <span key={role.id}
                                          style={{"--role-color": role.color} as React.CSSProperties}><i/>{role.name}</span>
                                ))}
                            </div>
                            <small className="workshop-settings-member-joined">
                                {member.joinedAtUtc ? joinedFormat.format(new Date(member.joinedAtUtc)) : "—"}
                            </small>
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button aria-label={`Manage ${member.name}`}
                                            disabled={!assignableRoles.length && !canRemove && !canTransfer} size="icon-sm"
                                            type="button" variant="ghost"><MoreHorizontal/></Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-56">
                                    <DropdownMenuLabel>Roles</DropdownMenuLabel>
                                    {roles.filter((role) => !role.isDefaultRole && !role.isOwnerRole).map((role) => {
                                        const assigned = memberRoleIds.includes(role.id)
                                        const canToggle = assignableRoles.includes(role)
                                        return (
                                            <DropdownMenuCheckboxItem
                                                checked={assigned}
                                                disabled={!canToggle || isAssigning}
                                                key={role.id}
                                                onCheckedChange={(checked) => void toggleRole(member, role, checked === true)}
                                                onSelect={(event) => event.preventDefault()}
                                            >
                                                <i className="workshop-settings-role-dot"
                                                   style={{background: role.color}}/>
                                                {role.name}
                                            </DropdownMenuCheckboxItem>
                                        )
                                    })}
                                    {canTransfer && <><DropdownMenuSeparator/><DropdownMenuItem onSelect={() => setOwnerCandidate(member)}><Crown/>Transfer ownership</DropdownMenuItem></>}
                                    {canRemove && <>
                                        <DropdownMenuSeparator/>
                                        <DropdownMenuItem onSelect={() => setRemoving(member)}
                                                          variant="destructive"><UserMinus/> Remove from
                                            organization</DropdownMenuItem>
                                    </>}
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </article>
                    )
                })}
                {memberPage.isError && <p className="workshop-settings-empty">Could not load members. <Button variant="ghost" size="sm" onClick={() => void memberPage.refetch()}>Retry</Button></p>}
                {!members.length && !memberPage.isError &&
                    <p className="workshop-settings-empty">{memberPage.isFetching ? "Loading members…" : "No members match this view."}</p>}
                {isPersistedOrganization && <MemberPageNavigation page={page} hasMore={!!memberPage.currentData?.hasMore}
                    busy={memberPage.isFetching || search !== query.trim()} onPageChange={setPage}/>}
            </section>

            <OwnershipTransferDialog member={ownerCandidate} organizationName={organization.name} onClose={() => setOwnerCandidate(null)} onConfirm={async () => {if (ownerCandidate && currentMember?.isOwner) await transferOwner({organizationId: organization.id, userId: ownerCandidate.id}).unwrap()}}/>

            <Dialog open={Boolean(removing)} onOpenChange={(open) => {
                if (!open) setRemoving(null)
            }}>
                {removing && (
                    <DialogContent className="workshop-modal sm:max-w-md">
                        <span className="workshop-modal-icon danger"><UserMinus/></span>
                        <DialogHeader>
                            <DialogTitle>Remove {removing.name}?</DialogTitle>
                            <DialogDescription>They lose access to {organization.name} and its teams immediately. You
                                can invite them again later.</DialogDescription>
                        </DialogHeader>
                        <div className="workshop-settings-dialog-actions">
                            <Button onClick={() => setRemoving(null)} type="button" variant="ghost">Cancel</Button>
                            <Button disabled={isRemoving} onClick={() => void confirmRemove()} type="button"
                                    variant="destructive">
                                {isRemoving ? <LoaderCircle className="animate-spin"/> : <UserMinus/>} Remove member
                            </Button>
                        </div>
                    </DialogContent>
                )}
            </Dialog>
        </div>
    )
}
import {WorkshopSelect} from "@/features/workshop/workshop-select"
