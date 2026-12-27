import {useState} from "react"
import {Button} from "@/components/ui/button"
import {ConnectionEditor} from "./connection-editor"
import {connectionError} from "./connection-errors"
import {useSaveBuiltInConnectionMutation, useSetTodoCalendarConnectionMutation, useValidateBuiltInConnectionMutation,
    type BuiltInConnectionDocument, type BuiltInConnectionId, type ConnectionDraft, type ConnectionScope} from "./connections-api"

export function BuiltInConnectionEditor({scope, id, document, writable, calendarEnabled, reload}: {
    scope: ConnectionScope; id: BuiltInConnectionId; document: BuiltInConnectionDocument; writable: boolean
    calendarEnabled: boolean; reload: () => void
}) {
    const [save, saving] = useSaveBuiltInConnectionMutation()
    const [validate, validating] = useValidateBuiltInConnectionMutation()
    const [setCalendarEnabled, switching] = useSetTodoCalendarConnectionMutation()
    const [draft, setDraft] = useState<ConnectionDraft>()
    const [enabled, setEnabled] = useState<boolean>()
    const [problem, setProblem] = useState("")
    const [notice, setNotice] = useState("")
    const saved = saving.data && saving.data.revision >= document.revision ? saving.data : document
    const current = draft ?? saved
    const active = enabled ?? saved.enabled
    const busy = saving.isLoading || validating.isLoading || switching.isLoading
    const stale = current.revision !== saved.revision
    const isCalendar = id === "todo-calendar"

    async function submit(check: boolean) {
        setProblem("")
        setNotice("")
        const request = {...scope, id, draft: current, enabled: active}
        try {
            if (check) {
                await validate(request).unwrap()
                setNotice("Draft is valid.")
            } else {
                await save(request).unwrap()
                setDraft(undefined)
                setEnabled(undefined)
                setNotice("Connection saved.")
            }
        } catch (error) {setProblem(connectionError(error, check ? "Could not check this draft." : "Could not save this connection."))}
    }

    return <div className="connection-main-editor">
        <div className="connection-row connection-built-in-controls">
            {isCalendar ? <>
                <span className="connection-muted">{calendarEnabled ? "Enabled" : "Removed"}</span>
                {writable && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => {
                    void setCalendarEnabled({...scope, enabled: !calendarEnabled})
                }}>{calendarEnabled ? "Remove connection" : "Restore connection"}</Button>}
            </> : <label className="connection-built-in-toggle">
                <input type="checkbox" checked={active === true} disabled={!writable || busy} onChange={event => {
                    setEnabled(event.target.checked)
                    setDraft(current)
                    setNotice("")
                }}/><span>Sync roadmap to To-Do</span>
            </label>}
            {writable && (draft || problem) && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => {
                setDraft(undefined)
                setEnabled(undefined)
                setProblem("")
                setNotice("")
                saving.reset()
                reload()
            }}>Reload rules</Button>}
        </div>
        {notice && <p className="connection-notice" role="status">{notice}</p>}
        {switching.isError && <p className="connection-inline-error" role="alert">{connectionError(switching.error, "Could not update this connection.")}</p>}
        <fieldset className="connection-dialog-fields" disabled={busy}>
            <ConnectionEditor scope={scope} draft={current} catalog={saved.catalog} builtIn writable={writable && !stale}
                busy={saving.isLoading} checking={validating.isLoading}
                problem={stale ? "This connection changed in another session. Reload its rules to continue editing." : problem}
                onChange={next => {setDraft(next); setProblem(""); setNotice("")}} onSave={() => void submit(false)} onCheck={() => void submit(true)}/>
        </fieldset>
    </div>
}
