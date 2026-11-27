import { useState } from 'react'
import { ChevronDown, ChevronRight, FlaskConical, Layers3, Plus, Upload } from 'lucide-react'
import type { Molecule, Structure } from '../api'
import {
  moleculeCategories,
  proteinSamples,
  samples,
  type MoleculeCategory,
  type SampleMolecule,
  type SampleProtein,
} from '../constants'

type LibraryCategory = 'all' | MoleculeCategory | 'Proteínas'

interface ExplorerSidebarProps {
  hasProject: boolean
  busy: boolean
  active: 'ligand' | 'protein'
  molecule?: Molecule | null
  moleculeName?: string
  protein?: Structure | null
  workspaceOpen: boolean
  libraryOpen: boolean
  onToggleWorkspace: () => void
  onToggleLibrary: () => void
  onSelectStructure: (kind: 'ligand' | 'protein') => void
  onImportSample: (sample: SampleMolecule) => void
  onImportProtein: (protein: SampleProtein) => void
  onOpenImport: () => void
}

/** Barra lateral esquerda com estruturas do projeto ativo e biblioteca didática. */
export default function ExplorerSidebar({
  hasProject,
  busy,
  active,
  molecule,
  moleculeName,
  protein,
  workspaceOpen,
  libraryOpen,
  onToggleWorkspace,
  onToggleLibrary,
  onSelectStructure,
  onImportSample,
  onImportProtein,
  onOpenImport,
}: ExplorerSidebarProps) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<LibraryCategory>('all')

  const normalizedQuery = query.trim().toLowerCase()
  const filteredSamples =
    category === 'Proteínas'
      ? []
      : samples.filter(sample => {
          if (category !== 'all' && sample.category !== category) return false
          if (!normalizedQuery) return true
          return (
            sample.name.toLowerCase().includes(normalizedQuery) ||
            sample.formula.toLowerCase().includes(normalizedQuery) ||
            sample.category.toLowerCase().includes(normalizedQuery)
          )
        })
  const filteredProteins =
    category !== 'all' && category !== 'Proteínas'
      ? []
      : proteinSamples.filter(proteinSample => {
          if (!normalizedQuery) return true
          return (
            proteinSample.name.toLowerCase().includes(normalizedQuery) ||
            proteinSample.pdbId.toLowerCase().includes(normalizedQuery)
          )
        })

  return (
    <aside className="library">
      <div className="panel-heading">
        <span>EXPLORADOR</span>
        <button
          className="icon-button"
          title="Importar estrutura"
          aria-label="Importar estrutura"
          disabled={!hasProject || busy}
          onClick={onOpenImport}
        >
          <Plus size={16} />
        </button>
      </div>
      <button className="section-title" onClick={onToggleWorkspace}>
        {workspaceOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />} Projeto
      </button>
      {workspaceOpen && (
        <div className="structure-list">
          {molecule && (
            <button className={active === 'ligand' ? 'selected' : ''} onClick={() => onSelectStructure('ligand')}>
              <FlaskConical size={16} />
              <span>{moleculeName}</span>
              <small>Ligante</small>
            </button>
          )}
          {protein && (
            <button className={active === 'protein' ? 'selected' : ''} onClick={() => onSelectStructure('protein')}>
              <Layers3 size={16} />
              <span>{protein.filename}</span>
              <small>Proteína</small>
            </button>
          )}
          {!molecule && !protein && <p className="empty-list">Nenhuma estrutura importada.</p>}
        </div>
      )}
      <button className="section-title" onClick={onToggleLibrary}>
        {libraryOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />} Biblioteca
      </button>
      {libraryOpen && (
        <div className="structure-list">
          <div className="library-filters">
            <input
              type="search"
              aria-label="Filtrar biblioteca"
              placeholder="Filtrar modelos 3D…"
              value={query}
              onChange={event => setQuery(event.target.value)}
            />
            <select
              aria-label="Categoria da biblioteca"
              value={category}
              onChange={event => setCategory(event.target.value as LibraryCategory)}
            >
              <option value="all">Todas as categorias</option>
              {moleculeCategories.map(item => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
              <option value="Proteínas">Proteínas</option>
            </select>
          </div>
          {filteredSamples.map(sample => (
            <button
              key={sample.name}
              disabled={!hasProject || busy}
              onClick={() => onImportSample(sample)}
              title={`${sample.category} · ${sample.smiles}`}
            >
              <FlaskConical size={15} />
              <span>{sample.name}</span>
              <small>{sample.formula}</small>
            </button>
          ))}
          {filteredProteins.map(proteinSample => (
            <button
              key={proteinSample.pdbId}
              disabled={!hasProject || busy}
              onClick={() => onImportProtein(proteinSample)}
              title={`${proteinSample.pdbId} · ${proteinSample.residuesCount} resíduos`}
            >
              <Layers3 size={15} />
              <span>{proteinSample.name}</span>
              <small>Proteína</small>
            </button>
          ))}
          {filteredSamples.length === 0 && filteredProteins.length === 0 && (
            <p className="empty-list">Nenhum modelo encontrado.</p>
          )}
        </div>
      )}
      <button className="outline import-button" onClick={onOpenImport} disabled={!hasProject || busy}>
        <Upload size={15} /> Importar estrutura
      </button>
    </aside>
  )
}
