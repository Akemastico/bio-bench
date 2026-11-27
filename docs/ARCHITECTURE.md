# Arquitetura do Bio Bench

Este documento descreve a organização modular do **Bio Bench**, os fluxos de dados entre frontend, backend e camada 3D, e as diretrizes para evolução contínua do projeto.

---

## 1. Visão Geral dos Módulos e Fronteira Astra 3D

```mermaid
flowchart LR
    subgraph Frontend ["Frontend (React + TypeScript)"]
        App["App.tsx (Estado & Orquestração)"]
        API["api.ts & constants.ts"]
        Sidebar["components/ExplorerSidebar.tsx"]
        Overlays["components/ViewportOverlays.tsx"]
        Inspector["components/InspectorPanel.tsx"]
        Dialog["components/ProjectDialog.tsx"]
        Contract["viewerContract.ts (Fronteira Tipada)"]
        Viewer["Viewer.tsx (Mol* 3D - EXCLUSIVO ASTRA)"]

        App --> API
        App --> Sidebar
        App --> Overlays
        App --> Inspector
        App --> Dialog
        App --> Contract
        Contract -.-> Viewer
    end

    subgraph Backend ["Backend (FastAPI + SQLite)"]
        Main["main.py (Rotas HTTP & /chat)"]
        Services["services.py (Domínio & Estado)"]
        Models["models.py (Pydantic V2)"]
        DB["database.py (SQLite)"]
        Chem["chemistry.py (RDKit + Conformação 3D ASTRA)"]
        Prot["protein.py (Gemmi)"]
        Assist["assistant.py (Tutor IA JSON)"]

        Main --> Services
        Main --> Models
        Main --> Assist
        Main --> Chem
        Main --> Prot
        Services --> DB
        Services --> Chem
        Services --> Models
    end

    API <-->|REST /api/*| Main
```

### Limites de Propriedade
- **Camada 3D (Exclusivo Astra):** `frontend/src/Viewer.tsx`, `frontend/public/myoglobin.cif` e as funções de geometria 3D em `backend/chemistry.py` (`build_conformer`, `molblock_with_stereo`). Outros agentes interagem no frontend apenas via `frontend/src/viewerContract.ts` (`AstraViewerBoundaryProps`, `ViewerPick`).
- **Camada de Aplicação e UI:** `backend/main.py`, `backend/services.py`, `frontend/src/App.tsx` e `frontend/src/components/*`.

---

## 2. Fluxo de Revisões Moleculares e Concorrência Otimista

As alterações em pequenas moléculas nunca sobrescrevem o estado atual diretamente; elas seguem um ciclo explícito de **prévia e confirmação** com controle de concorrência otimista baseado em `revision_id`:

```mermaid
stateDiagram-v2
    [*] --> SemMolecula
    SemMolecula --> RevisaoAtiva: "POST /molecule/import (action=import)"
    RevisaoAtiva --> PreviaPendente: "POST /molecule/preview ou /chat (operações)"
    PreviaPendente --> RevisaoAtiva: "POST /molecule/apply (action=edit, limpa previews)"
    PreviaPendente --> RevisaoAtiva: "Descartar no cliente"
    RevisaoAtiva --> RevisaoAtiva: "POST /molecule/undo (volta para parent_id, limpa previews)"
```

### Regras de Integridade (`backend/services.py` & `backend/main.py`)
1. **Geração de Prévia (`POST /api/projects/{id}/molecule/preview`):**
   - Exige `base_revision_id == project.current_revision_id`; caso contrário retorna **HTTP 409**.
   - Chama `chemistry.edit()`, valida o grafo químico (`Chem.SanitizeMol`), calcula conformação 3D alinhada ao original e persiste a prévia na tabela `previews`.
2. **Aplicação (`POST /api/projects/{id}/molecule/apply`):**
   - Verifica se `preview_id` existe para o projeto e se `preview.base_revision_id == project.current_revision_id`; prévias expiradas ou invalidadas retornam **HTTP 409**.
   - Cria nova linha em `revisions` encadeada via `parent_id`, atualiza `current_revision_id` e `next_atom`, e remove todas as prévias anteriores do projeto (`DELETE FROM previews WHERE project_id = ?`).
3. **Desfazer (`POST /api/projects/{id}/molecule/undo`):**
   - Recua `projects.current_revision_id` para `parent_id` da revisão atual e descarta prévias pendentes. Se não houver revisão atual, retorna **HTTP 409**.
   - As mensagens em `messages` são indexadas por `(project_id, revision_id)`, preservando o histórico de conversa específico de cada revisão.

---

## 3. Fluxo de Proteínas, Anotações e Tutor IA

### Proteínas e Anotações
- `POST /api/projects/{id}/protein/import` utiliza `protein.read_protein` (Gemmi) para validar `.pdb`/`.ent` ou `.cif`/`.mmcif` (1 a 10.000 resíduos de aminoácidos) e grava o payload com `id` derivado de SHA-256 `(project_id + content)[:32]`.
- `POST /api/projects/{id}/annotations` exige correspondência de `protein_id` (**HTTP 409** se a proteína mudou), valida a existência do resíduo `(chain, residue)` e salva a anotação na tabela `annotations`.
- Conversas em modo proteína (`view: "protein"`) são gravadas em `protein_messages` vinculadas a `protein_id`.

### Assistente Educacional (`/api/projects/{id}/chat`)
1. Envia contexto estrutural (SMILES, átomos, ligações, seleção ou resíduo) e últimas 12 mensagens ao provedor OpenAI-compatible configurado (`BIO_BENCH_CHAT_URL`, `BIO_BENCH_CHAT_MODEL`).
2. Espera resposta JSON com `answer` e `operation` (`null`, `highlight_atom`, `set_element` ou `add_atom`).
3. Se `operation` for `highlight_atom`, retorna `highlight_atom_id` para destaque no `Viewer`.
4. Se `operation` for edição válida (nos `EXAMPLES` permitidos por `assistant.py`), valida com `operation_adapter` e cria uma prévia via `make_preview` para confirmação manual no `PreviewBar`.
5. Falhas do provedor preservam a mensagem do usuário no banco e retornam **HTTP 503**.

---

## 4. Guia de Extensão para Próximas Implementações (Fase 4)

Ao implementar novas funcionalidades do `TODO.md`:
1. **Novos endpoints ou regras de persistência:**
   - Adicione schemas Pydantic em `backend/models.py`, lógica de banco em `backend/services.py` e rotas finas em `backend/main.py` (**Carbon** revisa contratos novos; **Neon** implementa).
2. **Novos painéis ou ações na UI:**
   - Crie ou estenda componentes em `frontend/src/components/` consumindo `api.ts` e `viewerContract.ts`. Preserve os seletores e labels existentes descritos em `.agents/skills/bio-bench-navigator/SKILL.md`.
3. **Evoluções visuais 3D:**
   - Registre a necessidade no `TODO.md` sob `[Astra]` sem alterar `Viewer.tsx` diretamente.
4. **Testes obrigatórios:**
   - Adicione casos em `backend/tests/test_workbench.py` e execute `.venv/bin/python -m pytest -q backend/tests` + `npm --prefix frontend run build`.
