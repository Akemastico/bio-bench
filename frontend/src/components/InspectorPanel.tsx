import type { FormEvent, RefObject } from 'react'
import { Layers3, MessageSquare, PencilLine, Send, X } from 'lucide-react'
import type { Message, Molecule, Project, Residue, Structure } from '../api'
import { editableElements, operationLabels, type Operation, type RevisionSummary, type Tab } from '../constants'
import type { ViewerPick } from '../viewerContract'

interface InspectorPanelProps {
  tab: Tab
  active: 'ligand' | 'protein'
  activeName?: string | null
  currentRevision?: RevisionSummary
  project?: Project
  molecule?: Molecule | null
  protein?: Structure | null
  messages?: Message[]
  pick: ViewerPick | null
  error: string
  busy: boolean
  chat: string
  chatEnd: RefObject<HTMLDivElement>
  operation: Operation
  atom: string
  target: string
  element: string
  charge: number
  bondOrder: number
  residue?: Residue
  annotationLabel: string
  note: string
  liveIssue?: { reason: string; suggestion?: string } | null
  onSelectTab: (tab: Tab) => void
  onClearError: () => void
  onChangeChat: (value: string) => void
  onSendChat: (event: FormEvent) => void
  onChangeOperation: (operation: Operation) => void
  onSelectAtom: (atomId: string) => void
  onChangeTarget: (atomId: string) => void
  onChangeElement: (element: string) => void
  onChangeCharge: (charge: number) => void
  onChangeBondOrder: (order: number) => void
  onRequestPreview: (event: FormEvent) => void
  onSelectResidue: (residueKey: string) => void
  onChangeAnnotationLabel: (label: string) => void
  onChangeNote: (note: string) => void
  onSaveNote: (event: FormEvent) => void
  onAskAssistantWhy: (reason: string) => void
  onCycleAtom: (direction: -1 | 1) => void
}

/** Painel inspetor à direita com as abas Assistente, Editar e Anotações. */
export default function InspectorPanel({
  tab,
  active,
  activeName,
  currentRevision,
  project,
  molecule,
  protein,
  messages,
  pick,
  error,
  busy,
  chat,
  chatEnd,
  operation,
  atom,
  target,
  element,
  charge,
  bondOrder,
  residue,
  annotationLabel,
  note,
  liveIssue,
  onSelectTab,
  onClearError,
  onChangeChat,
  onSendChat,
  onChangeOperation,
  onSelectAtom,
  onChangeTarget,
  onChangeElement,
  onChangeCharge,
  onChangeBondOrder,
  onRequestPreview,
  onSelectResidue,
  onChangeAnnotationLabel,
  onChangeNote,
  onSaveNote,
  onAskAssistantWhy,
  onCycleAtom,
}: InspectorPanelProps) {
  return (
    <aside className="inspector">
      <div className="tabs" aria-label="Ferramentas">
        <button className={tab === 'chat' ? 'on' : ''} aria-pressed={tab === 'chat'} onClick={() => onSelectTab('chat')}>
          <MessageSquare size={15} /> Assistente
        </button>
        <button className={tab === 'edit' ? 'on' : ''} aria-pressed={tab === 'edit'} onClick={() => onSelectTab('edit')}>
          <PencilLine size={15} /> Editar
        </button>
        <button className={tab === 'notes' ? 'on' : ''} aria-pressed={tab === 'notes'} onClick={() => onSelectTab('notes')}>
          <Layers3 size={15} /> Anotações
        </button>
      </div>
      {error && (
        <div role="alert" className="error">
          <div className="error-header">
            <span>{error}</span>
            <button type="button" className="icon-button" aria-label="Dispensar erro" onClick={onClearError}>
              <X size={14} />
            </button>
          </div>
          {molecule && (
            <button type="button" className="outline ask-why-button" onClick={() => onAskAssistantWhy(error)}>
              Perguntar ao assistente o motivo
            </button>
          )}
        </div>
      )}
      {tab === 'chat' && (
        <>
          {activeName && (
            <p className="chat-context">
              {activeName}
              {active === 'ligand' && currentRevision && (
                <span title={currentRevision.id}> · Revisão {currentRevision.id.slice(0, 8)}</span>
              )}
            </p>
          )}
          <div className="messages">
            {!messages?.length && (
              <div className="welcome">
                <span className="brand-icon">
                  <MessageSquare size={18} />
                </span>
                <h2>Assistente molecular</h2>
                <p>Consulte a estrutura ativa ou solicite uma prévia de edição do ligante.</p>
                <div className="prompts">
                  {['Descreva a molécula', 'Liste os átomos selecionados'].map(prompt => (
                    <button className="outline" key={prompt} onClick={() => onChangeChat(prompt)}>
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages?.map((message, index) => (
              <article className={'message ' + message.role} key={index}>
                <strong>{message.role === 'user' ? 'Você' : 'Assistente'}</strong>
                <p>{message.content}</p>
              </article>
            ))}
            <div ref={chatEnd} />
          </div>
          <form className="composer" onSubmit={onSendChat}>
            {pick && <span className="selection">{pick.label}</span>}
            <textarea
              aria-label="Mensagem para o assistente"
              placeholder="Pergunte sobre a estrutura…"
              maxLength={2000}
              value={chat}
              onChange={event => onChangeChat(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  if (!busy && project) onSendChat(event)
                }
              }}
            />
            <button
              className="primary"
              title="Enviar mensagem"
              aria-label="Enviar mensagem"
              disabled={!project || busy || !chat.trim()}
            >
              <Send size={16} />
            </button>
          </form>
        </>
      )}
      {tab === 'edit' && (
        <div className="inspector-content">
          <h2>Editar ligante</h2>
          {molecule ? (
            <>
              <div className="quick-edit-bar">
                <button
                  type="button"
                  className={'outline' + (operation === 'add_atom' ? ' active' : '')}
                  disabled={busy}
                  onClick={() => onChangeOperation('add_atom')}
                >
                  + Adicionar átomo
                </button>
                <button
                  type="button"
                  className={'outline' + (operation === 'remove_atom' ? ' active' : '')}
                  disabled={busy}
                  onClick={() => onChangeOperation('remove_atom')}
                >
                  - Remover átomo
                </button>
                <button type="button" className="outline" disabled={busy} onClick={() => onCycleAtom(-1)}>
                  ◀ Átomo anterior
                </button>
                <button type="button" className="outline" disabled={busy} onClick={() => onCycleAtom(1)}>
                  Próximo átomo ▶
                </button>
              </div>
              <form onSubmit={onRequestPreview}>
                <label>
                  Operação
                  <select value={operation} onChange={event => onChangeOperation(event.target.value as Operation)}>
                    {Object.entries(operationLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {operation === 'add_atom' ? 'Conectar ao átomo' : 'Átomo'}
                  <select required={operation !== 'add_atom'} value={atom} onChange={event => onSelectAtom(event.target.value)}>
                    <option value="">{operation === 'add_atom' ? 'Sem conexão' : 'Selecione um átomo'}</option>
                    {molecule.atoms.map(item => (
                      <option key={item.id} value={item.id}>
                        {item.element} · {item.id}
                      </option>
                    ))}
                  </select>
                </label>
                {operation.endsWith('_bond') && (
                  <label>
                    Segundo átomo
                    <select required value={target} onChange={event => onChangeTarget(event.target.value)}>
                      <option value="">Selecione um átomo</option>
                      {molecule.atoms
                        .filter(item => item.id !== atom)
                        .map(item => (
                          <option key={item.id} value={item.id}>
                            {item.element} · {item.id}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                {(operation === 'set_element' || operation === 'add_atom') && (
                  <label>
                    Elemento
                    <select value={element} onChange={event => onChangeElement(event.target.value)}>
                      {editableElements.map(symbol => (
                        <option key={symbol}>{symbol}</option>
                      ))}
                    </select>
                  </label>
                )}
                {operation === 'set_charge' && (
                  <>
                    <label>
                      Carga formal
                      <input
                        type="number"
                        min={-3}
                        max={3}
                        value={charge}
                        onChange={event => onChangeCharge(Number(event.target.value))}
                        required
                      />
                    </label>
                    <div className="stepper-row">
                      <button
                        type="button"
                        className="stepper-btn"
                        aria-label="Diminuir carga formal"
                        disabled={busy || charge <= -3}
                        onClick={() => onChangeCharge(Math.max(-3, charge - 1))}
                      >
                        -
                      </button>
                      <button
                        type="button"
                        className="stepper-btn"
                        aria-label="Aumentar carga formal"
                        disabled={busy || charge >= 3}
                        onClick={() => onChangeCharge(Math.min(3, charge + 1))}
                      >
                        +
                      </button>
                    </div>
                  </>
                )}
                {['add_atom', 'add_bond', 'set_bond'].includes(operation) && (
                  <>
                    <label>
                      Ordem da ligação
                      <select value={bondOrder} onChange={event => onChangeBondOrder(Number(event.target.value))}>
                        {[1, 2, 3].map(order => (
                          <option key={order} value={order}>
                            {order}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="stepper-row">
                      <button
                        type="button"
                        className="stepper-btn"
                        aria-label="Diminuir ordem da ligação"
                        disabled={busy || bondOrder <= 1}
                        onClick={() => onChangeBondOrder(Math.max(1, bondOrder - 1))}
                      >
                        -
                      </button>
                      {[1, 2, 3].map(order => (
                        <button
                          key={order}
                          type="button"
                          className={'stepper-btn' + (bondOrder === order ? ' active' : '')}
                          aria-pressed={bondOrder === order}
                          disabled={busy}
                          onClick={() => onChangeBondOrder(order)}
                        >
                          {order}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="stepper-btn"
                        aria-label="Aumentar ordem da ligação"
                        disabled={busy || bondOrder >= 3}
                        onClick={() => onChangeBondOrder(Math.min(3, bondOrder + 1))}
                      >
                        +
                      </button>
                    </div>
                  </>
                )}
                {liveIssue && (
                  <div className="live-validation" role="status">
                    <strong>Edição inválida em tempo real</strong>
                    <p>{liveIssue.reason}</p>
                    {liveIssue.suggestion && <p className="live-suggestion">{liveIssue.suggestion}</p>}
                    <button
                      type="button"
                      className="outline ask-why-button"
                      onClick={() => onAskAssistantWhy(liveIssue.reason)}
                    >
                      Perguntar ao assistente o motivo
                    </button>
                  </div>
                )}
                <button className="primary" disabled={busy}>
                  Gerar prévia
                </button>
                <p className="keyboard-shortcuts-hint">
                  Atalhos: + / - zoom 3D · [ / ] trocar átomo · 1 / 2 / 3 ordem · ↑ / ↓ carga
                </p>
              </form>
            </>
          ) : (
            <p>Importe um ligante para iniciar a edição.</p>
          )}
        </div>
      )}
      {tab === 'notes' && (
        <div className="inspector-content">
          <h2>Anotações de proteína</h2>
          {protein ? (
            <form onSubmit={onSaveNote}>
              <label>
                Resíduo
                <select
                  value={residue ? [residue.chain, residue.residue].join(':') : ''}
                  required
                  onChange={event => onSelectResidue(event.target.value)}
                >
                  <option value="">Selecione um resíduo</option>
                  {protein.residues.map(item => (
                    <option key={[item.chain, item.residue].join(':')} value={[item.chain, item.residue].join(':')}>
                      {item.chain} · {item.name} {item.residue}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Título
                <input
                  maxLength={100}
                  value={annotationLabel}
                  onChange={event => onChangeAnnotationLabel(event.target.value)}
                  required
                />
              </label>
              <label>
                Observação
                <textarea maxLength={2000} value={note} onChange={event => onChangeNote(event.target.value)} />
              </label>
              <button className="primary" disabled={busy}>
                Salvar anotação
              </button>
            </form>
          ) : (
            <p>Importe uma proteína ou carregue a mioglobina da biblioteca.</p>
          )}
          {project?.annotations.map((item, index) => (
            <article className="annotation" key={item.id ?? index}>
              <strong>{item.label}</strong>
              <small>
                Cadeia {item.chain} · Resíduo {item.residue}
              </small>
              {item.note && <p>{item.note}</p>}
            </article>
          ))}
        </div>
      )}
    </aside>
  )
}
