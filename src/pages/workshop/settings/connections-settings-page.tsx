import {useId, useState} from "react"
import {useOutletContext} from "react-router-dom"
import {useAppSelector} from "@/app/hooks"
import {getApiErrorMessage} from "@/features/auth/api-error"
import {hasWorkshopPermission} from "@/features/workshop/workshop-access"
import type {WorkshopConnectionDefaults} from "@/features/workshop/workshop-types"
import type {WorkshopOutletContext} from "@/layouts/workshop-layout"
import {useUpdateOrganizationConnectionDefaultsMutation} from "@/services/api"

const connections = [
    {key: "todoCalendarEnabled", title: "To-do → Calendar", description: "Show task deadlines in Calendar for new projects."},
    {key: "sdlcTodoEnabled", title: "SDLC Roadmap → To-do", description: "Preselect linked To-do boards when setting up a roadmap."},
] as const satisfies readonly {key: keyof WorkshopConnectionDefaults; title: string; description: string}[]

export function ConnectionsSettingsPage() {
    const {organization, isPersistedOrganization} = useOutletContext<WorkshopOutletContext>()
    const userId = useAppSelector(state => state.auth.user?.id)
    const canEdit = hasWorkshopPermission(organization, userId, "Manage connection defaults")
    const defaults = organization.connectionDefaults
    const id = useId()
    const [updateDefaults, {isLoading}] = useUpdateOrganizationConnectionDefaultsMutation()
    const [error, setError] = useState("")

    async function toggle(key: keyof WorkshopConnectionDefaults) {
        if (!defaults || !canEdit || isLoading) return
        setError("")
        try {
            await updateDefaults({organizationId: organization.id, changes: {[key]: !defaults[key]}}).unwrap()
        } catch (failure) {
            setError(getApiErrorMessage(failure))
        }
    }

    return <div className="workshop-settings-page">
        <header className="workshop-settings-heading"><h2>Connections</h2></header>
        <section className="workshop-settings-card workshop-connection-defaults" aria-labelledby={`${id}-heading`} aria-busy={isLoading}>
            <header>
                <h3 id={`${id}-heading`}>Default connections</h3>
                {!isPersistedOrganization ? <p>Save the workshop to configure defaults.</p>
                    : !defaults ? <p>Connection defaults are unavailable.</p>
                    : !canEdit && <p>You need the Manage connection defaults permission to change these defaults.</p>}
            </header>
            {defaults && connections.map(({key, title, description}) => <div className="workshop-connection-default" key={key}>
                <div>
                    <strong id={`${id}-${key}`}>{title}</strong>
                    <p id={`${id}-${key}-description`}>{description}</p>
                </div>
                <button type="button" role="switch" className="workshop-connection-switch"
                    aria-labelledby={`${id}-${key}`} aria-describedby={`${id}-${key}-description`}
                    aria-checked={defaults[key]} aria-disabled={isLoading} disabled={!isPersistedOrganization || !canEdit}
                    onClick={() => void toggle(key)}>
                    <span/>
                </button>
            </div>)}
            {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}
        </section>
    </div>
}
