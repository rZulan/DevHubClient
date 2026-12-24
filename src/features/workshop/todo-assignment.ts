export function todoTaskAssignedTo(task: {assigneeId?: string | null; assigneeIds?: readonly string[]}, userId: string) {
    return task.assigneeIds?.includes(userId) || task.assigneeId === userId
}
