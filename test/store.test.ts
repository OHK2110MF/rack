import { beforeEach, describe, expect, it } from 'vitest'
import { createStore } from '../src/store'
import { exampleProject } from '../src/model/example'
import { makeProject } from '../src/model/make'
import { removeDevice } from '../src/model/rules'

let data: Map<string, string>
let storage: Storage
beforeEach(() => {
  data = new Map()
  storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) } as unknown as Storage
})

describe('store', () => {
  it('keeps work across a reload', () => {
    const s = createStore(storage)
    s.create(exampleProject())
    expect(createStore(storage).get().project).toEqual(s.get().project)
  })
  it('undo brings back deleted gear with its cables', () => {
    const s = createStore(storage)
    s.create(exampleProject())
    const before = s.get().project
    s.update((p) => removeDevice(p, Object.values(p.devices).find((d) => d.name === 'Core switch')!.id))
    expect(s.get().project.cables.length).toBeLessThan(before.cables.length)
    s.undo(); expect(s.get().project).toEqual(before)
    s.redo(); expect(s.get().project).not.toEqual(before)
  })
  it('undoes a burst of typing as one step', () => {
    const s = createStore(storage)
    for (const n of ['a', 'ab', 'abc']) s.update((p) => { p.name = n }, 'name')
    s.undo()
    expect(s.get().project.name).toBe('My homelab')
    expect(s.get().canUndo).toBe(false)
  })
  it('imports as a new project and keeps the open one', () => {
    const s = createStore(storage)
    s.importText(s.exportText())
    expect(s.get().projects).toHaveLength(2)
    expect(new Set(s.get().projects.map((x) => x.id)).size).toBe(2)
    expect(() => s.importText('{oops')).toThrow('not valid JSON')
    expect(() => s.importText('null')).toThrow('not a rack project')
  })
  it('carries everything to another device', () => {
    const s = createStore(storage)
    s.create(exampleProject())
    s.update((p) => { p.racks[0].notes = 'by the door'; p.settings.rate = 0.31; Object.values(p.devices)[0].fields.push({ id: 'f1', label: 'Bought', value: '2024' }) })
    const root = Object.values(s.get().project.devices)[0]
    s.setTemplates([{ id: 't1', name: 'Mine', bundle: { root, children: [] } }])
    data = new Map() // a browser that has never seen this project
    const other = createStore(storage)
    other.importText(s.exportText())
    expect(other.get().project).toEqual(s.get().project)
    expect(other.get().templates).toEqual(s.get().templates)
    expect(createStore(storage).get().project).toEqual(s.get().project)
  })
  it('shows changes saved by another tab', () => {
    const a = createStore(storage)
    a.update((p) => { p.name = 'one' })
    const b = createStore(storage)
    b.update((p) => { p.name = 'two' })
    a.external('rack-planner:project:' + a.get().project.id)
    expect(a.get().project.name).toBe('two')
  })
  it('starts clean when saved data is damaged', () => {
    const s = createStore(storage); s.update((p) => { p.name = 'x' })
    for (const k of data.keys()) data.set(k, '{broken')
    expect(createStore(storage).get().project.racks).toHaveLength(1)
  })
  it('says so when the browser is full', () => {
    const s = createStore(storage)
    storage.setItem = () => { throw new Error('quota') }
    s.update((p) => { p.name = 'big' })
    expect(s.get().toast).toMatchObject({ bad: true })
    expect(s.get().project.name).toBe('big')
  })
  it('always leaves a project after deleting the last one', () => {
    const s = createStore(storage)
    s.create(makeProject('second'))
    for (const x of s.get().projects) s.removeProject(x.id)
    expect(s.get().projects).toHaveLength(1)
  })
})
