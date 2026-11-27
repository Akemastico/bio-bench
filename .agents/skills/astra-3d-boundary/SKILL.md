---
name: astra-3d-boundary
description: >-
  Use this skill whenever any task touches 3D visualization props, atom or residue picking,
  ligand preview overlays, protein atomic detail, or RDKit 3D conformers in Bio Bench.
  Enforces the Astra-only 3D boundary so non-Astra agents integrate safely without editing 3D code.
---

# Astra 3D Boundary

The 3D molecular and protein rendering layer in **Bio Bench** is owned exclusively by the **Astra** agent.

## 1. Protected Files and Symbols (Do Not Edit)

Unless you are explicitly operating as **Astra**, treat these as **read-only**:
- `frontend/src/Viewer.tsx` — Mol* `PluginContext`, WebGL canvas initialization, camera reset/snapshot handling, cartoon/ball-and-stick representations, and click picking.
- `frontend/public/myoglobin.cif` — Bundled experimental PDB 1MBN structure.
- `backend/chemistry.py` (3D geometry routines): `build_conformer` and `molblock_with_stereo`.

If a requested feature cannot be completed without changing `Viewer.tsx` or 3D conformer generation, **stop and report the dependency for Astra** instead of modifying protected files.

## 2. Typed Integration Contract (`frontend/src/viewerContract.ts`)

Consume the 3D viewport strictly through `AstraViewerBoundaryProps` and `ViewerPick`:

- **Ligand display:** pass `sdf={molecule?.molblock}` (or `preview?.molecule.molblock` when `comparison === 'proposal'`) and `atomIds` matching `molecule.atoms.map(a => a.id)`.
- **Overlay comparison:** pass `comparisonSdf={preview?.molecule.molblock}` and `comparisonAtomIds` alongside `sdf` (when `!protein && sdf`) to render the purple preview overlay (`#b78afa`, `alpha: 0.65`). Note: `onPick` should be omitted/disabled in `'proposal'` mode so users do not pick transient preview atoms as base edit targets.
- **Atom highlighting:** pass `highlightedAtomIds` as an array of persistent string atom IDs (mapped internally by `Viewer.tsx` using `atomSourceIndex` and `atomIds`).
- **Protein display:** pass `proteinContent={protein?.content}`, `proteinFormat={protein?.format === 'pdb' ? 'pdb' : 'cif'}`, and `atomicDetail` boolean. Set `sdf={null}` when protein mode is active.
- **Picking callback (`onPick`):**
  - Atom pick: `{ kind: 'atom', id, label }` (`id` comes from `atomIds[atomSourceIndex]`).
  - Bond pick: `{ kind: 'bond', id, atomIds: [idA, idB], label }` (sorted numerically).
  - Residue pick: `{ kind: 'residue', id: "${chain}:${residue}", label, chain, residue, name }` (`chain` from `auth_asym_id`, `residue` from `auth_seq_id` + insertion code when not `?`/`.`).
  - Empty canvas click: `null`.

## 3. Synchronization Pitfalls to Avoid

1. Always keep `atomIds` in the exact order of `molecule.atoms` returned by `backend/chemistry.py:serialize()` so `atomSourceIndex` maps 1:1 to backend atom IDs.
2. When switching between `'ligand'` and `'protein'` or applying/undoing a revision, clear `pick`, `residue`, and `preview` state so stale IDs are never sent to `/molecule/preview` or `/annotations`.
3. Never trigger `make_preview` or `/chat` without matching `base_revision_id` against `project.current_revision_id`.
