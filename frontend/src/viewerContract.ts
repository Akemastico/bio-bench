import type { ViewerPick } from './Viewer'

export type { ViewerPick } from './Viewer'

/**
 * Contrato de integração do visualizador 3D gerenciado exclusivamente pelo agente Astra.
 * Outros agentes devem consumir apenas esta interface (e `ViewerPick`) sem modificar `Viewer.tsx`.
 */
export interface AstraViewerBoundaryProps {
  /** Bloco MOL/SDF da estrutura principal do ligante ou prévia em modo proposta. */
  sdf?: string | null
  /** Bloco MOL/SDF da prévia sobreposta em modo de comparação `overlay`. */
  comparisonSdf?: string | null
  /** URL opcional de proteína a carregar via fetch no visualizador. */
  proteinUrl?: string | null
  /** Conteúdo textual bruto (PDB ou mmCIF) da proteína ativa. */
  proteinContent?: string | null
  /** Formato estrutural da proteína fornecida em `proteinContent`. */
  proteinFormat?: 'pdb' | 'cif' | 'mmcif'
  /** Exibe representação atômica adicional sobre o cartoon da proteína quando ativo. */
  atomicDetail?: boolean
  /** Lista ordenada de IDs persistentes dos átomos da estrutura principal. */
  atomIds?: readonly string[]
  /** Lista ordenada de IDs persistentes dos átomos da estrutura de comparação. */
  comparisonAtomIds?: readonly string[]
  /** IDs de átomos a destacar visualmente na cena do ligante. */
  highlightedAtomIds?: readonly string[]
  /** Callback disparado quando o usuário seleciona átomo, ligação ou resíduo no canvas 3D. */
  onPick?: (pick: ViewerPick | null) => void
}
