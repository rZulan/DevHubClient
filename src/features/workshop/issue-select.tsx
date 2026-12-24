import {Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select"

const emptyOption = "all"

export function IssueSelect({id, label, value, options, onChange, disabled}: {
    id?: string; label?: string; value: string; options: readonly {id: string; label: string}[]
    onChange: (value: string) => void; disabled?: boolean
}) {
    return <Select value={value || emptyOption} disabled={disabled} onValueChange={selection => onChange(selection === emptyOption ? "" : selection)}>
        <SelectTrigger id={id} aria-label={label}
            className="bug-issue-select w-full min-w-0 border-0 bg-secondary text-secondary-foreground dark:bg-secondary dark:hover:bg-secondary [&_[data-slot=select-value]]:min-w-0 [&_[data-slot=select-value]]:flex-1 [&_[data-slot=select-value]]:text-left">
            <SelectValue/>
        </SelectTrigger>
        <SelectContent position="popper" align="start" className="w-(--radix-select-trigger-width) min-w-0">
            <SelectGroup className="grid grid-cols-1 gap-0.5">
                {options.map(option => <SelectItem key={option.id} value={option.id || emptyOption} className="py-2 [&>span:last-child]:min-w-0">
                    <span className="truncate">{option.label}</span>
                </SelectItem>)}
            </SelectGroup>
        </SelectContent>
    </Select>
}
