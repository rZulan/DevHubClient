import {ArrowUpRight, CodeXml, Eye, ImagePlus} from "lucide-react"
import {type FormEvent, useRef, useState} from "react"
import {Link} from "react-router-dom"

import {useAppSelector} from "@/app/hooks"
import {UserAvatar} from "@/components/user-avatar"
import {Button} from "@/components/ui/button"
import {Card, CardContent, CardHeader} from "@/components/ui/card"
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger} from "@/components/ui/dialog"
import {Input} from "@/components/ui/input"
import {Label} from "@/components/ui/label"
import {
    type DiscoveryProfile,
    type DiscoveryProfileSettings,
    useDiscoveryProfileQuery,
    useUpdateDiscoveryProfileMutation,
} from "@/features/discovery/discovery-api"
import {
    discoveryAccents,
    DiscoveryMiniProfile,
    getDiscoveryAccent,
    getDiscoveryDisplayName,
} from "@/features/discovery/discovery-profile-view"
import {DiscoveryProfileCard, DiscoveryProfileLayout} from "@/features/discovery/discovery-profile-page-view"
import {NoteBodyEditor, noteBodyMaxLength} from "@/features/workshop/note-body-editor"
import {replaceNoteCode, splitNoteBody} from "@/features/workshop/note-code-fences"
import {NoteMarkdownGuide} from "@/features/workshop/note-markdown"
import {WikiImageDialog} from "@/features/workshop/wiki-image-dialog"

const bioLimitMessage = "The bio can contain up to 10,000 characters."

function profileDraft(settings: Partial<DiscoveryProfileSettings>) {
    return {
        displayName: settings.displayName ?? "",
        headline: settings.headline ?? "",
        bio: settings.bio ?? "",
        accent: getDiscoveryAccent(settings.accent).value,
    }
}

export function DiscoverySettingsPage() {
    const user = useAppSelector((state) => state.auth.user)
    const {currentData: profile, isFetching, refetch} = useDiscoveryProfileQuery(
        {viewerId: user?.id ?? "", username: user?.username ?? ""},
        {skip: !user, refetchOnMountOrArgChange: true},
    )

    if (!user) return null
    if (profile) return <DiscoveryProfileEditor key={profile.id} profile={profile}/>
    if (isFetching) return <p role="status" className="text-sm text-muted-foreground">Loading Discovery settings…</p>

    return <div className="flex flex-wrap items-center gap-3 text-sm">
        <p role="status">Couldn’t load your Discovery settings.</p>
        <Button variant="outline" onClick={() => void refetch()}>Try again</Button>
    </div>
}

function DiscoveryProfileEditor({profile}: {profile: DiscoveryProfile}) {
    const [saved, setSaved] = useState(() => profileDraft(profile))
    const [draft, setDraft] = useState(() => profileDraft(profile))
    const [feedback, setFeedback] = useState<"saved" | "error" | null>(null)
    const [imageOpen, setImageOpen] = useState(false)
    const [bioError, setBioError] = useState("")
    const previewTitle = useRef<HTMLHeadingElement>(null)
    const [save, {isLoading}] = useUpdateDiscoveryProfileMutation()
    const isDirty = draft.displayName !== saved.displayName || draft.headline !== saved.headline ||
        draft.bio !== saved.bio || draft.accent !== saved.accent
    const preview = {...profile, ...draft, bio: draft.bio.trim() ? draft.bio : null}

    function edit(patch: Partial<typeof draft>) {
        setDraft(current => ({...current, ...patch}))
        setFeedback(null)
        if (patch.bio !== undefined) setBioError("")
    }

    function appendMarkdown(markdown: string) {
        const lastBlock = splitNoteBody(draft.bio).at(-2)
        const body = lastBlock?.type === "code" && !lastBlock.closed
            ? replaceNoteCode(draft.bio, lastBlock, lastBlock.source, lastBlock.language, lastBlock.theme)
            : draft.bio
        const separator = body && !body.endsWith("\n\n") ? (body.endsWith("\n") ? "\n" : "\n\n") : ""
        const bio = body + separator + markdown
        if (bio.length > noteBodyMaxLength) return false
        edit({bio})
        return true
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (!isDirty || isLoading) return

        setFeedback(null)
        try {
            const updated = profileDraft(await save({
                displayName: draft.displayName.trim() || null,
                headline: draft.headline.trim() || null,
                bio: preview.bio,
                accent: draft.accent === "cyan" ? null : draft.accent,
            }).unwrap())
            setSaved(updated)
            setDraft(updated)
            setFeedback("saved")
        } catch {
            setFeedback("error")
        }
    }

    return <form className="space-y-5" onSubmit={submit}>
        <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">Choose what other signed-in users see in Discovery.</p>
            <Button asChild variant="outline">
                <Link to={`/users/${encodeURIComponent(profile.username)}`}>
                    View profile <ArrowUpRight aria-hidden="true"/>
                </Link>
            </Button>
        </div>

        <Card>
            <CardHeader>
                <h3 className="font-semibold">Mini profile</h3>
                <p className="text-sm text-muted-foreground">Shown when someone opens your avatar in Discovery.</p>
            </CardHeader>
            <CardContent className="grid items-start gap-5 sm:grid-cols-2">
                <fieldset className="min-w-0 space-y-4" disabled={isLoading}>
                    <div className="grid gap-2">
                        <Label htmlFor="discovery-headline">Headline</Label>
                        <Input id="discovery-headline" value={draft.headline} maxLength={80} placeholder="Traveler"
                            onChange={event => edit({headline: event.target.value})}/>
                    </div>
                    <fieldset className="min-w-0">
                        <legend className="mb-2 text-sm font-medium">Accent color</legend>
                        <div className="flex flex-wrap gap-2">
                            {discoveryAccents.map(option => <label key={option.value} className="cursor-pointer">
                                <input className="peer sr-only" name="discovery-accent" type="radio" value={option.value}
                                    checked={draft.accent === option.value} onChange={() => edit({accent: option.value})}/>
                                <span className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs peer-checked:border-primary peer-checked:bg-muted peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
                                    <span aria-hidden="true" className="size-2.5 rounded-full" style={{backgroundColor: option.color}}/>
                                    {option.label}
                                </span>
                            </label>)}
                        </div>
                    </fieldset>
                </fieldset>
                <div className="min-w-0 space-y-2">
                    <h4 className="text-sm font-medium">Mini profile preview</h4>
                    <div className="discovery-mini-preview">
                        <UserAvatar className="size-10 shrink-0 sm:size-12" user={preview}/>
                        <DiscoveryMiniProfile profile={preview}/>
                    </div>
                </div>
            </CardContent>
        </Card>

        <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                <h3 className="font-semibold">Discovery profile</h3>
                <Dialog>
                    <DialogTrigger asChild>
                        <Button type="button" variant="outline"><Eye aria-hidden="true"/> Preview</Button>
                    </DialogTrigger>
                    <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-3xl"
                        onOpenAutoFocus={event => {
                            event.preventDefault()
                            previewTitle.current?.focus()
                        }}>
                        <DialogHeader className="shrink-0 border-b px-5 py-4 pr-12">
                            <DialogTitle ref={previewTitle} tabIndex={-1}>Discovery profile preview</DialogTitle>
                            <DialogDescription>Your current draft as it will appear in Discovery.</DialogDescription>
                        </DialogHeader>
                        <div className="min-h-0 min-w-0 overflow-x-hidden overflow-y-auto overscroll-contain rounded-b-xl bg-background text-foreground">
                            <DiscoveryProfileLayout preview>
                                <DiscoveryProfileCard profile={preview}/>
                            </DiscoveryProfileLayout>
                        </div>
                    </DialogContent>
                </Dialog>
            </CardHeader>
            <CardContent>
                <fieldset className="min-w-0 space-y-4" disabled={isLoading}>
                    <div className="grid gap-2">
                        <Label htmlFor="discovery-display-name">Discovery display name</Label>
                        <Input id="discovery-display-name" aria-describedby="discovery-display-name-hint" maxLength={60}
                            value={draft.displayName} placeholder={getDiscoveryDisplayName({...profile, displayName: null})}
                            onChange={event => edit({displayName: event.target.value})}/>
                        <p id="discovery-display-name-hint" className="text-xs text-muted-foreground">
                            Leave blank to use your account name on both Discovery profiles.
                        </p>
                    </div>
                    <div className="grid gap-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <Label htmlFor="discovery-bio">Bio</Label>
                            <div className="flex flex-wrap gap-2" role="group" aria-label="Bio formatting">
                                <Button type="button" variant="outline" size="sm" onClick={() => setImageOpen(true)}>
                                    <ImagePlus aria-hidden="true"/> Image or GIF
                                </Button>
                                <Button type="button" variant="outline" size="sm" onClick={() => {
                                    if (!appendMarkdown("```")) setBioError(bioLimitMessage)
                                }}>
                                    <CodeXml aria-hidden="true"/> Code block
                                </Button>
                            </div>
                        </div>
                        <NoteBodyEditor body={draft.bio} onChange={bio => edit({bio})} readOnly={isLoading}
                            contentId="discovery-bio" contentLabel="Bio" placeholder="Write your bio in Markdown…"/>
                        {bioError && <p role="alert" className="text-sm text-destructive">{bioError}</p>}
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <NoteMarkdownGuide/>
                            <p className="text-xs text-muted-foreground">{draft.bio.length.toLocaleString()} / {noteBodyMaxLength.toLocaleString()}</p>
                        </div>
                    </div>
                </fieldset>
            </CardContent>
        </Card>

        {imageOpen && <WikiImageDialog allowSizing={false} onClose={() => setImageOpen(false)} onInsert={markdown => {
            if (!appendMarkdown(markdown)) throw new Error(bioLimitMessage)
        }}/>}

        <div className="flex flex-wrap items-center justify-end gap-3">
            {feedback === "saved" && <p role="status" className="text-sm text-muted-foreground">Discovery profile saved.</p>}
            {feedback === "error" && <p role="alert" className="text-sm text-destructive">Couldn’t save your changes. Try again.</p>}
            <Button type="submit" disabled={!isDirty || isLoading}>{isLoading ? "Saving…" : "Save changes"}</Button>
        </div>
    </form>
}
