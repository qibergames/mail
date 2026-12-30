import { afterEach, expect, test } from 'bun:test'
import { DraftSaver } from './draft-saver'

const fetchBefore = globalThis.fetch
afterEach(() => { globalThis.fetch = fetchBefore })

/** A server that answers each request only when told to, so a slow connection can be played through. */
function slowServer() {
  const requests: Array<{ method: string; id?: string; text?: string; answer: (response: Response) => void }> = []
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => new Promise<Response>((answer) => {
    const body = init?.body ? JSON.parse(String(init.body)) as { id?: string; text: string } : { id: new URL(String(input), 'https://x').searchParams.get('id') ?? undefined, text: undefined }
    requests.push({ method: init?.method ?? 'GET', id: body.id, text: body.text, answer })
  })) as typeof fetch
  return requests
}
const draft = (text: string) => ({ mailboxId: 'mbx', to: '', subject: '', text })
const stored = (id: string) => Response.json({ id })
const ignored = { onState: () => undefined, onCreated: () => undefined }
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

test('words typed while an older save is under way are saved too, into the same draft', async () => {
  const requests = slowServer()
  const saver = new DraftSaver(undefined, ignored)
  saver.write(draft('one'))
  void saver.save()
  await settle()
  expect(requests[0]).toMatchObject({ id: undefined, text: 'one' })
  saver.write(draft('one two'))
  void saver.save()
  saver.write(draft('one two three'))
  await settle()
  expect(requests).toHaveLength(1)
  requests[0].answer(stored('msg_1'))
  await settle()
  // The save that waited takes the newest text, not the one it was asked for with.
  expect(requests[1]).toMatchObject({ id: 'msg_1', text: 'one two three' })

  saver.write(draft('one two three four'))
  const closing = saver.save()
  requests[1].answer(stored('msg_1'))
  await settle()
  expect(requests[2]).toMatchObject({ id: 'msg_1', text: 'one two three four' })
  requests[2].answer(stored('msg_1'))
  expect(await closing).toBe(true)
  expect(requests).toHaveLength(3)
})

test('a save that fails is told, and what was written stays unsaved until one succeeds', async () => {
  const states: Array<string> = []
  const saver = new DraftSaver('msg_1', { ...ignored, onState: (state) => { states.push(state) } })
  saver.write(draft('hello'))
  globalThis.fetch = (() => Promise.reject(new TypeError('offline'))) as unknown as typeof fetch
  expect(await saver.save()).toBe(false)
  globalThis.fetch = (() => Promise.resolve(new Response(null, { status: 500 }))) as unknown as typeof fetch
  expect(await saver.save()).toBe(false)
  globalThis.fetch = (() => Promise.resolve(stored('msg_1'))) as unknown as typeof fetch
  expect(await saver.save()).toBe(true)
  expect(states).toEqual(['saving', 'failed', 'saving', 'failed', 'saving', 'saved'])
})

test('nothing is sent for a draft nobody touched', async () => {
  const requests = slowServer()
  expect(await new DraftSaver('msg_1', ignored).save()).toBe(true)
  expect(requests).toEqual([])
})

test('a draft deleted elsewhere becomes a new one', async () => {
  const requests = slowServer()
  const created: Array<string> = []
  const saver = new DraftSaver('msg_gone', { ...ignored, onCreated: (id) => { created.push(id) } })
  saver.write(draft('still here'))
  const saved = saver.save()
  await settle()
  requests[0].answer(new Response(null, { status: 404 }))
  await settle()
  expect(requests[1]).toMatchObject({ id: undefined, text: 'still here' })
  requests[1].answer(stored('msg_new'))
  expect(await saved).toBe(true)
  expect(saver.id).toBe('msg_new')
  expect(created).toEqual(['msg_new'])
})

test('a stopped draft is not saved, and what it missed is saved once it resumes', async () => {
  const requests = slowServer()
  const saver = new DraftSaver('msg_1', ignored)
  await saver.stop()
  saver.write(draft('typed just before sending'))
  expect(await saver.save()).toBe(false)
  expect(requests).toEqual([])
  saver.resume()
  const saved = saver.save()
  await settle()
  requests[0].answer(stored('msg_1'))
  expect(await saved).toBe(true)
})

test('discarding waits for the draft that is just being created, and removes it', async () => {
  const requests = slowServer()
  const saver = new DraftSaver(undefined, ignored)
  saver.write(draft('never mind'))
  void saver.save()
  await settle()
  const discarded = saver.discard()
  requests[0].answer(stored('msg_1'))
  await settle()
  expect(requests[1]).toMatchObject({ method: 'DELETE', id: 'msg_1' })
  requests[1].answer(new Response(null, { status: 204 }))
  await discarded
  expect(requests).toHaveLength(2)
})
