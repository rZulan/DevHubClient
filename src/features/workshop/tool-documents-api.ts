import {api} from "@/services/api"
import type {SdlcModel} from "./sdlc-models"
import type {DocumentTool, ToolDocumentMap} from "./tool-documents"

export type ToolKey = {organizationId: string; projectId: string; tool: DocumentTool; personalCalendarUserId?: string}
export type SavedToolDocument = {revision: number; document: ToolDocumentMap[DocumentTool] | null}
export type SdlcSetup = {model: SdlcModel; connectToTodo: boolean; deliverables?: Record<string, string[]>}
export const toolDocumentStorageKey = ({organizationId, projectId, tool, personalCalendarUserId}: ToolKey, userId: string) =>
    personalCalendarUserId ? `devhub.personal-calendar:${userId}:${organizationId}` : `devhub.tool-document:${userId}:${organizationId}:${projectId}:${tool}`
type ProjectScope = Pick<ToolKey, "organizationId" | "projectId">
// The member ID separates client caches. The server resolves the owner from the authenticated session.
const toolPath = ({organizationId, projectId, tool, personalCalendarUserId}: ToolKey) => personalCalendarUserId
    ? `/organizations/${organizationId}/personal-calendar` : `/organizations/${organizationId}/projects/${projectId}/tools/${tool}`
const roadmapTag = (scope: ProjectScope) => ({type: "SdlcRoadmap" as const, id: toolPath({...scope, tool: "sdlc"})})

export const toolDocumentsApi = api.enhanceEndpoints({addTagTypes: ["SdlcRoadmap"]}).injectEndpoints({endpoints: builder => ({
    getToolDocument: builder.query<SavedToolDocument, ToolKey>({
        query: toolPath,
        providesTags: (_data, _error, key) => key.tool === "sdlc" ? [roadmapTag(key)] : [],
    }),
    saveToolDocument: builder.mutation<SavedToolDocument, ToolKey & SavedToolDocument>({
        query: ({revision, document, ...key}) => ({
            url: toolPath(key), method: "PUT", body: {revision, document},
        }),
        async onQueryStarted({revision: _revision, document: _document, ...key}, {dispatch, queryFulfilled}) {
            const saved = await queryFulfilled.then(({data}) => data, () => undefined)
            if (saved) dispatch(toolDocumentsApi.util.updateQueryData("getToolDocument", key,
                cached => saved.revision >= cached.revision ? saved : cached))
        },
        invalidatesTags: (saved, _error, key) => saved && key.tool === "sdlc" ? [roadmapTag(key)] : [],
    }),
    initializeSdlc: builder.mutation<SavedToolDocument, ProjectScope & SdlcSetup & {revision: number}>({
        query: ({organizationId, projectId, ...body}) => ({
            url: `${toolPath({organizationId, projectId, tool: "sdlc"})}/initialize`, method: "PUT", body,
        }),
        invalidatesTags: (saved, _error, key) => saved ? [roadmapTag(key)] : [],
    }),
})})

export const {useGetToolDocumentQuery} = toolDocumentsApi
