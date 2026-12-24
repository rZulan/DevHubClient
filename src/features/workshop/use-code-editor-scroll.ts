import {useLayoutEffect, useRef, type UIEventHandler} from "react"

export function useCodeEditorScroll() {
    const textarea = useRef<HTMLTextAreaElement>(null)
    const viewport = useRef<HTMLPreElement>(null)
    const highlighted = useRef<HTMLElement>(null)

    useLayoutEffect(() => {
        const input = textarea.current, overlay = viewport.current
        if (!input || !overlay) return
        const matchViewport = () => {
            overlay.style.width = `${input.clientWidth}px`
            overlay.style.height = `${input.clientHeight}px`
        }
        matchViewport()
        const observer = new ResizeObserver(matchViewport)
        observer.observe(input)
        return () => observer.disconnect()
    }, [])

    const onScroll: UIEventHandler<HTMLTextAreaElement> = ({currentTarget}) => {
        const {scrollLeft, scrollTop} = currentTarget
        // The textarea owns the scroll range, including the space used by native scrollbars.
        if (highlighted.current) highlighted.current.style.translate = `${-scrollLeft}px ${-scrollTop}px`
    }

    return {textarea, viewport, highlighted, onScroll}
}
