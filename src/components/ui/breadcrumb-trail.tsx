import "./breadcrumb-trail.css"

export function BreadcrumbTrail({segments}: {segments: readonly string[]}) {
    return <span className="breadcrumb-trail">
        <span className="sr-only">{segments.join(" › ")}</span>
        {segments.map((segment, index) => <span className="breadcrumb-trail-segment" aria-hidden="true" key={index}>
            {segment}
        </span>)}
    </span>
}
