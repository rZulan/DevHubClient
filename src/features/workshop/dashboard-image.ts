import {avatarFileError} from "../../lib/avatar-image.ts"

export const dashboardImageFits = [
    {id: "cover", label: "Fill", description: "Crop to fill the frame."},
    {id: "contain", label: "Fit", description: "Show the whole image without stretching."},
    {id: "fill", label: "Stretch", description: "Stretch the image to the frame’s width and height."},
] as const

export type DashboardImageFit = typeof dashboardImageFits[number]["id"]

export function dashboardImageFit(value: unknown): DashboardImageFit {
    return value === "contain" || value === "fill" ? value : "cover"
}

const maxEncodedImageLength = 174800
const gifDataPrefix = "data:image/gif;base64,"
const maxGifBytes = Math.floor((maxEncodedImageLength - gifDataPrefix.length) / 4) * 3

export function dashboardImageSource(value: unknown) {
    if (typeof value !== "string") return undefined
    const source = value.trim()
    if (source.length <= maxEncodedImageLength && /^data:image\/(?:webp|png|jpeg|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(source)) return source
    if (source.length > 900) return undefined
    if (/^\/(?![\/\\])/.test(source)) return source
    try { return new URL(source).protocol === "https:" ? source : undefined } catch { return undefined }
}

export async function prepareDashboardImage(file: File) {
    const animated = file.type === "image/gif" || !file.type && /\.gif$/i.test(file.name)
    const error = animated ? (file.size > maxGifBytes ? "This GIF is too large to upload without losing its animation. Use a smaller GIF or paste an HTTPS image link." : "") : avatarFileError(file)
    if (error) throw new Error(error)
    const gifBytes = animated ? new Uint8Array(await file.arrayBuffer()) : null
    if (gifBytes && !["GIF87a", "GIF89a"].includes(new TextDecoder().decode(gifBytes.subarray(0, 6))))
        throw new Error("This file is not a valid GIF.")
    const url = URL.createObjectURL(file)
    try {
        const image = new Image()
        image.src = url
        try { await image.decode() } catch { throw new Error("This image could not be opened. Choose another file.") }
        const longestSide = Math.max(image.naturalWidth, image.naturalHeight)
        if (!longestSide) throw new Error("This image has no usable dimensions.")
        if (gifBytes) {
            let binary = ""
            for (let offset = 0; offset < gifBytes.length; offset += 8192)
                binary += String.fromCharCode(...gifBytes.subarray(offset, offset + 8192))
            return gifDataPrefix + btoa(binary)
        }
        const canvas = document.createElement("canvas")
        const context = canvas.getContext("2d")
        if (!context) throw new Error("Your browser could not prepare the image.")

        // Keep the source proportions and bound the saved raster rather than storing the original file.
        for (let side = Math.min(1600, longestSide); side >= Math.min(192, longestSide); side *= .75) {
            canvas.width = Math.max(1, Math.round(image.naturalWidth * side / longestSide))
            canvas.height = Math.max(1, Math.round(image.naturalHeight * side / longestSide))
            context.drawImage(image, 0, 0, canvas.width, canvas.height)
            for (const quality of [.86, .7, .55]) {
                const source = canvas.toDataURL("image/webp", quality)
                if (source.length <= maxEncodedImageLength && dashboardImageSource(source)) return source
            }
        }
        throw new Error("This image could not be made small enough to save. Try a smaller file.")
    } finally { URL.revokeObjectURL(url) }
}
