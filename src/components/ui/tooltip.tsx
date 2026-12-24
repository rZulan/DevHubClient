import type {ComponentProps, ReactElement} from "react"
import {Tooltip as TooltipPrimitive} from "radix-ui"

type TooltipPosition = Pick<ComponentProps<typeof TooltipPrimitive.Content>, "side" | "align" | "onEscapeKeyDown">

export const tooltipDelay = 350
export const tooltipClassName = "pointer-events-none z-[60] flex max-w-[min(16rem,calc(100vw-1rem))] select-none items-center gap-2 rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs font-medium text-popover-foreground shadow-lg motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 motion-safe:duration-150"

export function Tooltip({children, label, shortcut, side = "bottom", align, onEscapeKeyDown}: TooltipPosition & {
    children: ReactElement
    label: string
    shortcut?: string
}) {
    return (
        <TooltipPrimitive.Provider delayDuration={tooltipDelay} disableHoverableContent>
            <TooltipPrimitive.Root>
                <TooltipPrimitive.Trigger asChild onFocus={event => {
                    if (!event.currentTarget.matches(":focus-visible")) event.preventDefault()
                }}>
                    {children}
                </TooltipPrimitive.Trigger>
                <TooltipPrimitive.Portal>
                    <TooltipPrimitive.Content
                        data-slot="tooltip-content"
                        align={align}
                        side={side}
                        sideOffset={7}
                        collisionPadding={8}
                        onEscapeKeyDown={onEscapeKeyDown}
                        className={`${tooltipClassName} origin-(--radix-tooltip-content-transform-origin)`}
                    >
                        <span className="wrap-anywhere">{label}</span>
                        {shortcut && <kbd className="rounded border border-border bg-secondary px-1.5 py-0.5 font-sans text-[10px] leading-none text-muted-foreground">{shortcut}</kbd>}
                    </TooltipPrimitive.Content>
                </TooltipPrimitive.Portal>
            </TooltipPrimitive.Root>
        </TooltipPrimitive.Provider>
    )
}
