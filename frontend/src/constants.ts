import type { Preview, Project } from './api'

export type MoleculeCategory =
  | 'Fármacos'
  | 'Metabolismo'
  | 'Aminoácidos'
  | 'Ácidos Nucleicos & Neuro'

export const moleculeCategories = [
  'Fármacos',
  'Metabolismo',
  'Aminoácidos',
  'Ácidos Nucleicos & Neuro',
] as const satisfies readonly MoleculeCategory[]

export interface SampleMolecule {
  name: string
  smiles: string
  formula: string
  category: MoleculeCategory
}

export const samples: SampleMolecule[] = [
  { name: 'Cafeína', smiles: 'Cn1c(=O)c2c(ncn2C)n(C)c1=O', formula: 'C₈H₁₀N₄O₂', category: 'Fármacos' },
  { name: 'Aspirina', smiles: 'CC(=O)Oc1ccccc1C(=O)O', formula: 'C₉H₈O₄', category: 'Fármacos' },
  { name: 'Etanol', smiles: 'CCO', formula: 'C₂H₆O', category: 'Fármacos' },
  { name: 'Paracetamol', smiles: 'CC(=O)Nc1ccc(O)cc1', formula: 'C₈H₉NO₂', category: 'Fármacos' },
  { name: 'Ibuprofeno', smiles: 'CC(C)Cc1ccc(C(C)C(=O)O)cc1', formula: 'C₁₃H₁₈O₂', category: 'Fármacos' },
  {
    name: 'Penicilina G',
    smiles: 'CC1(C)S[C@@H]2[C@H](NC(=O)Cc3ccccc3)C(=O)N2[C@@H]1C(=O)O',
    formula: 'C₁₆H₁₈N₂O₄S',
    category: 'Fármacos',
  },
  {
    name: 'Glicose',
    smiles: 'OC[C@H]1O[C@@H](O)[C@H](O)[C@@H](O)[C@@H]1O',
    formula: 'C₆H₁₂O₆',
    category: 'Metabolismo',
  },
  { name: 'Piruvato', smiles: 'CC(=O)C(=O)O', formula: 'C₃H₄O₃', category: 'Metabolismo' },
  { name: 'Lactato', smiles: 'C[C@H](O)C(=O)O', formula: 'C₃H₆O₃', category: 'Metabolismo' },
  { name: 'Ácido Cítrico', smiles: 'O=C(O)CC(O)(CC(=O)O)C(=O)O', formula: 'C₆H₈O₇', category: 'Metabolismo' },
  {
    name: 'ATP',
    smiles: 'Nc1ncnc2c1ncn2[C@@H]1O[C@H](COP(=O)(O)OP(=O)(O)OP(=O)(O)O)[C@@H](O)[C@H]1O',
    formula: 'C₁₀H₁₆N₅O₁₃P₃',
    category: 'Metabolismo',
  },
  { name: 'Vitamina C', smiles: 'O=C1O[C@H]([C@@H](O)CO)C(O)=C1O', formula: 'C₆H₈O₆', category: 'Metabolismo' },
  { name: 'L-Alanina', smiles: 'C[C@H](N)C(=O)O', formula: 'C₃H₇NO₂', category: 'Aminoácidos' },
  { name: 'L-Cisteína', smiles: 'N[C@@H](CS)C(=O)O', formula: 'C₃H₇NO₂S', category: 'Aminoácidos' },
  { name: 'L-Histidina', smiles: 'N[C@@H](Cc1c[nH]cn1)C(=O)O', formula: 'C₆H₉N₃O₂', category: 'Aminoácidos' },
  { name: 'L-Triptofano', smiles: 'N[C@@H](Cc1c[nH]c2ccccc12)C(=O)O', formula: 'C₁₁H₁₂N₂O₂', category: 'Aminoácidos' },
  {
    name: 'Glutationa',
    smiles: 'N[C@@H](CCC(=O)N[C@@H](CS)C(=O)NCC(=O)O)C(=O)O',
    formula: 'C₁₀H₁₇N₃O₆S',
    category: 'Aminoácidos',
  },
  { name: 'Adenina', smiles: 'Nc1ncnc2[nH]cnc12', formula: 'C₅H₅N₅', category: 'Ácidos Nucleicos & Neuro' },
  { name: 'Dopamina', smiles: 'NCCc1ccc(O)c(O)c1', formula: 'C₈H₁₁NO₂', category: 'Ácidos Nucleicos & Neuro' },
  { name: 'Serotonina', smiles: 'NCCc1c[nH]c2ccc(O)cc12', formula: 'C₁₀H₁₂N₂O', category: 'Ácidos Nucleicos & Neuro' },
]

export interface SampleProtein {
  name: string
  filename: string
  url: string
  pdbId: string
  residuesCount: number
}

export const proteinSamples: SampleProtein[] = [
  { name: 'Mioglobina', filename: 'Mioglobina.cif', url: '/myoglobin.cif', pdbId: '1MBN', residuesCount: 153 },
  { name: 'Crambina', filename: 'Crambina.pdb', url: '/proteins/crambin.pdb', pdbId: '1CRN', residuesCount: 46 },
  { name: 'Ubiquitina', filename: 'Ubiquitina.pdb', url: '/proteins/ubiquitin.pdb', pdbId: '1UBQ', residuesCount: 76 },
  { name: 'Insulina', filename: 'Insulina.pdb', url: '/proteins/insulin.pdb', pdbId: '1ZNI', residuesCount: 102 },
  { name: 'Lisozima', filename: 'Lisozima.pdb', url: '/proteins/lysozyme.pdb', pdbId: '2LYZ', residuesCount: 129 },
]

export const editableElements = ['H', 'B', 'C', 'N', 'O', 'F', 'Si', 'P', 'S', 'Cl', 'Br', 'I']

export const operationLabels = {
  set_element: 'Trocar elemento',
  set_charge: 'Definir carga',
  add_atom: 'Adicionar átomo',
  remove_atom: 'Remover átomo',
  add_bond: 'Adicionar ligação',
  set_bond: 'Alterar ligação',
  remove_bond: 'Remover ligação',
} as const

export type Operation = keyof typeof operationLabels
export type Tab = 'chat' | 'edit' | 'notes'
export type ProjectSummary = Pick<Project, 'id' | 'name'>
export type RevisionSummary = Project['revisions'][number]
export type ChatResult = Project & { preview?: Preview; highlight_atom_id?: string }

export const activeProjectKey = 'biobench-project'
export const labelsKey = 'biobench-molecule-labels'

/** Lê rótulos salvos localmente para moléculas importadas e da biblioteca. */
export function existingLabels(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(labelsKey) ?? '{}') ?? {}
  } catch {
    return {}
  }
}

/** Resolve o nome exibido do ligante ativo percorrendo até a revisão de importação ancestral. */
export function resolveMoleculeName(
  project: Project | undefined,
  currentRevision: RevisionSummary | undefined,
  labels: Record<string, string>,
): string | undefined {
  if (!project) return undefined
  let labelRevision = currentRevision
  while (labelRevision?.parent_id && labelRevision.action !== 'import') {
    const parent = project.revisions.find(revision => revision.id === labelRevision?.parent_id)
    if (!parent) break
    labelRevision = parent
  }
  return (
    labels[labelRevision?.id ?? ''] ??
    labels[project.id] ??
    samples.find(sample => sample.smiles === labelRevision?.smiles)?.name ??
    'Molécula importada'
  )
}
