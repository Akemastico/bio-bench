import { Check, CircleHelp, X } from 'lucide-react'
import type { Message, Molecule, Preview, Project, Structure } from '../api'
import type { ViewerPick } from '../viewerContract'

const revisionActionLabels: Record<string, string> = {
  import: 'Importação',
  edit: 'Edição',
  apply: 'Edição',
  undo: 'Desfazer',
}

interface HistoryOverlayProps {
  project?: Project
  busy: boolean
  hasParent: boolean
  historyMessages?: { id: string; items: Message[] }
  onClose: () => void
  onToggleMessages: (revisionId: string) => void
  onUndo: () => void
}

/** Painel flutuante com a linha do tempo de revisões moleculares e conversas associadas. */
export function HistoryOverlay({
  project,
  busy,
  hasParent,
  historyMessages,
  onClose,
  onToggleMessages,
  onUndo,
}: HistoryOverlayProps) {
  return (
    <div className="history">
      <div className="panel-heading">
        Revisões{' '}
        <button className="icon-button" title="Fechar revisões" aria-label="Fechar revisões" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      {project?.revisions.map(revision => (
        <div className="revision" key={revision.id}>
          <strong>{revisionActionLabels[revision.action] ?? revision.action}</strong>
          <code>{revision.smiles}</code>
          <small>
            {new Date(revision.created_at).toLocaleString('pt-BR')}
            {revision.id === project.current_revision_id && ' · Atual'}
          </small>
          <button className="outline" disabled={busy} onClick={() => onToggleMessages(revision.id)}>
            {historyMessages?.id === revision.id ? 'Ocultar conversa' : 'Ver conversa'}
          </button>
          {historyMessages?.id === revision.id &&
            (historyMessages.items.length ? (
              historyMessages.items.map((message, index) => (
                <article className={'message ' + message.role} key={index}>
                  <strong>{message.role === 'user' ? 'Você' : 'Assistente'}</strong>
                  <p>{message.content}</p>
                </article>
              ))
            ) : (
              <small>Sem mensagens nesta revisão.</small>
            ))}
        </div>
      ))}
      {!project?.revisions.length && <p className="empty-list">Nenhuma revisão disponível.</p>}
      <button className="outline" disabled={busy || !hasParent} onClick={onUndo}>
        Desfazer última alteração
      </button>
    </div>
  )
}

interface PreviewBarProps {
  preview: Preview
  comparison: 'overlay' | 'original' | 'proposal'
  busy: boolean
  onChangeComparison: (mode: 'overlay' | 'original' | 'proposal') => void
  onDiscard: () => void
  onApply: () => void
}

/** Barra inferior da viewport 3D para comparar, descartar ou aplicar uma prévia de edição. */
export function PreviewBar({
  preview,
  comparison,
  busy,
  onChangeComparison,
  onDiscard,
  onApply,
}: PreviewBarProps) {
  return (
    <div className="preview">
      <div>
        <strong>Prévia da alteração</strong>
        {preview.warnings.map(warning => (
          <p key={warning}>{warning}</p>
        ))}
      </div>
      <select
        aria-label="Comparação de estruturas"
        value={comparison}
        onChange={event => onChangeComparison(event.target.value as 'overlay' | 'original' | 'proposal')}
      >
        <option value="overlay">Sobrepor</option>
        <option value="original">Original</option>
        <option value="proposal">Proposta</option>
      </select>
      <button className="outline" disabled={busy} onClick={onDiscard}>
        Descartar
      </button>
      <button className="primary" disabled={busy} onClick={onApply}>
        <Check size={15} /> Aplicar
      </button>
    </div>
  )
}

interface ViewportStatusProps {
  active: 'ligand' | 'protein'
  molecule?: Molecule | null
  protein?: Structure | null
  pick: ViewerPick | null
}

/** Barra de status abaixo da viewport com contadores estruturais e seleção atual. */
export function ViewportStatus({ active, molecule, protein, pick }: ViewportStatusProps) {
  return (
    <div className="viewport-status">
      {active === 'ligand' && molecule && (
        <>
          <span>{molecule.atoms.length} átomos</span>
          <span>{molecule.bonds.length} ligações</span>
        </>
      )}
      {active === 'protein' && protein && <span>{protein.residues.length} resíduos</span>}
      {pick && <span className="selection">{pick.label}</span>}
      <span className="viewport-hint">
        <CircleHelp size={13} /> Arraste para girar · Role para ampliar
      </span>
    </div>
  )
}
