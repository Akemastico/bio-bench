import type { Atom, Molecule } from './api'
import { operationLabels, type Operation } from './constants'

export interface EditValidationResult {
  valid: boolean
  reason?: string
  suggestion?: string
}

export interface EditOperationParams {
  operation: Operation
  atom: string
  target: string
  element: string
  bondOrder: number
  charge: number
}

/** Valência máxima típica neutra para os elementos suportados no editor. */
export const TYPICAL_VALENCE: Readonly<Record<string, number>> = {
  H: 1,
  B: 3,
  C: 4,
  N: 3,
  O: 2,
  F: 1,
  Si: 4,
  P: 5,
  S: 6,
  Cl: 1,
  Br: 1,
  I: 1,
}

/** Retorna a valência máxima típica de um elemento considerando carga formal (+1 em N e O). */
export function getMaxValence(element: string, charge = 0): number | undefined {
  if (element === 'N' && charge === 1) return 4
  if (element === 'O' && charge === 1) return 3
  return TYPICAL_VALENCE[element]
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`
}

/**
 * Extrai ordens de ligação de Kekulé (1, 2, 3) do bloco V2000 quando consistente com `molecule.bonds`,
 * evitando falsos positivos de valência em anéis aromáticos (ex.: [nH] vs =N-).
 */
function resolveBondOrders(molecule: Molecule): Map<string, number> {
  const rawMap = new Map<string, number>()
  for (const bond of molecule.bonds) {
    rawMap.set(pairKey(bond.source, bond.target), bond.order)
  }

  if (!molecule.molblock) return rawMap
  const lines = molecule.molblock.split(/\r?\n/)
  const v2000Index = lines.findIndex(line => line.includes('V2000'))
  if (v2000Index < 0) return rawMap

  const countsLine = lines[v2000Index]
  const atomCount = Number.parseInt(countsLine.slice(0, 3), 10)
  const bondCount = Number.parseInt(countsLine.slice(3, 6), 10)
  if (
    !Number.isFinite(atomCount) ||
    !Number.isFinite(bondCount) ||
    atomCount !== molecule.atoms.length ||
    bondCount !== molecule.bonds.length
  ) {
    return rawMap
  }

  const kekuleMap = new Map<string, number>()
  for (let i = 0; i < bondCount; i += 1) {
    const bondLine = lines[v2000Index + 1 + atomCount + i]
    if (!bondLine || bondLine.length < 9) return rawMap
    const idxA = Number.parseInt(bondLine.slice(0, 3), 10) - 1
    const idxB = Number.parseInt(bondLine.slice(3, 6), 10) - 1
    const order = Number.parseInt(bondLine.slice(6, 9), 10)
    const atomA = molecule.atoms[idxA]
    const atomB = molecule.atoms[idxB]
    if (!atomA || !atomB || !Number.isFinite(order) || order < 1) return rawMap
    const key = pairKey(atomA.id, atomB.id)
    const rawOrder = rawMap.get(key)
    if (rawOrder === undefined || (rawOrder !== order && rawOrder !== 1.5)) {
      return rawMap
    }
    kekuleMap.set(key, order)
  }

  return kekuleMap
}

function sumBondOrdersForAtom(molecule: Molecule, bondMap: Map<string, number>, atomId: string): number {
  let total = 0
  for (const bond of molecule.bonds) {
    if (bond.source === atomId || bond.target === atomId) {
      total += bondMap.get(pairKey(bond.source, bond.target)) ?? bond.order
    }
  }
  return total
}

function formatAtomLabel(atom: Atom): string {
  return `${atom.element} · átomo ${atom.id}`
}

function pluralizeBonds(count: number): string {
  return count === 1 ? '1 ligação' : `${count} ligações`
}

/** Valida preventivamente no cliente se a operação manual de edição química é viável. */
export function validateEditOperation(
  molecule: Molecule | null | undefined,
  params: EditOperationParams,
): EditValidationResult {
  if (!molecule) return { valid: true }

  const { operation, atom, target, element, bondOrder, charge } = params
  const atomObj = atom ? molecule.atoms.find(item => item.id === atom) : undefined
  const targetObj = target ? molecule.atoms.find(item => item.id === target) : undefined
  const bondMap = resolveBondOrders(molecule)

  if (operation === 'remove_atom') {
    if (molecule.atoms.length <= 1) {
      return {
        valid: false,
        reason: 'Não é possível remover o único átomo da molécula; a estrutura precisa manter pelo menos 1 átomo.',
        suggestion: 'Adicione outro átomo antes de remover este ou use "Trocar elemento" para substituí-lo.',
      }
    }
    return { valid: true }
  }

  if (operation === 'add_bond' || operation === 'set_bond' || operation === 'remove_bond') {
    if (!atom || !target) return { valid: true }
    if (atom === target) {
      return {
        valid: false,
        reason: 'Uma ligação química precisa conectar dois átomos diferentes.',
        suggestion: 'Selecione um segundo átomo distinto para realizar a operação.',
      }
    }
    if (!atomObj || !targetObj) {
      return {
        valid: false,
        reason: 'Selecione dois átomos válidos pertencentes à revisão atual da molécula.',
      }
    }

    const key = pairKey(atomObj.id, targetObj.id)
    const existingOrder = bondMap.get(key)

    if (operation === 'add_bond') {
      if (existingOrder !== undefined) {
        return {
          valid: false,
          reason: `Já existe uma ligação direta entre ${formatAtomLabel(atomObj)} e ${formatAtomLabel(targetObj)}.`,
          suggestion: 'Use a operação "Alterar ligação" para modificar a ordem da ligação existente.',
        }
      }
      for (const endpoint of [atomObj, targetObj]) {
        const currentSum = sumBondOrdersForAtom(molecule, bondMap, endpoint.id)
        const maxValence = getMaxValence(endpoint.element, endpoint.charge)
        if (maxValence !== undefined && currentSum + bondOrder > maxValence) {
          const remaining = Math.max(0, Math.floor(maxValence - currentSum))
          return {
            valid: false,
            reason: `${formatAtomLabel(endpoint)} já possui ${pluralizeBonds(currentSum)} (valência máxima ${maxValence}) e não comporta uma nova ligação de ordem ${bondOrder}.`,
            suggestion:
              remaining >= 1
                ? `Reduza a ordem da ligação para no máximo ${remaining} ou escolha outro átomo.`
                : 'Escolha um átomo com valência disponível ou reduza/remova uma ligação existente primeiro.',
          }
        }
      }
      return { valid: true }
    }

    if (existingOrder === undefined) {
      return {
        valid: false,
        reason: `Os átomos ${formatAtomLabel(atomObj)} e ${formatAtomLabel(targetObj)} não estão conectados diretamente por uma ligação.`,
        suggestion:
          operation === 'set_bond'
            ? 'Use a operação "Adicionar ligação" para criar uma nova conexão entre esses átomos.'
            : 'Selecione dois átomos que possuam uma ligação direta entre si.',
      }
    }

    if (operation === 'set_bond') {
      const delta = bondOrder - existingOrder
      if (delta > 0) {
        for (const endpoint of [atomObj, targetObj]) {
          const currentSum = sumBondOrdersForAtom(molecule, bondMap, endpoint.id)
          const maxValence = getMaxValence(endpoint.element, endpoint.charge)
          if (maxValence !== undefined && currentSum + delta > maxValence) {
            return {
              valid: false,
              reason: `Aumentar a ligação para ordem ${bondOrder} faria ${formatAtomLabel(endpoint)} atingir ${pluralizeBonds(currentSum + delta)}, excedendo sua valência máxima (${maxValence}).`,
              suggestion: 'Escolha uma ordem de ligação menor ou reduza outra ligação deste átomo primeiro.',
            }
          }
        }
      }
    }

    return { valid: true }
  }

  if (operation === 'add_atom') {
    if (molecule.atoms.length >= 250) {
      return {
        valid: false,
        reason: 'A molécula já atingiu o limite máximo de 250 átomos.',
        suggestion: 'Remova átomos existentes antes de adicionar novos.',
      }
    }
    if (!atom) return { valid: true }
    if (!atomObj) {
      return {
        valid: false,
        reason: 'Selecione um átomo de conexão válido da molécula atual.',
      }
    }
    const newElementMax = getMaxValence(element, 0)
    if (newElementMax !== undefined && bondOrder > newElementMax) {
      return {
        valid: false,
        reason: `O novo átomo de ${element} suporta no máximo ${pluralizeBonds(newElementMax)} (valência máxima ${newElementMax}), não sendo compatível com ligação de ordem ${bondOrder}.`,
        suggestion: `Reduza a ordem da ligação para ${newElementMax} ou escolha um elemento com valência maior (como C ou N).`,
      }
    }
    const currentSum = sumBondOrdersForAtom(molecule, bondMap, atomObj.id)
    const anchorMax = getMaxValence(atomObj.element, atomObj.charge)
    if (anchorMax !== undefined && currentSum + bondOrder > anchorMax) {
      const remaining = Math.max(0, Math.floor(anchorMax - currentSum))
      return {
        valid: false,
        reason: `${formatAtomLabel(atomObj)} já possui ${pluralizeBonds(currentSum)} (valência máxima ${anchorMax}) e não tem valência restante para conectar ${element} com ordem ${bondOrder}.`,
        suggestion:
          remaining >= 1
            ? `Reduza a ordem da ligação para no máximo ${remaining} ou selecione outro átomo de conexão.`
            : 'Selecione outro átomo com valência livre ou adicione "Sem conexão".',
      }
    }
    return { valid: true }
  }

  if (operation === 'set_element') {
    if (!atom) return { valid: true }
    if (!atomObj) {
      return {
        valid: false,
        reason: 'Selecione um átomo válido da molécula atual.',
      }
    }
    const currentSum = sumBondOrdersForAtom(molecule, bondMap, atomObj.id)
    const newMaxValence = getMaxValence(element, atomObj.charge)
    if (newMaxValence !== undefined && currentSum > newMaxValence) {
      return {
        valid: false,
        reason: `${formatAtomLabel(atomObj)} possui ${pluralizeBonds(currentSum)}, o que excede a valência máxima do elemento ${element} (${newMaxValence}).`,
        suggestion: 'Escolha um elemento compatível com esse número de ligações (como C, P ou S) ou reduza/remova ligações antes de trocar o elemento.',
      }
    }
    return { valid: true }
  }

  if (operation === 'set_charge') {
    if (!atom) return { valid: true }
    if (!atomObj) {
      return {
        valid: false,
        reason: 'Selecione um átomo válido da molécula atual.',
      }
    }
    if (!Number.isInteger(charge) || charge < -3 || charge > 3) {
      return {
        valid: false,
        reason: 'A carga formal deve ser um número inteiro entre -3 e +3.',
        suggestion: 'Informe um valor inteiro dentro do intervalo permitido (-3 a +3).',
      }
    }
    const currentSum = sumBondOrdersForAtom(molecule, bondMap, atomObj.id)
    const maxWithCharge = getMaxValence(atomObj.element, charge)
    if (maxWithCharge !== undefined && currentSum > maxWithCharge) {
      return {
        valid: false,
        reason: `${formatAtomLabel(atomObj)} possui ${pluralizeBonds(currentSum)} e excederia a valência máxima (${maxWithCharge}) com carga formal ${charge >= 0 ? `+${charge}` : charge}.`,
        suggestion: 'Ajuste as ligações do átomo antes de alterar sua carga formal.',
      }
    }
  }

  return { valid: true }
}

function describeAtomRef(molecule: Molecule | null | undefined, atomId: string): string {
  if (!atomId) return 'nenhum átomo selecionado'
  const found = molecule?.atoms.find(item => item.id === atomId)
  return found ? formatAtomLabel(found) : `átomo ${atomId}`
}

/** Formata um resumo didático em português da situação química atual de um átomo. */
export function describeAtomSituation(
  molecule: Molecule | null | undefined,
  atomId: string,
): string | undefined {
  if (!molecule || !atomId) return undefined
  const atomObj = molecule.atoms.find(item => item.id === atomId)
  if (!atomObj) return undefined

  const bondMap = resolveBondOrders(molecule)
  const neighbors: string[] = []
  for (const bond of molecule.bonds) {
    if (bond.source !== atomId && bond.target !== atomId) continue
    const neighborId = bond.source === atomId ? bond.target : bond.source
    const neighborObj = molecule.atoms.find(item => item.id === neighborId)
    const order = bondMap.get(pairKey(bond.source, bond.target)) ?? bond.order
    const neighborLabel = neighborObj ? formatAtomLabel(neighborObj) : `átomo ${neighborId}`
    neighbors.push(`${neighborLabel} [ordem ${order}]`)
  }

  const explicitSum = sumBondOrdersForAtom(molecule, bondMap, atomObj.id)
  const explicitBondsText =
    explicitSum === 1 ? '1 ligação explícita' : `${explicitSum} ligações explícitas`
  const chargeText =
    atomObj.charge === 0
      ? 'carga 0'
      : `carga ${atomObj.charge > 0 ? `+${atomObj.charge}` : atomObj.charge}`
  const neighborsText =
    neighbors.length > 0 ? `conectado a ${neighbors.join(', ')}` : 'sem vizinhos explícitos'

  const maxValence = getMaxValence(atomObj.element, atomObj.charge)
  let valenceText: string
  if (maxValence !== undefined) {
    const freeValence = Math.max(0, Math.floor(maxValence - explicitSum))
    const freeLabel =
      freeValence === 1
        ? '1 ligação livre / H substituível'
        : `${freeValence} ligações livres / H substituíveis`
    valenceText = `valência máxima ${maxValence}; ${freeLabel}`
  } else {
    valenceText = 'valência máxima não tabelada'
  }

  return `${formatAtomLabel(atomObj)} (${chargeText}): ${explicitBondsText} (${neighborsText}); ${valenceText}.`
}

/** Resume a situação atual do(s) átomo(s) selecionado(s) para exibição ao usuário ou prompt do assistente. */
export function describeSelectedAtomsForUser(
  molecule: Molecule | null | undefined,
  atomId: string,
  targetId?: string,
): string | undefined {
  const ids: string[] = []
  if (atomId) ids.push(atomId)
  if (targetId && targetId !== atomId) ids.push(targetId)
  const summaries = ids
    .map(id => describeAtomSituation(molecule, id))
    .filter((summary): summary is string => Boolean(summary))
  if (summaries.length === 0) return undefined
  const prefix =
    summaries.length === 1
      ? 'Situação atual do átomo selecionado:'
      : 'Situação atual dos átomos selecionados:'
  return `${prefix} ${summaries.join(' | ')}`
}

/** Gera uma pergunta didática contextualizada em português sobre o motivo da operação inválida. */
export function buildWhyInvalidPrompt(
  moleculeName: string | undefined,
  molecule: Molecule | null | undefined,
  params: EditOperationParams,
  reason: string,
): string {
  const opLabel = operationLabels[params.operation]
  const cleanName = moleculeName?.trim()
  const moleculeContext =
    cleanName && molecule?.smiles
      ? `na molécula ${cleanName} (SMILES: ${molecule.smiles})`
      : molecule?.smiles
        ? `na molécula de SMILES ${molecule.smiles}`
        : cleanName
          ? `na molécula ${cleanName}`
          : 'na molécula atual'

  let detail = ''
  if (params.operation === 'set_element') {
    detail = ` para o elemento ${params.element}`
  } else if (params.operation === 'add_atom') {
    detail = params.atom
      ? ` do elemento ${params.element} com ordem ${params.bondOrder}`
      : ` do elemento ${params.element} sem conexão`
  } else if (params.operation === 'add_bond' || params.operation === 'set_bond') {
    detail = ` com ordem ${params.bondOrder}`
  } else if (params.operation === 'set_charge') {
    detail = ` para carga ${params.charge >= 0 ? `+${params.charge}` : params.charge}`
  }

  let selectionContext = ''
  if (params.operation.endsWith('_bond') && params.atom && params.target) {
    selectionContext = ` entre ${describeAtomRef(molecule, params.atom)} e ${describeAtomRef(molecule, params.target)}`
  } else if (params.atom) {
    selectionContext = ` em ${describeAtomRef(molecule, params.atom)}`
  }

  const atomsSituation = describeSelectedAtomsForUser(
    molecule,
    params.atom,
    params.operation.endsWith('_bond') ? params.target : undefined,
  )

  return (
    `Por que a operação "${opLabel}"${detail}${selectionContext} ${moleculeContext} é inválida? ` +
    `Motivo detectado: "${reason}" ` +
    (atomsSituation ? `${atomsSituation} ` : '') +
    'Explique de forma didática a regra de valência ou conectividade química envolvida e sugira uma alteração válida.'
  )
}
