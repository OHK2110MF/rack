import { produce } from 'immer'
import { useSyncExternalStore } from 'react'
import { makeProject } from './model/make'
import { readProject, readTemplate } from './model/normalize'
import type { Project, Template } from './model/types'

export interface Toast { id: number; text: string; undo: boolean; bad: boolean }
export interface State {
  project: Project
  projects: { id: string; name: string }[]
  templates: Template[]
  canUndo: boolean
  canRedo: boolean
  toast: Toast | null
}

const PRE = 'rack-planner:'
const KEY = { list: PRE + 'projects', active: PRE + 'active', templates: PRE + 'templates', project: (id: string) => PRE + 'project:' + id }

export function createStore(storage: Storage) {
  let past: Project[] = [], future: Project[] = []
  let lastKey = '', lastAt = 0, toastId = 0
  const listeners = new Set<() => void>()

  const parse = (key: string): unknown => { try { return JSON.parse(storage.getItem(key) ?? 'null') } catch { return null } }
  const write = (key: string, value: unknown): boolean => {
    try { storage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value)); return true } catch { return false }
  }
  const load = (id: string): Project | null => {
    const raw = parse(KEY.project(id))
    if (!raw) return null
    try { const p = readProject(raw); p.id = id; return p } catch { return null }
  }
  const readList = () => {
    const v = parse(KEY.list)
    return Array.isArray(v) ? v.filter((x): x is { id: string; name: string } => typeof x?.id === 'string' && typeof x?.name === 'string').map(({ id, name }) => ({ id, name })) : []
  }
  const readTemplates = () => {
    const v = parse(KEY.templates)
    return Array.isArray(v) ? v.map(readTemplate) : []
  }

  const first = (): Pick<State, 'project' | 'projects'> => {
    const projects = readList()
    const active = storage.getItem(KEY.active)
    for (const id of [active, ...projects.map((x) => x.id)]) {
      const project = id && projects.some((x) => x.id === id) ? load(id) : null
      if (project) return { project, projects }
    }
    const project = makeProject()
    return { project, projects: [...projects, { id: project.id, name: project.name }] }
  }
  let state: State = { ...first(), templates: readTemplates(), canUndo: false, canRedo: false, toast: null }

  const emit = (patch: Partial<State>) => { state = { ...state, ...patch, canUndo: past.length > 0, canRedo: future.length > 0 }; listeners.forEach((f) => f()) }
  const toast = (text: string, opts: { undo?: boolean; bad?: boolean } = {}) =>
    emit({ toast: { id: ++toastId, text, undo: !!opts.undo, bad: !!opts.bad } })
  const save = () => {
    const ok = write(KEY.project(state.project.id), state.project) && write(KEY.list, state.projects) && write(KEY.active, state.project.id)
    if (!ok) toast('This browser could not save. Export your project so you do not lose it.', { bad: true })
    return ok
  }
  const show = (project: Project) => {
    const projects = state.projects.map((x) => (x.id === project.id ? { id: x.id, name: project.name } : x))
    emit({ project, projects })
    save()
  }
  const open = (project: Project, add: boolean) => {
    past = []; future = []; lastKey = ''
    emit({ project, toast: null, projects: add ? [...state.projects, { id: project.id, name: project.name }] : state.projects })
    save()
  }

  return {
    get: () => state,
    subscribe: (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } },
    toast,
    hideToast: () => emit({ toast: null }),

    /** Change the project. Edits sharing a `key` in quick succession undo as one step. */
    update(fn: (p: Project) => void, key = '') {
      const next = produce(state.project, (d) => { fn(d as Project) })
      if (next === state.project) return
      const now = Date.now()
      if (!key || key !== lastKey || now - lastAt > 1000) past = [...past.slice(-99), state.project]
      lastKey = key; lastAt = now; future = []
      show(next)
    },
    undo() {
      const p = past[past.length - 1]
      if (!p) return
      past = past.slice(0, -1); future = [state.project, ...future]; lastKey = ''
      state = { ...state, toast: null }
      show(p)
    },
    redo() {
      const p = future[0]
      if (!p) return
      future = future.slice(1); past = [...past, state.project]; lastKey = ''
      show(p)
    },

    create: (p: Project) => open(p, true),
    switchTo(id: string) {
      const p = load(id)
      if (p) open(p, false)
      else toast('That project could not be read.', { bad: true })
    },
    removeProject(id: string) {
      storage.removeItem(KEY.project(id))
      const rest = state.projects.filter((x) => x.id !== id)
      state = { ...state, projects: rest }
      if (id !== state.project.id) { emit({}); save(); return }
      for (const x of rest) { const p = load(x.id); if (p) { open(p, false); return } }
      open(makeProject(), true)
    },

    setTemplates(templates: Template[]) {
      emit({ templates })
      if (!write(KEY.templates, templates)) toast('This browser could not save your gear list.', { bad: true })
    },

    exportText: () => JSON.stringify({ app: 'rack-planner', project: state.project, templates: state.templates }, null, 2),
    /** Adds the file as a new project; never replaces what is open. Throws with a readable message. */
    importText(text: string) {
      let raw: unknown
      try { raw = JSON.parse(text) } catch { throw new Error('This file is not valid JSON, so it cannot be opened.') }
      const o = raw as { project?: unknown; templates?: unknown }
      const p = readProject(o?.project ?? raw)
      if (state.projects.some((x) => x.id === p.id)) { p.id = crypto.randomUUID(); p.name = `${p.name} (imported)` }
      open(p, true)
      if (Array.isArray(o?.templates)) {
        const have = new Set(state.templates.map((t) => t.id))
        const extra = o.templates.map(readTemplate).filter((t) => !have.has(t.id))
        if (extra.length) this.setTemplates([...state.templates, ...extra])
      }
    },

    /** Another tab saved something: show it here rather than overwrite it later. */
    external(key: string | null) {
      if (key === KEY.templates) emit({ templates: readTemplates() })
      if (key === KEY.list) emit({ projects: readList() })
      if (key === KEY.project(state.project.id)) {
        const p = load(state.project.id)
        if (p) { past = []; future = []; lastKey = ''; emit({ project: p }) }
      }
    },
  }
}

export type Store = ReturnType<typeof createStore>

/** Private windows can refuse storage; keep working in memory there. */
function browserStorage(): Storage {
  try { localStorage.setItem(PRE + 'test', '1'); localStorage.removeItem(PRE + 'test'); return localStorage } catch {
    const m = new Map<string, string>()
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size } }
  }
}
export const store = createStore(typeof window === 'undefined' ? ({ getItem: () => null, setItem() {}, removeItem() {} } as unknown as Storage) : browserStorage())
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => store.external(e.key))
export const useStore = <T,>(pick: (s: State) => T): T => useSyncExternalStore(store.subscribe, () => pick(store.get()))
