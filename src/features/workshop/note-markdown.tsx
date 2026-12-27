import {WorkshopToast} from "@/features/workshop/workshop-toast"
import {WorkshopSelect} from "@/features/workshop/workshop-select"
import {Children, createContext, isValidElement, useCallback, useContext, useEffect, useId, useMemo, useState, useSyncExternalStore, type ComponentProps, type CSSProperties, type ReactNode} from "react"
import Markdown, {type Components, type ExtraProps, type Options} from "react-markdown"
import remarkGfm from "remark-gfm"
import {loadNoteCodeOptions, noteCodeTheme, noteCodeThemeFromMeta} from "./shiki-highlighter.ts"
import {NoteCodeTokens} from "./note-code-highlight.tsx"
import {useNoteCodeHighlight} from "./use-note-code-highlight.ts"
import {parseMarkdownChecklist, readMarkdownChecklist, rehypeMarkdownChecklists, saveMarkdownTask, subscribeToMarkdownChecklist} from "./markdown-checklists.ts"

const ChecklistContext = createContext<{storageKey?: string; compact: boolean; tasks: ReadonlyMap<string, boolean>}>({
    compact: false, tasks: new Map(),
})

function MarkdownChecklist({storageKey, compact, children}: {storageKey?: string; compact: boolean; children: ReactNode}) {
    const subscribe = useCallback((notify: () => void) => subscribeToMarkdownChecklist(storageKey, notify), [storageKey])
    const getSnapshot = useCallback(() => readMarkdownChecklist(storageKey), [storageKey])
    const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => null)
    const tasks = useMemo(() => parseMarkdownChecklist(snapshot), [snapshot])
    return <ChecklistContext value={{storageKey, compact, tasks}}>{children}</ChecklistContext>
}

export function MarkdownTask({checked: authored = false, node, "aria-label": label, render}: ComponentProps<"input"> & ExtraProps & {
    render?: (state: {checked: boolean; setChecked?: (checked: boolean) => void}) => ReactNode
}) {
    const {storageKey, compact, tasks} = useContext(ChecklistContext)
    const taskId = node?.properties.dataMarkdownTask
    const checked = typeof taskId === "string" ? tasks.get(taskId) ?? authored : authored
    const setChecked = storageKey && !compact && typeof taskId === "string"
        ? (next: boolean) => saveMarkdownTask(storageKey, taskId, next, authored)
        : undefined

    if (render) return render({checked, setChecked})
    if (!setChecked) {
        return <span className="note-task-checkbox" data-checked={checked} role="img" aria-label={checked ? "Completed task" : "Incomplete task"}/>
    }
    return <span className="note-task-checkbox" data-checked={checked}>
        <input type="checkbox" aria-label={label || "Task"} checked={checked}
            onChange={event => setChecked(event.currentTarget.checked)}/>
    </span>
}

function codeText(children: ReactNode): string {
    return Children.toArray(children).map(child => {
        if (typeof child === "string" || typeof child === "number") return String(child)
        return isValidElement<{children?: ReactNode}>(child) ? codeText(child.props.children) : ""
    }).join("")
}

function NoteCodeBlock({children, compact = false}: {children: ReactNode; compact?: boolean}) {
    const language = isValidElement<ComponentProps<"code">>(children)
        ? /(?:^|\s)language-([^\s]+)/.exec(children.props.className ?? "")?.[1] : undefined
    const source = codeText(children)
    const authoredTheme = isValidElement<{node?: {data?: {meta?: unknown}}}>(children) ? noteCodeThemeFromMeta(children.props.node?.data?.meta) : noteCodeTheme.id
    const [selectedTheme, setSelectedTheme] = useState<string | null>(null)
    const [themes, setThemes] = useState<Awaited<ReturnType<typeof loadNoteCodeOptions>>["themes"] | null>(null)
    const [themeLoadError, setThemeLoadError] = useState(false)
    const theme = selectedTheme ?? authoredTheme
    const [copyStatus, setCopyStatus] = useState("Copy")
    const {tokens, palette} = useNoteCodeHighlight(source, language, theme)
    useEffect(() => {
        if (compact) return
        let current = true
        void loadNoteCodeOptions().then(options => {if (current) setThemes(options.themes)}, () => {if (current) setThemeLoadError(true)})
        return () => {current = false}
    }, [compact])
    async function copy() {
        try {await navigator.clipboard.writeText(source); setCopyStatus("Copied")}
        catch {setCopyStatus("Copy unavailable")}
    }
    return <div className="note-code-block" data-theme={palette.id} style={{background: palette.background, color: palette.foreground, colorScheme: palette.type, "--code-paper": palette.background} as CSSProperties}>
        <div className="note-code-header"><div className="note-code-labels"><span>{language ?? "Plain text"}</span>{!compact && <WorkshopSelect className="note-code-theme" aria-label="Code block theme" title="Change code block theme" value={theme} disabled={!themes} onValueChange={selectedValue => setSelectedTheme(selectedValue)}>
            {!themes?.some(item => item.id === theme) && <option value={theme}>{palette.label}</option>}
            {themes?.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </WorkshopSelect>}</div>
            {!compact && <button type="button" aria-label="Copy code" onClick={() => void copy()} onBlur={() => setCopyStatus("Copy")}><span aria-live="polite">{copyStatus}</span></button>}
        </div>
        {themeLoadError && <WorkshopToast variant="info">Code themes could not load. Reload to try again.</WorkshopToast>}
        <pre tabIndex={compact ? undefined : 0} aria-label={`${language ?? "Plain text"} code block`}><code className={language ? `language-${language}` : undefined} data-highlighter={tokens ? "shiki" : undefined}>
            <NoteCodeTokens tokens={tokens} source={source}/>
        </code></pre>
    </div>
}

function MarkdownLink({href, children, title, ...props}: ComponentProps<"a">) {
    if (!href) return <span>{children}</span>
    const internal = href.startsWith("#")
    return <a {...props} href={href} target={internal ? undefined : "_blank"} rel={internal ? undefined : "noreferrer"} data-tooltip={title}>{children}</a>
}

const components: Components = {
    code: ({node: _node, ...props}) => <code {...props}/>,
    pre: ({children}) => <NoteCodeBlock>{children}</NoteCodeBlock>,
    img: ({node: _node, src, title, ...props}) => src ? <img {...props} src={src} alt={props.alt ?? ""} loading="lazy" data-tooltip={title}/> : <span>{props.alt}</span>,
    input: MarkdownTask,
    table: ({children}) => <div className="note-markdown-table"><table>{children}</table></div>,
}
const compactComponents: Components = {
    ...components,
    // Card previews open the note; links become interactive in the reading view.
    a: ({children}) => <span className="note-markdown-link">{children}</span>,
    img: ({alt}) => <span>{alt || "Image"}</span>,
    pre: ({children}) => <NoteCodeBlock compact>{children}</NoteCodeBlock>,
}

type MarkdownNode = {
    type: string; value?: string; children?: MarkdownNode[]
    position?: {start: {line: number}; end: {line: number}}
    data?: {hProperties?: Record<string, unknown>}
}

function remarkNoteLineBreaks() {
    return function preserveLineBreaks(node: MarkdownNode) {
        if (!node.children) return
        node.children = node.children.flatMap((child, index, siblings): MarkdownNode[] => {
            if (child.type === "text" && child.value && /[\r\n]/.test(child.value)) {
                return child.value.split(/\r\n?|\n/).flatMap((value, index) => index === 0
                    ? [{type: "text", value}]
                    : [{type: "break"}, {type: "text", value}])
            }
            const previous = siblings[index - 1]
            // Markdown discards blank lines between paragraphs, but keeps their source positions.
            if (child.type === "paragraph" && previous?.type === "paragraph" && child.position && previous.position) {
                const blankLines = child.position.start.line - previous.position.end.line - 1
                if (blankLines > 0) child.data = {...child.data, hProperties: {...child.data?.hProperties, style: `margin-block-start:${blankLines}lh`}}
            }
            preserveLineBreaks(child)
            return [child]
        })
    }
}

export function NoteMarkdown({body, compact = false, preserveLineBreaks = false, components: customComponents, rehypePlugins, checklistKey}: {
    body: string; compact?: boolean; preserveLineBreaks?: boolean; components?: Components; rehypePlugins?: Options["rehypePlugins"]; checklistKey?: string
}) {
    const prefix = `note-${useId().replaceAll(":", "")}-`
    const heading: Components["h2"] = ({node: _node, id, ...props}) => <h2 {...props} id={id === "footnote-label" ? `${prefix}footnote-label` : id}/>
    const link: Components["a"] = ({node: _node, ...props}) => <MarkdownLink {...props} aria-describedby={props["aria-describedby"] === "footnote-label" ? `${prefix}footnote-label` : props["aria-describedby"]}/>
    return <div className={`note-markdown${compact ? " note-markdown-compact" : ""}`}>
        <MarkdownChecklist storageKey={checklistKey} compact={compact}>
            <Markdown remarkPlugins={preserveLineBreaks ? [remarkGfm, remarkNoteLineBreaks] : [remarkGfm]}
                rehypePlugins={[rehypeMarkdownChecklists, ...(rehypePlugins ?? [])]}
                remarkRehypeOptions={{clobberPrefix: prefix}} skipHtml components={{...components, a: link, ...(compact ? compactComponents : {}), h2: heading, ...customComponents}}>{body}</Markdown>
        </MarkdownChecklist>
    </div>
}

export function NoteMarkdownGuide() {
    return <details className="notes-markdown-guide">
        <summary>Markdown formatting guide</summary>
        <dl>
            <div><dt>Heading levels 1–6</dt><dd><pre>{"# Heading 1\n## Heading 2\n### Heading 3\n#### Heading 4\n##### Heading 5\n###### Heading 6"}</pre></dd></div>
            <div><dt>Text formatting</dt><dd><code>{"**bold**, *italic*, ~~strikethrough~~, `inline code`"}</code></dd></div>
            <div><dt>Lists and checklists</dt><dd><pre>{"- Bullet\n  - Nested bullet\n1. Numbered item\n- [ ] Task\n- [x] Completed task"}</pre></dd></div>
            <div><dt>Links and images</dt><dd><pre>{'[Link text](https://example.com "Title")\n![Image description](image-url "Caption")'}</pre></dd></div>
            <div><dt>Quotes and dividers</dt><dd><pre>{"> A quote\n>\n> Another paragraph\n\n---"}</pre></dd></div>
            <div><dt>Code blocks</dt><dd>
                <p>Type <code>{"```"}</code> on a new line to open a code block editor.</p>
                <p>Choose a language from <strong>Grammar</strong> (or Plain text) and a color scheme from <strong>Theme</strong>, then type or paste your code.</p>
                <p>Tab inserts four spaces. Shift+Tab moves focus. Continue writing below the block, or select <strong>Remove</strong> to delete it.</p>
            </dd></div>
            <div><dt>Tables and alignment</dt><dd><pre>{"| Left | Center | Right |\n| :--- | :---: | ---: |\n| One | Two | Three |"}</pre></dd></div>
            <div><dt>Footnotes and reference links</dt><dd><pre>{"A detail[^1] and a [reference link][docs].\n\n[^1]: More information.\n[docs]: https://example.com"}</pre></dd></div>
            <div><dt>Paragraphs and line breaks</dt><dd>Press Enter for a line break. Leave a blank line for a new paragraph.</dd></div>
            <div><dt>Literal punctuation</dt><dd><code>{"\\*text without emphasis\\*"}</code></dd></div>
        </dl>
    </details>
}
