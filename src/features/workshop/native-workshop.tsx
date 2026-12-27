import {useEffect, useMemo, useRef} from "react"
import {useLocation, useNavigate} from "react-router-dom"
import {mobileShellAgent, mobileShellEvents, type MobileChoice, type MobileShellCommand, type MobileTheme, type MobileWorkspace} from "../../../mobile/protocol"
import {useAppSelector} from "@/app/hooks"
import {useSignOut} from "@/features/auth/use-sign-out"
import {countUnreadChatMessages} from "@/features/chat/chat-types"
import {useListChatsQuery} from "@/services/api"
import {useWorkshop} from "./workshop-context"
import {organizationNavigation} from "./workshop-navigation"
import {setSelectedOrganizationId} from "./workshop-storage"
import {readToolPreferences, projectNavigationCategories, projectToolLabels} from "./project-tools"

export function isNativeWorkshop() {
    return navigator.userAgent.includes(mobileShellAgent)
}

function post(event: typeof mobileShellEvents[keyof typeof mobileShellEvents], payload: object) {
    window.ReactNativeWebView?.postMessage(JSON.stringify({event, location: window.location.href, ...payload}))
}

function useNativeCommand(handler: (command: MobileShellCommand) => void) {
    useEffect(() => {
        function onCommand(event: Event) {
            const command = (event as CustomEvent<MobileShellCommand | undefined>).detail
            if (command && typeof command.type === "string") handler(command)
        }
        window.addEventListener(mobileShellEvents.command, onCommand)
        return () => window.removeEventListener(mobileShellEvents.command, onCommand)
    }, [handler])
}

export function NativeWorkshopRoutes() {
    const location = useLocation()
    const navigate = useNavigate()
    const {organizations} = useWorkshop()
    const user = useAppSelector(state => state.auth.user)
    const {signOut, isSigningOut} = useSignOut()

    useEffect(() => {
        post(mobileShellEvents.route, {
            organizations: organizations.map(choice),
            user: user ? [user.firstName, user.lastName].filter(Boolean).join(" ") : "",
        })
    }, [location, organizations, user])

    useEffect(() => {
        const root = document.documentElement
        const match = window.matchMedia("(prefers-color-scheme: dark)")
        const canvas = document.createElement("canvas")
        canvas.width = canvas.height = 1
        const context = canvas.getContext("2d", {willReadFrequently: true})
        if (!context) return

        let frame = 0
        let previous = ""
        function schedule() {
            if (frame) return
            frame = requestAnimationFrame(() => {
                frame = 0
                const surface = document.querySelector(".workshop-shell, .workshop-entry") ?? root
                const styles = getComputedStyle(surface)
                function read(name: string) {
                    context!.clearRect(0, 0, 1, 1)
                    context!.fillStyle = "#000000"
                    context!.fillStyle = styles.getPropertyValue(name).trim()
                    context!.fillRect(0, 0, 1, 1)
                    const [red, green, blue] = context!.getImageData(0, 0, 1, 1).data
                    return `#${[red, green, blue].map(value => value.toString(16).padStart(2, "0")).join("")}`
                }
                const theme: MobileTheme = {
                    dark: root.classList.contains("dark"),
                    background: read("--background"), surface: read("--card"), text: read("--foreground"),
                    muted: read("--muted-foreground"), accent: read("--primary"), onAccent: read("--primary-foreground"),
                    border: read("--border"),
                }
                const next = JSON.stringify(theme)
                if (next !== previous) post(mobileShellEvents.theme, {theme})
                previous = next
            })
        }
        const observer = new MutationObserver(schedule)
        observer.observe(root, {attributes: true, attributeFilter: ["class", "data-workshop-scheme"]})
        observer.observe(document.head, {childList: true, subtree: true, characterData: true})
        match.addEventListener("change", schedule)
        schedule()
        return () => {
            observer.disconnect()
            match.removeEventListener("change", schedule)
            cancelAnimationFrame(frame)
        }
    }, [])

    useNativeCommand(command => {
        if (command.type === "sign-out" && !isSigningOut) void signOut().catch(() => {})
        if (command.type !== "navigate" || typeof command.path !== "string") return
        const target = new URL(command.path, window.location.origin)
        if (target.origin !== window.location.origin || !/^\/workshop(?:\/|$)/.test(target.pathname)) return
        const organization = organizations.find(candidate => candidate.id === target.pathname.split("/")[2])
        if (organization) setSelectedOrganizationId(organization.id)
        const next = `${target.pathname}${target.search}${target.hash}`
        if (next !== `${location.pathname}${location.search}${location.hash}`) navigate(next)
    })
    return null
}

export function NativeWorkspaceDetails({organization, project, projects, title, chatAvailable, selectProject, openMembers}: {
    organization: MobileChoice;
    project?: MobileChoice;
    projects: MobileChoice[];
    title: string;
    chatAvailable: boolean;
    selectProject: (id: string) => void;
    openMembers: () => void;
}) {
    const location = useLocation()
    const userId = useAppSelector(state => state.auth.user?.id) ?? "current"
    const lastPayload = useRef("")
    const {chatUnreadCount} = useListChatsQuery(organization.id, {
        skip: !chatAvailable,
        selectFromResult: ({currentData}) => ({chatUnreadCount: chatAvailable ? countUnreadChatMessages(currentData) : undefined}),
    })
    const groups = useMemo(() => [
        {title: "Organization", items: [...organizationNavigation, {label: "Projects", path: "projects"}]},
        ...projectNavigationCategories.map(category => {
            const {order, hidden} = readToolPreferences(userId, organization.id, category)
            return {title: category.title, items: order.filter(id => !hidden.includes(id)).map(path => ({path, label: projectToolLabels[path]}))}
        }),
        {title: "Workspace", items: [{label: "Connections", path: "connections"}, {label: "Settings", path: "settings"}]},
    ], [organization.id, userId])

    useEffect(() => {
        const workspace: MobileWorkspace = {
            organization: choice(organization), project: project ? choice(project) : null,
            projects: projects.map(choice), title, groups, chatUnreadCount,
        }
        const next = JSON.stringify([location.pathname, location.search, workspace])
        if (next !== lastPayload.current) post(mobileShellEvents.workspace, {workspace})
        lastPayload.current = next
    }, [chatUnreadCount, groups, location, organization, project, projects, title])

    useNativeCommand(command => {
        if (command.type === "project" && projects.some(project => project.id === command.id)) selectProject(command.id)
        if (command.type === "members") openMembers()
    })
    return null
}

function choice({id, name}: MobileChoice): MobileChoice {
    return {id, name}
}
