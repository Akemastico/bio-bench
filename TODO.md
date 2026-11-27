# Bio Bench — TODO & Acompanhamento do Projeto

Este arquivo centraliza o acompanhamento de andamento do **Bio Bench**, a política de roteamento entre modelos no fluxo multi-agente e as regras de proteção da camada 3D (**Astra**).

## Governança Multi-Agente e Roteamento de Modelos

| Modelo | Perfil de Uso | Responsabilidades Típicas |
| :--- | :--- | :--- |
| **Carbon** (`gemini-4-carbon-high`) | Decisões importantes | Arquitetura, contratos de API/DB, ADRs, decisões de segurança, revisão crítica de mudanças |
| **Neon** (`gemini-4-neon-high` / `gemini-4-neon-medium`) | Intermediário | Modularização de código, implementação de features em backend/frontend, refatorações, testes e documentação |
| **Hydrogen** (`gemini-4-hydrogen-medium` / `gemini-4-hydrogen-low`) | Roteamento e baixa importância | Triagem inicial, roteamento de demandas, buscas rápidas, atualização do `TODO.md` e verificações pontuais |
| **Astra** (Exclusivo 3D) | Modelos e Viewport 3D | Único autorizado a modificar `frontend/src/Viewer.tsx`, `frontend/public/*.cif` e geração/alinhamento 3D em `backend/chemistry.py` |

> **Regra da Fronteira 3D (Astra):** Outros agentes **nunca** devem alterar `frontend/src/Viewer.tsx`, `frontend/public/myoglobin.cif` ou as funções 3D de `backend/chemistry.py` (`build_conformer`, `molblock_with_stereo`). Consuma apenas o contrato em `frontend/src/viewerContract.ts`.

---

## Fase 1 — Organização e Modularização do Código

- [x] **Backend (`backend/services.py` + `backend/main.py`)**:
  - [x] Extrair regras de negócio e persistência de projeto/revisão/prévia/resíduo para `backend/services.py`.
  - [x] Manter `backend/main.py` focado em rotas HTTP FastAPI, middleware CORS e integração de chat (`classroom_reply`, `ProviderError`).
  - [x] Preservar `backend/chemistry.py`, `backend/protein.py`, `backend/database.py`, `backend/models.py` e `backend/assistant.py` compatíveis e validados via `pytest`.
- [x] **Frontend (`frontend/src/`)**:
  - [x] Criar `frontend/src/viewerContract.ts` isolando a tipagem do contrato 3D do **Astra** sem tocar em `frontend/src/Viewer.tsx`.
  - [x] Extrair constantes, tipos auxiliares e resolução de nome da molécula para `frontend/src/constants.ts`.
  - [x] Extrair `frontend/src/components/ExplorerSidebar.tsx`.
  - [x] Extrair `frontend/src/components/ViewportOverlays.tsx` (`HistoryOverlay`, `PreviewBar`, `ViewportStatus`).
  - [x] Extrair `frontend/src/components/InspectorPanel.tsx` (abas `Assistente`, `Editar`, `Anotações`).
  - [x] Extrair `frontend/src/components/ProjectDialog.tsx`.
  - [x] Refatorar `frontend/src/App.tsx` mantendo 100% dos seletores, labels, atributos ARIA e fluxos de UI existentes.

---

## Fase 2 — Skills de Localização e Governança de Agentes

- [x] Criar `AGENTS.md` e `GEMINI.md` na raiz de `bio-bench` (e `AGENTS.md` em `/home/akemistico/Documentos/HarnessBiologia/`).
- [x] Criar skill `.agents/skills/bio-bench-navigator/SKILL.md` (mapa do código, rotas, seletores DOM e comandos de teste/build).
- [x] Criar skill `.agents/skills/astra-3d-boundary/SKILL.md` (contrato de integração com o `Viewer.tsx` e limites de edição 3D).
- [x] Criar skill `.agents/skills/model-routing-swarm/SKILL.md` (runbook de distribuição de tarefas entre Carbon, Neon e Hydrogen e gestão do `TODO.md`).

---

## Fase 3 — Documentação Arquitetural e Verificação

- [x] Criar `docs/ARCHITECTURE.md` com diagrama Mermaid, fluxo de revisões (`import` -> `preview` -> `apply` -> `undo`), concorrência otimista (`409 Conflict`) e guia de extensão.
- [x] Verificar integridade SHA-256 dos arquivos protegidos (`Viewer.tsx`, `chemistry.py`, `myoglobin.cif`).
- [x] Executar `pytest` (`backend/tests`) e `npm --prefix frontend run build` com 100% de aprovação.

---

## Fase 4A — Aprimoramento da Coleção de Modelos 3D (Concluído)

- [x] **[Carbon]** Catálogo expandido para 20 biomoléculas 3D categorizadas (`Fármacos`, `Metabolismo`, `Aminoácidos`, `Ácidos Nucleicos & Neuro`) em `frontend/src/constants.ts` e `EXAMPLES` sincronizados em `backend/assistant.py`.
- [x] **[Carbon]** 4 novas proteínas experimentais validadas via Gemmi em `frontend/public/proteins/` (`crambin.pdb` `1CRN`, `ubiquitin.pdb` `1UBQ`, `insulin.pdb` `1ZNI`, `lysozyme.pdb` `2LYZ`), mantendo `myoglobin.cif` intacto.
- [x] **[Neon]** Filtros de busca e categoria em `frontend/src/components/ExplorerSidebar.tsx`, importação genérica `importProteinSample` em `frontend/src/App.tsx` e estilos `.library-filters` em `frontend/src/style.css` preservando seletores E2E.
- [x] **[Neon]** Teste `test_expanded_3d_collection_molecules_and_proteins` em `backend/tests/test_workbench.py` (`4 passed`).

---

## Fase 4B — Edição em Tempo Real, Diagnóstico Didático com IA e Atalhos de Teclado (Concluído)

- [x] **[Carbon]** Diagnóstico didático de erros químicos em `backend/services.py` (`explain_edit_error` + `make_preview` retornando HTTP 422 explicativo em português).
- [x] **[Carbon]** Validador químico em tempo real em `frontend/src/chemicalValidation.ts` (`validateEditOperation`, `buildWhyInvalidPrompt`, suporte a ordens Kekulé).
- [x] **[Neon]** Controles rápidos por teclado e steppers `-`/`+` (zoom 3D `+`/`-`, seleção de átomos `[`/`]`, ordem `1`/`2`/`3`, carga `↑`/`↓`), painel `.live-validation` e botão `"Perguntar ao assistente o motivo"` com fallback offline em `InspectorPanel.tsx`, `App.tsx` e `style.css` (preservando seletores E2E).
- [x] **[Neon]** Teste `test_educational_edit_error_explanations` em `backend/tests/test_workbench.py` (`5 passed`).
- [x] **[Carbon]** Contrato `EditContext` em `backend/models.py`, diagnóstico atômico pré-calculado `describe_atom_states` (`neighbors`, `explicit_bond_order_sum`, `implicit_hydrogens`, `max_valence`, `free_valence_for_new_bonds`) e `editor_state` em `backend/assistant.py` / `backend/main.py`.
- [x] **[Neon]** `describeAtomSituation` / `describeSelectedAtomsForUser` em `frontend/src/chemicalValidation.ts` e envio unificado de `selected_atom_ids` + `edit_context` em `frontend/src/App.tsx` (incluindo fallback local detalhado).
- [x] **[Neon]** Teste `test_chat_receives_atom_situation_and_edit_context` em `backend/tests/test_workbench.py` (`6 passed`).

---

## Fase 4 — Backlog de Próximas Implementações (A Definir / Priorizar)

> Sugestões iniciais organizadas por perfil de modelo — aguardando definição de prioridade:

- [ ] **[Neon / Carbon]** Expandir cobertura de testes automatizados (exportação `SDF`/`SMILES`, listagem e isolamento entre múltiplos projetos, mensagens por revisão, deleção/edição de anotações).
- [ ] **[Neon]** Gerenciamento de anotações de proteína (editar/excluir anotações existentes e filtrar/buscar resíduos na aba `Anotações`).
- [ ] **[Neon]** Experiência de edição multi-operação no formulário manual (fila de operações antes de gerar prévia, validação visual no cliente).
- [ ] **[Neon / Carbon]** Melhorias de histórico e navegação de revisões (comparar revisões ou restaurar/ramificar a partir de revisão anterior além de `undo` linear).
- [ ] **[Hydrogen / Neon]** Exportação direta de SMILES na barra de ações e melhoria de feedback/estados vazios no explorador.
- [ ] **[Astra]** Evoluções visuais no componente 3D `Viewer.tsx` (exclusivo do agente Astra).
