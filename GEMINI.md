# Regras do Workspace Bio Bench (Antigravity)

Estas diretrizes aplicam-se a todos os agentes operando em `bio-bench`:

1. **Fronteira 3D (Exclusivo Astra):** Nunca modifique `frontend/src/Viewer.tsx`, `frontend/public/*.cif` nem `build_conformer` / `molblock_with_stereo` em `backend/chemistry.py`, a menos que você seja o agente **Astra**. Use apenas o contrato tipado em `frontend/src/viewerContract.ts`.
2. **Roteamento de Modelos no Swarm:**
   - **Carbon** (`gemini-4-carbon-high`): Decisões importantes, arquitetura, mudanças de contrato (API/DB/Pydantic) e revisão crítica.
   - **Neon** (`gemini-4-neon-high` / `gemini-4-neon-medium`): Tarefas intermediárias (implementação em `backend/services.py`, `frontend/src/components/`, testes e documentação).
   - **Hydrogen** (`gemini-4-hydrogen-medium` / `gemini-4-hydrogen-low`): Roteamento, triagem inicial, atualização de `TODO.md`, buscas rápidas e tarefas de baixa importância.
3. **Localização e Documentação:**
   - Leia [AGENTS.md](./AGENTS.md), [TODO.md](./TODO.md) e [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) antes de iniciar implementações novas.
   - Use as skills em `.agents/skills/` (`bio-bench-navigator`, `astra-3d-boundary`, `model-routing-swarm`) conforme a tarefa.
4. **Atualização do Progresso:** Ao finalizar itens ou criar novas tarefas, mantenha `TODO.md` atualizado.
5. **Checks Obrigatórios:** Sempre valide ao final:
   - `.venv/bin/python -m pytest -q backend/tests`
   - `npm --prefix frontend run build`
