import {Children, isValidElement, useState, type ReactNode} from "react"
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select"
import {cn} from "@/lib/utils"

type Option = {value: string; label: ReactNode; text: string; disabled: boolean}
type OptionProps = {value?: string | number; children?: ReactNode; disabled?: boolean; "data-typeahead"?: string}
function text(children: ReactNode): string {
    return Children.toArray(children).map(child => isValidElement<OptionProps>(child) ? text(child.props.children) : typeof child === "string" || typeof child === "number" ? String(child) : "").join("")
}
function optionsFrom(children: ReactNode, disabled = false): Option[] {
    return Children.toArray(children).flatMap(child => {
        if (!isValidElement<OptionProps>(child)) return []
        if (child.type === "option") return [{value: String(child.props.value ?? text(child.props.children)), label: child.props.children, text: child.props["data-typeahead"] ?? text(child.props.children), disabled: disabled || !!child.props.disabled}]
        return optionsFrom(child.props.children, disabled || !!child.props.disabled)
    })
}

/** A keyboard-accessible workshop select with a styleable, portalled option list. */
export function WorkshopSelect({children, value, defaultValue, onValueChange, disabled, name, id, title, className, menuClassName, triggerCaption, triggerIcon, "aria-label": ariaLabel, "aria-describedby": ariaDescribedBy}: {
    children: ReactNode; value?: string | number; defaultValue?: string | number; onValueChange?: (value: string) => void
    disabled?: boolean; name?: string; id?: string; title?: string; className?: string; menuClassName?: string; triggerCaption?: ReactNode; triggerIcon?: ReactNode
    "aria-label"?: string; "aria-describedby"?: string
}) {
    const options = optionsFrom(children)
    const [localValue, setLocalValue] = useState(() => String(defaultValue ?? options[0]?.value ?? ""))
    const selectedValue = value === undefined ? localValue : String(value)
    const selectedIndex = options.findIndex(option => option.value === selectedValue)
    const displayedValue = <SelectValue placeholder="Choose…">{options[selectedIndex]?.label}</SelectValue>
    return <>
        {name && <input type="hidden" name={name} value={selectedValue} disabled={disabled}/>}
        <Select value={selectedIndex < 0 ? "" : String(selectedIndex)} disabled={disabled} onValueChange={index => {
            const option = options[Number(index)]
            if (!option || option.disabled) return
            setLocalValue(option.value); onValueChange?.(option.value)
        }}>
            <SelectTrigger id={id} data-tooltip={title} aria-label={ariaLabel} aria-describedby={ariaDescribedBy} data-workshop-select=""
                className={cn("workshop-select-trigger data-[size=default]:h-auto", className)} showChevron={!triggerIcon} chevronClassName="workshop-select-icon">
                {triggerIcon ? <>{triggerIcon}<span className="sr-only">{displayedValue}</span></> : displayedValue}
                {triggerCaption && <span className="workshop-select-caption" aria-hidden="true">{triggerCaption}</span>}
            </SelectTrigger>
            <SelectContent className={cn("workshop-select-menu workshop-scrollbar", menuClassName)}>
                {options.map((option, index) => <SelectItem key={`${index}:${option.value}`} value={String(index)} textValue={option.text} disabled={option.disabled} className="workshop-select-option">
                    {option.label}
                </SelectItem>)}
            </SelectContent>
        </Select>
    </>
}
