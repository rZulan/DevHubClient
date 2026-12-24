import type {LucideIcon} from "lucide-react"
import {WorkshopEmptyPage} from "./workshop-empty-state"

export function WorkshopPagePlaceholder({title, description, icon: Icon}: {title: string; description: string; icon: LucideIcon}) {
    return <WorkshopEmptyPage icon={Icon} title={title} description={description}/>
}
