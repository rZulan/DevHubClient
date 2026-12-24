export type WorkshopNavigationItem = {label: string; path: string}

export const organizationNavigation: readonly WorkshopNavigationItem[] = [
    {label: "Dashboard", path: "dashboard"},
    {label: "Teams", path: "teams"},
    {label: "Org chart", path: "org-chart"},
]
