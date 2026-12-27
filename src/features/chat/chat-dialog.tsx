import {type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState} from "react"
import {createPortal} from "react-dom"
import {WorkshopSelect} from "@/features/workshop/workshop-select"
import {
    ArrowLeft,
    Crown,
    LockKeyhole,
    MessageCircle,
    MessagesSquare,
    Plus,
    Search,
    Send,
    Settings,
    ShieldCheck,
    UserPlus,
    Users,
    X,
} from "lucide-react"

import {Avatar, AvatarFallback, AvatarImage} from "@/components/ui/avatar"
import {Badge} from "@/components/ui/badge"
import {Button} from "@/components/ui/button"
import {Checkbox} from "@/components/ui/checkbox"
import {Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle} from "@/components/ui/dialog"
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger} from "@/components/ui/dropdown-menu"
import {Input} from "@/components/ui/input"
import {Textarea} from "@/components/ui/textarea"
import {countUnreadChatMessages, type ChatConversation, type ChatKind, type ChatMessage} from "@/features/chat/chat-types"
import {useChatConnection} from "@/features/chat/use-chat-connection"
import {useChatLauncherPosition} from "@/features/chat/use-chat-launcher-position"
import type {WorkshopMember} from "@/features/workshop/workshop-types"
import {mapWorkshopMember} from "@/features/workshop/workshop-data"
import {
    useAddChatMemberMutation,
    useCreateDirectChatMutation,
    useCreateGroupChatMutation,
    useLazyListChatMessagesQuery,
    useListChatsQuery,
    useListOrganizationMembersQuery,
    useMarkChatReadMutation,
    useRemoveChatMemberMutation,
    useSetChatAdminMutation,
} from "@/services/api"
import {cn} from "@/lib/utils"
import {createClientId} from "@/lib/create-client-id"
import {useCompactWorkshop} from "@/hooks/use-compact-workshop"
import {mobileShellEvents, type MobileShellCommand} from "../../../mobile/protocol"
import "./chat-dialog.css"

type ComposeMode = "dm" | "group" | null

type LiveChatMessage = {
    sequence: number
    message: ChatMessage
}

type ChatDialogProps = {
    organizationId: string
    currentUserId?: string
    members: WorkshopMember[]
    native: boolean
    headerAnchor?: HTMLElement | null
}

const kindLabels: Record<ChatKind, string> = {
    organization: "Organization",
    team: "Team",
    direct: "Direct message",
    group: "Group",
}

const messageBatchSize = 10

function mergeMessages(...groups: ChatMessage[][]) {
    const messagesById = new Map<string, ChatMessage>()
    groups.flat().forEach((message) => messagesById.set(message.id, message))
    return Array.from(messagesById.values()).sort(
        (left, right) => new Date(left.sentAtUtc).getTime() - new Date(right.sentAtUtc).getTime(),
    )
}

function initials(name: string) {
    return name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()
}

function formatTime(value?: string) {
    if (!value) return ""
    const date = new Date(value)
    const today = new Date()
    return date.toDateString() === today.toDateString()
        ? date.toLocaleTimeString([], {hour: "numeric", minute: "2-digit"})
        : date.toLocaleDateString([], {month: "short", day: "numeric"})
}

function messageDay(value: string) {
    const date = new Date(value)
    const today = new Date()
    if (date.toDateString() === today.toDateString()) return "Today"
    const year = today.getFullYear()
    today.setDate(today.getDate() - 1)
    if (date.toDateString() === today.toDateString()) return "Yesterday"
    return date.toLocaleDateString([], {month: "long", day: "numeric", year: date.getFullYear() === year ? undefined : "numeric"})
}

function continuesMessageGroup(previous: ChatMessage | undefined, next: ChatMessage | undefined) {
    if (!previous || !next || previous.senderUserId.toLowerCase() !== next.senderUserId.toLowerCase()) return false
    const start = new Date(previous.sentAtUtc)
    const end = new Date(next.sentAtUtc)
    return end.getTime() - start.getTime() < 5 * 60_000 && start.toDateString() === end.toDateString()
}

function ConversationIcon({kind}: { kind: ChatKind }) {
    if (kind === "direct") return <MessageCircle/>
    if (kind === "organization") return <MessagesSquare/>
    return <Users/>
}

function ConversationAvatar({conversation, currentUserId}: {conversation: ChatConversation; currentUserId?: string}) {
    const peer = conversation.kind === "direct" && conversation.members.find(member => member.userId.toLowerCase() !== currentUserId?.toLowerCase())
    return peer ? (
        <Avatar className="chat-conversation-icon" aria-hidden="true">
            <AvatarImage src={peer.avatarUrl ?? undefined} alt=""/>
            <AvatarFallback>{initials(peer.name)}</AvatarFallback>
        </Avatar>
    ) : (
        <span className={`chat-conversation-icon kind-${conversation.kind}`} aria-hidden="true"><ConversationIcon kind={conversation.kind}/></span>
    )
}

function CloseChatButton() {
    return <DialogClose asChild>
        <Button aria-label="Close messages" data-tooltip="Close messages" className="chat-header-button" size="icon" type="button" variant="ghost"><X/></Button>
    </DialogClose>
}

function ChatRoomHeader({title, subtitle, icon, onBack, backLabel = "Back to conversations", onOpenSettings}: {
    title?: string
    subtitle?: string
    icon?: ReactNode
    onBack?: () => void
    backLabel?: string
    onOpenSettings?: () => void
}) {
    return <header className="chat-room-header">
        {onBack && <Button aria-label={backLabel} data-tooltip={backLabel} className="chat-header-button" onClick={onBack} size="icon" type="button" variant="ghost"><ArrowLeft/></Button>}
        {icon}
        <div className="chat-room-heading">
            {title && <h2>{title}</h2>}
            {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="chat-header-actions">
            {onOpenSettings && <Button aria-label="Conversation settings" data-tooltip="Conversation settings" className="chat-header-button" onClick={onOpenSettings} size="icon" type="button" variant="ghost"><Settings/></Button>}
            <CloseChatButton/>
        </div>
    </header>
}

export function ChatDialog({organizationId, currentUserId, members, native, headerAnchor}: ChatDialogProps) {
    const floating = !native && headerAnchor === undefined
    const launcherPosition = useChatLauncherPosition(currentUserId, floating)
    const headerButton = useRef<HTMLButtonElement>(null)
    const compact = useCompactWorkshop(760)
    const [open, setOpen] = useState(false)
    const [selectedId, setSelectedId] = useState<string>()
    const [showMobileThread, setShowMobileThread] = useState(false)
    const [composeMode, setComposeMode] = useState<ComposeMode>(null)
    const [settingsOpen, setSettingsOpen] = useState(false)
    const {currentData: roster} = useListOrganizationMembersQuery(organizationId, {skip: !open || !(composeMode || settingsOpen)})
    const chatMembers = roster?.map(member => mapWorkshopMember(member, [])) ?? members
    const [query, setQuery] = useState("")
    const [drafts, setDrafts] = useState<Record<string, string>>({})
    const [sendError, setSendError] = useState<{id: string; message: string}>()
    const [sendingId, setSendingId] = useState<string>()
    const [liveMessages, setLiveMessages] = useState<LiveChatMessage[]>([])
    const {
        data: conversations = [],
        isError: conversationsFailed,
        isLoading: conversationsLoading,
        isFetching: conversationsFetching,
        refetch,
    } = useListChatsQuery(organizationId, {
        refetchOnFocus: true,
        refetchOnReconnect: true,
    })
    const active = conversations.find((conversation) => conversation.id === selectedId)
    const threadId = open && !composeMode && !settingsOpen && (!compact || showMobileThread) ? active?.id : undefined
    const totalUnread = countUnreadChatMessages(conversations)
    const [markRead] = useMarkChatReadMutation()

    const openMessages = useCallback(() => {
        setOpen(true)
        void refetch()
    }, [refetch])

    useEffect(() => {
        if (!native) return
        function openFromHeader(event: Event) {
            if ((event as CustomEvent<MobileShellCommand | undefined>).detail?.type === "chat") openMessages()
        }
        window.addEventListener(mobileShellEvents.command, openFromHeader)
        return () => window.removeEventListener(mobileShellEvents.command, openFromHeader)
    }, [native, openMessages])

    const handleLiveMessage = useCallback((message: ChatMessage) => {
        setLiveMessages((current) => [
            ...current.slice(-49),
            {sequence: (current.at(-1)?.sequence ?? 0) + 1, message},
        ])
        if (message.conversationId === threadId) {
            void markRead({organizationId, conversationId: message.conversationId})
        }
        void refetch()
    }, [markRead, organizationId, refetch, threadId])
    const {connected, sendMessage} = useChatConnection(organizationId, true, handleLiveMessage)

    useEffect(() => {
        if (open && !compact && !active && !conversationsFetching && conversations.length > 0) setSelectedId(conversations[0].id)
    }, [active, compact, conversations, conversationsFetching, open])

    useEffect(() => {
        if (threadId) {
            void markRead({organizationId, conversationId: threadId}).then(() => refetch())
        }
    }, [markRead, organizationId, refetch, threadId])

    function openConversation(id: string) {
        setSelectedId(id)
        setShowMobileThread(true)
        setSettingsOpen(false)
        setComposeMode(null)
    }

    function changeDraft(id: string, value: string) {
        setDrafts(current => ({...current, [id]: value}))
    }

    async function submitMessage(id: string) {
        const body = drafts[id]?.trim()
        if (!body || sendingId || !connected) return
        setSendingId(id)
        setSendError(undefined)
        try {
            await sendMessage(id, body, createClientId())
            changeDraft(id, "")
        } catch (error) {
            setSendError({id, message: error instanceof Error ? error.message : "The message could not be sent."})
        } finally {
            setSendingId(undefined)
        }
    }

    const visibleConversations = conversations.filter((conversation) =>
        `${conversation.name} ${kindLabels[conversation.kind]}`.toLowerCase().includes(query.trim().toLowerCase()),
    )
    const showStage = !compact || !!composeMode || (!!active && showMobileThread)
    const launcherLabel = totalUnread > 0 ? `Open messages, ${totalUnread} unread` : "Open messages"
    const launcherContent = <>
        <MessageCircle aria-hidden="true"/>
        {totalUnread > 0 &&
            <Badge aria-hidden="true" className="chat-unread-total">{totalUnread > 99 ? "99+" : totalUnread}</Badge>}
    </>

    return (
        <>
            {floating && <Button
                {...launcherPosition}
                aria-label={launcherLabel}
                className="workshop-messages-button"
                onClick={openMessages}
                size="icon"
                data-tooltip="Messages (drag to move)"
                type="button"
            >
                {launcherContent}
            </Button>}
            {!native && headerAnchor && createPortal(
                <Button ref={headerButton} className="workshop-icon-button workshop-chat-header-trigger" aria-label={launcherLabel}
                        data-tooltip="Chat" onClick={openMessages} size="icon" type="button" variant="ghost">
                    {launcherContent}
                </Button>,
                headerAnchor,
            )}

            <Dialog open={open} onOpenChange={next => {
                setOpen(next)
                if (!next) {
                    setShowMobileThread(false)
                    setComposeMode(null)
                    setSettingsOpen(false)
                }
            }}>
                <DialogContent className="chat-modal" overlayClassName="chat-modal-overlay" showCloseButton={false}
                               onCloseAutoFocus={event => {
                                   const trigger = headerButton.current ?? launcherPosition.ref.current
                                   if (!trigger) return
                                   event.preventDefault()
                                   trigger.focus({preventScroll: true})
                               }}>
                    <DialogTitle className="sr-only">Messages</DialogTitle>
                    <DialogDescription className="sr-only">Organization, team, group, and direct conversations.</DialogDescription>
                    <div className="chat-shell">
                        {(!compact || !showStage) && <aside className="chat-conversations" aria-label="Conversations">
                            <header className="chat-list-header">
                                <h2>Messages</h2>
                                <div className="chat-header-actions">
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button className="chat-new-button" aria-label="New conversation" type="button" variant="secondary"><Plus/> New</Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end" className="w-44">
                                            <DropdownMenuItem onSelect={() => setComposeMode("dm")}><MessageCircle/> Direct message</DropdownMenuItem>
                                            <DropdownMenuItem onSelect={() => setComposeMode("group")}><Users/> Group chat</DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                    {compact && <CloseChatButton/>}
                                </div>
                            </header>
                            <label className="chat-search">
                                <Search aria-hidden="true"/>
                                <input aria-label="Search conversations" onChange={event => setQuery(event.target.value)}
                                       placeholder="Search conversations" type="search" value={query}/>
                            </label>
                            <div className="chat-conversation-list">
                                {visibleConversations.map((conversation) => (
                                    <button
                                        aria-current={!composeMode && selectedId === conversation.id ? "true" : undefined}
                                        className="chat-conversation"
                                        key={conversation.id}
                                        onClick={() => openConversation(conversation.id)}
                                        type="button"
                                    >
                                        <ConversationAvatar conversation={conversation} currentUserId={currentUserId}/>
                                        <span className="chat-conversation-copy">
                                            <strong>{conversation.name}</strong>
                                            <small>{conversation.lastMessage?.body ?? kindLabels[conversation.kind]}</small>
                                        </span>
                                        <span className="chat-conversation-meta">
                                            {conversation.lastMessage && <time dateTime={conversation.lastMessage.sentAtUtc}>{formatTime(conversation.lastMessage.sentAtUtc)}</time>}
                                            {conversation.unreadCount > 0 && <Badge aria-label={`${conversation.unreadCount} unread`}>{conversation.unreadCount > 99 ? "99+" : conversation.unreadCount}</Badge>}
                                        </span>
                                    </button>
                                ))}
                                {conversationsLoading && <p className="chat-empty-list">Loading conversations…</p>}
                                {conversationsFailed && (
                                    <div className="chat-empty-list">
                                        <p>Conversations could not be loaded.</p>
                                        <Button onClick={() => void refetch()} size="sm" type="button"
                                                variant="outline">Try again</Button>
                                    </div>
                                )}
                                {!conversationsLoading && !conversationsFailed && visibleConversations.length === 0 &&
                                    <p className="chat-empty-list">{query.trim() ? "No matching conversations." : "No conversations yet."}</p>}
                            </div>
                            <footer className="chat-connection-status" role="status" data-connected={connected}>
                                <span aria-hidden="true"/>{connected ? "Connected" : "Reconnecting…"}
                            </footer>
                        </aside>}

                        {showStage && <section className="chat-stage" aria-label="Conversation">
                            {composeMode ? (
                                <CreateConversation
                                    key={composeMode}
                                    currentUserId={currentUserId}
                                    members={chatMembers}
                                    mode={composeMode}
                                    onBack={() => setComposeMode(null)}
                                    onCreated={async (conversation) => {
                                        await refetch()
                                        openConversation(conversation.id)
                                    }}
                                    organizationId={organizationId}
                                />
                            ) : active ? (
                                settingsOpen ? (
                                    <ConversationSettings
                                        conversation={active}
                                        currentUserId={currentUserId}
                                        members={chatMembers}
                                        onBack={() => setSettingsOpen(false)}
                                        organizationId={organizationId}
                                    />
                                ) : (
                                    <ConversationView
                                        key={active.id}
                                        connected={connected}
                                        conversation={active}
                                        currentUserId={currentUserId}
                                        draft={drafts[active.id] ?? ""}
                                        error={sendError?.id === active.id ? sendError.message : ""}
                                        onBack={compact ? () => setShowMobileThread(false) : undefined}
                                        onDraftChange={value => changeDraft(active.id, value)}
                                        onOpenSettings={() => setSettingsOpen(true)}
                                        onSend={() => submitMessage(active.id)}
                                        organizationId={organizationId}
                                        sending={!!sendingId}
                                        liveMessages={liveMessages}
                                    />
                                )
                            ) : (
                                <>
                                    <ChatRoomHeader/>
                                    <div className="chat-empty-state"><MessagesSquare aria-hidden="true"/><h2>Select a conversation</h2><p>Open a chat or start a new one.</p></div>
                                </>
                            )}
                        </section>}
                    </div>
                </DialogContent>
            </Dialog>
        </>
    )
}

function ConversationView({
                              connected,
                              conversation,
                              currentUserId,
                              draft,
                              error,
                              onBack,
                              onDraftChange,
                              onOpenSettings,
                              onSend,
                              organizationId,
                              sending,
                              liveMessages,
                          }: {
    connected: boolean
    conversation: ChatConversation
    currentUserId?: string
    draft: string
    error: string
    onBack?: () => void
    onDraftChange: (value: string) => void
    onOpenSettings: () => void
    onSend: () => Promise<void>
    organizationId: string
    sending: boolean
    liveMessages: LiveChatMessage[]
}) {
    const listRef = useRef<HTMLDivElement>(null)
    const lastScrollTopRef = useRef(0)
    const loadingOlderRef = useRef(false)
    const lastLiveSequenceRef = useRef(liveMessages.at(-1)?.sequence ?? 0)
    const requestGenerationRef = useRef(0)
    const pendingScrollRef = useRef<
        "bottom" | { anchorId: string; anchorTop: number; scrollHeight: number; scrollTop: number } | undefined
    >(undefined)
    const [messages, setMessages] = useState<ChatMessage[]>([])
    const [hasMore, setHasMore] = useState(true)
    const [loadingInitial, setLoadingInitial] = useState(true)
    const [loadingOlder, setLoadingOlder] = useState(false)
    const [loadError, setLoadError] = useState("")
    const [loadMessages] = useLazyListChatMessagesQuery()

    const loadNewestMessages = useCallback(async () => {
        const requestGeneration = ++requestGenerationRef.current
        setMessages([])
        setHasMore(true)
        setLoadingInitial(true)
        setLoadingOlder(false)
        loadingOlderRef.current = false
        setLoadError("")
        pendingScrollRef.current = "bottom"

        try {
            const page = await loadMessages({
                organizationId,
                conversationId: conversation.id,
                take: messageBatchSize,
            }, false).unwrap()
            if (requestGeneration !== requestGenerationRef.current) return
            pendingScrollRef.current = "bottom"
            setMessages((current) => mergeMessages(page, current))
            setHasMore(page.length === messageBatchSize)
        } catch {
            if (requestGeneration === requestGenerationRef.current) {
                setLoadError("Messages could not be loaded.")
            }
        } finally {
            if (requestGeneration === requestGenerationRef.current) setLoadingInitial(false)
        }
    }, [conversation.id, loadMessages, organizationId])

    useEffect(() => {
        void loadNewestMessages()
        return () => {
            requestGenerationRef.current += 1
        }
    }, [loadNewestMessages])

    useEffect(() => {
        const newEvents = liveMessages.filter((event) => event.sequence > lastLiveSequenceRef.current)
        lastLiveSequenceRef.current = liveMessages.at(-1)?.sequence ?? lastLiveSequenceRef.current
        const incoming = newEvents
            .map((event) => event.message)
            .filter((message) => message.conversationId === conversation.id)
        if (incoming.length === 0) return
        const list = listRef.current
        const isNearBottom = !list || list.scrollHeight - list.scrollTop - list.clientHeight < 80
        if (isNearBottom) pendingScrollRef.current = "bottom"
        setMessages((current) => mergeMessages(current, incoming))
    }, [conversation.id, liveMessages])

    useLayoutEffect(() => {
        const list = listRef.current
        const pendingScroll = pendingScrollRef.current
        if (!list || !pendingScroll) return

        if (pendingScroll === "bottom") {
            list.scrollTop = list.scrollHeight
        } else {
            const anchor = list.querySelector<HTMLElement>(`[data-message-id="${pendingScroll.anchorId}"]`)
            if (anchor) {
                const nextAnchorTop = anchor.getBoundingClientRect().top - list.getBoundingClientRect().top
                list.scrollTop += nextAnchorTop - pendingScroll.anchorTop
            } else {
                list.scrollTop = list.scrollHeight - pendingScroll.scrollHeight + pendingScroll.scrollTop
            }
        }
        lastScrollTopRef.current = list.scrollTop
        pendingScrollRef.current = undefined
    }, [messages])

    const loadOlderMessages = useCallback(async () => {
        const list = listRef.current
        const oldestMessage = messages[0]
        if (!list || !oldestMessage || loadingInitial || loadingOlderRef.current || !hasMore) return

        const requestGeneration = requestGenerationRef.current
        const anchor = list.querySelector<HTMLElement>(`[data-message-id="${oldestMessage.id}"]`)
        const previousPosition = {
            anchorId: oldestMessage.id,
            anchorTop: anchor ? anchor.getBoundingClientRect().top - list.getBoundingClientRect().top : 0,
            scrollHeight: list.scrollHeight,
            scrollTop: list.scrollTop,
        }
        loadingOlderRef.current = true
        setLoadingOlder(true)
        setLoadError("")

        try {
            const page = await loadMessages({
                organizationId,
                conversationId: conversation.id,
                take: messageBatchSize,
                before: oldestMessage.sentAtUtc,
            }, false).unwrap()
            if (requestGeneration !== requestGenerationRef.current) return
            if (page.length > 0) {
                pendingScrollRef.current = previousPosition
                setMessages((current) => mergeMessages(page, current))
            }
            setHasMore(page.length === messageBatchSize)
        } catch {
            if (requestGeneration === requestGenerationRef.current) {
                setLoadError("Earlier messages could not be loaded.")
            }
        } finally {
            if (requestGeneration === requestGenerationRef.current) {
                loadingOlderRef.current = false
                setLoadingOlder(false)
            }
        }
    }, [conversation.id, hasMore, loadMessages, loadingInitial, messages, organizationId])

    const handleMessageScroll = useCallback(() => {
        const list = listRef.current
        if (!list) return
        const scrollingUp = list.scrollTop < lastScrollTopRef.current
        lastScrollTopRef.current = list.scrollTop
        if (scrollingUp && list.scrollTop <= 80) void loadOlderMessages()
    }, [loadOlderMessages])

    return (
        <>
            <ChatRoomHeader title={conversation.name} onBack={onBack} onOpenSettings={onOpenSettings}
                            subtitle={conversation.kind === "direct" ? kindLabels.direct : `${kindLabels[conversation.kind]} · ${conversation.members.length} ${conversation.members.length === 1 ? "member" : "members"}`}
                            icon={<ConversationAvatar conversation={conversation} currentUserId={currentUserId}/>}/>
            <div
                className="chat-message-list"
                onScroll={handleMessageScroll}
                onWheel={(event) => {
                    if (event.deltaY < 0 && event.currentTarget.scrollTop <= 80) void loadOlderMessages()
                }}
                ref={listRef}
            >
                <div className="chat-thread">
                    {loadingInitial && <p className="chat-status-message" role="status">Loading messages…</p>}
                    {!loadingInitial && hasMore && messages.length > 0 && (
                        <div className="chat-status-message">
                            <Button size="sm" type="button" variant="ghost" disabled={loadingOlder} onClick={() => void loadOlderMessages()}>
                                {loadingOlder ? "Loading earlier messages…" : "Load earlier messages"}
                            </Button>
                        </div>
                    )}
                    {loadError && (
                        <div className="chat-status-message" role="status">
                            <span>{loadError}</span>
                            {messages.length === 0 &&
                                <Button onClick={() => void loadNewestMessages()} size="sm" type="button" variant="outline">Try
                                    again</Button>}
                        </div>
                    )}
                    {!loadingInitial && messages.length === 0 && !loadError &&
                        <div className="chat-empty-state"><MessageCircle aria-hidden="true"/><h3>No messages yet</h3><p>Send the first message to get started.</p></div>}
                    {messages.map((message, index) => {
                        const previous = messages[index - 1]
                        const firstInDay = !previous || new Date(previous.sentAtUtc).toDateString() !== new Date(message.sentAtUtc).toDateString()
                        const firstInGroup = !continuesMessageGroup(previous, message)
                        const lastInGroup = !continuesMessageGroup(message, messages[index + 1])
                        const mine = message.senderUserId.toLowerCase() === currentUserId?.toLowerCase()
                        const sender = conversation.members.find(
                            (member) => member.userId.toLowerCase() === message.senderUserId.toLowerCase(),
                        )
                        const senderName = sender?.name ?? (mine ? "You" : "Member")
                        const timestamp = new Date(message.sentAtUtc).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"})
                        return (
                            <article className={cn("chat-message", mine && "mine", firstInGroup && "group-start")} key={message.id}>
                                {firstInDay && <div className="chat-day"><time dateTime={message.sentAtUtc}>{messageDay(message.sentAtUtc)}</time></div>}
                                {!mine && firstInGroup && (
                                    <Avatar className="chat-message-avatar" aria-hidden="true">
                                        <AvatarImage alt="" src={sender?.avatarUrl ?? undefined}/>
                                        <AvatarFallback>{initials(senderName)}</AvatarFallback>
                                    </Avatar>
                                )}
                                <div className="chat-message-content" data-message-id={message.id}>
                                    {firstInGroup && <strong className={mine ? "sr-only" : undefined}>{mine ? "You" : senderName}</strong>}
                                    <p>{message.body}</p>
                                    {lastInGroup && <time dateTime={message.sentAtUtc}>{timestamp}</time>}
                                </div>
                            </article>
                        )
                    })}
                </div>
            </div>
            <form className="chat-composer" onSubmit={event => {
                event.preventDefault()
                void onSend()
            }}>
                {error && <p role="alert">{error}</p>}
                <div className="chat-composer-field">
                    <Textarea
                        aria-label="Message"
                        maxLength={4000}
                        readOnly={sending}
                        rows={1}
                        onChange={(event) => onDraftChange(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                                event.preventDefault()
                                void onSend()
                            }
                        }}
                        placeholder="Write a message…"
                        value={draft}
                    />
                    <Button aria-label="Send message" data-tooltip="Send message" disabled={!connected || sending || !draft.trim()}
                            size="icon" type="submit"><Send/></Button>
                </div>
                {!connected && <p className="chat-composer-connection" role="status">Reconnecting…</p>}
            </form>
        </>
    )
}

function CreateConversation({
                                currentUserId,
                                members,
                                mode,
                                onBack,
                                onCreated,
                                organizationId,
                            }: {
    currentUserId?: string
    members: WorkshopMember[]
    mode: Exclude<ComposeMode, null>
    onBack: () => void
    onCreated: (conversation: ChatConversation) => void
    organizationId: string
}) {
    const selectableMembers = members.filter((member) => member.id !== currentUserId)
    const [name, setName] = useState("")
    const [selected, setSelected] = useState<string[]>([])
    const [error, setError] = useState("")
    const [createDirect, {isLoading: creatingDirect}] = useCreateDirectChatMutation()
    const [createGroup, {isLoading: creatingGroup}] = useCreateGroupChatMutation()
    const busy = creatingDirect || creatingGroup

    async function submit() {
        setError("")
        try {
            const conversation = mode === "dm"
                ? await createDirect({organizationId, userId: selected[0]}).unwrap()
                : await createGroup({organizationId, name: name.trim(), memberUserIds: selected}).unwrap()
            onCreated(conversation)
        } catch {
            setError("The conversation could not be created. Check your selections and try again.")
        }
    }

    return (
        <form className="chat-create-view" onSubmit={event => {
            event.preventDefault()
            if (!busy && selected.length > 0 && (mode === "dm" || name.trim())) void submit()
        }}>
            <ChatRoomHeader title={mode === "dm" ? "New direct message" : "New group chat"} onBack={onBack}/>
            <div className="chat-create-content">
                {mode === "group" && <label><span>Group name</span><Input maxLength={150}
                                                                          onChange={(event) => setName(event.target.value)}
                                                                          placeholder="e.g. Launch crew" value={name}/></label>}
                <div className="chat-member-picker">
                    <h3>{mode === "dm" ? "Choose a person" : "Select members"}</h3>
                    {selectableMembers.length === 0 && <p className="chat-empty-list">No members available.</p>}
                    {selectableMembers.map((member) => {
                        const checked = selected.includes(member.id)
                        return (
                            <label key={member.id}>
                                <Checkbox
                                    checked={checked}
                                    onCheckedChange={(next) => setSelected((current) => mode === "dm"
                                        ? (next ? [member.id] : [])
                                        : (next ? [...current, member.id] : current.filter((id) => id !== member.id)))}
                                />
                                <Avatar className="size-9"><AvatarImage
                                    src={member.avatarUrl}/><AvatarFallback>{member.initials}</AvatarFallback></Avatar>
                                <span className="chat-person"><strong>{member.name}</strong><small>@{member.username}</small></span>
                            </label>
                        )
                    })}
                </div>
            </div>
            <footer className="chat-create-footer">
                {error && <p role="alert">{error}</p>}
                <Button disabled={busy || selected.length === 0 || (mode === "group" && !name.trim())} type="submit">
                    {mode === "dm" ? <MessageCircle/> :
                        <UserPlus/>}{busy ? "Creating…" : mode === "dm" ? "Open DM" : "Create group"}
                </Button>
            </footer>
        </form>
    )
}

function ConversationSettings({
                                  conversation,
                                  currentUserId,
                                  members,
                                  onBack,
                                  organizationId,
                              }: {
    conversation: ChatConversation
    currentUserId?: string
    members: WorkshopMember[]
    onBack: () => void
    organizationId: string
}) {
    const currentMember = conversation.members.find((member) => member.userId === currentUserId)
    const isAdmin = currentMember?.role === "admin"
    const isCreator = conversation.creatorUserId === currentUserId
    const available = members.filter((member) => !conversation.members.some((chatMember) => chatMember.userId === member.id))
    const [memberToAdd, setMemberToAdd] = useState(available[0]?.id ?? "")
    const [addMember, {isLoading: adding}] = useAddChatMemberMutation()
    const [removeMember] = useRemoveChatMemberMutation()
    const [setAdmin] = useSetChatAdminMutation()

    useEffect(() => {
        if (!available.some((member) => member.id === memberToAdd)) {
            setMemberToAdd(available[0]?.id ?? "")
        }
    }, [available, memberToAdd])

    return (
        <div className="chat-settings-view">
            <ChatRoomHeader title="Conversation details" subtitle={conversation.name} onBack={onBack} backLabel="Back to chat"/>
            <div className="chat-settings-content">
                {conversation.isSpecial && <div className="chat-locked-note"><LockKeyhole/><span><strong>Membership is automatic</strong><small>This chat mirrors {conversation.kind === "team" ? "the team" : "the organization"}. It cannot be changed here.</small></span>
                </div>}
                {conversation.kind === "direct" &&
                    <div className="chat-locked-note"><ShieldCheck/><span><strong>Private direct message</strong><small>Only these two participants can access its messages. Organization owners have no override.</small></span>
                    </div>}
                <h3>Members · {conversation.members.length}</h3>
                <div className="chat-settings-members">
                    {conversation.members.map((member) => {
                        const canRemove = conversation.kind === "group" && isAdmin && !member.isCreator && (member.role !== "admin" || isCreator)
                        return (
                            <div key={member.userId}>
                                <Avatar className="size-9"><AvatarImage
                                    src={member.avatarUrl ?? undefined}/><AvatarFallback>{initials(member.name)}</AvatarFallback></Avatar>
                                <span className="chat-person"><strong>{member.name}</strong><small>@{member.username}</small></span>
                                {member.isCreator && <Badge><Crown/> Creator</Badge>}
                                {!member.isCreator && member.role === "admin" &&
                                    <Badge variant="secondary"><ShieldCheck/> Admin</Badge>}
                                {isCreator && !member.isCreator && (
                                    <Button onClick={() => void setAdmin({
                                        organizationId,
                                        conversationId: conversation.id,
                                        userId: member.userId,
                                        isAdmin: member.role !== "admin"
                                    })} size="sm" type="button" variant="ghost">
                                        {member.role === "admin" ? "Remove admin" : "Make admin"}
                                    </Button>
                                )}
                                {canRemove && <Button onClick={() => void removeMember({
                                    organizationId,
                                    conversationId: conversation.id,
                                    userId: member.userId
                                })} size="sm" type="button" variant="destructive">Remove</Button>}
                            </div>
                        )
                    })}
                </div>
                {conversation.kind === "group" && isAdmin && available.length > 0 && (
                    <div className="chat-add-member">
                        <WorkshopSelect aria-label="Member to add" onValueChange={setMemberToAdd}
                                value={memberToAdd}>
                            {available.map((member) => <option key={member.id}
                                                               value={member.id}>{member.name}</option>)}
                        </WorkshopSelect>
                        <Button disabled={adding || !memberToAdd} onClick={() => void addMember({
                            organizationId,
                            conversationId: conversation.id,
                            userId: memberToAdd
                        })} type="button"><UserPlus/> Add member</Button>
                    </div>
                )}
            </div>
        </div>
    )
}
