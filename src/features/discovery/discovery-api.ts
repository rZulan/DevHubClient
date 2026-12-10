import {api} from "@/services/api"

export type DiscoveryProfileSettings = {
    displayName: string | null
    headline: string | null
    bio: string | null
    accent: string | null
}

export type DiscoveryProfile = {
    id: string
    username: string
    firstName: string
    lastName: string
    avatarUrl: string | null
} & Partial<DiscoveryProfileSettings>

type DiscoveryProfilePage = {
    items: DiscoveryProfile[]
    nextCursor: string | null
}

const discoveryApi = api.enhanceEndpoints({addTagTypes: ["DiscoveryProfiles"]}).injectEndpoints({
    endpoints: (builder) => ({
        discoveryProfiles: builder.infiniteQuery<DiscoveryProfilePage, string, string | null>({
            keepUnusedDataFor: 0,
            infiniteQueryOptions: {
                initialPageParam: null,
                getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
            },
            query: ({pageParam}) => ({
                url: "/users/discovery",
                params: pageParam === null ? undefined : {after: pageParam},
            }),
            providesTags: ["DiscoveryProfiles"],
        }),
        discoveryProfile: builder.query<DiscoveryProfile, {viewerId: string; username: string}>({
            query: ({username}) => `/users/profiles/${encodeURIComponent(username)}`,
            providesTags: ["DiscoveryProfiles"],
        }),
        updateDiscoveryProfile: builder.mutation<DiscoveryProfileSettings, DiscoveryProfileSettings>({
            query: (body) => ({url: "/users/me/discovery", method: "PATCH", body}),
            invalidatesTags: (result) => result ? ["DiscoveryProfiles"] : [],
        }),
    }),
})

export const {useDiscoveryProfileQuery, useDiscoveryProfilesInfiniteQuery, useUpdateDiscoveryProfileMutation} = discoveryApi
