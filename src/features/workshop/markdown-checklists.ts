import type {Element, Root, RootContent} from "hast"

export function markdownChecklistKey(userId: string | undefined, kind: string, ...documentIds: string[]) {
    if (userId) return `devhub.markdown-checklist:${JSON.stringify([userId, kind, ...documentIds])}`
}

function taskText(node: RootContent): string {
    if (node.type === "text") return node.value
    if (node.type !== "element" || ["input", "ul", "ol"].includes(node.tagName)) return ""
    if (node.tagName === "img") return String(node.properties.alt ?? "")
    return node.children.map(taskText).join("")
}

export function rehypeMarkdownChecklists() {
    return (root: Root) => {
        const occurrences = new Map<string, number>()

        function visit(nodes: RootContent[], parents: {level: number; label: string}[], parentTasks: [string, number][]) {
            let headings = parents
            for (const node of nodes) {
                if (node.type !== "element") continue
                if (/^h[1-6]$/.test(node.tagName)) {
                    const level = Number(node.tagName[1])
                    headings = [...headings.filter(heading => heading.level < level), {level, label: taskText(node).trim()}]
                }
                if (node.tagName === "li") {
                    // GFM puts the checkbox directly in a tight item or inside its first paragraph.
                    const first = node.children.find((child): child is Element => child.type === "element")
                    const paragraph = first?.tagName === "p" ? first : node
                    const checkbox = paragraph.children.find((child): child is Element => child.type === "element"
                        && child.tagName === "input" && child.properties.type === "checkbox")
                    if (checkbox) {
                        const label = taskText(paragraph).trim().replace(/\s+/g, " ")
                        // Keep a task's state when unrelated text is inserted or other tasks move.
                        const identity = JSON.stringify([headings, parentTasks, label])
                        const occurrence = (occurrences.get(identity) ?? 0) + 1
                        occurrences.set(identity, occurrence)
                        const taskId = `${identity}:${occurrence}`
                        checkbox.properties.dataMarkdownTask = taskId
                        checkbox.properties.ariaLabel = label || "Task"
                        visit(node.children, headings, [...parentTasks, [label, occurrence]])
                        continue
                    }
                }
                visit(node.children, headings, parentTasks)
            }
        }
        visit(root.children, [], [])
    }
}

const checklistChanged = "devhub:markdown-checklist-changed"
const temporaryChecklists = new Map<string, string>()

export function subscribeToMarkdownChecklist(key: string | undefined, notify: () => void) {
    if (!key) return () => {}
    function storageChanged(event: StorageEvent) {
        if (event.key === key || event.key === null) notify()
    }
    function checklistUpdated(event: Event) {
        if ((event as CustomEvent<string>).detail === key) notify()
    }
    window.addEventListener("storage", storageChanged)
    window.addEventListener(checklistChanged, checklistUpdated)
    return () => {
        window.removeEventListener("storage", storageChanged)
        window.removeEventListener(checklistChanged, checklistUpdated)
    }
}

export function readMarkdownChecklist(key?: string): string | null {
    if (!key) return null
    try {return temporaryChecklists.get(key) ?? localStorage.getItem(key)} catch {return null}
}

export function parseMarkdownChecklist(raw: string | null): Map<string, boolean> {
    try {
        const value: unknown = JSON.parse(raw ?? "null")
        if (value && typeof value === "object" && !Array.isArray(value)) {
            return new Map(Object.entries(value).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"))
        }
    } catch { /* Malformed storage falls back to the authored checklist. */ }
    return new Map()
}

export function saveMarkdownTask(key: string, taskId: string, checked: boolean, authored: boolean) {
    const tasks = parseMarkdownChecklist(readMarkdownChecklist(key))
    if (checked === authored) tasks.delete(taskId)
    else tasks.set(taskId, checked)
    const snapshot = JSON.stringify(Object.fromEntries(tasks))
    try {
        if (tasks.size) localStorage.setItem(key, snapshot)
        else localStorage.removeItem(key)
        temporaryChecklists.delete(key)
    } catch {
        temporaryChecklists.set(key, snapshot)
    }
    window.dispatchEvent(new CustomEvent(checklistChanged, {detail: key}))
}
