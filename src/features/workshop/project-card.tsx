import {useId, useRef, useState} from "react"
import {ArrowUpRight, Bug, CalendarDays, Check, Database, FileText, ListTodo, Palette, Shapes, StickyNote, Workflow} from "lucide-react"
import {Link} from "react-router-dom"
import {Button} from "@/components/ui/button"
import {connectionNodeLink} from "./connections/connections-model"
import {ProjectCardArtwork} from "./project-card-artwork"
import type {ProjectCardDetails, ProjectToolActivity} from "./project-cards-api"
import {WorkshopAssignees} from "./workshop-assignees"
import type {WorkshopMember, WorkshopProject, WorkshopTeam} from "./workshop-types"

const activityTypes = {
    "todo-board": {label: "To-Do board", Icon: ListTodo},
    "bug-report": {label: "Issue", Icon: Bug},
    notes: {label: "Notes", Icon: StickyNote},
    wiki: {label: "Project Wiki", Icon: FileText},
    erd: {label: "ERD", Icon: Database},
    uml: {label: "UML diagrams", Icon: Shapes},
    sdlc: {label: "SDLC roadmap", Icon: Workflow},
    calendar: {label: "Calendar", Icon: CalendarDays},
} satisfies Record<ProjectToolActivity["kind"], {label: string; Icon: typeof ListTodo}>

const activityDate = new Intl.DateTimeFormat(undefined, {month: "short", day: "numeric"})
const memberPreviewCount = 5

export function WorkshopProjectCard({project, organizationId, current, team, members, details, loading, showActivity, activityUnavailable, onSelect, onEditAppearance}: {
    project: WorkshopProject
    organizationId: string
    current: boolean
    team?: WorkshopTeam
    members: WorkshopMember[]
    details?: ProjectCardDetails
    loading: boolean
    showActivity: boolean
    activityUnavailable: boolean
    onSelect: () => void
    onEditAppearance?: (previewAspectRatio: number) => void
}) {
    const rosterId = useId()
    const artwork = useRef<HTMLDivElement>(null)
    const [showRoster, setShowRoster] = useState(false)
    const teamMembers = members.filter(member => team?.memberIds.includes(member.id) || (team && member.teamIds.includes(team.id)))
    const visibleMembers = showRoster ? teamMembers : teamMembers.slice(0, memberPreviewCount)
    const activity = details?.recentActivity ?? []

    return <article className="workshop-project-card" data-current={current || undefined}>
        <div className="project-card-content">
            <header className="project-card-heading">
                <h3><Link to={project.id}>{project.name}<ArrowUpRight aria-hidden="true"/></Link></h3>
                <span className="workshop-status-badge" data-status={project.status}>{project.status}</span>
            </header>
            <p className="project-card-summary">{project.summary}</p>
            {showActivity && <section className="project-card-activity" aria-label="Recent activity" aria-busy={loading}>
                <h4>Recent activity</h4>
                {activity.length ? <ul>{activity.map(item => {
                    const {label, Icon} = activityTypes[item.kind]
                    return <li key={item.kind + (item.itemId ?? "")}>
                        <Link to={connectionNodeLink({organizationId, projectId: project.id}, {kind: item.kind, id: item.itemId ?? undefined})}>
                            <Icon aria-hidden="true"/>
                            <span className="project-card-activity-title">
                                {item.title ? <><small>{label}</small><span title={item.title}>{item.title}</span></> : <span>{label} updated</span>}
                            </span>
                            <time dateTime={item.occurredAtUtc}>{activityDate.format(new Date(item.occurredAtUtc))}</time>
                        </Link>
                    </li>
                })}</ul> : <p>{loading ? "Loading activity…" : activityUnavailable ? "Activity is unavailable." : "No tool activity yet."}</p>}
            </section>}
            <footer>
                <Button type="button" variant="outline" disabled={current} onClick={onSelect}
                    aria-label={current ? `${project.name} is the current project` : `Select ${project.name} as current project`}>
                    {current && <Check aria-hidden="true"/>}{current ? "Current Project" : "Select as Current"}
                </Button>
            </footer>
        </div>
        <aside className="project-card-team" aria-label={team ? `${team.name} team` : "Project team"}>
            <ProjectCardArtwork ref={artwork} projectId={project.id} appearance={details?.appearance}>
                <div className="project-card-team-heading">
                    <strong title={team?.name}>{team?.name ?? "Team unavailable"}</strong>
                    {onEditAppearance && <Button type="button" variant="ghost" size="icon-sm" onClick={() => {
                        const bounds = artwork.current?.getBoundingClientRect()
                        onEditAppearance(bounds?.width && bounds.height ? bounds.width / bounds.height : 2)
                    }}
                        aria-label={`Edit appearance for ${project.name}`} data-tooltip="Edit project appearance"><Palette aria-hidden="true"/></Button>}
                </div>
                <div className="project-card-roster" id={rosterId}>
                    {visibleMembers.length > 0 && <WorkshopAssignees ids={visibleMembers.map(member => member.id)} members={visibleMembers}
                        subject={project.name} groupLabel="Team members" showNames fullNames/>}
                    {teamMembers.length > memberPreviewCount && <Button type="button" variant="ghost" size="xs"
                        aria-expanded={showRoster} aria-controls={rosterId} onClick={() => setShowRoster(current => !current)}>
                        {showRoster ? "Show fewer" : `+${teamMembers.length - memberPreviewCount}`}
                    </Button>}
                    {!visibleMembers.length && <small>No team members to display</small>}
                </div>
            </ProjectCardArtwork>
        </aside>
    </article>
}
