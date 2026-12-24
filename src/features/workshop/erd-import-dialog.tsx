import {workshopToast} from "./workshop-toast-store"
import {WorkshopSelect} from "@/features/workshop/workshop-select"
import {useId, useImperativeHandle, useRef, useState, type Ref} from "react"
import {LoaderCircle, TriangleAlert} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from "@/components/ui/dialog"
import {importErdFile, maxErdImportBytes, type ErdImportResult} from "./erd-import"
import {erdDialects, erdDialectLabels, type ErdDialect, type ErdDocument} from "./tool-documents"

export type ErdImportDialogHandle = {openPicker: (trigger: HTMLButtonElement) => void; openFile: (file: File) => void}

export function ErdImportDialog({canEdit, tableCount, dialect, onImport, onRestoreFocus, ref}: {
    canEdit: boolean; tableCount: number; dialect: ErdDialect; onImport: (document: ErdDocument) => void;
    onRestoreFocus: () => void; ref?: Ref<ErdImportDialogHandle>
}) {
    const [sqlDialect, setSqlDialect] = useState(dialect)
    const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("")
    const [result, setResult] = useState<ErdImportResult>(), [file, setFile] = useState<File>()
    const generation = useRef(0)
    const fileInput = useRef<HTMLInputElement>(null)
    const opener = useRef<HTMLButtonElement | null>(null)
    const filenameId = useId()
    function changeOpen(next: boolean) {
        generation.current++; setOpen(next); setBusy(false); setResult(undefined); setError(""); setFile(undefined)
        if (next) setSqlDialect(dialect)
    }
    async function selectFile(file: File | undefined, targetDialect = sqlDialect) {
        const currentGeneration = ++generation.current
        setResult(undefined); setError(""); setFile(file); setBusy(!!file)
        if (!file) return
        try {
            if (file.size > maxErdImportBytes) throw new Error("Choose an ERD file smaller than 4 MB.")
            const source = await file.text()
            if (generation.current === currentGeneration) setResult(importErdFile(source, file.name, targetDialect))
        } catch (failure) {if (generation.current === currentGeneration) setError(failure instanceof Error ? failure.message : "The file could not be read.")}
        finally {if (generation.current === currentGeneration) setBusy(false)}
    }
    useImperativeHandle(ref, () => ({
        openPicker(trigger) {
            if (!canEdit) return
            opener.current = trigger
            changeOpen(true)
        },
        openFile(file) {
            if (!canEdit) return
            opener.current = null
            changeOpen(true)
            void selectFile(file, dialect)
        },
    }))
    return <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent className="sm:max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto" onCloseAutoFocus={event => {
            event.preventDefault()
            const trigger = opener.current
            opener.current = null
            if (trigger?.isConnected) trigger.focus({preventScroll: true})
            else onRestoreFocus()
        }}><DialogHeader><DialogTitle>Import ERD</DialogTitle><DialogDescription>Choose a .sql schema or a .json ERD draft to replace this diagram.</DialogDescription></DialogHeader>
            <div className="erd-import-warning">
                <TriangleAlert aria-hidden="true"/>
                <p><strong>This will replace the current ERD.</strong> All current tables, columns and relationships{tableCount ? ` (${tableCount} tables)` : ""} will be replaced and saved to this project. Download a draft for a separate backup. You can undo the import in this session.</p>
            </div>
            <label className="erd-import-file">SQL database target<WorkshopSelect aria-label="SQL import database" value={sqlDialect} disabled={busy} onValueChange={selectedValue => {
                const targetDialect = selectedValue as ErdDialect
                setSqlDialect(targetDialect)
                void selectFile(file, targetDialect)
            }}>{erdDialects.map(value => <option key={value} value={value}>{erdDialectLabels[value]}</option>)}</WorkshopSelect></label>
            <div className="erd-import-file">
                <span>SQL schema or JSON draft</span>
                <input ref={fileInput} type="file" hidden accept=".sql,.json,application/json" disabled={busy || !canEdit} onChange={event => {
                    const chosen = event.currentTarget.files?.[0]
                    event.currentTarget.value = ""
                    if (chosen) void selectFile(chosen)
                }}/>
                <div className="erd-import-file-picker">
                    <Button type="button" size="sm" variant="outline" className="shrink-0" aria-describedby={filenameId} disabled={busy || !canEdit} onClick={() => fileInput.current?.click()}>Choose file</Button>
                    <span id={filenameId} className="min-w-0 truncate" data-tooltip={file?.name}>{file?.name ?? "No file chosen"}</span>
                </div>
            </div>
            {busy && <p className="erd-import-reading" role="status"><LoaderCircle className="animate-spin"/> Reading file…</p>}
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
            {result && <div className="erd-import-preview"><p>{result.document.tables.length} {result.document.tables.length === 1 ? "table" : "tables"} · {result.document.relationships.length} {result.document.relationships.length === 1 ? "relationship" : "relationships"}</p>
                {result.warnings.length > 0 && <ul aria-label="Import notes">{result.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
            </div>}
            <DialogFooter><Button variant="outline" onClick={() => changeOpen(false)}>Cancel</Button><Button disabled={!result || busy || !canEdit} onClick={() => {if (result && canEdit) {onImport(result.document); workshopToast.success(`Imported ${result.document.tables.length} tables and ${result.document.relationships.length} relationships.`, {title: "ERD imported"}); changeOpen(false)}}}>Replace current ERD</Button></DialogFooter>
        </DialogContent>
    </Dialog>
}
