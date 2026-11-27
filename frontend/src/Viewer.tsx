import { useEffect, useRef, useState } from 'react'
import { Color } from 'molstar/lib/mol-util/color'
import { OrderedSet } from 'molstar/lib/mol-data/int'
import { Bond, StructureElement, StructureProperties, Unit } from 'molstar/lib/mol-model/structure'
import type { Structure } from 'molstar/lib/mol-model/structure'
import { PluginConfig } from 'molstar/lib/mol-plugin/config'
import { PluginContext } from 'molstar/lib/mol-plugin/context'
import { DefaultPluginSpec } from 'molstar/lib/mol-plugin/spec'
import type { StateObjectSelector } from 'molstar/lib/mol-state'

export interface ViewerPick {
  kind: 'atom' | 'bond' | 'residue'
  id: string
  label: string
  atomIds?: string[]
  chain?: string
  residue?: string
  name?: string
}

interface ViewerProps {
  sdf?: string | null
  comparisonSdf?: string | null
  proteinUrl?: string | null
  proteinContent?: string | null
  proteinFormat?: 'pdb' | 'cif' | 'mmcif'
  atomicDetail?: boolean
  atomIds?: readonly string[]
  comparisonAtomIds?: readonly string[]
  highlightedAtomIds?: readonly string[]
  onPick?: (pick: ViewerPick | null) => void
}

function getAtomId(unit: Unit, index: number, ids?: readonly string[]) {
  const sourceIndex = Unit.isAtomic(unit)
    ? unit.model.atomicHierarchy.atomSourceIndex.value(unit.elements[index])
    : index
  return ids?.[sourceIndex] ?? String(sourceIndex + 1)
}

export default function Viewer(props: ViewerProps) {
  const { sdf, comparisonSdf, proteinUrl, proteinContent, proteinFormat, atomicDetail } = props
  const container = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const latest = useRef(props)
  latest.current = props
  const [plugin, setPlugin] = useState<PluginContext>()
  const [residueLoci, setResidueLoci] = useState<StructureElement.Loci>()
  const [error, setError] = useState('')
  const queue = useRef(Promise.resolve())
  const scene = useRef<{
    key?: string
    comparisonKey?: string | null
    comparison?: StateObjectSelector
    comparisonStructure?: Structure
    ligand?: Structure
    detail?: StateObjectSelector
    selectedResidue?: StateObjectSelector
    residueLoci?: StructureElement.Loci
    protein?: Awaited<ReturnType<PluginContext['builders']['structure']['createStructure']>>
  }>({})

  useEffect(() => {
    const host = container.current
    const surface = canvas.current
    if (!host || !surface) return

    const spec = DefaultPluginSpec()
    const context = new PluginContext({
      ...spec,
      behaviors: spec.behaviors.filter(({ transformer }) => !transformer.id.endsWith('focus-loci')),
      config: [[PluginConfig.General.PickScale, 0.5]],
    })
    let disposed = false
    const observer = new ResizeObserver(() => context.handleResize())
    const subscription = context.behaviors.interaction.click.subscribe(({ current, button }) => {
      if (button !== 1) return
      const loci = current.loci
      const protein = Boolean(scene.current.protein)
      const atomLoci = Bond.isLoci(loci) ? Bond.toFirstStructureElementLoci(loci) : loci
      if (!StructureElement.Loci.is(atomLoci) || !atomLoci.elements.length) {
        setResidueLoci(undefined)
        latest.current.onPick?.(null)
        return
      }

      const first = atomLoci.elements[0]
      const index = OrderedSet.getAt(first.indices, 0)
      const loc = StructureElement.Location.create(atomLoci.structure, first.unit, first.unit.elements[index])

      if (protein) {
        if (!Unit.isAtomic(first.unit)) return
        const { chain: chainProps, residue: residueProps, atom } = StructureProperties
        const chain = chainProps.auth_asym_id(loc)
        const insertion = residueProps.pdbx_PDB_ins_code(loc)
        const residue = String(residueProps.auth_seq_id(loc)) + (insertion === '?' || insertion === '.' ? '' : insertion)
        const name = atom.label_comp_id(loc)
        setResidueLoci(StructureElement.Loci.extendToWholeResidues(atomLoci))
        latest.current.onPick?.({ kind: 'residue', id: chain + ':' + residue, label: name + ' ' + chain + ':' + residue, chain, residue, name })
        return
      }

      const comparison = scene.current.comparisonStructure
      const ids = comparison && atomLoci.structure.root === comparison.root
        ? latest.current.comparisonAtomIds
        : latest.current.atomIds
      context.managers.interactivity.lociHighlights.highlightOnly({ loci }, false)
      if (Bond.isLoci(loci) && loci.bonds.length) {
        const bond = loci.bonds[0]
        const atomIds = [getAtomId(bond.aUnit, bond.aIndex, ids), getAtomId(bond.bUnit, bond.bIndex, ids)]
        atomIds.sort((a, b) => Number(a) - Number(b))
        const id = atomIds.join('-')
        latest.current.onPick?.({ kind: 'bond', id, atomIds, label: 'Ligação ' + id })
      } else {
        const id = getAtomId(first.unit, index, ids)
        const symbol = StructureProperties.atom.type_symbol(loc)
        latest.current.onPick?.({ kind: 'atom', id, label: symbol + ' · átomo ' + id })
      }
    })

    const initialization = context.init().then(() => {
      if (disposed) return
      if (!context.initViewer(surface, host)) throw new Error('WebGL indisponível')
      context.canvas3d?.setProps({
        transparentBackground: true,
        camera: { ...context.canvas3d.props.camera, manualReset: true },
        renderer: { highlightColor: Color(0xd5b4ff), selectColor: Color(0x9d79f5) },
      })
      context.managers.interactivity.setProps({ granularity: 'element' })
      observer.observe(host)
      context.handleResize()
      setPlugin(context)
    }).catch(() => {
      if (!disposed) setError('O visualizador 3D requer WebGL.')
    })

    return () => {
      disposed = true
      subscription.unsubscribe()
      observer.disconnect()
      void Promise.all([initialization, queue.current]).then(() => context.dispose())
      scene.current = {}
    }
  }, [])

  useEffect(() => {
    if (!plugin) return
    let canceled = false
    const load = async () => {
      if (canceled) return
      setError('')
      const protein = proteinContent || proteinUrl || ''
      const format = proteinFormat === 'pdb' ? 'pdb' : 'mmcif'
      const key = protein ? 'protein:' + format + ':' + protein : 'ligand:' + (sdf ?? '')
      const builders = plugin.builders

      const addStructure = async (content: string, fileFormat: 'sdf' | 'pdb' | 'mmcif', label: string) => {
        const text = fileFormat === 'sdf' && !content.includes('$$$$')
          ? content.trimEnd() + '\n$$$$\n'
          : content
        const data = await builders.data.rawData({ data: text, label })
        const trajectory = await builders.structure.parseTrajectory(data, fileFormat)
        const model = await builders.structure.createModel(trajectory)
        const structure = await builders.structure.createStructure(model)
        if (!structure.obj?.data.elementCount) throw new Error('Estrutura vazia')
        return { data, structure }
      }

      if (scene.current.key !== key) {
        const preserveCamera = scene.current.ligand && !protein && sdf
        const snapshot = preserveCamera ? plugin.canvas3d?.camera.getSnapshot() : undefined
        await plugin.clear()
        scene.current = {}
        if (protein) {
          let content = proteinContent
          if (!content) {
            const response = await fetch(protein)
            if (!response.ok) throw new Error('Arquivo indisponível')
            content = await response.text()
          }
          if (!content) throw new Error('Arquivo vazio')
          const { structure } = await addStructure(content, format, 'Proteína')
          scene.current.protein = structure
          const polymer = await builders.structure.tryCreateComponentStatic(structure, 'polymer')
          const ligand = await builders.structure.tryCreateComponentStatic(structure, 'ligand')
          if (polymer) await builders.structure.representation.addRepresentation(polymer, { type: 'cartoon', color: 'sequence-id' })
          if (ligand) await builders.structure.representation.addRepresentation(ligand, { type: 'ball-and-stick' })
          if (!polymer && !ligand) await builders.structure.representation.addRepresentation(structure, { type: 'ball-and-stick' })
        } else if (sdf) {
          const { structure } = await addStructure(sdf, 'sdf', 'Original')
          scene.current.ligand = structure.obj?.data
          await builders.structure.representation.addRepresentation(structure, { type: 'ball-and-stick', typeParams: { sizeFactor: 0.24 } })
        }

        scene.current.key = key
        plugin.canvas3d?.requestCameraReset({ durationMs: 0, snapshot: snapshot ? () => snapshot : undefined })
      }

      if (scene.current.protein && Boolean(scene.current.detail) !== Boolean(atomicDetail)) {
        if (atomicDetail) {
          scene.current.detail = await builders.structure.representation.addRepresentation(scene.current.protein, {
            type: 'ball-and-stick',
            typeParams: { sizeFactor: 0.12, ignoreHydrogens: true },
          })
        } else if (scene.current.detail) {
          await plugin.state.data.build().delete(scene.current.detail.ref).commit()
          scene.current.detail = undefined
        }
      }

      const proteinStructure = scene.current.protein?.obj?.data
      if (proteinStructure && scene.current.residueLoci !== residueLoci) {
        if (scene.current.selectedResidue) await plugin.state.data.build().delete(scene.current.selectedResidue.ref).commit()
        scene.current.selectedResidue = undefined
        if (residueLoci?.structure.root === proteinStructure.root && scene.current.protein) {
          const loci = StructureElement.Loci.remap(residueLoci, proteinStructure)
          const component = await builders.structure.tryCreateComponent(scene.current.protein, {
            type: { name: 'bundle', params: StructureElement.Bundle.fromLoci(loci) },
            label: 'Resíduo selecionado',
            nullIfEmpty: true,
          }, 'selected-residue')
          if (component) {
            scene.current.selectedResidue = component
            await builders.structure.representation.addRepresentation(component, {
              type: 'ball-and-stick',
              typeParams: { sizeFactor: 0.28 },
            })
          }
        }
        scene.current.residueLoci = residueLoci
      }

      if (!protein && sdf && scene.current.comparisonKey !== comparisonSdf) {
        if (scene.current.comparison) await plugin.state.data.build().delete(scene.current.comparison.ref).commit()
        scene.current.comparison = undefined
        scene.current.comparisonStructure = undefined
        if (comparisonSdf) {
          const { data, structure } = await addStructure(comparisonSdf, 'sdf', 'Prévia')
          scene.current.comparison = data
          scene.current.comparisonStructure = structure.obj?.data
          await builders.structure.representation.addRepresentation(structure, {
            type: 'ball-and-stick',
            typeParams: { alpha: 0.65, sizeFactor: 0.31 },
            color: 'uniform',
            colorParams: { value: Color(0xb78afa) },
          })
        }
        scene.current.comparisonKey = comparisonSdf
      }
    }
    queue.current = queue.current.then(load).catch(() => {
      if (!canceled) setError('Não foi possível exibir a estrutura 3D.')
    })
    return () => { canceled = true }
  }, [plugin, sdf, comparisonSdf, proteinUrl, proteinContent, proteinFormat, atomicDetail, residueLoci])

  const highlighted = props.highlightedAtomIds?.join(',') ?? ''
  useEffect(() => {
    if (!plugin) return
    let canceled = false
    void queue.current.then(() => {
      const structure = scene.current.ligand
      if (canceled || !structure) return
      const selection = plugin.managers.interactivity.lociSelects
      if (!highlighted) {
        selection.deselectAll()
        return
      }
      const ids = new Set(highlighted.split(','))
      const elements = structure.units.flatMap(unit => {
        const indices: StructureElement.UnitIndex[] = []
        for (let i = 0; i < unit.elements.length; i++) {
          if (ids.has(getAtomId(unit, i, latest.current.atomIds))) indices.push(i as StructureElement.UnitIndex)
        }
        return indices.length ? [{ unit, indices: OrderedSet.ofSortedArray(indices) }] : []
      })
      if (elements.length) selection.selectOnly({ loci: StructureElement.Loci(structure, elements) }, false)
    })
    return () => { canceled = true }
  }, [plugin, sdf, highlighted])

  return <div ref={container} style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at center, #242337, #10121b 72%)' }}>
    <canvas ref={canvas} aria-label="Estrutura molecular interativa" style={{ display: 'block', width: '100%', height: '100%', touchAction: 'none' }} />
    {comparisonSdf && <div style={{ position: 'absolute', top: 12, left: 14, fontSize: 12, pointerEvents: 'none' }}>
      Original · <span style={{ color: '#c49fff' }}>Prévia</span>
    </div>}
    {error && <p role="alert" style={{ position: 'absolute', top: '45%', width: '100%', textAlign: 'center' }}>{error}</p>}
  </div>
}
