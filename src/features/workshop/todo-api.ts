import {api} from "@/services/api"
import {current} from "@reduxjs/toolkit"
import type {FetchBaseQueryError, QueryReturnValue} from "@reduxjs/toolkit/query"

export type TodoTask = {
    id: string;
    todoId: string;
    projectId: string;
    title: string;
    description: string;
    status: string;
    assigneeId: string | null;
    assigneeIds: string[]
    startDate?: string | null;
    targetDate?: string | null;
    finishedAtUtc?: string | null;
}
export type TodoColumn = { id: string; name: string }
export const defaultTodoColumns: TodoColumn[] = [
    {id: "pending", name: "Pending"},
    {id: "progress", name: "In-Progress"},
    {id: "review", name: "In-Review"},
    {id: "done", name: "Completed"},
]
export type Todo = {
    id: string;
    projectId: string;
    name: string;
    description: string;
    targetDate: string | null;
    startDate?: string | null;
    createdAtUtc: string;
    finishedAtUtc?: string | null;
    tasks: TodoTask[];
    columns: TodoColumn[];
    boardRevision: number
}

export function placeTodoTask(board: Todo, task: TodoTask, status: string, position: number): Todo {
    const tasks = board.tasks.filter(item => item.id !== task.id)
    const followingTask = tasks.filter(item => item.status === status)[position]
    tasks.splice(followingTask ? tasks.indexOf(followingTask) : tasks.length, 0, {...task, status})
    return {...board, boardRevision: board.boardRevision + 1, tasks}
}

type Scope = { organizationId: string; projectId: string }
export type TodoAttachmentScope = Scope & {todoId: string; taskId: string}
export type TodoAttachment = {id: string; fileName: string; contentType: string; size: number}
export type TodoQueueSection = "queued" | "unqueued" | "finished"
export type TodoQueueDrop = {section: TodoQueueSection; beforeId?: string}
export type TodoQueue = {revision: number; order: {queuedIds: string[]; finishedIds: string[]}}
export type TodoDates = {startDate: string | null; targetDate: string | null}
export type TodoTaskDetails = {title: string; description: string; status: string; assigneeIds: string[]} & TodoDates
const path = ({organizationId, projectId}: Scope) => `/organizations/${organizationId}/projects/${projectId}/todos`
export const todoAttachmentsPath = ({todoId, taskId, ...scope}: TodoAttachmentScope) => `${path(scope)}/${todoId}/tasks/${taskId}/attachments`
type TodoPageResult = QueryReturnValue<unknown, FetchBaseQueryError>
async function readTodos(scope: Scope, read: (url: string) => TodoPageResult | PromiseLike<TodoPageResult>) {
    const items: Todo[] = []
    for (let page = 0; ; page++) {
        const result = await read(`${path(scope)}/pages?page=${page}&pageSize=50`)
        if (result.error) return {error: result.error}
        const batch = result.data as {items: Todo[]; hasMore: boolean}
        items.push(...batch.items)
        if (!batch.hasMore) return {data: items}
    }
}
export const todoApi = api.enhanceEndpoints({addTagTypes: ["Todos"]}).injectEndpoints({
    endpoints: (builder) => ({
        listTodoAttachments: builder.query<TodoAttachment[], TodoAttachmentScope>({
            query: todoAttachmentsPath,
            providesTags: (_data, _error, scope) => [{type: "Todos", id: todoAttachmentsPath(scope)}],
        }),
        uploadTodoAttachment: builder.mutation<TodoAttachment, TodoAttachmentScope & {attachmentId: string; form: FormData}>({
            query: ({attachmentId, form, ...scope}) => ({url: `${todoAttachmentsPath(scope)}/${attachmentId}`, method: "PUT", body: form}),
            invalidatesTags: (_data, _error, scope) => [{type: "Todos", id: todoAttachmentsPath(scope)}],
        }),
        removeTodoAttachment: builder.mutation<void, TodoAttachmentScope & {attachmentId: string}>({
            query: ({attachmentId, ...scope}) => ({url: `${todoAttachmentsPath(scope)}/${attachmentId}`, method: "DELETE"}),
            invalidatesTags: (_data, _error, scope) => [{type: "Todos", id: todoAttachmentsPath(scope)}],
        }),
        getTodoQueue: builder.query<TodoQueue, Scope>({
            query: scope => `${path(scope)}/queue`,
            merge(queue, incoming) {
                if (incoming.revision >= queue.revision) return incoming
            },
            providesTags: (_data, _error, scope) => [{type: "Todos", id: path(scope)}],
        }),
        moveTodoInQueue: builder.mutation<TodoQueue, Scope & TodoQueueDrop & {todoId: string; revision: number}>({
            query: ({todoId, section, beforeId, revision, ...scope}) => ({
                url: `${path(scope)}/queue/${todoId}`, method: "PATCH", body: {section, beforeId, revision},
            }),
            async onQueryStarted({organizationId, projectId}, {dispatch, queryFulfilled}) {
                const {data: next} = await queryFulfilled.catch(() => ({data: undefined}))
                if (!next) return
                dispatch(todoApi.util.updateQueryData("getTodoQueue", {organizationId, projectId}, queue => {
                    if (next.revision >= queue.revision) return next
                }))
            },
        }),
        updateTodoDates: builder.mutation<Todo, Scope & TodoDates & {todoId: string; boardRevision: number}>({
            query: ({todoId, startDate, targetDate, boardRevision, ...scope}) => ({url: `${path(scope)}/${todoId}/dates`, method: "PATCH", body: {startDate, targetDate, boardRevision}}),
            invalidatesTags: (_data, _error, scope) => [{type: "Todos", id: path(scope)}],
        }),
        updateTodoTask: builder.mutation<TodoTask, Scope & TodoTaskDetails & {todoId: string; taskId: string; boardRevision: number}>({
            query: ({todoId, taskId, title, description, status, assigneeIds, boardRevision, startDate, targetDate, ...scope}) => ({
                url: `${path(scope)}/${todoId}/tasks/${taskId}`, method: "PUT", body: {title, description, status, assigneeIds, boardRevision, startDate, targetDate}
            }),
            invalidatesTags: (_data, _error, scope) => [{type: "Todos", id: path(scope)}],
        }),
        deleteTodoTask: builder.mutation<void, Scope & {todoId: string; taskId: string; boardRevision: number}>({
            query: ({todoId, taskId, boardRevision, ...scope}) => ({
                url: `${path(scope)}/${todoId}/tasks/${taskId}`, method: "DELETE", body: {boardRevision}
            }),
            invalidatesTags: (_data, _error, scope) => [{type: "Todos", id: path(scope)}],
        }),
        todoPages: builder.infiniteQuery<{ items: Todo[]; hasMore: boolean }, Scope & { pageSize: number }, number>({
            infiniteQueryOptions: {
                initialPageParam: 0,
                getNextPageParam: (lastPage, _pages, lastPageParam) => lastPage.hasMore ? lastPageParam + 1 : undefined,
            },
            query: ({queryArg, pageParam}) => `${path(queryArg)}/pages?page=${pageParam}&pageSize=${queryArg.pageSize}`,
            providesTags: (_data, _error, scope) => [{type: "Todos", id: path(scope)}],
        }),
        getTodo: builder.query<Todo, Scope & { todoId: string }>({
            query: ({todoId, ...scope}) => `${path(scope)}/${todoId}`,
            merge(board, incoming) {
                // A refetch started during a move can return before the latest saved revision.
                if (incoming.boardRevision >= board.boardRevision) return incoming
            },
            providesTags: (_data, _error, scope) => [{type: "Todos", id: path(scope)}],
        }),
        listTodos: builder.query<Todo[], Scope>({
            queryFn: (scope, _api, _options, baseQuery) => readTodos(scope, baseQuery),
            providesTags: (_data, _error, scope) => [{type: "Todos", id: path(scope)}],
        }),
        listDashboardTodos: builder.query<Todo[], {organizationId: string; projectIds: string[]}>({
            async queryFn({organizationId, projectIds}, _api, _options, baseQuery) {
                const items: Todo[] = []
                for (let offset = 0; offset < projectIds.length; offset += 4) {
                    const batch = await Promise.all(projectIds.slice(offset, offset + 4).map(projectId => readTodos({organizationId, projectId}, baseQuery)))
                    for (const result of batch) {
                        if (result.error) return {error: result.error}
                        items.push(...result.data)
                    }
                }
                return {data: items}
            },
            providesTags: (_data, _error, {organizationId, projectIds}) => projectIds.map(projectId => ({type: "Todos", id: path({organizationId, projectId})})),
        }),
        createTodo: builder.mutation<Todo, Scope & TodoDates & { name: string; description: string }>({
            query: ({name, description, targetDate, startDate, ...scope}) => ({
                url: path(scope),
                method: "POST",
                body: {name, description, targetDate, startDate}
            }),
            invalidatesTags: (_data, _error, scope) => [{type: "Todos", id: path(scope)}],
        }),
        createTodoTask: builder.mutation<TodoTask, Scope & TodoDates & {
            todoId: string;
            title: string;
            description: string;
            status: string;
            assigneeIds: string[]
        }>({
            query: ({
                        todoId,
                        title,
                        description,
                        status,
                        assigneeIds,
                        startDate,
                        targetDate,
                        ...scope
                    }) => ({
                url: `${path(scope)}/${todoId}/tasks`,
                method: "POST",
                body: {title, description, status, assigneeIds, startDate, targetDate}
            }),
            invalidatesTags: (_data, _error, scope) => [{type: "Todos", id: path(scope)}],
        }),
        configureTodoColumns: builder.mutation<Todo, Scope & {
            todoId: string;
            columns: TodoColumn[];
            boardRevision: number
        }>({
            query: ({todoId, columns, boardRevision, ...scope}) => ({
                url: `${path(scope)}/${todoId}/columns`,
                method: "PATCH",
                body: {columns, boardRevision}
            }),
            invalidatesTags: (_data, _error, scope) => [{type: "Todos", id: path(scope)}],
        }),
        assignTodoTask: builder.mutation<TodoTask, Scope & {
            todoId: string;
            taskId: string;
            userId: string;
            remove: boolean
        }>({
            query: ({
                        todoId,
                        taskId,
                        userId,
                        remove,
                        ...scope
                    }) => ({
                url: `${path(scope)}/${todoId}/tasks/${taskId}/assignees`,
                method: "PATCH",
                body: {userId, remove}
            }),
            invalidatesTags: (_data, _error, scope) => [{type: "Todos", id: path(scope)}],
        }),
        moveTodoTask: builder.mutation<TodoTask, Scope & { todoId: string; taskId: string; status: string; position?: number; boardRevision?: number }>({
            query: ({todoId, taskId, status, position, boardRevision, ...scope}) => ({
                url: `${path(scope)}/${todoId}/tasks/${taskId}`,
                method: "PATCH",
                body: {status, position, boardRevision}
            }),
            async onQueryStarted({todoId, position, boardRevision, ...scope}, {dispatch, queryFulfilled}) {
                if (position === undefined || boardRevision === undefined) return
                const {data: task} = await queryFulfilled.catch(() => ({data: undefined}))
                if (!task) return
                const {organizationId, projectId} = scope
                dispatch(todoApi.util.updateQueryData("getTodo", {organizationId, projectId, todoId}, board => {
                    if (board.boardRevision !== boardRevision) return
                    const snapshot = current(board)
                    const previousIndex = snapshot.tasks.filter(item => item.status === task.status).findIndex(item => item.id === task.id)
                    if (previousIndex !== position) return placeTodoTask(snapshot, task, task.status, position)
                }))
            },
            invalidatesTags: (_data, _error, scope) => [{type: "Todos", id: path(scope)}],
        }),
    }),
})
export const {
    useListTodoAttachmentsQuery,
    useUploadTodoAttachmentMutation,
    useRemoveTodoAttachmentMutation,
    useGetTodoQueueQuery,
    useMoveTodoInQueueMutation,
    useUpdateTodoDatesMutation,
    useUpdateTodoTaskMutation,
    useDeleteTodoTaskMutation,
    useTodoPagesInfiniteQuery,
    useGetTodoQuery,
    useListTodosQuery,
    useListDashboardTodosQuery,
    useCreateTodoMutation,
    useCreateTodoTaskMutation,
    useMoveTodoTaskMutation,
    useAssignTodoTaskMutation,
    useConfigureTodoColumnsMutation
} = todoApi
