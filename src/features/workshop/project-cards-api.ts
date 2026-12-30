import {api} from "@/services/api"

export type ProjectCardCoverFit = "fit" | "stretch" | "fill"

export type ProjectCardAppearance = {
    icon: string | null
    tone: string | null
    coverImage: string | null
    iconImage: string | null
    coverFit?: ProjectCardCoverFit | null
}

export type ProjectToolActivity = {
    kind: "todo-board" | "bug-report" | "notes" | "wiki" | "erd" | "uml" | "sdlc" | "calendar"
    title: string | null
    itemId: string | null
    occurredAtUtc: string
}

export type ProjectCardDetails = {
    projectId: string
    appearance: ProjectCardAppearance
    recentActivity: ProjectToolActivity[]
}

const projectCardsApi = api.injectEndpoints({
    endpoints: builder => ({
        listProjectCards: builder.query<ProjectCardDetails[], string>({
            query: organizationId => `/organizations/${organizationId}/projects/cards`,
            providesTags: (_result, _error, organizationId) => [{type: "Projects", id: organizationId}],
        }),
        setProjectCardAppearance: builder.mutation<ProjectCardAppearance, {organizationId: string; projectId: string; appearance: ProjectCardAppearance}>({
            query: ({organizationId, projectId, appearance}) => ({
                url: `/organizations/${organizationId}/projects/${projectId}/card-appearance`,
                method: "PUT",
                body: appearance,
            }),
            async onQueryStarted({organizationId, projectId}, {dispatch, queryFulfilled}) {
                const saved = await queryFulfilled.then(result => result.data, () => undefined)
                if (!saved) return
                dispatch(projectCardsApi.util.updateQueryData("listProjectCards", organizationId, cards => {
                    const card = cards.find(candidate => candidate.projectId === projectId)
                    if (card) card.appearance = saved
                }))
            },
        }),
    }),
})

export const {useListProjectCardsQuery, useSetProjectCardAppearanceMutation} = projectCardsApi
