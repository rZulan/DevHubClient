type CalendarView = "organization" | "personal"

const key = (userId: string, organizationId: string) => `devhub.calendar-view:${userId}:${organizationId}`

export function calendarView(requested: string | null): CalendarView {
    return requested === "personal" ? "personal" : "organization"
}

export function getCalendarView(userId: string, organizationId: string): CalendarView {
    try {return calendarView(localStorage.getItem(key(userId, organizationId)))}
    catch {return "organization"}
}

export function setCalendarView(userId: string, organizationId: string, view: CalendarView) {
    try {localStorage.setItem(key(userId, organizationId), view)}
    catch { /* The URL still records the active view. */ }
}

export function calendarScopeSearch(search: URLSearchParams, userId: string, organizationId: string, view: CalendarView) {
    const params = new URLSearchParams(search)
    params.set("view", view)
    for (const parameter of ["node", "nodeKind", "nodeParent"]) params.delete(parameter)
    setCalendarView(userId, organizationId, view)
    return params
}
