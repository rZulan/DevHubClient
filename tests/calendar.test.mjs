import test from 'node:test'
import assert from 'node:assert/strict'
import {calendarDate, calendarEventError, calendarItems, calendarItemsOnDay, calendarMonthDays, calendarToday, calendarWeekSegments, calendarWeekVisibleLanes, shiftCalendarDate, shiftCalendarMonth, validCalendarDate, validCalendarDocument} from '../src/features/workshop/calendar-document.ts'
import {todoDateError, readTodoDates} from '../src/features/workshop/todo-schedule.ts'

const event = {id:'event',title:'Release review',description:'Review',kind:'meeting',startDate:'2026-10-28',endDate:'2026-10-28',allDay:false,startTime:'09:00',endTime:'10:00'}
test('month grids start on Monday, cross years, and retain leap days', () => {
    const days = calendarMonthDays('2026-10-28')
    assert.equal(days.length,42); assert.equal(days[0],'2026-09-28'); assert.equal(days.at(-1),'2026-11-08')
    assert.equal(new Set(days).size,42)
    assert.ok(calendarMonthDays('2024-02-16').includes('2024-02-29'))
    assert.equal(shiftCalendarDate('2026-12-31',1),'2027-01-01')
    assert.equal(shiftCalendarMonth('2024-01-31',1),'2024-02-29')
    assert.equal(shiftCalendarMonth('2026-03-31',-1),'2026-02-28')
    assert.equal(calendarDate(new Date('2026-10-28T12:00:00')),'2026-10-28')
    assert.equal(calendarToday('Asia/Manila',new Date('2026-10-27T17:00:00Z')),'2026-10-28')
})

test('TODO and task schedules are inclusive, independent and linked to the correct task', () => {
    const items = calendarItems({timeZone:'Asia/Manila',events:[]},[
        {id:'board',name:'Launch',description:'Board',startDate:'2026-10-26',targetDate:'2026-11-02',columns:[{id:'queue'},{id:'shipped'}],tasks:[
            {id:'design',title:'Design',description:'Task',status:'queue',startDate:'2026-10-28',targetDate:'2026-10-30'},
            {id:'ship',title:'Ship',status:'shipped',targetDate:'2026-11-03'},
            {id:'unscheduled',title:'Backlog',status:'queue'},
        ]},
        {id:'no-board-date',name:'Unscheduled board',description:'',targetDate:null,columns:[],tasks:[{id:'standalone',title:'Own date',status:'pending',targetDate:'2026-10-29'}]},
    ])
    assert.equal(items.length,4)
    const task = items.find(item=>item.id==='task:design')
    assert.equal(task.todoId,'board'); assert.equal(task.taskId,'design'); assert.equal(task.parentTitle,'Launch')
    assert.equal(task.startDate,'2026-10-28'); assert.equal(task.endDate,'2026-10-30'); assert.equal(task.completed,false)
    assert.equal(items.find(item=>item.id==='task:ship').completed,true)
    assert.equal(items.find(item=>item.id==='task:ship').startDate,'2026-11-03')
    assert.equal(items.find(item=>item.id==='todo:board').completed,false)
    assert.equal(calendarItemsOnDay(items,'2026-10-30').some(item=>item.id===task.id),true)
    assert.equal(calendarItemsOnDay(items,'2026-10-31').some(item=>item.id===task.id),false)
    assert.equal(items.some(item=>item.id==='task:standalone'),true)
})

test('a project can use different Calendar triggers and actions for boards and tasks', () => {
    const document = {timeZone: 'UTC', events: [event]}
    const todos = [
        {id: 'board', name: 'Launch', description: '', startDate: '2026-10-26', tasks: [
            {id: 'both', title: 'Design', startDate: '2026-10-27', targetDate: '2026-10-30'},
            {id: 'start', title: 'Write', startDate: '2026-10-28'},
            {id: 'target', title: 'Ship', targetDate: '2026-11-02'},
        ]},
    ]
    const rules = {boardTrigger: 'start', boardDates: 'range', taskTrigger: 'either', taskDates: 'target'}
    const dates = calendarItems(document, todos, undefined, rules).map(({id, startDate, endDate}) => [id, startDate, endDate])
    assert.deepEqual(dates, [
        ['todo:board', '2026-10-26', '2026-10-26'], ['event', '2026-10-28', '2026-10-28'],
        ['task:both', '2026-10-30', '2026-10-30'], ['task:target', '2026-11-02', '2026-11-02'],
    ])
    const hiddenBoard = calendarItems(document, todos, undefined, {...rules, boardDates: 'hidden', taskTrigger: 'target', taskDates: 'start'})
    assert.deepEqual(hiddenBoard.map(({id}) => id), ['task:both', 'event'])
    assert.equal(hiddenBoard[0].startDate, '2026-10-27')
})

test('edited Calendar rules evaluate trigger, conditions and actions on the current linked item', () => {
    const document = {timeZone: 'UTC', events: [event]}
    const todos = [{id: 'board', name: 'Launch', tasks: [
        {id: 'assigned', title: 'Write docs', assigneeIds: ['member'], startDate: '2026-10-26', targetDate: '2026-10-27', status: 'pending'},
        {id: 'unassigned', title: 'Write notes', startDate: '2026-10-25', status: 'pending'},
        {id: 'completed', title: 'Write brief', assigneeIds: ['member'], startDate: '2026-10-24', status: 'done'},
    ]}]
    const source = {kind: 'todo-task'}
    const show = {target: {kind: 'calendar'}, kind: 'show-on-calendar', arguments: {dates: 'start'}}
    const condition = kind => ({node: source, kind, arguments: {}})
    const rule = {enabled: true, source, event: 'either', matchAny: false,
        conditions: [condition('open'), condition('assigned')], actions: [show]}
    const items = calendarItems(document, todos, undefined, [rule])
    assert.deepEqual(items.map(item => [item.id, item.startDate]), [['task:assigned', '2026-10-26'], ['event', event.startDate]])
    const hide = {...rule, conditions: [condition('assigned')], actions: [{...show, kind: 'hide-from-calendar', arguments: {}}]}
    assert.deepEqual(calendarItems(document, todos, undefined, [rule, hide]).map(item => item.id), ['event'])
    const any = {...rule, event: 'start', matchAny: true}
    assert.deepEqual(calendarItems(document, todos, undefined, [any]).map(item => item.id), ['task:completed', 'task:unassigned', 'task:assigned', 'event'])
})

test('week bars clip across weeks and months while preserving inclusive endpoints', () => {
    const item={...event,id:'range',startDate:'2026-10-29',endDate:'2026-11-04'}
    let [segment]=calendarWeekSegments([item],'2026-10-26')
    assert.deepEqual([segment.first,segment.last,segment.lane,segment.continuesBefore,segment.continuesAfter],[3,6,0,false,true])
    ;[segment]=calendarWeekSegments([item],'2026-11-02')
    assert.deepEqual([segment.first,segment.last,segment.continuesBefore,segment.continuesAfter],[0,2,true,false])
    assert.equal(calendarWeekSegments([item],'2026-11-09').length,0)
    const sunday={...item,startDate:'2026-11-01',endDate:'2026-11-01'}
    assert.equal(calendarWeekSegments([sunday],'2026-10-26')[0].first,6)
    assert.equal(calendarWeekSegments([sunday],'2026-11-02').length,0)
})

test('overlapping ranges never share a lane, while separated ranges reuse it', () => {
    const ranges=[['a','2026-10-26','2026-10-28'],['b','2026-10-28','2026-10-30'],['c','2026-10-29','2026-10-29'],['d','2026-10-28','2026-10-28'],['e','2026-10-28','2026-10-28'],['f','2026-10-28','2026-10-28']].map(([id,startDate,endDate])=>({...event,id,startDate,endDate}))
    const segments=calendarWeekSegments(ranges,'2026-10-26')
    for(const a of segments) for(const b of segments) if(a.item.id!==b.item.id && a.lane===b.lane) assert.ok(a.last<b.first || b.last<a.first)
    assert.equal(segments.find(s=>s.item.id==='a').lane,segments.find(s=>s.item.id==='c').lane)
    assert.ok(segments.some(s=>s.lane>=3),'busy weeks retain hidden entries for the overflow counts and agenda')
    assert.deepEqual(calendarWeekSegments([...ranges].reverse(),'2026-10-26'),segments,'ordering is deterministic')
})

test('busy weeks keep the full Oct 29–Nov 6 range visible while single-day entries can overflow', () => {
    const range = {...event, id:'milestone', kind:'milestone', startDate:'2026-10-29', endDate:'2026-11-06'}
    const items = [
        {...event, id:'todo', kind:'todo', startDate:'2026-10-22', endDate:'2026-10-30'}, range,
        {...event, id:'single-a', startDate:'2026-10-29', endDate:'2026-10-29'},
        {...event, id:'single-b', startDate:'2026-10-29', endDate:'2026-10-29'},
    ]
    const firstWeek = calendarWeekSegments(items, '2026-10-26')
    const firstLimit = calendarWeekVisibleLanes(firstWeek, 1)
    assert.equal(firstLimit, 2, 'grow the busy week beyond its single-row capacity')
    assert.deepEqual(firstWeek.filter(segment => segment.lane < firstLimit).map(segment => segment.item.id), ['todo', 'milestone'])
    const start = firstWeek.find(segment => segment.item.id === range.id)
    assert.deepEqual([start.first, start.last, start.continuesBefore, start.continuesAfter], [3, 6, false, true])
    assert.equal(firstWeek.filter(segment => segment.lane >= firstLimit && segment.first <= 3 && segment.last >= 3).length, 2, 'single-day overflow counts remain available')
    const nextWeek = calendarWeekSegments(items, '2026-11-02')
    assert.ok(nextWeek[0].lane < calendarWeekVisibleLanes(nextWeek, 1))
    assert.deepEqual([nextWeek[0].first, nextWeek[0].last, nextWeek[0].continuesBefore, nextWeek[0].continuesAfter], [0, 4, true, false])
    assert.equal(calendarWeekVisibleLanes(firstWeek.filter(segment => segment.item.id !== range.id), 1), 1, 'filtering the range removes the extra space')
})

test('multi-day ranges remain visible when only one endpoint day is in the week', () => {
    const items = [
        {...event, id:'busy', startDate:'2026-10-26', endDate:'2026-10-26'},
        {...event, id:'ending', startDate:'2026-10-25', endDate:'2026-10-26'},
        {...event, id:'starting', startDate:'2026-11-01', endDate:'2026-11-02'},
    ]
    const segments = calendarWeekSegments(items, '2026-10-26'), limit = calendarWeekVisibleLanes(segments, 1)
    for (const segment of segments.filter(segment => segment.item.id !== 'busy')) {
        assert.equal(segment.first, segment.last)
        assert.ok(segment.lane < limit)
    }
    assert.equal(calendarWeekVisibleLanes([], 3), 3)
})

test('TODO schedule validates optional From, target-only, clearing and reversed ranges', () => {
    for(const [start,target] of [[null,null],[null,'2026-10-28'],['2026-10-28','2026-10-28'],['2026-10-28','2026-11-02']]) assert.equal(todoDateError(start,target),'')
    assert.match(todoDateError('2026-10-28',null),/target/)
    assert.match(todoDateError('2026-10-29','2026-10-28'),/after/)
    assert.match(todoDateError(null,'2026-02-29'),/valid/)
    const form=new FormData(); form.set('startDate',''); form.set('targetDate','2026-10-28')
    assert.deepEqual(readTodoDates(form),{startDate:null,targetDate:'2026-10-28'})
})
test('event validation rejects invalid dates, durations, duplicates and malformed data', () => {
    const valid = events => validCalendarDocument({timeZone:'Asia/Manila',events})
    assert.equal(valid([event]),true)
    assert.equal(valid([{...event,allDay:true,startTime:'',endTime:''}]),true)
    for(const value of ['2026-02-29','2026-02-30','not-a-date',null,'2026-13-01']) assert.equal(validCalendarDate(value),false)
    for(const change of [{title:''},{endDate:'2026-10-27'},{endTime:'08:00'},{endTime:'09:00'},{startTime:'24:00'},{allDay:true},{description:null},{kind:'todo'}]) assert.equal(valid([{...event,...change}]),false)
    assert.equal(valid([event,event]),false)
    assert.equal(validCalendarDocument({timeZone:'invalid',events:[]}),false)
    assert.equal(validCalendarDocument({timeZone:'Pacific Standard Time',events:[]}),false)
    assert.match(calendarEventError({...event,endTime:'08:00'}),/after/)
    assert.equal(valid([{...event,endDate:'2026-10-29',endTime:'08:00'}]),true)
})
test('calendar includes inclusive multi-day events and real TODO board deadlines without inventing task dates', () => {
    const items=calendarItems({timeZone:'UTC',events:[{...event,id:'span',startDate:'2026-10-27',endDate:'2026-10-30'},{...event,id:'later',startTime:'15:00',endTime:'16:00'}]},[
        {id:'board',name:'Release',description:'Ship',targetDate:'2026-10-28',tasks:[{status:'finished'}],columns:[{id:'pending'},{id:'finished'}]},
        {id:'undated',name:'Backlog',description:'',targetDate:null,tasks:[],columns:[]},
    ])
    assert.equal(items.length,3)
    assert.equal(calendarItemsOnDay(items,'2026-10-30').length,1)
    assert.equal(calendarItemsOnDay(items,'2026-10-31').length,0)
    assert.equal(items.find(item=>item.kind==='todo').completed,true)
    assert.equal(items.find(item=>item.kind==='todo').todoId,'board')
    assert.deepEqual(calendarItemsOnDay(items,'2026-10-28').map(item=>item.id),['span','todo:board','later'])
})

test('personal calendar shows only assigned task dates and their boards across projects', () => {
    const targetDate = '2026-10-28'
    const first = {
        id: 'board', projectId: 'first-project', name: 'Release', description: '', targetDate,
        columns: [{id: 'pending'}, {id: 'finished'}],
        tasks: [
            {id: 'mine', title: 'My work', status: 'finished', targetDate, assigneeIds: ['other', 'me']},
            {id: 'theirs', title: 'Other work', status: 'pending', targetDate, assigneeId: 'other'},
        ],
    }
    const undated = {...first, id: 'second-board', projectId: 'second-project', targetDate: null,
        tasks: [{id: 'legacy-me', status: 'pending', targetDate, assigneeId: 'me'}, {id: 'undated', status: 'pending', assigneeId: 'me'}]}
    const unrelated = {...first, id: 'unrelated', tasks: [first.tasks[1]]}
    const items = calendarItems({timeZone: 'UTC', events: [event]}, [first, undated, unrelated], 'me')
    assert.deepEqual(new Set(items.map(item => item.id)), new Set([event.id, 'todo:board', 'task:mine', 'task:legacy-me']))
    assert.equal(items.find(item => item.id === 'todo:board').completed, false, 'board status includes all tasks')
    assert.equal(items.find(item => item.id === 'task:mine').completed, true)
    assert.equal(items.find(item => item.id === 'task:legacy-me').projectId, 'second-project')
})
