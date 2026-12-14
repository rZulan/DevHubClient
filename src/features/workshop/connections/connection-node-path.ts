const separator = " › "

export function connectionNodePath(path: string, label: string) {
    if (!path || path === label) return [label]

    // A node name can itself contain the separator used by the API.
    const suffix = `${separator}${label}`
    const parentPath = path.endsWith(suffix) ? path.slice(0, -suffix.length) : path
    return [...parentPath.split(separator), label]
}
