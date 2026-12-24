import {Building2, UserRound} from "lucide-react"
import type {ReactNode, Ref} from "react"
import {NavLink, useLocation, useNavigate, useParams} from "react-router-dom"
import {useAppSelector} from "@/app/hooks"
import {getDashboardView, setDashboardView} from "./dashboard-view"
import {calendarScopeSearch, calendarView, getCalendarView} from "./calendar-view"
import {cn} from "@/lib/utils"

export function WorkshopViewNavigationLink({page, label, switchDisabled = false, organizationAction}: {
    page: "dashboard" | "calendar"; label: string; switchDisabled?: boolean; organizationAction?: ReactNode
}) {
    const location = useLocation()
    const navigate = useNavigate()
    const {organizationId = ""} = useParams()
    const userId = useAppSelector(state => state.auth.user?.id ?? "current")
    const active = location.pathname.endsWith(`/${page}`)
    const params = new URLSearchParams(active ? location.search : "")
    const view = page === "dashboard" ? getDashboardView(userId, organizationId, params.get("view"))
        : active ? calendarView(params.get("view")) : getCalendarView(userId, organizationId)
    const personal = view === "personal"
    const hasOrganizationAction = !personal && Boolean(organizationAction)
    params.set("view", view)
    const destination = {pathname: page, search: params.toString()}
    return <div className={cn("workshop-dashboard-nav-row", active && "active", hasOrganizationAction && "project-tool-nav-row has-connection connection-node-anchor")}>
        <NavLink to={destination} className={({isActive}) => cn("workshop-nav-link", isActive && "active")}>
            <span>{label}</span>
        </NavLink>
        {hasOrganizationAction && organizationAction}
        <WorkshopViewSwitch page={page} personal={personal} disabled={switchDisabled} onToggle={() => {
            const next = personal ? "organization" : "personal"
            if (page === "calendar") {
                navigate({pathname: page, search: calendarScopeSearch(params, userId, organizationId, next).toString()})
            } else {
                setDashboardView(userId, organizationId, next)
                params.set("view", next)
                navigate({pathname: page, search: params.toString()})
            }
        }}/>
    </div>
}

export function WorkshopViewSwitch({page, personal, disabled, onToggle, buttonRef}: {
    page: "dashboard" | "calendar"; personal: boolean; disabled?: boolean; onToggle: () => void; buttonRef?: Ref<HTMLButtonElement>
}) {
    return <button ref={buttonRef} type="button" role="switch" aria-label={`Personal ${page}`} aria-checked={personal}
        className="workshop-dashboard-nav-switch" data-view={personal ? "personal" : "organization"} disabled={disabled}
        data-tooltip={disabled ? "Save or discard dashboard changes to switch" : page === "dashboard"
            ? `${personal ? "Personal" : "Org"} Dashboard · Switch to ${personal ? "Org" : "Personal"}`
            : `Switch to ${personal ? "organization" : "personal"} calendar`}
        onClick={onToggle}>
        <span className="workshop-dashboard-switch-thumb" aria-hidden="true"/>
        <Building2 aria-hidden="true" className="dashboard-org-icon"/>
        <UserRound aria-hidden="true" className="dashboard-personal-icon"/>
    </button>
}
