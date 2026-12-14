import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {type CSSProperties, type FormEvent, useEffect, useId, useMemo, useRef, useState} from "react"
import {Check, ChevronDown, GripVertical, Info, Pencil, Plus, Trash2, X} from "lucide-react"
import {Accordion, Popover} from "radix-ui"
import {HexColorInput, HexColorPicker} from "react-colorful"
import {useOutletContext} from "react-router-dom"

import {useAppDispatch, useAppSelector} from "@/app/hooks"
import {Button} from "@/components/ui/button"
import {Checkbox} from "@/components/ui/checkbox"
import {Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle,} from "@/components/ui/dialog"
import {Input} from "@/components/ui/input"
import {Label} from "@/components/ui/label"
import {Tooltip} from "@/components/ui/tooltip"
import {getApiErrorMessage} from "@/features/auth/api-error"
import {
    canAssignWorkshopRole,
    canManageWorkshopRole,
    hasWorkshopPermission,
} from "@/features/workshop/workshop-access"
import type {WorkshopMember, WorkshopPermission, WorkshopRole,} from "@/features/workshop/workshop-types"
import {OwnershipTransferDialog} from "@/features/workshop/ownership-transfer-dialog"
import {moveListItem} from "@/features/workshop/list-reorder"
import {useListReorder} from "@/features/workshop/use-list-reorder"
import type {WorkshopOutletContext} from "@/layouts/workshop-layout"
import {availablePermissions, permissionGroups, legacyPermissionGroup, permissionDescriptions, permissionLabels, impliedPermissionSources} from "@/features/workshop/workshop-permissions"
import {
    api,
    useAssignOrganizationRoleMutation,
    useCreateOrganizationRoleMutation,
    useDeleteOrganizationRoleMutation,
    useReorderOrganizationRolesMutation,
    useTransferOrganizationOwnershipMutation,
    useUpdateOrganizationRoleMutation,
} from "@/services/api"

type RoleOrderDraft = {organizationId: string; expectedOrder: string[]; orderedRoleIds: string[]}

function sameRoleOrder(left: readonly string[], right: readonly string[]) {
    return left.length === right.length && left.every((id, index) => id === right[index])
}

export function WorkshopRolesPage() {
    const {organization, isPersistedOrganization} = useOutletContext<WorkshopOutletContext>()
    const dispatch = useAppDispatch()
    const currentUserId = useAppSelector((state) => state.auth.user?.id)
    const [editingRole, setEditingRole] = useState<WorkshopRole | null>(null)
    const [isCreating, setIsCreating] = useState(false)
    const [error, setError] = useState("")
    const [createRole, {isLoading: isCreatingRole}] = useCreateOrganizationRoleMutation()
    const [updateRole, {isLoading: isUpdatingRole}] = useUpdateOrganizationRoleMutation()
    const [deleteRole, {isLoading: isDeletingRole}] = useDeleteOrganizationRoleMutation()
    const [saveRoleOrder, {isLoading: isSavingOrder}] = useReorderOrganizationRolesMutation()
    const [assignRole, {isLoading: isAssigning}] = useAssignOrganizationRoleMutation()
    const [transferOwner, {isLoading: isTransferring}] = useTransferOrganizationOwnershipMutation()
    const [deletingRole, setDeletingRole] = useState<WorkshopRole | null>(null)
    const [ownerCandidate, setOwnerCandidate] = useState<WorkshopMember | null>(null)
    const [reorderStatus, setReorderStatus] = useState("")
    const [orderDraft, setOrderDraft] = useState<RoleOrderDraft | null>(null)
    const savingOrder = useRef(false)
    const busy = isCreatingRole || isUpdatingRole || isDeletingRole || isSavingOrder || isAssigning || isTransferring
    const canCreateRoles = isPersistedOrganization && hasWorkshopPermission(organization, currentUserId, "Manage roles")
    const savedRoles = useMemo(
        () => [...organization.roles].sort((left, right) => left.order - right.order),
        [organization.roles],
    )
    const savedMovableRoles = isPersistedOrganization ? savedRoles.filter(role => !role.isOwnerRole && !role.isDefaultRole &&
        canManageWorkshopRole(organization, currentUserId, role)) : []
    const savedOrder = savedMovableRoles.map(role => role.id)
    const pendingOrder = orderDraft?.organizationId === organization.id && !sameRoleOrder(orderDraft.orderedRoleIds, savedOrder) ? orderDraft : null
    if (orderDraft && !pendingOrder) setOrderDraft(null)
    const staleOrder = Boolean(pendingOrder && !sameRoleOrder(pendingOrder.expectedOrder, savedOrder))
    const visibleOrder = pendingOrder && !staleOrder ? pendingOrder.orderedRoleIds : savedOrder
    const positions = new Map(visibleOrder.map((id, index) => [id, savedMovableRoles[index].order]))
    const visiblePosition = (role: WorkshopRole) => positions.get(role.id) ?? role.order
    const roles = pendingOrder && !staleOrder
        ? [...savedRoles].sort((left, right) => visiblePosition(left) - visiblePosition(right)) : savedRoles
    const reorder = useListReorder<HTMLDivElement>((roleId, {targetId, direction}) => stageRoleMove(roleId, targetId, direction))

    function stageRoleMove(roleId: string, targetRoleId: string, direction: -1 | 1) {
        const source = visibleOrder.indexOf(roleId)
        const targetIndex = visibleOrder.indexOf(targetRoleId)
        if (busy || savingOrder.current) return
        const orderedRoleIds = moveListItem(visibleOrder, source, targetIndex, direction)
        if (!orderedRoleIds) return
        setOrderDraft(sameRoleOrder(orderedRoleIds, savedOrder) ? null : {
            organizationId: organization.id, expectedOrder: savedOrder, orderedRoleIds,
        })
        setError("")
        const role = savedMovableRoles.find(candidate => candidate.id === roleId)!
        const target = savedMovableRoles.find(candidate => candidate.id === targetRoleId)!
        setReorderStatus(`${role.name} moved ${direction === -1 ? "above" : "below"} ${target.name}.`)
    }

    async function saveOrder() {
        if (!pendingOrder || staleOrder || busy || savingOrder.current) return
        savingOrder.current = true
        setError("")
        try {
            await saveRoleOrder(pendingOrder).unwrap()
            dispatch(api.util.updateQueryData("listOrganizationRoles", pendingOrder.organizationId, cachedRoles => {
                const current = cachedRoles.filter(role => positions.has(role.id)).sort((a, b) => a.position - b.position)
                if (!sameRoleOrder(current.map(role => role.id), pendingOrder.expectedOrder)) return
                const savedPositions = new Map(pendingOrder.orderedRoleIds.map((id, index) => [id, current[index].position]))
                for (const role of cachedRoles) role.position = savedPositions.get(role.id) ?? role.position
            }))
            setOrderDraft(current => current === pendingOrder ? null : current)
            setReorderStatus("Role order saved.")
        } catch (failure) {
            setError(getApiErrorMessage(failure))
        } finally {
            savingOrder.current = false
        }
    }

    async function toggleMember(role: WorkshopRole, memberId: string, assigned: boolean) {
        setError("")
        try {
            if (role.isOwnerRole) {
                if (assigned) {
                    setOwnerCandidate(organization.members.find(member => member.id === memberId) ?? null)
                }
                return
            }

            await assignRole({
                organizationId: organization.id,
                roleId: role.id,
                userId: memberId,
                assigned,
            }).unwrap()
        } catch {
            setError("That role assignment was blocked by the role hierarchy.")
        }
    }

    async function removeRole(role: WorkshopRole) {
        if (busy || !canManageWorkshopRole(organization, currentUserId, role)) return
        setError("")
        try {
            await deleteRole({organizationId: organization.id, roleId: role.id}).unwrap()
            setEditingRole(null)
            setDeletingRole(null)
        } catch {
            setError("This role could not be deleted. Protected roles and higher roles cannot be removed.")
        }
    }

    return (
        <div className="workshop-settings-page">
            <header className="workshop-settings-heading with-actions">
                <div>
                    <h2>Roles & access</h2>
                </div>
                {canCreateRoles && <Button className="cursor-pointer" onClick={() => {
                    setError("")
                    setIsCreating(true)
                }} type="button"><Plus/> Create role</Button>}
            </header>

            {error && <WorkshopToast variant="error" onDismiss={() => setError("")}>{error}</WorkshopToast>}
            <p className="sr-only" role="status">{reorderStatus}</p>
            <Accordion.Root type="multiple" className="workshop-role-list" ref={reorder.list}>
                {roles.map((role) => {
                    const members = organization.members.filter((member) =>
                        (member.roleIds ?? [member.roleId]).includes(role.id),
                    )
                    const manageable = isPersistedOrganization && canManageWorkshopRole(organization, currentUserId, role)
                    const canReorder = visibleOrder.includes(role.id) && visibleOrder.length > 1
                    const groups = permissionGroups.map(({title, permissions}) => ({
                        title,
                        permissions: role.permissions.filter(permission => permissions.includes(permission)),
                    })).filter(group => group.permissions.length > 0)
                    if (!role.isOwnerRole && !role.permissions.includes("Administrator") && role.permissions.includes("Edit ideation"))
                        groups.push(legacyPermissionGroup)

                    return (
                        <Accordion.Item asChild key={role.id} value={role.id}>
                            <article style={{"--role-accent": role.color} as CSSProperties}
                                     data-reorder-id={canReorder ? role.id : undefined}>
                                <header className="workshop-role-card-header">
                                    <button type="button" className="workshop-role-drag-handle" disabled={!canReorder}
                                        aria-label={`Reorder ${role.name}`}
                                        aria-disabled={canReorder && busy || undefined}
                                        data-tooltip={canReorder ? "Drag to reorder or use the arrow keys" : undefined}
                                        {...reorder.handleProps(role.id, canReorder && !busy)}><GripVertical aria-hidden="true"/></button>
                                    <Accordion.Header className="workshop-role-copy">
                                        <Accordion.Trigger className="workshop-role-toggle" aria-label={`Permissions for ${role.name}`}>
                                            <strong>{role.name}</strong>
                                            <small>{role.isOwnerRole ? "Protected owner role" : role.isDefaultRole ? "Default role" : `Hierarchy level ${visiblePosition(role) + 1}`}</small>
                                            <span className="workshop-role-chevron" aria-hidden="true"><ChevronDown/></span>
                                        </Accordion.Trigger>
                                    </Accordion.Header>
                                    <div className="workshop-role-card-meta">
                                        <div className="workshop-role-members">
                                            {members.length > 0 && <div className="workshop-role-avatars">
                                                {members.slice(0, 4).map((member) => (
                                                    <span key={member.id} aria-label={member.name} role="img" data-tooltip={member.name}>
                                                        {member.avatarUrl ? <img alt="" referrerPolicy="no-referrer" src={member.avatarUrl}/> : member.initials}
                                                    </span>
                                                ))}
                                            </div>}
                                            <span>{members.length} member{members.length === 1 ? "" : "s"}</span>
                                        </div>
                                        {manageable && <Button aria-label={`Manage ${role.name}`} className="workshop-role-manage bg-none focus-visible:border-transparent focus-visible:ring-0"
                                            disabled={busy} onClick={() => {
                                                setError("")
                                                setEditingRole(role)
                                            }} size="sm" type="button" variant="ghost"><Pencil/>Manage</Button>}
                                    </div>
                                </header>
                                <Accordion.Content className="workshop-role-card-permissions">
                                    <h4>Permissions <span>{groups.reduce((count, group) => count + group.permissions.length, 0)}</span></h4>
                                    {groups.length ? (
                                        <div className="workshop-role-permission-groups">
                                            {groups.map(({title, permissions}) => (
                                                <div className="workshop-role-permission-group" key={title}>
                                                    <h5>{title}</h5>
                                                    <ul aria-label={title}>
                                                        {permissions.map((permission) => (
                                                            <li key={permission}>{permissionLabels[permission] ?? permission}</li>
                                                        ))}
                                                    </ul>
                                                </div>
                                            ))}
                                        </div>
                                    ) : <p>No elevated permissions</p>}
                                </Accordion.Content>
                            </article>
                        </Accordion.Item>
                    )
                })}
            </Accordion.Root>

            {pendingOrder && <div className="workshop-role-order-actions">
                {staleOrder && <p role="status">The role order changed elsewhere. Rearrange the updated list to save a new order.</p>}
                <Button type="button" variant="ghost" disabled={busy} onClick={() => {
                    setOrderDraft(null)
                    setError("")
                    setReorderStatus("Role order changes discarded.")
                }}>Discard</Button>
                <Button type="button" disabled={busy || staleOrder} onClick={() => void saveOrder()}>
                    {isSavingOrder ? "Saving…" : "Save order"}
                </Button>
            </div>}

            <OwnershipTransferDialog member={ownerCandidate} organizationName={organization.name} onClose={() => setOwnerCandidate(null)} onConfirm={async () => {if (ownerCandidate) {await transferOwner({organizationId: organization.id, userId: ownerCandidate.id}).unwrap(); setEditingRole(null)}}}/>

            <RoleDialog
                busy={isCreatingRole}
                currentUserId={currentUserId}
                onClose={() => setIsCreating(false)}
                onSave={async (draft) => {
                    setError("")
                    try {
                        await createRole({organizationId: organization.id, role: draft}).unwrap()
                        setIsCreating(false)
                    } catch (failure) {
                        setError(getApiErrorMessage(failure)); throw failure
                    }
                }}
                open={isCreating}
                organization={organization}
            />

            <RoleDialog
                busy={busy}
                members={editingRole ? organization.members : undefined}
                onClose={() => setEditingRole(null)}
                onDelete={editingRole && !editingRole.isOwnerRole && !editingRole.isDefaultRole
                    ? () => setDeletingRole(editingRole)
                    : undefined}
                onMemberChange={editingRole
                    ? (memberId, assigned) => void toggleMember(editingRole, memberId, assigned)
                    : undefined}
                onSave={async (draft) => {
                    if (!editingRole) return
                    setError("")
                    try {
                        await updateRole({
                            organizationId: organization.id,
                            roleId: editingRole.id,
                            role: {...draft, position: editingRole.order},
                        }).unwrap()
                        setEditingRole(null)
                    } catch (failure) {
                        setError(getApiErrorMessage(failure)); throw failure
                    }
                }}
                open={Boolean(editingRole)}
                organization={organization}
                currentUserId={currentUserId}
                role={editingRole ?? undefined}
            />

            <Dialog open={!!deletingRole} onOpenChange={open => {if (!open && !busy) setDeletingRole(null)}}><DialogContent><DialogHeader><DialogTitle>Delete {deletingRole?.name}?</DialogTitle><DialogDescription>This removes the role and its permissions from all assigned members. Their other roles remain. This cannot be undone.</DialogDescription></DialogHeader>{error && <WorkshopToast variant="error" onDismiss={() => setError("")}>{error}</WorkshopToast>}<div className="workshop-settings-dialog-actions"><Button variant="outline" disabled={busy} onClick={() => setDeletingRole(null)}>Cancel</Button><Button variant="destructive" disabled={busy} onClick={() => {if (deletingRole) void removeRole(deletingRole)}}>{isDeletingRole ? "Deleting…" : "Delete role"}</Button></div></DialogContent></Dialog>

        </div>
    )
}

type RoleDraft = {
    name: string
    color: string
    permissions: WorkshopPermission[]
}

function RoleDialog({
                        busy,
                        currentUserId,
                        members,
                        onClose,
                        onDelete,
                        onMemberChange,
                        onSave,
                        open,
                        organization,
                        role,
                    }: {
    busy: boolean
    currentUserId?: string
    members?: WorkshopOutletContext["organization"]["members"]
    onClose: () => void
    onDelete?: () => void
    onMemberChange?: (memberId: string, assigned: boolean) => void
    onSave: (draft: RoleDraft) => Promise<void>
    open: boolean
    organization?: WorkshopOutletContext["organization"]
    role?: WorkshopRole
}) {
    const [name, setName] = useState("")
    const [color, setColor] = useState("#f472b6")
    const [permissions, setPermissions] = useState<Set<WorkshopPermission>>(() => new Set())
    const [saveError, setSaveError] = useState("")
    const colorControlId = useId()

    useEffect(() => {
        if (!open) return
        setSaveError("")
        setName(role?.name ?? "")
        setColor(role?.color ?? "#f472b6")
        setPermissions(new Set(role?.isOwnerRole ? availablePermissions : role?.permissions.includes("Administrator") ? ["Administrator"] : role?.permissions ?? []))
    }, [open, role])

    const administrator = role?.isOwnerRole || permissions.has("Administrator")
    const colorDisabled = busy || role?.isOwnerRole
    const groups = !administrator && role?.permissions.includes("Edit ideation")
        ? [...permissionGroups, legacyPermissionGroup]
        : permissionGroups

    function canGrantPermission(permission: WorkshopPermission) {
        return Boolean(organization && hasWorkshopPermission(organization, currentUserId, permission))
    }

    function togglePermission(permission: WorkshopPermission, checked: boolean) {
        setPermissions((current) => {
            if (permission === "Administrator") {
                const next = new Set(current)
                if (checked) next.add(permission)
                else next.delete(permission)
                return next
            }
            const next = new Set(current)
            if (checked) next.add(permission)
            else next.delete(permission)
            return next
        })
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (busy) return
        setSaveError("")
        try {await onSave({name: name.trim(), color, permissions: [...permissions]})}
        catch (failure) {setSaveError(getApiErrorMessage(failure))}
    }

    return (
        <Dialog open={open} onOpenChange={(nextOpen) => {
            if (!nextOpen && !busy) onClose()
        }}>
            {open && (
                <DialogContent className="workshop-modal workshop-role-modal grid-rows-[minmax(0,1fr)] gap-0 border-0 p-0 shadow-2xl ring-0 sm:max-w-2xl"
                    showCloseButton={false} aria-describedby={undefined}>
                    <form onSubmit={submit}>
                        <header className="workshop-role-editor-header">
                            <DialogHeader className="min-w-0 gap-1.5">
                                <DialogTitle className="leading-snug">{role ? `Manage ${role.name}` : "Create a custom role"}</DialogTitle>
                            </DialogHeader>
                            <DialogClose asChild>
                                <Button aria-label="Close" className="cursor-pointer" disabled={busy} size="icon-sm" type="button" variant="ghost"><X/></Button>
                            </DialogClose>
                        </header>

                        <div className="workshop-role-editor-body">
                            <div className="workshop-role-fields">
                                <Label className="grid min-w-0 gap-2">Role name
                                    <Input autoFocus className="h-10" disabled={busy} maxLength={100} onChange={(event) => setName(event.target.value)} required value={name}/>
                                </Label>
                                <div className="grid min-w-0 gap-2">
                                    <Label htmlFor={colorControlId}>Color</Label>
                                    <Popover.Root>
                                        <Popover.Trigger id={colorControlId} aria-label="Role color" disabled={colorDisabled}
                                            className="workshop-role-color-control">
                                            <span aria-hidden="true" className="workshop-role-color-swatch" style={{backgroundColor: color}}/>
                                            <span aria-hidden="true" className="workshop-role-color-value">{color.toUpperCase()}</span>
                                            {!colorDisabled && <ChevronDown aria-hidden="true"/>}
                                        </Popover.Trigger>
                                        {!colorDisabled && <Popover.Portal>
                                            <Popover.Content aria-label="Role color picker" className="workshop-role-color-picker"
                                                align="end" sideOffset={6} collisionPadding={12}>
                                                <HexColorPicker color={color} onChange={setColor} style={{width: "100%", height: "10rem"}}/>
                                                <Label className="workshop-role-color-code">Hex
                                                    <HexColorInput aria-label="Hex color" color={color} prefixed onChange={value => {
                                                        if (value.length === 7) setColor(value)
                                                    }} onBlur={event => {
                                                        const value = event.currentTarget.value
                                                        if (/^#[\da-f]{3}$/i.test(value)) setColor(value.replace(/[\da-f]/gi, digit => digit + digit))
                                                    }}/>
                                                </Label>
                                            </Popover.Content>
                                        </Popover.Portal>}
                                    </Popover.Root>
                                </div>
                            </div>
                            <fieldset>
                                <legend>Permissions</legend>
                                {groups.map(group => (
                                    <div key={group.title} className="workshop-role-permission-options" role="group" aria-label={group.title}>
                                        <h4>{group.title}</h4>
                                        {group.permissions.map((permission) => {
                                            const label = permissionLabels[permission] ?? permission
                                            const includedBy = (impliedPermissionSources[permission] ?? []).filter(source => permissions.has(source))
                                            const description = permissionDescriptions[permission] + (includedBy.length
                                                ? ` Included through ${includedBy.map(source => permissionLabels[source] ?? source).join(", ")}.`
                                                : "")
                                            const locked = Boolean(
                                                role?.isOwnerRole ||
                                                (administrator && permission !== "Administrator") ||
                                                !canGrantPermission(permission),
                                            ) || includedBy.length > 0
                                            return (
                                                <div className="workshop-role-permission-row" key={permission}>
                                                    <Label className="leading-snug">
                                                        <Checkbox
                                                            checked={administrator || permissions.has(permission) || includedBy.length > 0}
                                                            disabled={locked || busy}
                                                            onCheckedChange={(checked) => togglePermission(permission, checked === true)}
                                                        />
                                                        <strong>{label}</strong>
                                                    </Label>
                                                    <Tooltip label={description} side="right">
                                                        <button type="button" className="workshop-role-permission-info" aria-label={`About ${label}`}>
                                                            <Info aria-hidden="true"/>
                                                        </button>
                                                    </Tooltip>
                                                </div>
                                            )
                                        })}
                                    </div>
                                ))}
                            </fieldset>

                            {role && members && organization && (
                                <fieldset className="workshop-role-member-picker">
                                    <legend>{role.isOwnerRole ? "Organization owner" : "Role members"}</legend>
                                    {members.map((member) => {
                                        const assigned = role.isOwnerRole ? Boolean(member.isOwner) : (member.roleIds ?? [member.roleId]).includes(role.id)
                                        const canChange = role.isOwnerRole
                                            ? organization.members.find((candidate) => candidate.id === currentUserId)?.isOwner && !member.isOwner
                                            : !role.isDefaultRole &&
                                            canAssignWorkshopRole(organization, currentUserId, member.id, role)
                                        return (
                                            <Label className="leading-snug" key={member.id}>
                                                <Checkbox
                                                    checked={assigned}
                                                    disabled={role.isOwnerRole || !canChange || busy}
                                                    onCheckedChange={(checked) => onMemberChange?.(member.id, checked === true)}
                                                />
                                                <span><strong>{member.name}</strong><small>@{member.username}{member.isOwner ? " · Owner" : ""}</small></span>
                                                {role.isOwnerRole && canChange && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={event => {event.preventDefault(); onMemberChange?.(member.id, true)}}>Transfer ownership</Button>}
                                            </Label>
                                        )
                                    })}
                                </fieldset>
                            )}
                        </div>

                        {saveError && <WorkshopToast variant="error" onDismiss={() => setSaveError("")}>{saveError}</WorkshopToast>}
                        <footer className="workshop-role-dialog-actions">
                            {onDelete && <Button className="cursor-pointer text-destructive hover:text-destructive" disabled={busy} onClick={onDelete} type="button" variant="ghost"><Trash2/>Delete role</Button>}
                            <div>
                                <Button className="cursor-pointer" disabled={busy} onClick={onClose} type="button" variant="outline">Cancel</Button>
                                <Button className="workshop-primary-action cursor-pointer" disabled={busy || !name.trim()} type="submit">
                                    {role ? <Check/> : <Plus/>} {role ? "Save changes" : "Create role"}
                                </Button>
                            </div>
                        </footer>
                    </form>
                </DialogContent>
            )}
        </Dialog>
    )
}
