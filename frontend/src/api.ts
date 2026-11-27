export interface Atom { id: string; element: string; x: number; y: number; z: number; charge: number }
export interface Molecule {
  smiles: string
  molblock: string
  atoms: Atom[]
  bonds: { source: string; target: string; order: number }[]
  revision_id: string
}
export interface Residue { chain: string; residue: string; name?: string }
export interface Structure { id: string; filename: string; content: string; format: string; residues: Residue[] }
export interface Message { role: string; content: string; created_at: string; revision_id: string | null }
export interface Project {
  id: string
  name: string
  molecule?: Molecule | null
  protein?: Structure | null
  current_revision_id: string | null
  revisions: { id: string; parent_id: string | null; action: string; created_at: string; smiles: string }[]
  annotations: (Residue & { label: string; note: string; id?: string })[]
  messages: Message[]
  protein_messages?: Message[]
}
export interface Preview { molecule: Molecule; warnings: string[]; preview_id: string }

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch('/api' + path, body === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => undefined)
  if (!response.ok || data === undefined) {
    const detail = data?.detail ?? data?.error
    const validationMessage = Array.isArray(detail) ? detail.map(item => item.msg).join(' · ') : detail?.message
    throw new Error(typeof detail === 'string' ? detail : validationMessage || 'O servidor não conseguiu concluir a operação.')
  }
  return data
}
