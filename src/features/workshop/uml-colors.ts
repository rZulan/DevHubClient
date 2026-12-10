import type {CanvasItem} from "./shape-clipboard.ts"

export type UmlColorMode = "light" | "dark"
type ShapeColors = Pick<CanvasItem, "fillColor" | "outlineColor">
export type UmlThemeColors = Partial<Record<UmlColorMode, Partial<ShapeColors>>>

export const umlDefaultColor: Record<UmlColorMode, string> = {light: "#000000", dark: "#ffffff"}
export const defaultUmlShapeColors = {
    fillColor: umlDefaultColor.light,
    outlineColor: umlDefaultColor.light,
    themeColors: {dark: {fillColor: umlDefaultColor.dark, outlineColor: umlDefaultColor.dark}},
}

export function withUmlThemeColors(item: CanvasItem, theme: UmlColorMode): CanvasItem {
    if (!item.umlSymbol) return item

    const colors = item.themeColors?.[theme]
    const fallback = umlDefaultColor[theme]
    const legacyFill = item.fillColor.toLowerCase()
    const legacyOutline = item.outlineColor.toLowerCase()
    // Older canvas and connection-library presets used these colors as their defaults.
    const legacyConnectionPreset = legacyFill === "#ffffff" && legacyOutline === "#312e81"
    const fillColor = colors?.fillColor ?? (legacyConnectionPreset || legacyFill === "#a78bfa" ? fallback : item.fillColor)
    const outlineColor = colors?.outlineColor ?? (legacyConnectionPreset || legacyOutline === "#a78bfa" ? fallback : item.outlineColor)
    return fillColor === item.fillColor && outlineColor === item.outlineColor ? item : {...item, fillColor, outlineColor}
}

export function updateUmlShapeStyle(item: CanvasItem, theme: UmlColorMode, changes: Partial<CanvasItem>): CanvasItem {
    if (!item.umlSymbol) return {...item, ...changes}

    const {fillColor, outlineColor, ...style} = changes
    if (fillColor === undefined && outlineColor === undefined) return {...item, ...style}

    const colors = {...item.themeColors?.[theme]}
    if (fillColor !== undefined) colors.fillColor = fillColor
    if (outlineColor !== undefined) colors.outlineColor = outlineColor
    return {...item, ...style, themeColors: {...item.themeColors, [theme]: colors}}
}

export function validUmlThemeColors(value: unknown): value is UmlThemeColors {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false
    return Object.entries(value).every(([theme, colors]) =>
        (theme === "light" || theme === "dark") && colors && typeof colors === "object" && !Array.isArray(colors)
        && Object.entries(colors).every(([field, color]) =>
            (field === "fillColor" || field === "outlineColor") && typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)))
}
