import {Camera, LoaderCircle} from "lucide-react"
import {memo, useRef, useState} from "react"

import {useAppDispatch} from "@/app/hooks"
import {UserAvatar} from "@/components/user-avatar"
import {Badge} from "@/components/ui/badge"
import {Button} from "@/components/ui/button"
import {Card, CardContent} from "@/components/ui/card"
import {getApiErrorMessage} from "@/features/auth/api-error"
import {setProfileAvatar} from "@/features/auth/auth-slice"
import type {AuthUser} from "@/features/auth/auth-types"
import {getUserHandle} from "@/features/auth/user-display"
import {prepareAvatarImage} from "@/lib/avatar-image"
import {useSetCurrentUserAvatarMutation} from "@/services/api"

export const ProfileSummaryCard = memo(function ProfileSummaryCard({
                                                                       user,
                                                                   }: {
    user: AuthUser
}) {
    const dispatch = useAppDispatch()
    const photoInput = useRef<HTMLInputElement>(null)
    const [draft, setDraft] = useState<string>()
    const [reading, setReading] = useState(false)
    const [error, setError] = useState("")
    const [saved, setSaved] = useState(false)
    const [saveAvatar, {isLoading: saving}] = useSetCurrentUserAvatarMutation()
    const busy = reading || saving
    const fullName = `${user.firstName} ${user.lastName}`.trim()

    async function choosePhoto(file: File) {
        setSaved(false)
        setError("")
        setReading(true)
        try {
            setDraft(await prepareAvatarImage(file))
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : "Could not read this image.")
        } finally {
            setReading(false)
        }
    }

    async function applyPhoto() {
        if (!draft || busy) return
        setError("")
        try {
            const profile = await saveAvatar(draft).unwrap()
            dispatch(setProfileAvatar({id: profile.id, avatarUrl: profile.avatarUrl}))
            setDraft(undefined)
            setSaved(true)
        } catch (failure) {
            setError(getApiErrorMessage(failure))
        }
    }

    return (
        <Card className="bg-card/85 backdrop-blur-xl dark:bg-card/80">
            <CardContent className="flex flex-col gap-5 pt-2 sm:flex-row sm:items-start">
                <UserAvatar className="size-20 text-xl" user={{...user, avatarUrl: draft ?? user.avatarUrl}}/>
                <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-xl font-semibold">{fullName}</h3>
                        <Badge variant="secondary">Developer</Badge>
                    </div>
                    <p className="font-medium text-muted-foreground">{getUserHandle(user)}</p>
                    {!user.username && (
                        <p className="pt-1 text-xs text-muted-foreground">
                            Temporary handle generated from your email until you choose a username.
                        </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-2">
                        <input ref={photoInput} type="file" accept="image/png,image/jpeg,image/webp" hidden
                               aria-label="Choose profile picture" disabled={busy} onChange={event => {
                                   const file = event.currentTarget.files?.[0]
                                   event.currentTarget.value = ""
                                   if (file) void choosePhoto(file)
                               }}/>
                        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => photoInput.current?.click()}>
                            {reading ? <LoaderCircle className="animate-spin"/> : <Camera/>}
                            Upload photo
                        </Button>
                        {draft && <>
                            <Button type="button" size="sm" disabled={busy} onClick={() => void applyPhoto()}>
                                {saving && <LoaderCircle className="animate-spin"/>}
                                Save photo
                            </Button>
                            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => {
                                setDraft(undefined)
                                setError("")
                            }}>Cancel</Button>
                        </>}
                    </div>
                    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                    {saved && <p role="status" className="text-sm text-muted-foreground">Profile picture updated.</p>}
                </div>
            </CardContent>
        </Card>
    )
})
