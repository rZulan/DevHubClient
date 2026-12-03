import "./workshop-skeleton.css"

type Layout = "rows" | "cards" | "board" | "canvas" | "calendar" | "split" | "widget" | "shell"

const shapesPerLayout: Record<Layout, number> = {rows: 4, cards: 3, board: 3, canvas: 1, calendar: 21, split: 2, widget: 1, shell: 3}

export function WorkshopSkeleton({label, layout = "rows", className = ""}: {
    label: string; layout?: Layout; className?: string
}) {
    return <div className={`workshop-skeleton ${className}`} data-layout={layout} role="status">
        <span className="sr-only">{label}</span>
        <div className="workshop-skeleton-shapes" aria-hidden="true">
            {Array.from({length: shapesPerLayout[layout]}, (_, index) => <div key={index}>
                {layout !== "calendar" && <><i/><i/><i/></>}
            </div>)}
        </div>
    </div>
}
