import {ArrowLeft} from "lucide-react"
import type {ReactNode} from "react"
import type {Components} from "react-markdown"
import {Link} from "react-router-dom"

import {UserAvatar} from "@/components/user-avatar"
import {useAppSelector} from "@/app/hooks"
import {Card, CardContent} from "@/components/ui/card"
import {NoteMarkdown} from "@/features/workshop/note-markdown"
import {markdownChecklistKey} from "@/features/workshop/markdown-checklists"
import {cn} from "@/lib/utils"
import type {DiscoveryProfile} from "./discovery-api"
import {getDiscoveryDisplayName} from "./discovery-profile-view"

const profileMarkdownComponents: Components = {
    img: ({node: _node, src, alt, title, ...props}) => src
        ? <img {...props} src={src} alt={alt ?? ""} loading="lazy" referrerPolicy="no-referrer" data-tooltip={title}/>
        : <span>{alt}</span>,
}

export function DiscoveryProfileLayout({children, preview = false}: {children: ReactNode; preview?: boolean}) {
    const backLabel = <><ArrowLeft className="size-4" aria-hidden="true"/> Back to Discovery</>
    const backClass = "inline-flex items-center gap-2 text-sm"

    return <div className={cn("mx-auto max-w-xl space-y-6 px-5 py-8 sm:py-16", !preview && "min-h-svh")}>
        {preview
            ? <span className={backClass}>{backLabel}</span>
            : <Link className={cn(backClass, "hover:underline")} to="/discovery">{backLabel}</Link>}
        {children}
    </div>
}

export function DiscoveryProfileCard({profile}: {profile: DiscoveryProfile}) {
    const userId = useAppSelector(state => state.auth.user?.id)
    return <div className="min-w-0 space-y-5">
        <Card className="gap-0 py-0">
            <CardContent className="flex min-h-28 min-w-0 items-center gap-4 py-5 sm:gap-5">
                <UserAvatar className="size-16 shrink-0 sm:size-20" user={profile}/>
                <div className="min-w-0 wrap-anywhere">
                    <h1 className="text-2xl font-semibold tracking-tight">{getDiscoveryDisplayName(profile)}</h1>
                    <p className="text-sm text-muted-foreground">@{profile.username}</p>
                </div>
            </CardContent>
        </Card>
        {profile.bio && <Card className="min-w-0">
            <CardContent className="min-w-0"><NoteMarkdown body={profile.bio} components={profileMarkdownComponents}
                checklistKey={markdownChecklistKey(userId, "discovery-bio", profile.id)}/></CardContent>
        </Card>}
    </div>
}
