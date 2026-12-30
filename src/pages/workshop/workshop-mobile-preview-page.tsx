import {useState} from "react"

import {BrandMark} from "@/components/brand-mark"
import {WorkshopToolPreview} from "@/components/home-product-previews"
import {Button} from "@/components/ui/button"
import "../general/home-page.css"
import "./workshop-mobile-preview-page.css"

const previewTools = [
    {id: "todo", label: "To-do"},
    {id: "erd", label: "ERD"},
    {id: "notes", label: "Notes"},
] as const

export function WorkshopMobilePreviewPage() {
    const [tool, setTool] = useState<typeof previewTools[number]["id"]>("todo")

    return <main className="devhub-landing workshop-mobile-preview">
        <div className="workshop-mobile-preview-content">
            <header className="flex items-center gap-3">
                <BrandMark className="size-9"/>
                <h1 className="text-xl font-semibold tracking-tight">Workshop preview</h1>
            </header>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Preview tools">
                {previewTools.map(({id, label}) => <Button key={id} type="button" aria-pressed={id === tool}
                    className="h-11 min-w-0 px-2" variant={id === tool ? "default" : "outline"}
                    onClick={() => setTool(id)}>{label}</Button>)}
            </div>
            <section className="workshop-mobile-preview-panel" aria-labelledby="workshop-mobile-sample-title">
                <header className="grid gap-1">
                    <p className="text-xs text-muted-foreground">Sample project</p>
                    <h2 id="workshop-mobile-sample-title" className="text-lg font-semibold tracking-tight">Website launch</h2>
                </header>
                <WorkshopToolPreview tool={tool}/>
            </section>
            <p className="text-pretty text-center text-xs leading-relaxed text-muted-foreground">
                Open an installed Workshop build to sign in to your workspace.
            </p>
        </div>
    </main>
}
