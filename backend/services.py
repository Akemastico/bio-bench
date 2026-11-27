import json
import re

from fastapi import HTTPException
from pydantic import TypeAdapter

from chemistry import ConformerError, edit
from database import dumps, new_id, timestamp
from models import Operation


operation_adapter = TypeAdapter(Operation)
INVALID_EDIT_PREFIX = "A edição gera uma estrutura ou ligação inválida"


def get_project_row(db, project_id):
    """Fetch a project row by ID or raise 404 when missing."""
    row = db.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "Projeto não encontrado.")
    return row


def project_state(db, project_id):
    """Build the full serialized state payload for a project."""
    row = get_project_row(db, project_id)
    revision_id = row["current_revision_id"]
    protein = json.loads(row["protein"]) if row["protein"] else None
    current = db.execute("SELECT molecule FROM revisions WHERE id = ?", (revision_id,)).fetchone()
    revisions = [dict(revision) for revision in db.execute(
        "SELECT id, parent_id, action, created_at, json_extract(molecule, '$.smiles') AS smiles "
        "FROM revisions WHERE project_id = ? ORDER BY rowid DESC", (project_id,)
    )]
    return {
        "id": project_id, "name": row["name"], "molecule": json.loads(current[0]) if current else None,
        "current_revision_id": revision_id,
        "protein": protein,
        "protein_messages": [dict(item) for item in db.execute(
            "SELECT role, content, NULL AS revision_id, created_at FROM protein_messages "
            "WHERE protein_id = ? ORDER BY rowid", (protein.get("id") if protein else None,),
        )],
        "revisions": revisions,
        "annotations": [json.loads(item[0]) for item in db.execute(
            "SELECT annotation FROM annotations WHERE project_id = ? AND json_extract(annotation, '$.protein_id') IS json_extract(?, '$.id') ORDER BY rowid",
            (project_id, row["protein"]),
        )],
        "messages": [dict(item) for item in db.execute(
            "SELECT role, content, revision_id, created_at FROM messages "
            "WHERE project_id = ? AND revision_id IS ? ORDER BY rowid", (project_id, revision_id)
        )],
    }


def add_revision(db, row, molecule, next_atom, action):
    """Persist a new molecule revision, advance project HEAD, and invalidate stale previews."""
    project_id = row["id"]
    revision_id = new_id()
    molecule["revision_id"] = revision_id
    db.execute(
        "INSERT INTO revisions VALUES (?, ?, ?, ?, ?, ?)",
        (revision_id, project_id, row["current_revision_id"], action, timestamp(), dumps(molecule)),
    )
    db.execute(
        "UPDATE projects SET current_revision_id = ?, next_atom = ? WHERE id = ?",
        (revision_id, next_atom, project_id),
    )
    db.execute("DELETE FROM previews WHERE project_id = ?", (project_id,))


def _op_value(operation, field, default=None):
    """Read a field from either a Pydantic Operation model or a raw operation dict."""
    if isinstance(operation, dict):
        return operation.get(field, default)
    return getattr(operation, field, default)


def explain_edit_error(molecule, operations, error: Exception) -> str:
    """Translate RDKit and graph editing failures into didactic pt-BR messages."""
    atoms = (molecule or {}).get("atoms") or []
    bonds = (molecule or {}).get("bonds") or []
    active_pairs = {frozenset((str(b["source"]), str(b["target"]))) for b in bonds}
    atom_count = len(atoms)
    raw_message = str(error)
    lower_message = raw_message.lower()

    for op in operations or []:
        kind = _op_value(op, "type")
        if kind == "remove_atom":
            if atom_count <= 1:
                return (
                    f"{INVALID_EDIT_PREFIX}: a molécula precisa manter pelo menos 1 átomo "
                    "e não pode ficar vazia."
                )
            atom_id = str(_op_value(op, "atom_id", ""))
            active_pairs = {pair for pair in active_pairs if atom_id not in pair}
            atom_count -= 1
        elif kind == "add_atom":
            atom_count += 1
        elif kind in {"add_bond", "set_bond", "remove_bond"}:
            source = str(_op_value(op, "source", ""))
            target = str(_op_value(op, "target", ""))
            if source and source == target:
                return f"{INVALID_EDIT_PREFIX}: uma ligação precisa conectar dois átomos diferentes."
            pair = frozenset((source, target))
            if kind == "add_bond":
                if pair in active_pairs:
                    return (
                        f"{INVALID_EDIT_PREFIX}: já existe uma ligação entre os átomos selecionados. "
                        'Use "Alterar ligação" para mudar sua ordem.'
                    )
                active_pairs.add(pair)
            elif kind in {"set_bond", "remove_bond"}:
                if pair not in active_pairs:
                    return (
                        f"{INVALID_EDIT_PREFIX}: os dois átomos selecionados não estão conectados "
                        "diretamente por uma ligação."
                    )
                if kind == "remove_bond":
                    active_pairs.discard(pair)

    if "dois átomos diferentes" in lower_message:
        return f"{INVALID_EDIT_PREFIX}: uma ligação precisa conectar dois átomos diferentes."

    if "valence" in lower_message:
        match = re.search(r"atom #\s*\d+\s+([A-Za-z]+),\s*(\d+)", raw_message, re.IGNORECASE)
        if match:
            symbol, attempted = match.group(1), match.group(2)
            return (
                f"{INVALID_EDIT_PREFIX}: a alteração excede a valência máxima "
                f"(número máximo de ligações) permitida para o átomo envolvido "
                f"({symbol} ficaria com {attempted} ligações)."
            )
        return (
            f"{INVALID_EDIT_PREFIX}: a alteração excede a valência máxima "
            "(número máximo de ligações) permitida para o átomo envolvido."
        )

    if "não existe nesta revisão" in lower_message:
        return f"{INVALID_EDIT_PREFIX}: o átomo selecionado não existe nesta revisão."

    return f"{INVALID_EDIT_PREFIX}. Verifique a valência máxima dos átomos e as ligações selecionadas."


def make_preview(db, row, molecule, operations):
    """Compute and store a non-destructive edit preview against the active molecule revision."""
    if molecule is None:
        raise HTTPException(422, "Importe uma molécula antes de editar.")
    try:
        candidate, next_atom, warnings = edit(molecule, operations, row["next_atom"])
    except ConformerError as error:
        raise HTTPException(422, str(error)) from error
    except (ValueError, RuntimeError) as error:
        raise HTTPException(422, explain_edit_error(molecule, operations, error)) from error
    preview_id = new_id()
    db.execute(
        "INSERT INTO previews VALUES (?, ?, ?, ?, ?, ?)",
        (preview_id, row["id"], row["current_revision_id"], next_atom, dumps(candidate), dumps(warnings)),
    )
    return {"preview_id": preview_id, "molecule": candidate, "warnings": warnings}


def get_residue(protein, selection):
    """Find a residue entry matching chain and residue ID in the loaded protein."""
    return next(
        (item for item in protein["residues"]
         if item["chain"] == selection.chain and item["residue"] == selection.residue),
        None,
    ) if protein else None
