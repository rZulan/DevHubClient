import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import {createElement, Fragment} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import * as shikiHighlighter from '../src/features/workshop/shiki-highlighter.ts'
import * as codeHighlightHook from '../src/features/workshop/use-note-code-highlight.ts'
import * as checklists from '../src/features/workshop/markdown-checklists.ts'
import * as selectExports from './fixtures/workshop-select.mjs'

const require = createRequire(import.meta.url)
const source = ts.transpileModule(readFileSync(new URL('../src/features/workshop/note-markdown.tsx', import.meta.url), 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX},
}).outputText
const exports = {}
const tokenComponentSource = ts.transpileModule(readFileSync(new URL('../src/features/workshop/note-code-highlight.tsx', import.meta.url), 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX},
}).outputText
const tokenExports = {}
vm.runInNewContext(tokenComponentSource, {exports: tokenExports, require})
vm.runInNewContext(source, {exports, require: name => name === './shiki-highlighter.ts' ? shikiHighlighter : name === './note-code-highlight.tsx' ? tokenExports : name === './use-note-code-highlight.ts' ? codeHighlightHook : name === './markdown-checklists.ts' ? checklists : name === '@/features/workshop/workshop-select' ? selectExports : name === '@/features/workshop/workshop-toast' ? {WorkshopToast: () => null} : require(name)})
const render = (body, compact = false, checklistKey) => renderToStaticMarkup(createElement(exports.NoteMarkdown, {body, compact, checklistKey}))

test('note bodies render headings, emphasis, lists, quotes and code as Markdown', () => {
    const html = render('# Release notes\n\n**Bold** and *italic* with `code`.\n\n- First\n- Second\n\n1. Start\n2. Finish\n\n> Keep it focused.\n\n```js\nconst ready = true\n```')
    for (const pattern of [/<h1>Release notes<\/h1>/, /<strong>Bold<\/strong>/, /<em>italic<\/em>/, /<code>code<\/code>/, /<ul>/, /<ol>/, /<blockquote>/, /<code class="language-js">/]) assert.match(html, pattern)
})

test('note previews show typed line breaks without doubling Markdown hard breaks', () => {
    const body = 'First line\r\n**Second line**  \r\nThird line\n\nAnother paragraph.\n\n```text\nfirst\n  second\n```'
    for (const compact of [false, true]) {
        const html = renderToStaticMarkup(createElement(exports.NoteMarkdown, {body, compact, preserveLineBreaks: true}))
        assert.match(html, /<p>First line<br\/>\s*<strong>Second line<\/strong><br\/>\s*Third line<\/p>\s*<p style="margin-block-start:1lh">Another paragraph\.<\/p>/)
        assert.equal((html.match(/<br\/>/g) ?? []).length, 2)
        assert.match(html, /first\n {2}second\n/)
    }
    assert.equal((render(body).match(/<br\/>/g) ?? []).length, 1)
})

test('note previews preserve the number of blank lines between paragraphs', () => {
    const body = 'First paragraph\n\nOne blank line\n\n\nTwo blank lines\r\n \r\n\r\n\r\nThree blank lines'
    for (const compact of [false, true]) {
        const html = renderToStaticMarkup(createElement(exports.NoteMarkdown, {body, compact, preserveLineBreaks: true}))
        assert.deepEqual([...html.matchAll(/<p style="margin-block-start:(\d+)lh">([^<]+)<\/p>/g)].map(([, count, text]) => [count, text]),
            [['1', 'One blank line'], ['2', 'Two blank lines'], ['3', 'Three blank lines']])
    }
    assert.doesNotMatch(render(body), /margin-block-start/)
})

test('GitHub-style tables, checklists and strikethrough appear in note previews', () => {
    const html = render('- [x] Done\n- [ ] Next\n\n~~Old plan~~\n\n| Item | Status |\n| --- | --- |\n| Design | Ready |')
    assert.match(html, /aria-label="Completed task"/)
    assert.match(html, /aria-label="Incomplete task"/)
    assert.match(html, /<del>Old plan<\/del>/)
    assert.match(html, /<table>/)
    assert.match(html, /<th>Item<\/th>/)
})

test('signed-in previews have labeled checkbox controls and compact cards keep static indicators', () => {
    const body = '- [x] Review **changes**\n- [ ] Run tests\n  - [ ] Integration tests'
    const key = checklists.markdownChecklistKey('member', 'note', 'org', 'project', 'note')
    const html = render(body, false, key)
    assert.match(html, /<input type="checkbox" aria-label="Review changes" checked=""/)
    assert.match(html, /<input type="checkbox" aria-label="Run tests"\/>/)
    assert.match(html, /<input type="checkbox" aria-label="Integration tests"\/>/)
    assert.doesNotMatch(render(body, true, key), /<input/)
})

test('personal checklist overrides are isolated by account and page and survive reopening', () => {
    const library = ts.transpileModule(readFileSync(new URL('../src/features/workshop/markdown-checklists.ts', import.meta.url), 'utf8'), {
        compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
    }).outputText
    const storage = new Map()
    const localStorage = {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: key => storage.delete(key),
    }
    const window = new EventTarget()
    function openChecklistStorage() {
        const exports = {}
        vm.runInNewContext(library, {exports, localStorage, window, CustomEvent})
        return exports
    }
    const first = openChecklistStorage()
    const key = first.markdownChecklistKey('alice', 'wiki', 'org', 'project', 'page')
    const otherAccount = first.markdownChecklistKey('bob', 'wiki', 'org', 'project', 'page')
    const otherPage = first.markdownChecklistKey('alice', 'wiki', 'org', 'project', 'other-page')
    let changes = 0
    const unsubscribe = first.subscribeToMarkdownChecklist(key, () => changes++)
    first.saveMarkdownTask(key, 'review', true, false)
    first.saveMarkdownTask(key, 'test', false, true)
    assert.equal(changes, 2)
    unsubscribe()

    const reopened = openChecklistStorage()
    const tasks = reopened.parseMarkdownChecklist(reopened.readMarkdownChecklist(key))
    assert.equal(tasks.get('review'), true)
    assert.equal(tasks.get('test'), false)
    assert.equal(reopened.readMarkdownChecklist(otherAccount), null)
    assert.equal(reopened.readMarkdownChecklist(otherPage), null)
    reopened.saveMarkdownTask(key, 'review', false, false)
    assert.equal(reopened.parseMarkdownChecklist(reopened.readMarkdownChecklist(key)).has('review'), false)
    assert.equal(changes, 2)
})

test('Markdown cannot execute HTML or unsafe link and image URLs', () => {
    const html = render('<script>alert(1)</script>\n\n[Run](javascript:alert%281%29)\n\n![Image](javascript:alert%281%29)\n\n<img src="x" onerror="alert(1)">')
    assert.doesNotMatch(html, /<script|<img|onerror|href="javascript:|src="javascript:/i)
    assert.match(html, /Run/)
    assert.match(html, /Image/)
})

test('reading view links are usable while card previews contain no nested controls', () => {
    const markdown = '[Docs](https://example.com/docs)\n\n![Diagram](https://example.com/diagram.png)\n\n- [x] Ready'
    const html = render(markdown)
    assert.match(html, /href="https:\/\/example.com\/docs" target="_blank" rel="noreferrer"/)
    assert.match(html, /loading="lazy"/)
    const compact = render(markdown, true)
    assert.doesNotMatch(compact, /<a\b|<input\b|<img\b/)
    assert.match(compact, /Docs/)
    assert.match(compact, /Diagram/)
})

test('all six heading levels, Setext headings, and inline heading formatting are preserved', () => {
    const markdown = '# Heading 1\n\n## Heading 2\n\n### Heading 3\n\n#### Heading 4\n\n##### Heading 5\n\n###### Heading 6\n\nTitle\n=====\n\nSubtitle\n--------\n\n### **Bold heading**'
    for (const compact of [false, true]) {
        const html = render(markdown, compact)
        for (let level = 1; level <= 6; level++) assert.match(html, new RegExp(`<h${level}>Heading ${level}</h${level}>`))
        assert.match(html, /<h1>Title<\/h1>/)
        assert.match(html, /<h2>Subtitle<\/h2>/)
        assert.match(html, /<h3><strong>Bold heading<\/strong><\/h3>/)
    }
})

test('nested lists, numbered-list starts, hard breaks, dividers, escapes and indented code render', () => {
    const html = render('- Parent\n  - Child\n    - Grandchild\n\n5. Fifth\n6. Sixth\n\nFirst line  \nSecond line\\\nThird line\n\n---\n\n\\*literal asterisks\\*\n\n    <code example>')
    assert.equal((html.match(/<ul>/g) ?? []).length, 3)
    assert.match(html, /<ol start="5">/)
    assert.equal((html.match(/<br\/>/g) ?? []).length, 2)
    assert.match(html, /<hr\/>/)
    assert.match(html, /\*literal asterisks\*/)
    assert.match(html, /<pre[^>]*><code>&lt;code example&gt;/)
})

test('table alignment, reference links, autolinks and link/image titles survive rendering', () => {
    const html = render('| Left | Center | Right |\n| :--- | :---: | ---: |\n| A | B | C |\n\n[Reference][docs]\n\n[docs]: https://example.com/docs "Documentation title"\n\nhttps://example.com\n\n![Diagram](https://example.com/diagram.png "Diagram title")')
    for (const alignment of ['left', 'center', 'right']) assert.match(html, new RegExp(`style="text-align:${alignment}"`))
    assert.match(html, /data-tooltip="Documentation title"/)
    assert.match(html, /href="https:\/\/example.com"/)
    assert.match(html, /data-tooltip="Diagram title"/)
    assert.match(html, /alt="Diagram"/)
    assert.doesNotMatch(html, /\stitle=/)
})

test('footnote references and backlinks target their own note without duplicate IDs or new tabs', () => {
    const body = 'A footnote[^1].\n\n[^1]: More information.'
    const html = renderToStaticMarkup(createElement(Fragment, null,
        createElement(exports.NoteMarkdown, {body}), createElement(exports.NoteMarkdown, {body})))
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1])
    assert.equal(ids.length, new Set(ids).size)
    assert.equal((html.match(/data-footnote-ref=/g) ?? []).length, 2)
    assert.equal((html.match(/data-footnote-backref=/g) ?? []).length, 2)
    for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(target), target)
    for (const [, label] of html.matchAll(/aria-describedby="([^"]+)"/g)) assert.ok(ids.includes(label), label)
    assert.doesNotMatch(html, /target="_blank"/)
})

test('fenced HTML code stays readable and literal while Shiki loads', () => {
    const html = render('```html\n<script>alert("example")</script>\n<div class="card">Hello</div>\n```')
    assert.match(html, /class="language-html"/)
    assert.match(html, /aria-label="html code block"/)
    assert.match(html, /&lt;/)
    assert.match(html, /aria-label="Copy code"/)
    assert.doesNotMatch(html, /<script\b|<div class="card"/)
})

test('unlabeled and unknown-language fences remain readable and preserve indentation', () => {
    for (const language of ['', 'text', 'not-a-real-language']) {
        const html = render(`\`\`\`${language}\nfirst line\n    indented line\n\`\`\``)
        assert.match(html, /first line\n {4}indented line\n/)
        assert.match(html, /class="note-code-block"/)
    }
})

test('inline code stays inline and compact code blocks have no copy button or focus target', () => {
    const inline = render('Use `npm run build`.')
    assert.match(inline, /<code>npm run build<\/code>/)
    assert.doesNotMatch(inline, /note-code-block/)
    const compact = render('```html\n<div>Hello</div>\n```', true)
    assert.match(compact, /class="language-html"/)
    assert.doesNotMatch(compact, /<button\b|tabindex=/)
})

test('code fence themes survive Markdown rendering independently per block', () => {
    const html = render('```python theme=github-light\nprint("light")\n```\n\n```js theme=github-dark\nconst dark = true\n```')
    assert.match(html, /data-theme="github-light"/)
    assert.match(html, /data-theme="github-dark"/)
    assert.match(html, /print\(/)
    assert.match(html, /const dark/)
})
