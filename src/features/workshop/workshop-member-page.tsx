import {Button} from "@/components/ui/button"

export function MemberPageNavigation({page, hasMore, busy, onPageChange}: {
    page: number; hasMore: boolean; busy: boolean; onPageChange: (page: number) => void
}) {
    if (!page && !hasMore) return null
    return <nav className="workshop-member-pagination flex shrink-0 items-center justify-between gap-2 p-2" aria-label="Member pages">
        <Button size="sm" variant="ghost" disabled={busy || page === 0} onClick={() => onPageChange(page - 1)}>Previous</Button>
        <span className="text-xs text-muted-foreground" aria-live="polite">Page {page + 1}</span>
        <Button size="sm" variant="ghost" disabled={busy || !hasMore} onClick={() => onPageChange(page + 1)}>Next</Button>
    </nav>
}
