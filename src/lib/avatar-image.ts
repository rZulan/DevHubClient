export const avatarMaxFileBytes = 10 * 1024 * 1024
export function avatarFileError(file: {size: number; type: string}) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return "Choose a PNG, JPEG or WebP image."
    if (!file.size || file.size > avatarMaxFileBytes) return "Choose an image smaller than 10 MB."
    return ""
}

/** Resize an upload to fit the requested dimensions, cropping by default. */
export async function prepareAvatarImage(file: File, {width = 256, height = 256, preserveAspectRatio = false} = {}): Promise<string> {
    const error = avatarFileError(file)
    if (error) throw new Error(error)
    const url = URL.createObjectURL(file)
    try {
        const image = await new Promise<HTMLImageElement>((resolve, reject) => {
            const candidate = new Image()
            candidate.onload = () => resolve(candidate)
            candidate.onerror = () => reject(new Error("This image could not be read. Choose another file."))
            candidate.src = url
        })
        if (!image.naturalWidth || !image.naturalHeight) throw new Error("This image has no usable dimensions.")
        const canvas = document.createElement("canvas")
        const scale = Math.min(1, width / image.naturalWidth, height / image.naturalHeight)
        canvas.width = preserveAspectRatio ? Math.max(1, Math.round(image.naturalWidth * scale)) : width
        canvas.height = preserveAspectRatio ? Math.max(1, Math.round(image.naturalHeight * scale)) : height
        const context = canvas.getContext("2d")
        if (!context) throw new Error("Your browser could not prepare the image.")
        const cropScale = Math.min(image.naturalWidth / width, image.naturalHeight / height)
        const cropWidth = preserveAspectRatio ? image.naturalWidth : width * cropScale
        const cropHeight = preserveAspectRatio ? image.naturalHeight : height * cropScale
        context.drawImage(image, (image.naturalWidth - cropWidth) / 2, (image.naturalHeight - cropHeight) / 2,
            cropWidth, cropHeight, 0, 0, canvas.width, canvas.height)
        let result = canvas.toDataURL("image/webp", .85)
        if (result.length > 174800 && (width > 256 || height > 256)) result = canvas.toDataURL("image/jpeg", .7)
        if (result.length > 174800) throw new Error("This image is too complex to save. Choose a smaller or simpler image.")
        return result
    } finally {URL.revokeObjectURL(url)}
}
