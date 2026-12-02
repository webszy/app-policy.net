import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { renderMarkdown } from '../shared/utils/markdown.ts'

export async function checkDocuments(page, detail) {
  const origin = new URL(detail).origin
  const collection = `${origin}/api/apps/${detail.split('/').pop()}/documents`
  const button = name => page.getByRole('button', { name, exact: true })
  const state = name => page.getByRole('status').filter({ hasText: new RegExp(`^${name}$`) }).waitFor()
  const edit = page.locator('.ProseMirror[contenteditable=true]')
  const problems = []
  page.on('pageerror', error => problems.push(error.message))
  page.on('console', msg => { if (/hydration.*mismatch/i.test(msg.text())) problems.push(`${page.url()} ${msg.text()}`) })
  await button('Create Document').click()
  await page.getByLabel('Document title').fill('Privacy Notes')
  await page.getByLabel('Document type').selectOption('privacy-policy')
  await button('Create').click()
  await page.waitForURL('**/documents/*')
  const url = page.url()
  const draftUrl = `${collection}/${url.split('/').pop()}/draft`
  const draft = async () => (await page.request.get(draftUrl)).json()
  await edit.waitFor()
  await page.waitForTimeout(1300)
  assert.equal((await draft()).revision, 0)
  const imported = '# 一、范围\n\n## Terms\n\nFirst paragraph.\n\n[Terms](https://example.com/)\n\n1. One\n2. Two\n\n- Alpha\n- Beta\n\n> Quoted clause\n\n| A | B |\n| --- | --- |\n| 三 | 🌱 |\n\nFinal clause.'
  async function importText(text) { await page.locator('input[type=file]').setInputFiles({ name: '条款.md', mimeType: 'text/markdown', buffer: Buffer.from(text) }) }
  await importText(imported)
  await edit.getByText('Final clause.').waitFor()
  await edit.getByRole('link', { name: 'Terms' }).click()
  assert.equal(page.url(), url)
  const finalClause = edit.getByText('Final clause.')
  await finalClause.click()
  await finalClause.evaluate(el => window.getSelection().collapse(el.firstChild, el.textContent.length))
  await page.keyboard.insertText(' 中文补充。')
  async function download() {
    const action = button('Export Markdown')
    if (!await action.isVisible()) await page.getByText('More actions', { exact: true }).click()
    const promise = page.waitForEvent('download')
    await action.click()
    const file = await promise
    assert.equal(file.suggestedFilename(), 'Privacy Notes.md')
    return readFile(await file.path(), 'utf8')
  }
  const exported = await download()
  assert.match(exported, /中文补充。/)
  await state('Saved')
  assert.deepEqual(renderMarkdown((await draft()).content), renderMarkdown(imported + ' 中文补充。'))
  await page.reload()
  await edit.getByText(/中文补充/).waitFor()
  assert.equal(await download(), (await draft()).content)
  // Verify only one request at a time, including edits during an outstanding write.
  let release, started
  const pause = new Promise(resolve => { release = resolve })
  const first = new Promise(resolve => { started = resolve })
  let writes = 0
  const delaySave = async route => {
    writes++
    if (writes === 1) { started(); await pause }
    await route.continue()
  }
  await page.route(draftUrl, delaySave)
  await edit.press('ControlOrMeta+End'); await page.keyboard.type(' ABC', { delay: 25 })
  await first
  try {
    await state('Saving'); await page.keyboard.type(' DEF'); await page.waitForTimeout(1150)
    assert.equal(writes, 1)
  }
  finally { release() }
  await state('Saved')
  assert.equal(writes, 2)
  assert.match((await draft()).content, /ABC DEF/)
  await page.unroute(draftUrl, delaySave)
  await page.route(draftUrl, route => route.fulfill({ status: 503, json: { error: 'APP_UNAVAILABLE' } }), { times: 1 })
  await page.keyboard.type(' retry')
  await state('Save Failed'); await button('Retry save').click(); await state('Saved')
  await page.context().setOffline(true)
  await edit.press('ControlOrMeta+End'); await page.keyboard.type(' offline'); await state('Offline')
  await page.context().setOffline(false); await state('Saved')
  await page.getByLabel('Theme').selectOption('serif'); await button('Preview').click()
  await page.locator('article[data-theme=serif] table').waitFor()
  await button('Edit').click()
  const second = await page.context().newPage()
  await second.goto(url); await second.locator('.ProseMirror').waitFor()
  await edit.press('ControlOrMeta+End'); await page.keyboard.type(' winner'); await state('Saved')
  await second.locator('.ProseMirror').press('ControlOrMeta+End'); await second.keyboard.type(' local copy')
  await second.getByText('Conflict', { exact: true }).waitFor()
  second.once('dialog', dialog => dialog.dismiss()); await second.getByRole('link', { name: 'App documents' }).click()
  assert.equal(second.url(), url)
  assert.match(await second.locator('.ProseMirror').innerText(), /local copy/)
  await second.close()
  // File/HTML clipboard input cannot create a resource request or editor image node.
  const requests = []
  await page.route('https://blocked.invalid/**', async route => { requests.push(route.request().url()); await route.abort() })
  await edit.evaluate(el => {
    const data = new DataTransfer()
    data.setData('text/html', '<img src="https://blocked.invalid/clipboard">')
    data.items.add(new File(['x'], 'image.png', { type: 'image/png' }))
    el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
    el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))
  })
  assert.equal(await edit.locator('img').count(), 0)
  await edit.press('ControlOrMeta+End')
  await edit.evaluate(el => {
    const data = new DataTransfer()
    data.setData('text/plain', ' clipboard text')
    data.setData('text/html', '<img src="https://blocked.invalid/pasted-html">')
    el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
  })
  await edit.getByText(/clipboard text/).waitFor()
  const unsupported = '<iframe src="https://blocked.invalid/frame"></iframe>\n\n![alt](https://blocked.invalid/image)\n\n[blocked](javascript:void)\n\n[reference]: https://example.com/'
  page.once('dialog', dialog => dialog.accept()); await importText(unsupported)
  await page.getByLabel('Markdown source').waitFor()
  assert.equal(await download(), unsupported)
  await button('Preview').click()
  assert.equal(await page.locator('article iframe, article img, article a').count(), 0)
  await state('Saved'); assert.deepEqual(requests, [])
  await page.getByRole('link', { name: 'App documents' }).click()
  await button('Create Document').click(); await page.getByLabel('Document title').fill('Second document'); await button('Create').click()
  await edit.waitFor(); assert.equal(await edit.innerText().then(text => text.trim()), '')
  await edit.press('ControlOrMeta+End'); await page.keyboard.type('Independent draft'); await state('Saved')
  assert.equal((await draft()).content, unsupported)
  await page.getByRole('link', { name: 'App documents' }).click()
  await button('Delete Second document').click(); await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await button('Rename Privacy Notes').click(); await page.getByLabel('Document title').fill('Renamed'); await button('Save').click()
  await button('Delete Renamed').click(); await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('heading', { name: 'No documents yet' }).waitFor()
  assert.deepEqual(problems, [])
  console.log('PASS · document UI, rich Markdown round trip, queued autosave, retry/offline, tab conflict, guarded leave, theme, safe import/paste/drop, rename and delete')
}

export async function checkContract(page, origin) {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${origin}/editor-contract`)
  const edit = page.locator('.ProseMirror')
  const press = name => page.getByRole('button', { name, exact: true }).click()
  await edit.getByRole('heading', { name: 'Original' }).waitFor()
  await press('Load'); await edit.getByText('New clause').waitFor()
  await press('Replace'); await edit.getByText('Another clause').waitFor()
  await press('Read'); assert.equal(await page.locator('#snapshot').innerText(), 'Another clause')
  await page.waitForTimeout(250)
  assert.match(await page.locator('#events').innerText(), /^0 \/ 1/)
  await press('Focus'); assert.ok(await edit.evaluate(el => el === document.activeElement))
  await edit.press('ControlOrMeta+End')
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.imeSetComposition', { text: '拼音', selectionStart: 2, selectionEnd: 2 })
  await cdp.send('Input.insertText', { text: '拼音' })
  await press('Read'); assert.match(await page.locator('#snapshot').innerText(), /拼音/)
  await edit.press('ControlOrMeta+z'); await press('Read'); assert.doesNotMatch(await page.locator('#snapshot').innerText(), /拼音/)
  await edit.press('ControlOrMeta+Shift+z'); await press('Read'); assert.match(await page.locator('#snapshot').innerText(), /拼音/)
  await edit.press('ControlOrMeta+End'); await edit.press('Enter'); await edit.press('/')
  const menu = page.locator('.menu-groups:visible')
  await menu.getByText('Heading 2', { exact: true }).click()
  await page.keyboard.type('Section')
  await edit.getByRole('heading', { name: 'Section', level: 2 }).waitFor()
  await edit.press('Shift+Home')
  await page.getByRole('button', { name: 'Bold', exact: true }).click()
  await edit.locator('h2 strong').waitFor()
  await press('Readonly'); assert.equal(await edit.getAttribute('contenteditable'), 'false')
  await press('Readonly'); assert.equal(await edit.getAttribute('contenteditable'), 'true')
  await press('Mount'); assert.equal(await edit.count(), 0)
  await press('Mount'); await edit.getByText(/拼音/).waitFor()
  // Remove the parent while a new client editor is initializing.
  await press('Mount')
  await page.evaluate(async () => {
    const toggle = [...document.querySelectorAll('button')].find(b => b.textContent === 'Mount')
    toggle.click(); await Promise.resolve(); toggle.click()
  })
  await page.waitForTimeout(300); assert.equal(await edit.count(), 0); assert.deepEqual(errors, [])
  await cdp.detach()
  console.log('PASS · editor contract, silent external replacements, exposed methods, readonly, IME composition, undo/redo, early unmount')
}
