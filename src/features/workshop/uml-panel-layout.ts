export const umlPanelMinimums = {library: 220, inspector: 248}
export const umlToolbarWidth = 44
export const umlPanelMaximum = 480
const canvasMinimum = 320
export type UmlPanelWidths = typeof umlPanelMinimums

/** Share spare space when the editor shrinks, keeping both panels and the canvas usable. */
export function umlPanelLayout(requested: UmlPanelWidths, editorWidth: number, visible: Record<keyof UmlPanelWidths, boolean>) {
    const libraryMinimum = visible.library ? umlPanelMinimums.library : 0
    const inspectorMinimum = visible.inspector ? umlPanelMinimums.inspector : 0
    const spare = Math.max(0, editorWidth - canvasMinimum - libraryMinimum - inspectorMinimum)
    const libraryExtra = visible.library ? Math.max(0, Math.min(umlPanelMaximum, requested.library) - libraryMinimum) : 0
    const inspectorExtra = visible.inspector ? Math.max(0, Math.min(umlPanelMaximum, requested.inspector) - inspectorMinimum) : 0
    const scale = Math.min(1, spare / (libraryExtra + inspectorExtra || 1))
    const library = libraryMinimum + libraryExtra * scale
    const inspector = inspectorMinimum + inspectorExtra * scale
    return {library, inspector, limits: {
        library: Math.max(umlPanelMinimums.library, Math.min(umlPanelMaximum, editorWidth - inspector - canvasMinimum)),
        inspector: Math.max(umlPanelMinimums.inspector, Math.min(umlPanelMaximum, editorWidth - library - canvasMinimum)),
    }}
}
