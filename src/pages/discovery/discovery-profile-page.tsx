import {useParams} from "react-router-dom"

import {useAppSelector} from "@/app/hooks"
import {Button} from "@/components/ui/button"
import {Card, CardContent} from "@/components/ui/card"
import {useDiscoveryProfileQuery} from "@/features/discovery/discovery-api"
import {DiscoveryProfileCard, DiscoveryProfileLayout} from "@/features/discovery/discovery-profile-page-view"

export function DiscoveryProfilePage() {
    const viewerId = useAppSelector((state) => state.auth.user?.id)
    const {username} = useParams()
    const {currentData: profile, error, isFetching, refetch} = useDiscoveryProfileQuery(
        {viewerId: viewerId ?? "", username: username ?? ""},
        {skip: !viewerId || !username, refetchOnMountOrArgChange: true},
    )
    const notFound = error && "status" in error && error.status === 404

    return (
        <DiscoveryProfileLayout>
            {profile && !notFound ? <DiscoveryProfileCard profile={profile}/> : <Card>
                <CardContent className="flex min-h-28 items-center gap-5">
                    {isFetching && !profile ? (
                        <p role="status">Loading profile…</p>
                    ) : notFound ? (
                        <p role="status">This profile is no longer available.</p>
                    ) : (
                        <>
                            <p role="status">Couldn’t load this profile.</p>
                            <Button onClick={() => void refetch()} variant="outline">Try again</Button>
                        </>
                    )}
                </CardContent>
            </Card>}
        </DiscoveryProfileLayout>
    )
}
