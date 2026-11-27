import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import type { ComponentType, FormEvent, LazyExoticComponent } from 'react'
import {
  Atom as AtomIcon, Box, ChevronRight, Download, FolderOpen, History,
  Microscope, PanelLeft, PanelRight, Plus, ZoomIn, ZoomOut,
} from 'lucide-react'
import { api } from './api'
import type { Message, Preview, Project, Residue } from './api'
import { buildWhyInvalidPrompt, describeSelectedAtomsForUser, validateEditOperation } from './chemicalValidation'
import ExplorerSidebar from './components/ExplorerSidebar'
import InspectorPanel from './components/InspectorPanel'
import ProjectDialog from './components/ProjectDialog'
import { HistoryOverlay, PreviewBar, ViewportStatus } from './components/ViewportOverlays'
import {
  activeProjectKey, existingLabels, labelsKey, resolveMoleculeName, samples,
  type ChatResult, type Operation, type ProjectSummary, type SampleMolecule, type SampleProtein, type Tab,
} from './constants'
import type { AstraViewerBoundaryProps, ViewerPick } from './viewerContract'

// Viewer.tsx é propriedade exclusiva do agente Astra; interagimos apenas via AstraViewerBoundaryProps.
const Viewer: LazyExoticComponent<ComponentType<AstraViewerBoundaryProps>> = lazy(() => import('./Viewer'))

export default function App() {
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [project, setProject] = useState<Project>()
  const [labels, setLabels] = useState(existingLabels)
  const [preview, setPreview] = useState<Preview>()
  const [active, setActive] = useState<'ligand' | 'protein'>('ligand')
  const [tab, setTab] = useState<Tab>('chat')
  const [atomicDetail, setAtomicDetail] = useState(false)
  const [pick, setPick] = useState<ViewerPick | null>(null)
  const [history, setHistory] = useState(false)
  const [historyMessages, setHistoryMessages] = useState<{ id: string; items: Message[] }>()
  const [comparison, setComparison] = useState<'overlay' | 'original' | 'proposal'>('overlay')
  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)
  const [libraryOpen, setLibraryOpen] = useState(true)
  const [workspaceOpen, setWorkspaceOpen] = useState(true)
  const [dialog, setDialog] = useState<'project' | 'import'>()
  const [dialogValue, setDialogValue] = useState('')
  const [chat, setChat] = useState('')
  const [operation, setOperation] = useState<Operation>('set_element')
  const [atom, setAtom] = useState('')
  const [target, setTarget] = useState('')
  const [element, setElement] = useState('O')
  const [bondOrder, setBondOrder] = useState(1)
  const [charge, setCharge] = useState(0)
  const [residue, setResidue] = useState<Residue>()
  const [note, setNote] = useState('')
  const [annotationLabel, setAnnotationLabel] = useState('')
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [fallbackMessages, setFallbackMessages] = useState<Message[]>([])
  const upload = useRef<HTMLInputElement>(null)
  const chatEnd = useRef<HTMLDivElement>(null)
  const path = '/projects/' + project?.id

  function setCurrent(next: Project) {
    setProject(next)
    localStorage.setItem(activeProjectKey, next.id)
  }

  function setLabel(next: Project, label: string) {
    setLabels(current => {
      const updated = { ...current, [next.current_revision_id ?? next.id]: label }
      localStorage.setItem(labelsKey, JSON.stringify(updated))
      return updated
    })
  }

  function resetSelection(next: Project) {
    setPreview(undefined)
    setComparison('overlay')
    setHistoryMessages(undefined)
    setFallbackMessages([])
    setPick(null)
    setResidue(undefined)
    setNote('')
    setAnnotationLabel('')
    setAtom('')
    setTarget('')
    setActive(next.protein && !next.molecule ? 'protein' : 'ligand')
  }

  useEffect(() => {
    async function initialize() {
      try {
        const list = await api<ProjectSummary[] | { projects: ProjectSummary[] }>('/projects')
        const entries = Array.isArray(list) ? list : list.projects
        const selected = entries.find(entry => entry.id === localStorage.getItem(activeProjectKey)) ?? entries[0]
        if (selected) {
          const next = await api<Project>('/projects/' + selected.id)
          setProjects(entries)
          setCurrent(next)
          resetSelection(next)
        } else {
          const created = await api<Project>('/projects', { name: 'Meu laboratório' })
          setProjects([created])
          setCurrent(created)
          const next = await api<Project>('/projects/' + created.id + '/molecule/import', { smiles: samples[0].smiles })
          setCurrent(next)
          setLabel(next, samples[0].name)
        }
      } catch (cause) { setError((cause as Error).message) }
      finally { setBusy(false) }
    }
    void initialize()
  }, [])

  useEffect(() => {
    if (!dialog || busy) return
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') setDialog(undefined)
    }
    window.addEventListener('keydown', dismiss)
    return () => window.removeEventListener('keydown', dismiss)
  }, [dialog, busy])

  const molecule = project?.molecule
  const protein = project?.protein
  const messages = useMemo(
    () => (active === 'protein' ? project?.protein_messages : [...(project?.messages ?? []), ...fallbackMessages]),
    [active, project?.protein_messages, project?.messages, fallbackMessages],
  )
  const atomIds = useMemo(() => molecule?.atoms.map(item => item.id), [molecule])
  const comparisonAtomIds = useMemo(() => preview?.molecule.atoms.map(item => item.id), [preview])
  const currentRevision = project?.revisions.find(revision => revision.id === project.current_revision_id)
  const moleculeName = resolveMoleculeName(project, currentRevision, labels)
  const activeName = active === 'protein' ? protein?.filename : molecule && moleculeName
  const highlightedAtomIds = useMemo(() => (pick?.kind === 'atom' ? [pick.id] : pick?.atomIds), [pick])
  const liveValidation = useMemo(
    () => validateEditOperation(molecule, { operation, atom, target, element, bondOrder, charge }),
    [molecule, operation, atom, target, element, bondOrder, charge],
  )
  const liveIssue = useMemo(
    () =>
      !liveValidation.valid && liveValidation.reason
        ? { reason: liveValidation.reason, suggestion: liveValidation.suggestion }
        : null,
    [liveValidation],
  )
  const effectiveSelectedAtomIds = useMemo(() => {
    if (active !== 'ligand' || !molecule) return []
    const validIds = new Set(molecule.atoms.map(item => item.id))
    const candidates = [
      ...(pick?.kind === 'atom' ? [pick.id] : pick?.atomIds ?? []),
      ...(atom ? [atom] : []),
      ...(operation.endsWith('_bond') && target ? [target] : []),
    ]
    const unique: string[] = []
    for (const id of candidates) {
      if (validIds.has(id) && !unique.includes(id)) unique.push(id)
    }
    return unique
  }, [active, molecule, pick, atom, operation, target])
  const currentEditContext = useMemo(
    () =>
      active === 'ligand' && molecule
        ? {
            operation,
            atom_id: atom || null,
            target_atom_id: operation.endsWith('_bond') ? target || null : null,
            element,
            bond_order: bondOrder,
            charge,
            live_invalid_reason: liveIssue?.reason ?? null,
            live_suggestion: liveIssue?.suggestion ?? null,
          }
        : undefined,
    [active, molecule, operation, atom, target, element, bondOrder, charge, liveIssue],
  )
  const showProposal = Boolean(preview && comparison === 'proposal')
  const showOverlay = Boolean(preview && comparison === 'overlay')

  useEffect(() => {
    if (tab === 'chat') chatEnd.current?.scrollIntoView({ block: 'nearest' })
  }, [tab, active, messages?.length])

  function zoomViewport(direction: 'in' | 'out') {
    const canvas = document.querySelector<HTMLCanvasElement>('.viewport canvas')
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    canvas.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: direction === 'in' ? -120 : 120,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
        bubbles: true,
        cancelable: true,
      }),
    )
  }

  function cycleAtom(direction: -1 | 1) {
    const atoms = molecule?.atoms
    if (!atoms?.length) return
    const currentIndex = atoms.findIndex(item => item.id === atom)
    const nextIndex =
      currentIndex < 0
        ? direction > 0
          ? 0
          : atoms.length - 1
        : (currentIndex + direction + atoms.length) % atoms.length
    const next = atoms[nextIndex]
    handlePick({ kind: 'atom', id: next.id, label: next.element + ' · átomo ' + next.id })
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (dialog || event.ctrlKey || event.metaKey || event.altKey) return
      const targetElement = event.target as HTMLElement | null
      if (
        targetElement &&
        (targetElement.tagName === 'INPUT' ||
          targetElement.tagName === 'TEXTAREA' ||
          targetElement.tagName === 'SELECT' ||
          targetElement.isContentEditable)
      ) {
        return
      }
      if (event.key === '+' || event.key === '=') {
        event.preventDefault()
        zoomViewport('in')
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault()
        zoomViewport('out')
      } else if (event.key === '[') {
        event.preventDefault()
        cycleAtom(-1)
      } else if (event.key === ']') {
        event.preventDefault()
        cycleAtom(1)
      } else if (tab === 'edit' && molecule) {
        if (event.key === '1' || event.key === '2' || event.key === '3') {
          event.preventDefault()
          setBondOrder(Number(event.key))
        } else if (event.key === 'ArrowUp') {
          event.preventDefault()
          setCharge(current => Math.min(3, current + 1))
        } else if (event.key === 'ArrowDown') {
          event.preventDefault()
          setCharge(current => Math.max(-3, current - 1))
        } else if (event.key === 'Insert') {
          event.preventDefault()
          setOperation('add_atom')
        } else if (event.key === 'Delete') {
          event.preventDefault()
          setOperation('remove_atom')
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [dialog, tab, molecule, atom, target])

  async function run(work: () => Promise<void>) {
    setError('')
    setBusy(true)
    try { await work() }
    catch (cause) { setError((cause as Error).message) }
    finally { setBusy(false) }
  }

  async function selectProject(id: string) {
    await run(async () => {
      const next = await api<Project>('/projects/' + id)
      setCurrent(next)
      resetSelection(next)
    })
  }

  async function importMolecule(body: { smiles: string } | { sdf: string }, name: string) {
    const next = await api<Project>(path + '/molecule/import', body)
    setCurrent(next)
    setLabel(next, name)
    resetSelection(next)
    setActive('ligand')
  }

  async function importSample(sample: SampleMolecule) {
    await run(() => importMolecule({ smiles: sample.smiles }, sample.name))
  }

  async function importProteinSample(sample: SampleProtein) {
    await run(async () => {
      const result = await fetch(sample.url)
      if (!result.ok) throw new Error('A estrutura ' + sample.name + ' não está disponível.')
      const next = await api<Project>(path + '/protein/import', {
        filename: sample.filename,
        content: await result.text(),
      })
      setCurrent(next)
      resetSelection(next)
      setActive('protein')
      setTab('notes')
    })
  }

  async function submitDialog(event: FormEvent) {
    event.preventDefault()
    const value = dialogValue.trim()
    if (!value) return
    await run(async () => {
      if (dialog === 'project') {
        const next = await api<Project>('/projects', { name: value })
        setProjects(current => [...current, next])
        setCurrent(next)
        resetSelection(next)
      } else {
        await importMolecule({ smiles: value }, 'Molécula importada')
      }
      setDialog(undefined)
    })
  }

  async function importFile(file?: File) {
    if (!file) return
    await run(async () => {
      const content = await file.text()
      const ext = file.name.split('.').pop()?.toLowerCase()
      if (ext === 'pdb' || ext === 'cif' || ext === 'mmcif') {
        const next = await api<Project>(path + '/protein/import', { filename: file.name, content })
        setCurrent(next)
        resetSelection(next)
        setActive('protein')
        setTab('notes')
      } else if (ext === 'sdf' || ext === 'mol') {
        await importMolecule({ sdf: content }, file.name)
      } else if (ext === 'smi' || ext === 'smiles') {
        await importMolecule({ smiles: content.trim().split(/\s+/)[0] }, file.name)
      } else {
        throw new Error('Escolha um arquivo SDF, MOL, SMI, PDB ou mmCIF.')
      }
      setDialog(undefined)
    })
  }

  function selectStructure(kind: 'ligand' | 'protein') {
    setActive(kind)
    setPick(null)
    setResidue(undefined)
    if (kind === 'protein' && tab === 'edit') setTab('notes')
  }

  function handlePick(value: ViewerPick | null) {
    setPick(value)
    if (!value) setResidue(undefined)
    if (value?.kind === 'atom') {
      setAtom(value.id)
      if (value.id === target) setTarget('')
    } else if (value?.kind === 'bond' && value.atomIds?.length === 2) {
      setAtom(value.atomIds[0])
      setTarget(value.atomIds[1])
    } else if (value?.kind === 'residue') {
      const selected = protein?.residues.find(item => value.id === [item.chain, item.residue].join(':'))
      if (selected) setResidue(selected)
    }
  }

  function handleSelectAtom(atomId: string) {
    const selected = molecule?.atoms.find(item => item.id === atomId)
    if (selected) handlePick({ kind: 'atom', id: selected.id, label: selected.element + ' · átomo ' + selected.id })
    else { setAtom(''); setPick(null) }
  }

  function handleSelectResidue(residueKey: string) {
    setResidue(protein?.residues.find(item => [item.chain, item.residue].join(':') === residueKey))
  }

  async function requestPreview(event: FormEvent) {
    event.preventDefault()
    const edit: Record<string, unknown> = { type: operation }
    if (operation.endsWith('_bond')) Object.assign(edit, { source: atom, target, order: bondOrder })
    else if (operation === 'add_atom') Object.assign(edit, { element, ...(atom && { attach_to: atom, order: bondOrder }) })
    else Object.assign(edit, { atom_id: atom, ...(operation === 'set_element' && { element }), ...(operation === 'set_charge' && { charge }) })
    await run(async () => {
      setPreview(await api<Preview>(path + '/molecule/preview', {
        operations: [edit], base_revision_id: molecule?.revision_id ?? project?.current_revision_id,
      }))
      setComparison('overlay')
      setPick(null)
      setActive('ligand')
    })
  }

  async function applyPreview() {
    if (!preview) return
    await run(async () => {
      const next = await api<Project>(path + '/molecule/apply', { preview_id: preview.preview_id })
      setCurrent(next)
      resetSelection(next)
    })
  }

  async function toggleRevisionMessages(revisionId: string) {
    await run(async () => {
      setHistoryMessages(
        historyMessages?.id === revisionId
          ? undefined
          : { id: revisionId, items: await api<Message[]>(path + '/revisions/' + revisionId + '/messages') },
      )
    })
  }

  async function undoRevision() {
    await run(async () => {
      const next = await api<Project>(path + '/molecule/undo', {})
      setCurrent(next)
      resetSelection(next)
    })
  }

  async function sendChat(event: FormEvent) {
    event.preventDefault()
    if (!chat.trim()) return
    await run(async () => {
      const response = await api<ChatResult>(path + '/chat', {
        message: chat.trim(),
        view: active === 'protein' ? 'protein' : 'molecule',
        base_revision_id: project?.current_revision_id,
        selected_atom_ids: effectiveSelectedAtomIds,
        ...(currentEditContext && { edit_context: currentEditContext }),
        ...(active === 'protein' && residue && { selected_residue: { chain: residue.chain, residue: residue.residue } }),
      })
      setCurrent(response)
      setFallbackMessages([])
      const highlighted = response.molecule?.atoms.find(item => item.id === response.highlight_atom_id)
      if (highlighted) {
        handlePick({ kind: 'atom', id: highlighted.id, label: highlighted.element + ' · átomo ' + highlighted.id })
      }
      if (response.preview) {
        setPreview(response.preview)
        setComparison('overlay')
        setPick(null)
        setActive('ligand')
      }
      setChat('')
    })
  }

  async function askAssistantWhy(reason: string) {
    if (!project) return
    setTab('chat')
    setActive('ligand')
    setError('')
    const prompt = buildWhyInvalidPrompt(
      moleculeName,
      molecule,
      { operation, atom, target, element, bondOrder, charge },
      reason,
    )
    setBusy(true)
    try {
      const response = await api<ChatResult>(path + '/chat', {
        message: prompt,
        view: 'molecule',
        base_revision_id: project.current_revision_id,
        selected_atom_ids: effectiveSelectedAtomIds,
        ...(currentEditContext && { edit_context: currentEditContext }),
      })
      setCurrent(response)
      setFallbackMessages([])
      const highlighted = response.molecule?.atoms.find(item => item.id === response.highlight_atom_id)
      if (highlighted) {
        handlePick({ kind: 'atom', id: highlighted.id, label: highlighted.element + ' · átomo ' + highlighted.id })
      }
      if (response.preview) {
        setPreview(response.preview)
        setComparison('overlay')
        setPick(null)
        setActive('ligand')
      }
    } catch {
      const now = new Date().toISOString()
      const revisionId = project.current_revision_id ?? null
      const suggestion = !liveValidation.valid ? liveValidation.suggestion : undefined
      const atomsSituation = describeSelectedAtomsForUser(
        molecule,
        atom,
        operation.endsWith('_bond') ? target : undefined,
      )
      const localAnswer = [
        'Explicação didática (modo local — provedor de IA indisponível no momento):',
        reason,
        ...(atomsSituation ? [atomsSituation] : []),
        suggestion
          ? `Sugestão: ${suggestion}`
          : 'Sugestão: verifique a valência máxima dos átomos envolvidos (H=1, O=2, N=3, C=4) e as ligações diretas antes de tentar novamente.',
      ].join('\n\n')
      setFallbackMessages(current => [
        ...current,
        { role: 'user', content: prompt, created_at: now, revision_id: revisionId },
        { role: 'assistant', content: localAnswer, created_at: now, revision_id: revisionId },
      ])
    } finally {
      setBusy(false)
    }
  }

  async function saveNote(event: FormEvent) {
    event.preventDefault()
    if (!residue) return
    await run(async () => {
      setCurrent(await api<Project>(path + '/annotations', {
        chain: residue.chain, residue: residue.residue, protein_id: protein?.id, label: annotationLabel, note,
      }))
      setNote('')
      setAnnotationLabel('')
    })
  }

  function showDialog(kind: 'project' | 'import') {
    setError('')
    setDialogValue('')
    setDialog(kind)
  }

  return (
    <main className="app">
      <header className="app-header">
        <span className="brand-icon"><AtomIcon size={21} /></span>
        <strong className="brand">BioBench</strong>
        <span className="header-divider" />
        <FolderOpen size={15} />
        <select aria-label="Projeto ativo" value={project?.id ?? ''} disabled={busy || !project} onChange={event => void selectProject(event.target.value)}>
          {projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <button className="icon-button" aria-label="Novo projeto" title="Novo projeto" onClick={() => showDialog('project')} disabled={busy}><Plus size={16} /></button>
        <div className="header-spacer" />
        <button className="icon-button" aria-label="Alternar explorador" aria-pressed={leftOpen} title="Alternar explorador" onClick={() => setLeftOpen(!leftOpen)}><PanelLeft size={17} /></button>
        <button className="icon-button" aria-label="Alternar painel de ferramentas" aria-pressed={rightOpen} title="Alternar painel de ferramentas" onClick={() => setRightOpen(!rightOpen)}><PanelRight size={17} /></button>
        <span className="status"><i />{busy ? 'Processando' : error ? 'Verifique a operação' : 'Ambiente local'}</span>
      </header>
      <div className={'layout' + (!leftOpen ? ' left-closed' : '') + (!rightOpen ? ' right-closed' : '')}>
        {leftOpen && (
          <ExplorerSidebar
            hasProject={Boolean(project)}
            busy={busy}
            active={active}
            molecule={molecule}
            moleculeName={moleculeName}
            protein={protein}
            workspaceOpen={workspaceOpen}
            libraryOpen={libraryOpen}
            onToggleWorkspace={() => setWorkspaceOpen(!workspaceOpen)}
            onToggleLibrary={() => setLibraryOpen(!libraryOpen)}
            onSelectStructure={selectStructure}
            onImportSample={sample => void importSample(sample)}
            onImportProtein={sample => void importProteinSample(sample)}
            onOpenImport={() => showDialog('import')}
          />
        )}
        <section className="center">
          <div className="viewport-heading">
            <div className="breadcrumb"><Box size={17} /><span>Estrutura 3D</span>{activeName && <><ChevronRight size={14} /><strong>{activeName}</strong></>}</div>
            <div className="viewport-actions">
              <button className="icon-button" title="Diminuir zoom 3D (-)" aria-label="Diminuir zoom 3D" disabled={!activeName} onClick={() => zoomViewport('out')}><ZoomOut size={17} /></button>
              <button className="icon-button" title="Aumentar zoom 3D (+)" aria-label="Aumentar zoom 3D" disabled={!activeName} onClick={() => zoomViewport('in')}><ZoomIn size={17} /></button>
              {active === 'ligand' && molecule && <a className="icon-button download" href={'/api' + path + '/molecule/export?format=sdf'} download="ligante.sdf" title="Exportar ligante em SDF" aria-label="Exportar ligante em SDF"><Download size={17} /></a>}
              <button className={'icon-button ' + (atomicDetail ? 'pressed' : '')} title="Alternar detalhes atômicos da proteína" aria-label="Detalhes atômicos" aria-pressed={atomicDetail} disabled={active !== 'protein'} onClick={() => setAtomicDetail(!atomicDetail)}><AtomIcon size={17} /></button>
              <button className={'icon-button ' + (history ? 'pressed' : '')} aria-label="Histórico de revisões" aria-pressed={history} title="Histórico de revisões" onClick={() => setHistory(!history)}><History size={17} /></button>
            </div>
          </div>
          <div className="viewport">
            {activeName && (
              <Suspense fallback={<div className="viewport-empty" role="status">Carregando visualização 3D…</div>}>
                <Viewer
                  sdf={active === 'ligand' ? (showProposal ? preview?.molecule.molblock : molecule?.molblock) : null}
                  comparisonSdf={active === 'ligand' && showOverlay ? preview?.molecule.molblock : null}
                  atomIds={showProposal ? comparisonAtomIds : atomIds}
                  comparisonAtomIds={comparisonAtomIds}
                  highlightedAtomIds={highlightedAtomIds}
                  atomicDetail={atomicDetail}
                  proteinContent={active === 'protein' ? protein?.content : undefined}
                  proteinFormat={active === 'protein' ? (protein?.format === 'pdb' ? 'pdb' : 'cif') : undefined}
                  onPick={showProposal ? undefined : handlePick}
                />
              </Suspense>
            )}
            {!activeName && (
              <div className="viewport-empty">
                <Microscope size={35} />
                <h2>{busy ? 'Abrindo laboratório' : 'Nenhuma estrutura selecionada'}</h2>
                <p>Escolha uma estrutura na biblioteca ou importe um arquivo.</p>
              </div>
            )}
            {history && (
              <HistoryOverlay
                project={project}
                busy={busy}
                hasParent={Boolean(currentRevision?.parent_id)}
                historyMessages={historyMessages}
                onClose={() => setHistory(false)}
                onToggleMessages={revisionId => void toggleRevisionMessages(revisionId)}
                onUndo={() => void undoRevision()}
              />
            )}
            {preview && active === 'ligand' && (
              <PreviewBar
                preview={preview}
                comparison={comparison}
                busy={busy}
                onChangeComparison={mode => { setComparison(mode); setPick(null) }}
                onDiscard={() => { setPreview(undefined); setComparison('overlay') }}
                onApply={() => void applyPreview()}
              />
            )}
          </div>
          <ViewportStatus active={active} molecule={molecule} protein={protein} pick={pick} />
        </section>
        {rightOpen && (
          <InspectorPanel
            tab={tab}
            active={active}
            activeName={activeName}
            currentRevision={currentRevision}
            project={project}
            molecule={molecule}
            protein={protein}
            messages={messages}
            pick={pick}
            error={error}
            busy={busy}
            chat={chat}
            chatEnd={chatEnd}
            operation={operation}
            atom={atom}
            target={target}
            element={element}
            charge={charge}
            bondOrder={bondOrder}
            residue={residue}
            annotationLabel={annotationLabel}
            note={note}
            liveIssue={liveIssue}
            onSelectTab={setTab}
            onClearError={() => setError('')}
            onChangeChat={setChat}
            onSendChat={event => void sendChat(event)}
            onChangeOperation={setOperation}
            onSelectAtom={handleSelectAtom}
            onChangeTarget={setTarget}
            onChangeElement={setElement}
            onChangeCharge={setCharge}
            onChangeBondOrder={setBondOrder}
            onRequestPreview={event => void requestPreview(event)}
            onSelectResidue={handleSelectResidue}
            onChangeAnnotationLabel={setAnnotationLabel}
            onChangeNote={setNote}
            onSaveNote={event => void saveNote(event)}
            onAskAssistantWhy={reason => void askAssistantWhy(reason)}
            onCycleAtom={cycleAtom}
          />
        )}
      </div>
      <input hidden type="file" accept=".sdf,.mol,.smi,.smiles,.pdb,.cif,.mmcif" ref={upload} onChange={event => { void importFile(event.currentTarget.files?.[0]); event.currentTarget.value = '' }} />
      {dialog && (
        <ProjectDialog
          dialog={dialog}
          value={dialogValue}
          busy={busy}
          error={error}
          onChangeValue={setDialogValue}
          onSubmit={event => void submitDialog(event)}
          onChooseFile={() => upload.current?.click()}
          onClose={() => setDialog(undefined)}
        />
      )}
    </main>
  )
}
