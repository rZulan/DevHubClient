import {
    type BaseQueryApi,
    type BaseQueryFn,
    createApi,
    type FetchArgs,
    fetchBaseQuery,
    type FetchBaseQueryError,
} from "@reduxjs/toolkit/query/react"

import {clearSession, setCredentials} from "@/features/auth/auth-slice"
import {clearStoredRefreshToken,} from "@/features/auth/auth-storage"
import type {
    AuthenticationResponse,
    LoginRequest,
    RegisterRequest,
    UpdateProfileRequest,
    UserResponse,
} from "@/features/auth/auth-types"
import type {
    ApiOrganization,
    ApiOrganizationInvite,
    ActiveOrganizationInvite,
    ApiOrganizationMember,
    OrganizationMemberPage,
    ApiOrganizationRole,
    ApiProject,
    ApiTeam,
    ColorScheme,
    DashboardWidget,
    MemberAppearance,
    OrganizationDashboard,
    PersonalDashboard,
    SaveColorSchemeInput,
    WorkshopConnectionDefaults,
    SaveOrganizationRoleInput,
    SaveProjectInput,
} from "@/features/workshop/workshop-types"
import type {ChatConversation, ChatMessage} from "@/features/chat/chat-types"

type AuthRootState = {
    auth: {
        accessToken: string | null
        user: {id: string} | null
    }
}

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "/api"

const rawBaseQuery = fetchBaseQuery({
    baseUrl: apiBaseUrl,
    credentials: "include",
    prepareHeaders: (headers, {getState}) => {
        const accessToken = (getState() as AuthRootState).auth.accessToken

        if (accessToken) {
            headers.set("authorization", `Bearer ${accessToken}`)
        }

        return headers
    },
})

const refreshBaseQuery = fetchBaseQuery({
    baseUrl: apiBaseUrl,
    credentials: "include",
})

type RefreshResult = {data: AuthenticationResponse} | {error: FetchBaseQueryError}
let refreshRequest: Promise<RefreshResult> | null = null

function withSessionCookieLock<T>(request: () => Promise<T>): Promise<T> {
    // A refresh rotates the cookie shared by tabs. Concurrent requests can revoke its entire family.
    const locks = globalThis.navigator?.locks
    return locks ? locks.request("devhub-auth-session", request) : request()
}

function refreshSession(apiContext: BaseQueryApi): Promise<RefreshResult> {
    const readAuth = () => (apiContext.getState() as AuthRootState).auth
    const initialUserId = readAuth().user?.id
    refreshRequest ??= withSessionCookieLock<RefreshResult>(async () => {
        const sessionChanged = {error: {status: "CUSTOM_ERROR", error: "The active session changed."}} as const
        if (initialUserId !== readAuth().user?.id) return sessionChanged

        const result = await refreshBaseQuery(
            {url: "/auth/refresh", method: "POST"},
            {...apiContext, signal: new AbortController().signal},
            {},
        )
        if (initialUserId !== readAuth().user?.id) return sessionChanged

        if (result.error) {
            if (result.error.status === 401) {
                clearStoredRefreshToken()
                apiContext.dispatch(clearSession())
            }
            return {error: result.error}
        }

        const response = result.data as AuthenticationResponse
        if (initialUserId && response.userId !== initialUserId) return sessionChanged
        clearStoredRefreshToken()
        apiContext.dispatch(setCredentials(response))
        return {data: response}
    }).finally(() => {
        refreshRequest = null
    })
    return refreshRequest
}

const baseQueryWithReauthentication: BaseQueryFn<
    string | FetchArgs,
    unknown,
    FetchBaseQueryError
> = async (args, apiContext, extraOptions) => {
    const send = async () => annotateRateLimit(await rawBaseQuery(args, apiContext, extraOptions))
    if (isAuthenticationRequest(args)) return withSessionCookieLock(send)

    const initialAuth = (apiContext.getState() as AuthRootState).auth
    const result = await send()
    if (result.error?.status === 401) {
        const currentAuth = (apiContext.getState() as AuthRootState).auth
        if (initialAuth.user && currentAuth.user?.id !== initialAuth.user.id) return result
        if (currentAuth.accessToken && currentAuth.accessToken !== initialAuth.accessToken) return send()
        const refreshed = await refreshSession(apiContext)
        if ("data" in refreshed) return send()
    }

    return result
}

function isAuthenticationRequest(args: string | FetchArgs) {
    const url = typeof args === "string" ? args : args.url
    return url.startsWith("/auth/")
}

function annotateRateLimit(result: Awaited<ReturnType<typeof rawBaseQuery>>) {
    if (result.error?.status === 429) {
        const header = result.meta?.response?.headers.get("Retry-After")
        const seconds = header ? Number(header) || Math.ceil((Date.parse(header) - Date.now()) / 1000) : 60
        result.error.data = {...(typeof result.error.data === "object" && result.error.data !== null ? result.error.data : {}), retryAfterSeconds: Number.isFinite(seconds) ? Math.max(1, seconds) : 60}
    }
    return result
}

export const api = createApi({
    reducerPath: "api",
    baseQuery: baseQueryWithReauthentication,
    tagTypes: [
        "CurrentUser",
        "DiscoveryProfiles",
        "Organizations",
        "Teams",
        "TeamMembers",
        "OrganizationMembers",
        "OrganizationRoles",
        "OrganizationInvites",
        "Projects",
        "Chats",
        "ChatMessages",
        "OrganizationDashboard",
        "PersonalDashboard",
        "OrganizationAppearance",
    ],
    endpoints: (builder) => ({
        login: builder.mutation<AuthenticationResponse, LoginRequest>({
            query: (credentials) => ({
                url: "/auth/login",
                method: "POST",
                body: credentials,
            }),
            invalidatesTags: ["CurrentUser"],
        }),
        register: builder.mutation<AuthenticationResponse, RegisterRequest>({
            query: (registration) => ({
                url: "/auth/register",
                method: "POST",
                body: registration,
            }),
            invalidatesTags: ["CurrentUser"],
        }),
        refresh: builder.mutation<AuthenticationResponse, void>({
            queryFn: (_args, apiContext) => refreshSession(apiContext),
        }),
        logout: builder.mutation<void, void>({
            query: () => ({
                url: "/auth/logout",
                method: "POST",
            }),
            invalidatesTags: ["CurrentUser"],
        }),
        getCurrentUser: builder.query<UserResponse, void>({
            query: () => "/users/me",
            providesTags: ["CurrentUser"],
        }),
        updateCurrentUser: builder.mutation<UserResponse, UpdateProfileRequest>({
            query: (profile) => ({
                url: "/users/me",
                method: "PATCH",
                body: profile,
            }),
            invalidatesTags: ["CurrentUser", "OrganizationMembers", "TeamMembers", "Chats"],
        }),
        setCurrentUserAvatar: builder.mutation<UserResponse, string>({
            query: (avatarUrl) => ({url: "/users/me/avatar", method: "PUT", body: {avatarUrl}}),
            invalidatesTags: (result) => result
                ? ["CurrentUser", "OrganizationMembers", "TeamMembers", "Chats", "ChatMessages", "DiscoveryProfiles"]
                : [],
        }),
        disconnectExternalAccount: builder.mutation<void, "google" | "github">({
            query: (provider) => ({
                url: `/users/me/connections/${provider}`,
                method: "DELETE",
            }),
            invalidatesTags: ["CurrentUser"],
        }),
        updateWorkshopPresence: builder.mutation<
            { userId: string; status: "online" | "away" | "dnd" | "offline" }[],
            { organizationId: string; status: "online" | "away" | "dnd" | "invisible" }
        >({
            query: ({organizationId, status}) => ({
                url: `/organizations/${organizationId}/presence`, method: "POST", body: {status},
            }),
        }),
        listOrganizations: builder.query<ApiOrganization[], void>({
            query: () => "/organizations",
            providesTags: ["Organizations"],
        }),
        createOrganization: builder.mutation<
            ApiOrganization,
            { name: string; description?: string }
        >({
            query: (organization) => ({
                url: "/organizations",
                method: "POST",
                body: organization,
            }),
            invalidatesTags: ["Organizations"],
        }),
        updateOrganization: builder.mutation<
            ApiOrganization,
            { organizationId: string; name: string; description?: string }
        >({
            query: ({organizationId, ...organization}) => ({
                url: `/organizations/${organizationId}`,
                method: "PUT",
                body: organization,
            }),
            invalidatesTags: ["Organizations"],
        }),
        updateOrganizationConnectionDefaults: builder.mutation<void, {
            organizationId: string
            changes: Partial<WorkshopConnectionDefaults>
        }>({
            query: ({organizationId, changes}) => ({
                url: `/organizations/${organizationId}/connection-defaults`,
                method: "PATCH",
                body: changes,
            }),
            async onQueryStarted({organizationId, changes}, {dispatch, queryFulfilled}) {
                if (!await queryFulfilled.then(() => true, () => false)) return
                dispatch(api.util.updateQueryData("listOrganizations", undefined, organizations => {
                    const organization = organizations.find(item => item.id === organizationId)
                    if (organization?.connectionDefaults) Object.assign(organization.connectionDefaults, changes)
                }))
            },
            invalidatesTags: (_data, error) => error ? [] : ["Organizations"],
        }),
        setOrganizationAvatar: builder.mutation<ApiOrganization, {organizationId: string; avatarUrl: string | null}>({
            query: ({organizationId, avatarUrl}) => ({url: `/organizations/${organizationId}/avatar`, method: "PUT", body: {avatarUrl}}),
            invalidatesTags: ["Organizations"],
        }),
        createOrganizationInvite: builder.mutation<ApiOrganizationInvite, string>({
            query: (organizationId) => ({
                url: `/organizations/${organizationId}/invites`,
                method: "POST",
            }),
            invalidatesTags: (_data, _error, organizationId) => [{type: "OrganizationInvites", id: organizationId}],
        }),
        listOrganizationInvites: builder.query<ActiveOrganizationInvite[], string>({
            query: organizationId => `/organizations/${organizationId}/invites`,
            providesTags: (_data, _error, organizationId) => [{type: "OrganizationInvites", id: organizationId}],
        }),
        revokeOrganizationInvite: builder.mutation<void, {organizationId: string; inviteId: string}>({
            query: ({organizationId, inviteId}) => ({url: `/organizations/${organizationId}/invites/${inviteId}`, method: "DELETE"}),
            invalidatesTags: (_data, _error, {organizationId}) => [{type: "OrganizationInvites", id: organizationId}],
        }),
        acceptOrganizationInvite: builder.mutation<ApiOrganization, string>({
            query: (token) => ({
                url: `/organizations/invites/${encodeURIComponent(token)}/accept`,
                method: "POST",
            }),
            invalidatesTags: ["Organizations"],
        }),
        listOrganizationMembers: builder.query<ApiOrganizationMember[], string>({
            query: (organizationId) => `/organizations/${organizationId}/members`,
            providesTags: (_result, _error, organizationId) => [
                {type: "OrganizationMembers", id: organizationId},
            ],
        }),
        listOrganizationMemberPage: builder.query<OrganizationMemberPage, {
            organizationId: string; page?: number; search?: string; roleId?: string; userIds?: string[]
        }>({
            query: ({organizationId, page, search, roleId, userIds}) => {
                const params = new URLSearchParams()
                if (page) params.set("page", String(page))
                if (search) params.set("search", search)
                if (roleId) params.set("roleId", roleId)
                userIds?.forEach(id => params.append("userId", id))
                return `/organizations/${organizationId}/members/page?${params}`
            },
            providesTags: (_data, _error, {organizationId}) => [{type: "OrganizationMembers", id: organizationId}],
        }),
        removeOrganizationMember: builder.mutation<void, { organizationId: string; userId: string }>({
            query: ({organizationId, userId}) => ({
                url: `/organizations/${organizationId}/members/${userId}`,
                method: "DELETE",
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                "Organizations",
                {type: "OrganizationMembers", id: organizationId},
                {type: "OrganizationRoles", id: organizationId},
                {type: "Teams", id: organizationId},
            ],
        }),
        changeOrganizationMemberNickname: builder.mutation<void, {
            organizationId: string;
            userId: string;
            nickname: string | null
        }>({
            query: ({organizationId, userId, nickname}) => ({
                url: `/organizations/${organizationId}/members/${userId}/nickname`,
                method: "PATCH",
                body: {nickname},
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "OrganizationMembers", id: organizationId},
            ],
        }),
        listOrganizationRoles: builder.query<ApiOrganizationRole[], string>({
            query: (organizationId) => `/organizations/${organizationId}/roles`,
            providesTags: (_result, _error, organizationId) => [
                {type: "OrganizationRoles", id: organizationId},
            ],
        }),
        createOrganizationRole: builder.mutation<
            ApiOrganizationRole,
            { organizationId: string; role: Omit<SaveOrganizationRoleInput, "position"> }
        >({
            query: ({organizationId, role}) => ({
                url: `/organizations/${organizationId}/roles`,
                method: "POST",
                body: role,
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "OrganizationRoles", id: organizationId},
            ],
        }),
        updateOrganizationRole: builder.mutation<
            ApiOrganizationRole,
            { organizationId: string; roleId: string; role: SaveOrganizationRoleInput }
        >({
            query: ({organizationId, roleId, role}) => ({
                url: `/organizations/${organizationId}/roles/${roleId}`,
                method: "PUT",
                body: role,
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "OrganizationRoles", id: organizationId},
                {type: "OrganizationMembers", id: organizationId},
                {type: "Projects", id: organizationId},
            ],
        }),
        deleteOrganizationRole: builder.mutation<void, { organizationId: string; roleId: string }>({
            query: ({organizationId, roleId}) => ({
                url: `/organizations/${organizationId}/roles/${roleId}`,
                method: "DELETE",
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "OrganizationRoles", id: organizationId},
                {type: "OrganizationMembers", id: organizationId},
                {type: "Projects", id: organizationId},
            ],
        }),
        moveOrganizationRole: builder.mutation<void, {organizationId: string; roleId: string; direction: -1 | 1; targetRoleId?: string}>({
            query: ({organizationId, roleId, direction, targetRoleId}) => ({url: `/organizations/${organizationId}/roles/${roleId}/move`, method: "POST", body: {direction, targetRoleId}}),
            invalidatesTags: (_data, _error, {organizationId}) => [{type: "OrganizationRoles", id: organizationId}],
        }),
        reorderOrganizationRoles: builder.mutation<void, {organizationId: string; expectedOrder: string[]; orderedRoleIds: string[]}>({
            query: ({organizationId, ...body}) => ({url: `/organizations/${organizationId}/roles/order`, method: "PUT", body}),
            invalidatesTags: (_data, _error, {organizationId}) => [{type: "OrganizationRoles", id: organizationId}],
        }),
        assignOrganizationRole: builder.mutation<
            void,
            { organizationId: string; roleId: string; userId: string; assigned: boolean }
        >({
            query: ({organizationId, roleId, userId, assigned}) => ({
                url: `/organizations/${organizationId}/roles/${roleId}/members/${userId}`,
                method: assigned ? "PUT" : "DELETE",
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "OrganizationRoles", id: organizationId},
                {type: "OrganizationMembers", id: organizationId},
                {type: "Projects", id: organizationId},
            ],
        }),
        transferOrganizationOwnership: builder.mutation<void, { organizationId: string; userId: string }>({
            query: ({organizationId, userId}) => ({
                url: `/organizations/${organizationId}/ownership/${userId}`,
                method: "PUT",
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                "Organizations",
                {type: "OrganizationRoles", id: organizationId},
                {type: "OrganizationMembers", id: organizationId},
            ],
        }),
        deleteOrganization: builder.mutation<void, string>({
            query: (organizationId) => ({
                url: `/organizations/${organizationId}`,
                method: "DELETE",
            }),
            invalidatesTags: ["Organizations"],
        }),
        getOrganizationAppearance: builder.query<MemberAppearance, string>({
            query: (organizationId) => `/organizations/${organizationId}/appearance`,
            providesTags: (_result, _error, organizationId) => [
                {type: "OrganizationAppearance", id: organizationId},
            ],
        }),
        setActiveColorScheme: builder.mutation<
            MemberAppearance,
            { organizationId: string; schemeId: string }
        >({
            query: ({organizationId, schemeId}) => ({
                url: `/organizations/${organizationId}/appearance/active`,
                method: "PUT",
                body: {schemeId},
            }),
            // Repaint immediately; roll back if the server rejects the choice.
            async onQueryStarted({organizationId, schemeId}, {dispatch, queryFulfilled}) {
                const patch = dispatch(api.util.updateQueryData("getOrganizationAppearance", organizationId, (draft) => {
                    draft.activeSchemeId = schemeId
                }))
                try {
                    await queryFulfilled
                } catch {
                    patch.undo()
                }
            },
        }),
        createColorScheme: builder.mutation<
            ColorScheme,
            { organizationId: string; scheme: SaveColorSchemeInput }
        >({
            query: ({organizationId, scheme}) => ({
                url: `/organizations/${organizationId}/appearance/schemes`,
                method: "POST",
                body: scheme,
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "OrganizationAppearance", id: organizationId},
            ],
        }),
        updateColorScheme: builder.mutation<
            ColorScheme,
            { organizationId: string; schemeId: string; scheme: SaveColorSchemeInput }
        >({
            query: ({organizationId, schemeId, scheme}) => ({
                url: `/organizations/${organizationId}/appearance/schemes/${schemeId}`,
                method: "PUT",
                body: scheme,
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "OrganizationAppearance", id: organizationId},
            ],
        }),
        deleteColorScheme: builder.mutation<void, { organizationId: string; schemeId: string }>({
            query: ({organizationId, schemeId}) => ({
                url: `/organizations/${organizationId}/appearance/schemes/${schemeId}`,
                method: "DELETE",
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "OrganizationAppearance", id: organizationId},
            ],
        }),
        leaveOrganization: builder.mutation<void, string>({
            query: (organizationId) => ({
                url: `/organizations/${organizationId}/members/me`,
                method: "DELETE",
            }),
            invalidatesTags: ["Organizations"],
        }),
        listTeams: builder.query<ApiTeam[], string>({
            query: (organizationId) => `/organizations/${organizationId}/teams`,
            providesTags: (_result, _error, organizationId) => [
                {type: "Teams", id: organizationId},
            ],
        }),
        createTeam: builder.mutation<
            ApiTeam,
            { organizationId: string; name: string; description?: string; leaderUserId: string }
        >({
            query: ({organizationId, ...team}) => ({
                url: `/organizations/${organizationId}/teams`,
                method: "POST",
                body: team,
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "Teams", id: organizationId},
                "Organizations",
            ],
        }),
        updateTeam: builder.mutation<
            ApiTeam,
            { organizationId: string; teamId: string; name: string; description?: string; leaderUserId: string }
        >({
            query: ({organizationId, teamId, ...team}) => ({
                url: `/organizations/${organizationId}/teams/${teamId}`,
                method: "PUT",
                body: team,
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "Teams", id: organizationId},
            ],
        }),
        setTeamAvatar: builder.mutation<ApiTeam, {organizationId: string; teamId: string; avatarUrl: string | null}>({
            query: ({organizationId, teamId, avatarUrl}) => ({url: `/organizations/${organizationId}/teams/${teamId}/avatar`, method: "PUT", body: {avatarUrl}}),
            invalidatesTags: (_data, _error, {organizationId}) => [{type: "Teams", id: organizationId}],
        }),
        deleteTeam: builder.mutation<void, { organizationId: string; teamId: string }>({
            query: ({organizationId, teamId}) => ({
                url: `/organizations/${organizationId}/teams/${teamId}`,
                method: "DELETE",
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "Teams", id: organizationId},
                {type: "Projects", id: organizationId},
            ],
        }),
        addTeamMember: builder.mutation<
            void,
            { organizationId: string; teamId: string; userId: string }
        >({
            query: ({organizationId, teamId, userId}) => ({
                url: `/organizations/${organizationId}/teams/${teamId}/members/${userId}`,
                method: "PUT",
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "Teams", id: organizationId},
            ],
        }),
        removeTeamMember: builder.mutation<
            void,
            { organizationId: string; teamId: string; userId: string }
        >({
            query: ({organizationId, teamId, userId}) => ({
                url: `/organizations/${organizationId}/teams/${teamId}/members/${userId}`,
                method: "DELETE",
            }),
            invalidatesTags: (_result, _error, {organizationId, teamId}) => [
                {type: "Teams", id: organizationId},
                {type: "TeamMembers", id: teamId},
            ],
        }),
        listTeamMembers: builder.query<
            UserResponse[],
            { organizationId: string; teamId: string }
        >({
            query: ({organizationId, teamId}) =>
                `/organizations/${organizationId}/teams/${teamId}/members`,
            providesTags: (_result, _error, {teamId}) => [
                {type: "TeamMembers", id: teamId},
            ],
        }),
        listProjects: builder.query<ApiProject[], string>({
            query: (organizationId) => `/organizations/${organizationId}/projects`,
            providesTags: (_result, _error, organizationId) => [
                {type: "Projects", id: organizationId},
            ],
        }),
        createProject: builder.mutation<
            ApiProject,
            { organizationId: string; project: SaveProjectInput }
        >({
            query: ({organizationId, project}) => ({
                url: `/organizations/${organizationId}/projects`,
                method: "POST",
                body: project,
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "Projects", id: organizationId},
            ],
        }),
        updateProject: builder.mutation<
            ApiProject,
            { organizationId: string; projectId: string; project: SaveProjectInput }
        >({
            query: ({organizationId, projectId, project}) => ({
                url: `/organizations/${organizationId}/projects/${projectId}`,
                method: "PUT",
                body: project,
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "Projects", id: organizationId},
            ],
        }),
        listChats: builder.query<ChatConversation[], string>({
            query: (organizationId) => `/organizations/${organizationId}/chats`,
            providesTags: (_result, _error, organizationId) => [
                {type: "Chats", id: organizationId},
            ],
        }),
        getPersonalDashboard: builder.query<PersonalDashboard, {organizationId: string; userId: string}>({
            query: ({organizationId}) => `/organizations/${organizationId}/dashboard/personal`,
            providesTags: (_result, _error, {organizationId, userId}) => [
                {type: "PersonalDashboard", id: `${organizationId}:${userId}`},
            ],
        }),
        savePersonalDashboard: builder.mutation<PersonalDashboard, {organizationId: string; userId: string; widgets: DashboardWidget[]; widgetGap?: number}>({
            query: ({organizationId, widgets, widgetGap}) => ({
                url: `/organizations/${organizationId}/dashboard/personal`, method: "PUT", body: {widgets, widgetGap},
            }),
            invalidatesTags: (_result, _error, {organizationId, userId}) => [
                {type: "PersonalDashboard", id: `${organizationId}:${userId}`},
            ],
        }),
        getOrganizationDashboard: builder.query<OrganizationDashboard, string>({
            query: (organizationId) => `/organizations/${organizationId}/dashboard`,
            providesTags: (_result, _error, organizationId) => [
                {type: "OrganizationDashboard", id: organizationId},
            ],
        }),
        publishOrganizationDashboard: builder.mutation<
            OrganizationDashboard,
            { organizationId: string; widgets: DashboardWidget[]; widgetGap?: number }
        >({
            query: ({organizationId, widgets, widgetGap}) => ({
                url: `/organizations/${organizationId}/dashboard`,
                method: "PUT",
                body: {widgets, widgetGap},
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "OrganizationDashboard", id: organizationId},
            ],
        }),
        createDirectChat: builder.mutation<
            ChatConversation,
            { organizationId: string; userId: string }
        >({
            query: ({organizationId, userId}) => ({
                url: `/organizations/${organizationId}/chats/direct`,
                method: "POST",
                body: {userId},
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "Chats", id: organizationId},
            ],
        }),
        createGroupChat: builder.mutation<
            ChatConversation,
            { organizationId: string; name: string; memberUserIds: string[] }
        >({
            query: ({organizationId, ...body}) => ({
                url: `/organizations/${organizationId}/chats/groups`,
                method: "POST",
                body,
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "Chats", id: organizationId},
            ],
        }),
        listChatMessages: builder.query<
            ChatMessage[],
            { organizationId: string; conversationId: string; take: number; before?: string }
        >({
            query: ({organizationId, conversationId, take, before}) => ({
                url: `/organizations/${organizationId}/chats/${conversationId}/messages`,
                params: {take, ...(before ? {before} : {})},
            }),
            providesTags: (_result, _error, {conversationId}) => [
                {type: "ChatMessages", id: conversationId},
            ],
        }),
        markChatRead: builder.mutation<
            ChatConversation,
            { organizationId: string; conversationId: string }
        >({
            query: ({organizationId, conversationId}) => ({
                url: `/organizations/${organizationId}/chats/${conversationId}/read`,
                method: "PUT",
            }),
        }),
        addChatMember: builder.mutation<
            ChatConversation,
            { organizationId: string; conversationId: string; userId: string }
        >({
            query: ({organizationId, conversationId, userId}) => ({
                url: `/organizations/${organizationId}/chats/${conversationId}/members/${userId}`,
                method: "PUT",
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "Chats", id: organizationId},
            ],
        }),
        removeChatMember: builder.mutation<
            ChatConversation,
            { organizationId: string; conversationId: string; userId: string }
        >({
            query: ({organizationId, conversationId, userId}) => ({
                url: `/organizations/${organizationId}/chats/${conversationId}/members/${userId}`,
                method: "DELETE",
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "Chats", id: organizationId},
            ],
        }),
        setChatAdmin: builder.mutation<
            ChatConversation,
            { organizationId: string; conversationId: string; userId: string; isAdmin: boolean }
        >({
            query: ({organizationId, conversationId, userId, isAdmin}) => ({
                url: `/organizations/${organizationId}/chats/${conversationId}/members/${userId}/admin`,
                method: "PUT",
                body: {isAdmin},
            }),
            invalidatesTags: (_result, _error, {organizationId}) => [
                {type: "Chats", id: organizationId},
            ],
        }),
    }),
})

export const {
    useGetCurrentUserQuery,
    useLoginMutation,
    useLogoutMutation,
    useRegisterMutation,
    useUpdateCurrentUserMutation,
    useSetCurrentUserAvatarMutation,
    useDisconnectExternalAccountMutation,
    useListOrganizationsQuery,
    useCreateOrganizationMutation,
    useUpdateOrganizationMutation,
    useUpdateOrganizationConnectionDefaultsMutation,
    useSetOrganizationAvatarMutation,
    useCreateOrganizationInviteMutation,
    useListOrganizationInvitesQuery,
    useRevokeOrganizationInviteMutation,
    useAcceptOrganizationInviteMutation,
    useListOrganizationMembersQuery,
    useListOrganizationMemberPageQuery,
    useRemoveOrganizationMemberMutation,
    useChangeOrganizationMemberNicknameMutation,
    useListOrganizationRolesQuery,
    useCreateOrganizationRoleMutation,
    useUpdateOrganizationRoleMutation,
    useDeleteOrganizationRoleMutation,
    useMoveOrganizationRoleMutation,
    useReorderOrganizationRolesMutation,
    useAssignOrganizationRoleMutation,
    useTransferOrganizationOwnershipMutation,
    useLeaveOrganizationMutation,
    useDeleteOrganizationMutation,
    useGetOrganizationAppearanceQuery,
    useSetActiveColorSchemeMutation,
    useCreateColorSchemeMutation,
    useUpdateColorSchemeMutation,
    useDeleteColorSchemeMutation,
    useListTeamsQuery,
    useCreateTeamMutation,
    useUpdateTeamMutation,
    useSetTeamAvatarMutation,
    useDeleteTeamMutation,
    useAddTeamMemberMutation,
    useRemoveTeamMemberMutation,
    useListTeamMembersQuery,
    useListProjectsQuery,
    useCreateProjectMutation,
    useUpdateProjectMutation,
    useListChatsQuery,
    useCreateDirectChatMutation,
    useCreateGroupChatMutation,
    useLazyListChatMessagesQuery,
    useMarkChatReadMutation,
    useAddChatMemberMutation,
    useRemoveChatMemberMutation,
    useSetChatAdminMutation,
    useGetOrganizationDashboardQuery,
    useGetPersonalDashboardQuery,
    useSavePersonalDashboardMutation,
    usePublishOrganizationDashboardMutation,
} = api
