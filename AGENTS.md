# Bio Bench — Guia Operacional para Agentes

**Bio Bench** é uma bancada local de estudos de biologia e química em português (React/TypeScript + Mol* no frontend; FastAPI + RDKit + Gemmi + SQLite no backend).

## 1. Fronteira Estrita de Modelos 3D (Exclusivo Astra)

Os artefatos da camada 3D pertencem **exclusivamente ao agente Astra**. Qualquer outro agente **NÃO DEVE modificar**:
- `frontend/src/Viewer.tsx` (componente Mol* WebGL, câmera, picking e highlight)
- `frontend/public/*.cif` (ex.: `myoglobin.cif`)
- Funções de conformação 3D em `backend/chemistry.py` (`build_conformer`, `molblock_with_stereo`)

Para integrar com o visualizador 3D no frontend, consuma apenas os tipos e props expostos em `frontend/src/viewerContract.ts` (`AstraViewerBoundaryProps`, `ViewerPick`).

## 2. Política de Roteamento de Modelos (Swarm)

| Nível | Modelo | Quando usar |
| :--- | :--- | :--- |
| **Carbon** | `gemini-4-carbon-high` | Decisões arquiteturais importantes, mudanças de contrato API/Pydantic/SQLite, trade-offs de concorrência/segurança e revisão crítica |
| **Neon** | `gemini-4-neon-high` / `gemini-4-neon-medium` | Tarefas intermediárias: implementação de features, refatoração modular, componentes React, serviços FastAPI, testes e documentação técnica |
| **Hydrogen** | `gemini-4-hydrogen-medium` / `gemini-4-hydrogen-low` | Roteamento inicial, triagem de demanda, busca/mapeamento de arquivos, atualização de `TODO.md` e tarefas de baixa importância |

## 3. Mapa de Arquivos e Propriedade de Módulos

### Backend (`backend/`)
- `backend/main.py` — Rotas FastAPI (`/api/...`), CORS e orquestração da rota `/chat` (mantém `classroom_reply` e `ProviderError` importados no escopo de `main` para compatibilidade com monkeypatch em testes).
- `backend/services.py` — Regras de negócio e persistência (`get_project_row`, `project_state`, `add_revision`, `make_preview`, `get_residue`, `operation_adapter`).
- `backend/models.py` — Contratos Pydantic V2 (operações discriminadas por `type`, `PreviewRequest`, `ChatRequest`, `Annotation`, etc.).
- `backend/database.py` — Gerenciador de contexto SQLite (`database(write=...)`) e schema DDL.
- `backend/chemistry.py` — Parser SMILES/SDF, edição RDKit (`edit`), serialização (`serialize`) e conformação 3D (**protegido para Astra**).
- `backend/protein.py` — Parser PDB/mmCIF via Gemmi (`read_protein`).
- `backend/assistant.py` — Cliente OpenAI-compatible para tutoria educacional e sugestões em JSON (`classroom_reply`).
- `backend/tests/test_workbench.py` — Suite de regressão pytest (`TestClient` + SQLite temporário).

### Frontend (`frontend/src/`)
- `frontend/src/App.tsx` — Estado da bancada, chamadas `api()` e composição dos painéis.
- `frontend/src/api.ts` — Tipagem de payloads REST (`Project`, `Molecule`, `Structure`, `Preview`) e helper `api<T>()`.
- `frontend/src/constants.ts` — Biblioteca de amostras, operações válidas, chaves de `localStorage` e `resolveMoleculeName()`.
- `frontend/src/viewerContract.ts` — Fronteira tipada (`AstraViewerBoundaryProps`, `ViewerPick`) sobre `Viewer.tsx`.
- `frontend/src/Viewer.tsx` — Renderização 3D Mol* (**EXCLUSIVO ASTRA — NÃO EDITAR**).
- `frontend/src/components/ExplorerSidebar.tsx` — Barra lateral esquerda (`Projeto`, `Biblioteca`, botão importar).
- `frontend/src/components/ViewportOverlays.tsx` — `HistoryOverlay`, `PreviewBar` e `ViewportStatus`.
- `frontend/src/components/InspectorPanel.tsx` — Abas `Assistente`, `Editar` e `Anotações`.
- `frontend/src/components/ProjectDialog.tsx` — Modal de criação de projeto e importação de arquivo/SMILES.
- `frontend/src/style.css` — Estilos globais da bancada.

### Documentação, Planejamento e Skills
- `TODO.md` — Checklist vivo de acompanhamento do projeto por fases e perfil de modelo.
- `docs/ARCHITECTURE.md` — Visão arquitetural, fluxos de revisão/concorrência otimista (`409`) e guia de extensão.
- `.agents/skills/` — Skills locais de localização (`bio-bench-navigator`, `astra-3d-boundary`, `model-routing-swarm`).

## 4. Invariantes e Verificação Obrigatória

1. **Idioma da UI e mensagens de erro:** Português (`pt-BR`), preservando seletores ARIA/labels/textos usados nos fluxos E2E.
2. **Concorrência otimista:** Edições (`preview` -> `apply`) exigem `base_revision_id` igual a `current_revision_id` (caso contrário retornam `409`).
3. **Verificação obrigatória antes de concluir qualquer alteração:**
   ```bash
   .venv/bin/python -m pytest -q backend/tests
   npm --prefix frontend run build
   ```
