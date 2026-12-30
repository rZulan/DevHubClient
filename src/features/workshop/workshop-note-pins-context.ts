import {createContext, useContext} from "react"
import type {StickyNote} from "./tool-documents"

export const NotePinsContext = createContext<{
    ids: readonly string[]
    pin: (id: string) => void
    unpin: (id: string) => void
    publishNotes: (notes: readonly StickyNote[] | null) => void
} | null>(null)

export function useWorkshopNotePins() {
    return useContext(NotePinsContext)
}
