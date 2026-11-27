---
name: bio-bench-navigator
description: >-
  Use this skill whenever navigating, locating modules, planning changes, or verifying
  modifications in the Bio Bench codebase (FastAPI backend, React/TypeScript frontend,
  SQLite schema, DOM/ARIA test selectors, and build/test commands).
---

# Bio Bench Codebase Navigator

Use this runbook to orient quickly in `bio-bench` without unnecessary file exploration.

## 1. Module Map

### Backend (`backend/`)
- `backend/main.py` — FastAPI routes (`/api/...`), CORS setup, and `/chat` orchestration (`classroom_reply` and `ProviderError` stay imported at module scope in `main.py` for pytest monkeypatching).
- `backend/services.py` — Domain & persistence helpers: `get_project_row`, `project_state`, `add_revision`, `make_preview`, `get_residue`, `operation_adapter`.
- `backend/models.py` — Pydantic V2 schemas (`NewProject`, `MoleculeImport`, `ProteinImport`, `Operation` discriminated union, `PreviewRequest`, `ApplyRequest`, `Annotation`, `ChatRequest`).
- `backend/database.py` — SQLite context manager `database(write=...)`, ID/timestamp helpers, and schema DDL (`projects`, `revisions`, `previews`, `annotations`, `messages`, `protein_messages`).
- `backend/chemistry.py` — RDKit parsing (`read_molecule`), editing (`edit`), serialization (`serialize`), and 3D conformer generation (`build_conformer`, `molblock_with_stereo` — **Astra 3D protected**).
- `backend/protein.py` — Gemmi PDB/mmCIF parser (`read_protein`).
- `backend/assistant.py` — OpenAI-compatible chat provider (`classroom_reply`, `ProviderError`).
- `backend/tests/test_workbench.py` — Pytest regression suite (`TestClient` + isolated `BIO_BENCH_DB`).

### Frontend (`frontend/src/`)
- `frontend/src/App.tsx` — Top-level state, API requests, selection coordination, and layout composition.
- `frontend/src/api.ts` — REST TypeScript interfaces (`Atom`, `Molecule`, `Residue`, `Structure`, `Message`, `Project`, `Preview`) and `api<T>()`.
- `frontend/src/constants.ts` — Sample library (`samples`), `editableElements`, `operationLabels`, storage keys, and `resolveMoleculeName()`.
- `frontend/src/viewerContract.ts` — Typed Astra 3D boundary (`AstraViewerBoundaryProps`, `ViewerPick`).
- `frontend/src/Viewer.tsx` — Mol* WebGL 3D component (**Astra-only — do not edit**).
- `frontend/src/components/ExplorerSidebar.tsx` — Left sidebar (`Projeto`, `Biblioteca`, `Importar estrutura`).
- `frontend/src/components/ViewportOverlays.tsx` — `HistoryOverlay`, `PreviewBar`, and `ViewportStatus`.
- `frontend/src/components/InspectorPanel.tsx` — Right inspector (`Assistente`, `Editar`, `Anotações`).
- `frontend/src/components/ProjectDialog.tsx` — Modal dialog for new project / SMILES / file import.
- `frontend/src/style.css` — Application CSS styles.

## 2. REST API Surface (`backend/main.py`)

| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/health` | Health check |
| `GET /api/projects` | List projects (`id`, `name`) |
| `POST /api/projects` | Create project (`NewProject`) |
| `GET /api/projects/{project_id}` | Full `project_state` |
| `POST /api/projects/{project_id}/molecule/import` | Import SMILES or SDF (`add_revision` action `"import"`) |
| `POST /api/projects/{project_id}/molecule/preview` | Compute non-destructive edit preview (`409` on revision mismatch) |
| `POST /api/projects/{project_id}/molecule/apply` | Commit preview as new revision (`409` if stale) |
| `POST /api/projects/{project_id}/molecule/undo` | Roll `current_revision_id` back to `parent_id` |
| `POST /api/projects/{project_id}/protein/import` | Import PDB or mmCIF protein structure |
| `POST /api/projects/{project_id}/annotations` | Save residue annotation (`201`) |
| `GET /api/projects/{project_id}/revisions/{revision_id}/messages` | Fetch chat messages for a revision |
| `GET /api/projects/{project_id}/molecule/export` | Export active molecule (`?format=sdf` or `smiles`) |
| `POST /api/projects/{project_id}/chat` | AI tutor reply + optional highlight or preview |

## 3. UI Selector & Label Invariants

Preserve these exact DOM/ARIA contracts when updating frontend components (E2E tests rely on them):
- Sidebar container: `<aside className="library">` with `<button><span>{name}</span><small>...</small></button>`.
- Viewport status selection badge: `.viewport-status .selection`.
- Form labels wrapping their controls directly: `<label>Operação<select>`, `<label>Átomo<select>` / `<label>Conectar ao átomo<select>`, `<label>Segundo átomo<select>`, `<label>Elemento<select>`, `<label>Carga formal<input>`, `<label>Ordem da ligação<select>`, `<label>Resíduo<select>`, `<label>Título<input>`, `<label>Observação<textarea>`.
- Key action texts / `aria-label`s: `Editar`, `Gerar prévia`, `Prévia da alteração`, `Aplicar`, `Descartar`, `Histórico de revisões`, `Desfazer última alteração`, `Salvar anotação`, `Assistente`, `Anotações`.

## 4. Verification Commands

Run both checks from `/home/akemistico/workspace/bio-bench` after changes:
```bash
.venv/bin/python -m pytest -q backend/tests
npm --prefix frontend run build
```
