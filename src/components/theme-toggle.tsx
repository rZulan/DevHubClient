import {Monitor, Moon, Sun} from "lucide-react"

import {Button} from "@/components/ui/button"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {type Theme, useTheme} from "@/components/theme-provider"
import {Tooltip} from "@/components/ui/tooltip"

const themeOptions = [
    {value: "system", label: "System", Icon: Monitor},
    {value: "light", label: "Light", Icon: Sun},
    {value: "dark", label: "Dark", Icon: Moon},
] satisfies Array<{ value: Theme; label: string; Icon: typeof Sun }>

export function ThemeToggle() {
    const {theme, setTheme} = useTheme()
    const selectedTheme = themeOptions.find((option) => option.value === theme)!
    const SelectedIcon = selectedTheme.Icon
    const label = `Theme: ${selectedTheme.label}`

    return (
        <DropdownMenu>
            <Tooltip label={label}>
                <DropdownMenuTrigger asChild>
                    <Button aria-label={label} size="icon-sm" variant="ghost">
                        <SelectedIcon/>
                    </Button>
                </DropdownMenuTrigger>
            </Tooltip>
            <DropdownMenuContent align="end">
                <DropdownMenuLabel>Appearance</DropdownMenuLabel>
                <DropdownMenuSeparator/>
                <DropdownMenuRadioGroup
                    value={theme}
                    onValueChange={(value) => setTheme(value as Theme)}
                >
                    {themeOptions.map(({value, label, Icon}) => (
                        <DropdownMenuRadioItem key={value} value={value}>
                            <Icon/>
                            {label}
                        </DropdownMenuRadioItem>
                    ))}
                </DropdownMenuRadioGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
