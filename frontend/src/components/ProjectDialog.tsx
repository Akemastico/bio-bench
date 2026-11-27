import type { FormEvent } from 'react'
import { Upload, X } from 'lucide-react'

interface ProjectDialogProps {
  dialog: 'project' | 'import'
  value: string
  busy: boolean
  error: string
  onChangeValue: (value: string) => void
  onSubmit: (event: FormEvent) => void
  onChooseFile: () => void
  onClose: () => void
}

/** Diálogo modal para criação de novo projeto ou importação por SMILES/arquivo. */
export default function ProjectDialog({
  dialog,
  value,
  busy,
  error,
  onChangeValue,
  onSubmit,
  onChooseFile,
  onClose,
}: ProjectDialogProps) {
  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        className="modal"
        onClick={event => event.stopPropagation()}
      >
        <div className="panel-heading">
          <h2 id="dialog-title">{dialog === 'project' ? 'Novo projeto' : 'Importar estrutura'}</h2>
          <button className="icon-button" aria-label="Fechar" disabled={busy} onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <form onSubmit={onSubmit}>
          <label>
            {dialog === 'project' ? 'Nome do projeto' : 'SMILES'}
            <input
              autoFocus
              maxLength={dialog === 'project' ? 100 : 5000}
              value={value}
              onChange={event => onChangeValue(event.target.value)}
              placeholder={dialog === 'project' ? 'Meu projeto' : 'CCO'}
            />
          </label>
          {dialog === 'import' && (
            <button className="outline" type="button" disabled={busy} onClick={onChooseFile}>
              <Upload size={15} /> Escolher arquivo SDF, MOL, SMI, PDB ou mmCIF
            </button>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy || !value.trim()}>
            {dialog === 'project' ? 'Criar projeto' : 'Importar SMILES'}
          </button>
        </form>
      </section>
    </div>
  )
}
