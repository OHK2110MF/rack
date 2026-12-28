import { useEffect, useRef, useState } from 'react'
import { exampleProject } from './model/example'
import type { Routing } from './model/layout'
import { makeProject } from './model/make'
import { totalPower, watts } from './model/rules'
import { store, useStore } from './store'
import { CablesPage } from './ui/CablesPage'
import { PowerPage } from './ui/PowerPage'
import { RacksPage } from './ui/RacksPage'

const PAGES = [['racks', 'Racks'], ['cables', 'Cables'], ['power', 'Power']] as const
type Page = (typeof PAGES)[number][0]
const pageOf = (): Page => PAGES.find(([k]) => '#/' + k === location.hash)?.[0] ?? 'racks'
const typing = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest('input:not([type=checkbox]):not([type=color]), textarea, select')

export function App() {
  const { project: p, canUndo, canRedo, toast } = useStore((s) => s)
  const [page, setPage] = useState<Page>(pageOf)
  const [routing, setRouting] = useState<Routing>('tidy')
  const [menu, setMenu] = useState(false)

  useEffect(() => {
    const go = () => setPage(pageOf())
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || typing(e.target)) return
      const k = e.key.toLowerCase()
      if (k === 'z') { e.preventDefault(); if (e.shiftKey) store.redo(); else store.undo() }
      if (k === 'y') { e.preventDefault(); store.redo() }
    }
    window.addEventListener('hashchange', go); window.addEventListener('keydown', keys)
    return () => { window.removeEventListener('hashchange', go); window.removeEventListener('keydown', keys) }
  }, [])
  useEffect(() => { document.title = `${p.name} | Rack planner` }, [p.name])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(store.hideToast, toast.bad ? 15000 : 7000)
    return () => clearTimeout(t)
  }, [toast])

  const theme = () => {
    const root = document.documentElement
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
    root.dataset.theme = dark ? 'light' : 'dark'
    try { localStorage.setItem('rack-planner:theme', root.dataset.theme) } catch { /* keeps working without storage */ }
  }

  return (
    <>
      <header className="top">
        <button type="button" className="project" onClick={() => setMenu(true)} aria-haspopup="dialog"><span>{p.name || 'Untitled'}</span><small>Projects</small></button>
        <nav aria-label="Pages">{PAGES.map(([k, n]) => <a key={k} href={'#/' + k} aria-current={k === page ? 'page' : undefined}>{n}</a>)}</nav>
        <a className="draw" href="#/power" title="Average draw of everything in this project">{watts(totalPower(p).avg)}</a>
        <div className="tools">
          <button type="button" disabled={!canUndo} onClick={store.undo}>Undo</button>
          <button type="button" disabled={!canRedo} onClick={store.redo}>Redo</button>
          <button type="button" onClick={theme}>Theme</button>
        </div>
      </header>
      {page === 'racks' && <RacksPage project={p} routing={routing} />}
      {page === 'cables' && <CablesPage project={p} routing={routing} setRouting={setRouting} />}
      {page === 'power' && <PowerPage project={p} />}
      {menu && <Projects onClose={() => setMenu(false)} />}
      {toast && <div className={toast.bad ? 'toast bad' : 'toast'} role="status" key={toast.id}><span>{toast.text}</span>{toast.undo && <button type="button" onClick={store.undo}>Undo</button>}<button type="button" onClick={store.hideToast}>Dismiss</button></div>}
    </>
  )
}

function Projects({ onClose }: { onClose: () => void }) {
  const { project: p, projects } = useStore((s) => s)
  const box = useRef<HTMLDialogElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState('')
  const [sure, setSure] = useState('')
  useEffect(() => { box.current?.showModal() }, [])
  const done = (fn: () => void) => () => { fn(); onClose() }
  const save = () => {
    const url = URL.createObjectURL(new Blob([store.exportText()], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url; a.download = `${p.name.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'rack'}.rack.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <dialog ref={box} onClose={onClose} onClick={(e) => { if (e.target === box.current) onClose() }}>
      <div className="dialog">
        <header><h2>Projects</h2><button type="button" className="quiet" onClick={onClose}>Close</button></header>
        <label className="field wide"><span>Name of this project</span><input value={p.name} onChange={(e) => store.update((q) => { q.name = e.target.value }, 'pname')} /></label>
        <ul>
          {projects.map((x) => (
            <li key={x.id}>
              <button type="button" className="open-project" aria-current={x.id === p.id} onClick={done(() => { if (x.id !== p.id) store.switchTo(x.id) })}>{x.name || 'Untitled'}{x.id === p.id && <small>Open now</small>}</button>
              {sure === x.id
                ? <button type="button" className="danger" onClick={() => { store.removeProject(x.id); setSure('') }}>Delete for good</button>
                : <button type="button" className="quiet" aria-label={`Delete ${x.name}`} onClick={() => setSure(x.id)}>Delete</button>}
            </li>
          ))}
        </ul>
        <div className="row">
          <button type="button" className="primary" onClick={done(() => store.create(makeProject('New project')))}>New project</button>
          <button type="button" onClick={done(() => store.create(exampleProject()))}>Open the example</button>
        </div>
        <h3>Backup</h3>
        <p className="muted">Projects are saved in this browser only. Clearing its data erases them, so export a file to keep a copy or move to another computer. The file includes My gear.</p>
        <div className="row">
          <button type="button" onClick={save}>Export this project</button>
          <button type="button" onClick={() => file.current?.click()}>Import a file</button>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try { store.importText(await f.text()); onClose() } catch (err) { setProblem(err instanceof Error ? err.message : 'That file could not be opened.') }
          }} />
        </div>
        {problem && <p className="problem" role="alert">{problem}</p>}
      </div>
    </dialog>
  )
}
