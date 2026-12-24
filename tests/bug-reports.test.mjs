import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {bugError, bugFileError, bugFileLimits, bugFormData, bugStatuses, bugPriorities} from '../src/features/workshop/bug-reports.ts'
import {grantsWorkshopPermission} from '../src/features/workshop/workshop-permissions.ts'

test('field validation explains the specific failure before the generic detail', () => {
    assert.equal(bugError({data: {detail: 'One or more request fields are invalid.', errors: {Email: ['Enter a valid email.']}}}), 'Enter a valid email.')
    assert.equal(bugError({data: {detail: 'The issue is unavailable.'}}), 'The issue is unavailable.')
})

test('attachment limits handle file count, individual and combined sizes, types and empty files', () => {
    const file = {name: 'screenshot.PNG', size: 100}
    assert.equal(bugFileError([]), '')
    assert.equal(bugFileError([file]), '')
    assert.match(bugFileError(Array(6).fill(file)), /5 files/)
    assert.match(bugFileError([{...file,size: 0}]), /nonempty/)
    assert.match(bugFileError([{...file,size: bugFileLimits.file + 1}]), /10 MB/)
    assert.match(bugFileError(Array(3).fill({...file,size: bugFileLimits.file})), /25 MB/)
    assert.match(bugFileError([{...file,name: 'executable.exe'}]), /Use images/)
    assert.match(bugFileError([{...file,name: 'unsafe.svg'}]), /Use images/)
    for (const name of ['recording.mp4','recording.webm','debug.log','error.json','notes.txt','report.pdf','screenshot.webp','evidence.zip']) assert.equal(bugFileError([{...file,name}]),'')
})

test('team submission retains the category, stable submission id and file bytes', async () => {
    const file = new File(['console error'],'console.log',{type:'text/plain'})
    const data = bugFormData('stable-request', {title:' Broken button ',description:'Expected save to work',categoryId:'category'},[file])
    assert.equal(data.get('title'),'Broken button')
    assert.equal(data.has('email'),false)
    assert.equal(data.get('submissionId'),'stable-request')
    assert.equal(data.get('categoryId'),'category')
    assert.equal(data.get('files').name,'console.log')
    assert.equal(await data.get('files').text(),'console error')
    const uncategorized = bugFormData('stable-request',{title:'Bug',description:'Broken',categoryId:''},[])
    assert.equal(uncategorized.has('categoryId'),false)
})

test('bug triage is a separate permission and does not expand project access', () => {
    assert.equal(grantsWorkshopPermission(['Manage bug reports'],'Manage bug reports'),true)
    assert.equal(grantsWorkshopPermission(['Administrator'],'Manage bug reports'),true)
    for (const permission of ['Manage notes','Manage wiki','Manage projects','Edit ideation']) assert.equal(grantsWorkshopPermission([permission],'Manage bug reports'),false)
    assert.equal(grantsWorkshopPermission(['Manage bug reports'],'View all projects'),false)
    assert.deepEqual(bugStatuses.map(status=>[status.id,status.name,status.builtIn]),[
        ['new','Pending',true], ['triaged','Open',true], ['closed','Closed',true],
    ])
    assert.deepEqual(bugPriorities.map(priority=>priority.id),['low','medium','high','critical'])
})

test('issue reporting is exposed only through protected Workshop routes', () => {
    const router = readFileSync(new URL('../src/app/router.tsx',import.meta.url),'utf8')
    assert.doesNotMatch(router, /bugReportRoutePatterns|public-bug-report|report-issue|report-bug|path:\s*["']\/?b\//)
    assert.match(router, /id: "protected"[\s\S]+path: "bug-reports"/)
})
