import {Download, Monitor} from "lucide-react"
import {BrandMark} from "@/components/brand-mark"
import {Button} from "@/components/ui/button"

const windowsInstaller = "/installers/zphiro-workshop-windows-x64.exe"

export function DownloadsPage() {
    return (
        <section className="mx-auto w-full max-w-2xl py-4 sm:py-8">
            <title>Download Workshop | Zphiro</title>
            <div className="mb-8 sm:mb-10">
                <BrandMark className="mb-5 size-11"/>
                <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Download Workshop</h1>
                <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
                    Install Zphiro Workshop and sign in through your browser to open your projects in the desktop app.
                </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-5 rounded-xl border border-border bg-card p-5 text-card-foreground sm:p-6">
                <div className="flex min-w-0 items-center gap-4">
                    <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
                        <Monitor className="size-5" aria-hidden="true"/>
                    </span>
                    <div>
                        <h2 className="font-semibold">Windows</h2>
                        <p className="mt-0.5 text-sm text-muted-foreground">64-bit installer (.exe)</p>
                    </div>
                </div>
                <Button asChild>
                    <a href={windowsInstaller} download><Download aria-hidden="true"/>Download for Windows</a>
                </Button>
            </div>
        </section>
    )
}
