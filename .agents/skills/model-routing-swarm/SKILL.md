---
name: model-routing-swarm
description: >-
  Use this skill when coordinating or executing multi-agent work in Bio Bench with Swarm
  to route tasks across Carbon (critical decisions), Neon (intermediate implementation/docs),
  and Hydrogen (routing and low-priority maintenance) while keeping TODO.md synchronized.
---

# Bio Bench Model Routing & Swarm Playbook

Use this workflow when splitting or delegating work in `bio-bench` across model tiers.

## 1. Model Routing Matrix

| Tier | Model ID (Swarm) | Assign When |
| :--- | :--- | :--- |
| **Carbon** | `gemini-4-carbon-high` | Architectural choices, breaking API/DB/Pydantic contract changes, optimistic concurrency design, security reviews, resolving blocked steps |
| **Neon** | `gemini-4-neon-high` or `gemini-4-neon-medium` | Standard backend services (`backend/services.py`), React components (`frontend/src/components/`), new tests (`backend/tests/`), technical documentation (`docs/`) |
| **Hydrogen** | `gemini-4-hydrogen-medium` or `gemini-4-hydrogen-low` | Initial request routing/triage, file searches, formatting checks, updating `TODO.md` statuses, low-risk text/copy tweaks |
| **Astra** | *(Dedicated 3D owner)* | Any change touching `frontend/src/Viewer.tsx`, `frontend/public/*.cif`, or 3D conformer geometry in `backend/chemistry.py` |

## 2. Swarm Sizing & Collision Prevention

1. **Separate file ownership:** Never assign two parallel authors to the same file. Split along module boundaries (e.g., `backend/services.py` vs `frontend/src/components/InspectorPanel.tsx` vs `docs/ARCHITECTURE.md`). Use `workspace:"share"` whenever multiple authors write or run builds concurrently.
2. **Enforce Astra boundary in every worker brief:** Explicitly state in every brief that `frontend/src/Viewer.tsx`, `frontend/public/*.cif`, and 3D functions in `backend/chemistry.py` must not be modified.
3. **Keep `TODO.md` current:** Delegate a lightweight **Hydrogen** pass (or final coordinator step) to update checkboxes and add newly discovered follow-ups in `TODO.md`.
4. **Verify before landing:** Require verifiers to run:
   - `.venv/bin/python -m pytest -q backend/tests`
   - `npm --prefix frontend run build`
   - Checksum / `git diff` inspection confirming protected 3D files are untouched.
