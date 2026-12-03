export function workshopQueryPending(query: {currentData?: unknown; isFetching: boolean; isError: boolean}) {
    return query.currentData === undefined && query.isFetching && !query.isError
}
