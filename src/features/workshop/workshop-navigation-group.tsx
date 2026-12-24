import {useEffect, useId, useState} from "react"
import {NavLink} from "react-router-dom"
import {CaretRightIcon} from "@phosphor-icons/react/dist/csr/CaretRight"
import {cn} from "@/lib/utils"
import type {WorkshopNavigationItem} from "./workshop-navigation"
import {WorkshopViewNavigationLink} from "./workshop-view-navigation-link"

export function WorkshopNavigationGroup({title, items, activePath, dashboardEditing = false}: {
    title: string; items: readonly WorkshopNavigationItem[]; activePath: string; dashboardEditing?: boolean
}) {
    const [expanded, setExpanded] = useState(true)
    const submenuId = useId()
    useEffect(() => {if (items.some(item => item.path === activePath)) setExpanded(true)}, [activePath, items])
    return <div className={cn("workshop-nav-group", expanded && "open")}>
        <button type="button" className="workshop-nav-group-trigger" aria-expanded={expanded} aria-controls={submenuId} onClick={() => setExpanded(value => !value)}>
            <span>{title}</span><CaretRightIcon className="workshop-nav-chevron"/>
        </button>
        <div className="workshop-nav-submenu" id={submenuId}>
            {items.map(({label, path}) => path === "dashboard"
                ? <WorkshopViewNavigationLink key={path} page="dashboard" label={label} switchDisabled={dashboardEditing}/>
                : <NavLink key={path} to={path} className={({isActive}) => cn("workshop-nav-link", isActive && "active")}>
                <span>{label}</span>
            </NavLink>)}
        </div>
    </div>
}
