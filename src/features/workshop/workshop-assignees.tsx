import {useState} from "react"
import {Plus, X} from "lucide-react"
import {Popover} from "radix-ui"
import {Avatar, AvatarFallback, AvatarImage} from "@/components/ui/avatar"
import {Input} from "@/components/ui/input"
import type {WorkshopMember} from "./workshop-types"

function fitAssigneePill(chip: HTMLSpanElement) {
    const row = chip.parentElement
    if (!row) return

    // Measure the avatar in its original slot before allowing its name to expand.
    chip.removeAttribute("data-assignee-fit")
    const rowBounds = row.getBoundingClientRect()
    const chipBounds = chip.getBoundingClientRect()
    const {columnGap, direction} = getComputedStyle(row)
    const minimumPillWidth = 60
    let available = Math.floor(direction === "rtl" ? chipBounds.right - rowBounds.left : rowBounds.right - chipBounds.left)
    const next = chip.nextElementSibling
    if (next?.matches(".workshop-task-assignee-add")) {
        const addBounds = next.getBoundingClientRect()
        const availableWithAdd = available - Math.ceil(addBounds.width + parseFloat(columnGap))
        if (Math.abs(addBounds.top - chipBounds.top) < 1 && availableWithAdd >= minimumPillWidth) available = availableWithAdd
    }

    chip.style.setProperty("--assignee-max-width", `${available}px`)
    chip.toggleAttribute("data-assignee-tight", available < minimumPillWidth)
    chip.setAttribute("data-assignee-fit", "")
}

export function WorkshopAssignees({ids, members, editable, disabled, subject, showNames = false, addDisabled = false, addLabel, onAdd, onRemove}: {
    ids: string[]
    members: WorkshopMember[]
    editable: boolean
    disabled: boolean
    subject: string
    showNames?: boolean
    addDisabled?: boolean
    addLabel?: string
    onAdd: (id: string) => void
    onRemove: (id: string) => void
}) {
    const [open, setOpen] = useState(false)
    const [search, setSearch] = useState("")
    const [hoveredAssignees, setHoveredAssignees] = useState<string[]>([])
    const available = members.filter(member => !ids.includes(member.id) && `${showNames ? member.nickname ?? "" : ""} ${member.name} ${member.username}`.toLowerCase().includes(search.toLowerCase()))
    return <div className={`workshop-task-assignees${showNames ? " workshop-assignees-named" : ""}`} role="group" aria-label={`Assignees for ${subject}`}
                onPointerOut={hoveredAssignees.length ? event => {
                    // The picker is rendered in a portal outside the assignee row.
                    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                        setHoveredAssignees([])
                    }
                } : undefined}
                onDragStart={event => event.stopPropagation()}>
        {ids.map(id => {
            const member = members.find(candidate => candidate.id === id)
            const name = (showNames && member?.nickname) || member?.name || "Former member"
            const avatar = <Avatar><AvatarImage src={member?.avatarUrl} alt=""
                                                draggable={false}/><AvatarFallback>{member?.initials ?? "?"}</AvatarFallback></Avatar>
            const hovered = hoveredAssignees.includes(id)
            if (showNames) return <span className="workshop-named-assignee" key={id} role="group" aria-label={name} data-tooltip={name} tabIndex={0}
                data-assignee-hovered={hovered || undefined}
                onPointerEnter={event => {
                    if (event.pointerType === "touch" || hovered) return
                    fitAssigneePill(event.currentTarget)
                    setHoveredAssignees(current => [...current, id])
                }}
                onFocus={event => {if (!event.currentTarget.contains(event.relatedTarget)) fitAssigneePill(event.currentTarget)}}>
                <span className="workshop-assignee-pill">
                    <span className="workshop-assignee-avatar" aria-hidden="true" onPointerUp={event => {
                        if (event.pointerType !== "touch") return
                        const chip = event.currentTarget.closest<HTMLElement>(".workshop-named-assignee")
                        if (!chip) return
                        chip.focus({preventScroll: true})
                    }}>{avatar}</span>
                    <span className="workshop-assignee-details">
                        <span className="workshop-assignee-details-content">
                            <span className="workshop-assignee-name" aria-hidden="true" data-tooltip={name}>{name}</span>
                            {editable && <button type="button" className="workshop-named-assignee-remove" disabled={disabled}
                                data-tooltip={`Remove ${name}`} aria-label={`Remove ${name} from ${subject}`} onClick={() => onRemove(id)}><X aria-hidden="true"/></button>}
                        </span>
                    </span>
                </span>
            </span>
            return editable ? <button type="button" className="workshop-task-assignee" disabled={disabled} key={id}
                                      data-tooltip={`Remove ${name}`} aria-label={`Remove ${name} from ${subject}`}
                                      onClick={() => onRemove(id)}>
                {avatar}<span className="workshop-task-assignee-remove" aria-hidden="true"><X/></span>
            </button> : <span className="workshop-task-assignee" key={id} data-tooltip={name} aria-label={name}>{avatar}</span>
        })}
        {editable && <Popover.Root open={open} onOpenChange={value => {
            setOpen(value);
            setSearch("")
        }}>
            <Popover.Trigger asChild>
                <button type="button" className="workshop-task-assignee-add" disabled={disabled || addDisabled}
                        data-tooltip={addLabel ? undefined : "Add assignees"} aria-label={addLabel ? `${addLabel} to ${subject}` : `Add assignees to ${subject}`}>
                    <Plus aria-hidden="true"/>{addLabel}
                </button>
            </Popover.Trigger>
            <Popover.Portal><Popover.Content className="workshop-assignee-picker" align="start" sideOffset={6}
                                             collisionPadding={12}>
                <strong>Add assignees</strong>
                <Input aria-label="Search members" placeholder="Search members…" value={search}
                       onChange={event => setSearch(event.target.value)}/>
                <div className="workshop-assignee-options">
                    {available.map(member => <button type="button" key={member.id} disabled={disabled} onClick={() => {
                        onAdd(member.id);
                        setOpen(false)
                    }}>
                        <Avatar><AvatarImage src={member.avatarUrl}
                                             alt=""/><AvatarFallback>{member.initials}</AvatarFallback></Avatar>
                        <span>{(showNames && member.nickname) || member.name}{member.username && <small>@{member.username}</small>}</span><Plus
                        aria-hidden="true"/>
                    </button>)}
                    {!available.length &&
                        <p>{members.every(member => ids.includes(member.id)) ? "All members are assigned." : "No members found."}</p>}
                </div>
            </Popover.Content></Popover.Portal>
        </Popover.Root>}
        {!editable && !ids.length && <span className="text-xs text-muted-foreground">Unassigned</span>}
    </div>
}
