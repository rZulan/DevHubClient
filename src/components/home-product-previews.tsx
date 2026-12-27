import {Check, CheckCheck, Database, LayoutDashboard, LayoutGrid, ListTodo, MousePointer2, Network, Plus, StickyNote, Users} from "lucide-react"
import {useEffect, useState} from "react"
import {projectToolLabels} from "@/features/workshop/project-tools"

const tourTools = ["todo", "erd", "notes"] as const
type WorkshopTool = typeof tourTools[number]

export function WorkshopTour({playing}: {playing: boolean}) {
    const [step, setStep] = useState(0)
    useEffect(() => {
        if (!playing) return
        const timer = window.setInterval(() => setStep(value => (value + 1) % tourTools.length), 3600)
        return () => window.clearInterval(timer)
    }, [playing])
    return <WorkshopScene hero preview tool={tourTools[step]}/>
}

const previewTodoColumns = [
    {name: "To do", state: "pending", tasks: [{title: "Build the homepage", label: "Frontend", assignee: "A"}, {title: "Check mobile layout", label: "Design", assignee: "K"}]},
    {name: "In progress", state: "progress", tasks: [{title: "Review the schema", label: "Database", assignee: "M"}]},
    {name: "Done", state: "done", tasks: [{title: "Choose the stack", label: "Planning", assignee: "A"}]},
]

export function WorkshopScene({hero = false, preview = false, tool = "todo"}: {hero?: boolean, preview?: boolean, tool?: WorkshopTool}) {
    return <div className={`landing-workshop-scene ${hero ? "landing-workshop-hero" : ""} ${preview ? "landing-workshop-playing" : ""}`} data-tool={tool} aria-hidden="true">
        <div className="landing-app-window">
            <div className="landing-window-bar"><span/><span/><span/><small>Zhimera Workshop</small><LayoutGrid/></div>
            <div className="landing-app-layout">
                <div className="landing-app-sidebar"><strong><span>N</span>Northstar</strong><span><LayoutDashboard/>Dashboard</span><span><Users/>Teams</span><small>WEBSITE LAUNCH</small><span className={tool === "todo" ? "active" : ""}><ListTodo/>{projectToolLabels.todo}</span><span className={tool === "erd" ? "active" : ""}><Database/>{projectToolLabels.erd}</span>{preview && <span className={tool === "notes" ? "active" : ""}><StickyNote/>{projectToolLabels.notes}</span>}<div className="landing-app-members"><i>A</i><i>K</i><i>M</i></div></div>
                <div className="landing-app-main"><div className="landing-app-heading"><span><small>{preview ? `0${tourTools.indexOf(tool) + 1} / ${projectToolLabels[tool]}` : "PROJECT"}</small><strong>Website launch</strong></span><Plus/></div><div className="landing-tour-panel" key={tool}><WorkshopToolPreview tool={tool} playing={preview}/></div></div>
            </div>
        </div>
    </div>
}

export function WorkshopToolPreview({tool, playing = false}: {tool: WorkshopTool; playing?: boolean}) {
    switch (tool) {
        case "todo": return <TodoBoardPreview playing={playing}/>
        case "erd": return <ErdBoardPreview/>
        case "notes": return <NoteEditorPreview/>
    }
}

function ErdBoardPreview() {
    return <div className="landing-tour-erd">
        <svg viewBox="0 0 320 190" fill="none"><path className="landing-tour-relationship" d="M130 62H164V134H190"/><circle cx="130" cy="62" r="3"/><path d="m181 126 9 8-9 8"/></svg>
        <div className="landing-tour-table"><strong><Database/>projects</strong><span>⌑ id <small>UUID</small></span><span>name <small>TEXT</small></span></div>
        <div className="landing-tour-table"><strong><Database/>tasks</strong><span>⌑ project_id <small>UUID</small></span><span>title <small>TEXT</small></span></div>
        <span className="landing-tour-sql">CREATE TABLE tasks (…)<i/></span>
    </div>
}

function NoteEditorPreview() {
    return <div className="landing-tour-notes"><div><span>✨ Sprint notes</span><h3>Make room for ideas.</h3><p><Check/>Plan the next release</p><p><Check/>Share it with the team</p><div className="landing-tour-typing">Write. Refine. Build together.</div><footer><CheckCheck/>Draft saved</footer></div><span className="landing-tour-note-back"/></div>
}

function TodoBoardPreview({playing = false}: {playing?: boolean}) {
    return <><div className="landing-todo-board">
        {previewTodoColumns.map(column => <div className="landing-todo-column" data-state={column.state} key={column.state}>
            <header><i/><strong>{column.name}</strong><small>{column.tasks.length}</small></header>
            {column.tasks.map((task, index) => <div className="landing-todo-card" key={task.title}>
                <span>{task.label}</span><strong>{task.title}</strong><footer><i>{task.assignee}</i>{column.state === "done" ? <Check/> : <small>Today</small>}</footer>
                {playing && column.state === "pending" && index === 0 && <div className="landing-task-cursor"><i/><MousePointer2/></div>}
            </div>)}
        </div>)}
    </div><div className="landing-todo-progress"><span>1 of 4 complete</span><div><i/></div></div></>
}

export function NotesSchemaScene() {
    return <div className="landing-tools-scene" aria-hidden="true">
        <div className="landing-tool-note"><div><span>✨ Sprint notes</span><small>•••</small></div><h3>The next<br/>good idea.</h3><p><Check/>Keep the useful bits</p><p><Check/>Make the connections</p><pre><span>## Next steps</span><br/>Ship the first version.</pre><footer><CheckCheck/>Draft saved in this browser</footer></div>
        <svg className="landing-schema-lines" viewBox="0 0 500 400" fill="none"><path d="M230 170 H292 V262 H334"/><circle cx="230" cy="170" r="4"/><path d="m326 254 8 8-8 8"/></svg>
        <div className="landing-schema-table landing-schema-project"><strong><Database/>projects</strong><span><b>id</b><small>UUID</small></span><span>name<small>TEXT</small></span></div>
        <div className="landing-schema-table landing-schema-task"><strong><Database/>tasks</strong><span><b>project_id</b><small>UUID</small></span><span>title<small>TEXT</small></span></div>
        <span className="landing-sql-tag"><Network/>SQL ↔ diagram</span>
    </div>
}
