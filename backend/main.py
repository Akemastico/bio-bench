import hashlib
import json
import os

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from pydantic import ValidationError

from assistant import ProviderError, classroom_reply
from chemistry import ConformerError, read_molecule, serialize
from database import database, dumps, new_id, timestamp
from models import (
    Annotation, ApplyRequest, ChatRequest, MoleculeImport, NewProject,
    PreviewRequest, ProteinImport,
)
from protein import read_protein
from services import (
    add_revision, get_project_row, get_residue, make_preview,
    operation_adapter, project_state,
)


app = FastAPI(title="Bio Bench", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get(
        "BIO_BENCH_ORIGINS",
        "http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173,http://localhost:4173",
    ).split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/projects")
def projects():
    with database() as db:
        return [dict(row) for row in db.execute("SELECT id, name FROM projects ORDER BY rowid")]


@app.post("/api/projects", status_code=201)
def create_project(request: NewProject):
    name = request.name.strip()
    if not name:
        raise HTTPException(422, "Informe um nome para o projeto.")
    with database(write=True) as db:
        project_id = new_id()
        db.execute("INSERT INTO projects (id, name) VALUES (?, ?)", (project_id, name))
        return project_state(db, project_id)


@app.get("/api/projects/{project_id}")
def project(project_id: str):
    with database() as db:
        return project_state(db, project_id)


@app.post("/api/projects/{project_id}/molecule/import")
def import_molecule(project_id: str, request: MoleculeImport):
    try:
        molecule = read_molecule(request.smiles, request.sdf)
        with database(write=True) as db:
            row = get_project_row(db, project_id)
            next_atom = row["next_atom"] + molecule.GetNumAtoms()
            atom_ids = list(map(str, range(row["next_atom"], next_atom)))
            add_revision(db, row, serialize(molecule, atom_ids), next_atom, "import")
            return project_state(db, project_id)
    except ConformerError as error:
        raise HTTPException(422, str(error)) from error
    except (ValueError, RuntimeError) as error:
        raise HTTPException(422, "Use um SMILES ou arquivo SDF com uma única estrutura válida.") from error


@app.post("/api/projects/{project_id}/molecule/preview")
def preview(project_id: str, request: PreviewRequest):
    with database(write=True) as db:
        row = get_project_row(db, project_id)
        if request.base_revision_id != row["current_revision_id"]:
            raise HTTPException(409, "A revisão atual mudou. Gere outra prévia.")
        state = project_state(db, project_id)
        return make_preview(db, row, state["molecule"], request.operations)


@app.post("/api/projects/{project_id}/molecule/apply")
def apply(project_id: str, request: ApplyRequest):
    with database(write=True) as db:
        row = get_project_row(db, project_id)
        candidate = db.execute(
            "SELECT * FROM previews WHERE id = ? AND project_id = ?", (request.preview_id, project_id)
        ).fetchone()
        if candidate is None or candidate["base_revision_id"] != row["current_revision_id"]:
            raise HTTPException(409, "A prévia expirou. Gere outra prévia.")
        add_revision(db, row, json.loads(candidate["molecule"]), candidate["next_atom"], "edit")
        return project_state(db, project_id)


@app.post("/api/projects/{project_id}/molecule/undo")
def undo(project_id: str):
    with database(write=True) as db:
        row = get_project_row(db, project_id)
        revision = db.execute("SELECT parent_id FROM revisions WHERE id = ?",
                              (row["current_revision_id"],)).fetchone()
        if revision is None:
            raise HTTPException(409, "O projeto ainda não tem uma revisão.")
        db.execute("UPDATE projects SET current_revision_id = ? WHERE id = ?", (revision["parent_id"], project_id))
        db.execute("DELETE FROM previews WHERE project_id = ?", (project_id,))
        return project_state(db, project_id)


@app.post("/api/projects/{project_id}/protein/import")
def import_protein(project_id: str, request: ProteinImport):
    try:
        protein = read_protein(request.filename, request.content)
        protein["id"] = hashlib.sha256((project_id + request.content).encode()).hexdigest()[:32]
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    with database(write=True) as db:
        get_project_row(db, project_id)
        db.execute("UPDATE projects SET protein = ? WHERE id = ?", (dumps(protein), project_id))
        return project_state(db, project_id)


@app.post("/api/projects/{project_id}/annotations", status_code=201)
def annotate(project_id: str, request: Annotation):
    with database(write=True) as db:
        row = get_project_row(db, project_id)
        protein = json.loads(row["protein"]) if row["protein"] else None
        if request.protein_id and (not protein or request.protein_id != protein["id"]):
            raise HTTPException(409, "A proteína mudou. Selecione novamente o resíduo.")
        residue = get_residue(protein, request)
        if not request.label.strip() or residue is None:
            raise HTTPException(422, "Selecione um resíduo válido e informe um rótulo.")
        annotation_id = new_id()
        annotation = {**request.model_dump(), **residue, "protein_id": protein["id"], "label": request.label.strip(), "id": annotation_id}
        db.execute("INSERT INTO annotations VALUES (?, ?, ?)", (annotation_id, project_id, dumps(annotation)))
        return project_state(db, project_id)


@app.get("/api/projects/{project_id}/revisions/{revision_id}/messages")
def revision_messages(project_id: str, revision_id: str):
    with database() as db:
        get_project_row(db, project_id)
        if db.execute("SELECT 1 FROM revisions WHERE id = ? AND project_id = ?", (revision_id, project_id)).fetchone() is None:
            raise HTTPException(404, "Revisão não encontrada.")
        return [dict(item) for item in db.execute(
            "SELECT role, content, revision_id, created_at FROM messages "
            "WHERE project_id = ? AND revision_id = ? ORDER BY rowid", (project_id, revision_id)
        )]


@app.get("/api/projects/{project_id}/molecule/export", response_class=PlainTextResponse)
def export_molecule(project_id: str, format: str = "sdf"):
    with database() as db:
        molecule = project_state(db, project_id)["molecule"]
        if molecule is None:
            raise HTTPException(404, "O projeto não tem molécula.")
        if format == "smiles":
            return PlainTextResponse(molecule["smiles"] + "\n")
        if format == "sdf":
            return PlainTextResponse(
                molecule["molblock"] + "$$$$\n", media_type="chemical/x-mdl-sdfile",
                headers={"Content-Disposition": 'attachment; filename="molecule.sdf"'},
            )
        raise HTTPException(422, "Use sdf ou smiles.")


@app.post("/api/projects/{project_id}/chat")
def chat(project_id: str, request: ChatRequest):
    with database() as db:
        previous = project_state(db, project_id)
    protein_view = request.view == "protein"
    protein = previous["protein"] if protein_view else None
    if protein_view and protein is None:
        raise HTTPException(422, "Importe uma estrutura antes de conversar sobre a proteína.")
    revision_id = previous["current_revision_id"]
    if not protein_view and request.base_revision_id is not None and request.base_revision_id != revision_id:
        raise HTTPException(409, "A revisão atual mudou. Atualize a seleção.")
    message = request.message.strip()
    if not message:
        raise HTTPException(422, "Digite uma mensagem.")
    molecule = None if protein_view else previous["molecule"]
    selected_atoms = [atom for atom in molecule["atoms"] if atom["id"] in request.selected_atom_ids] if molecule else []
    selected_residue = get_residue(protein, request.selected_residue) if request.selected_residue else None
    provider_failed = False
    try:
        reply, operation = classroom_reply(
            message, selected_atoms, selected_residue, molecule,
            history=previous["protein_messages" if protein_view else "messages"],
            protein_name=protein["filename"] if protein else None,
            edit_context=request.edit_context,
        )
    except ProviderError:
        provider_failed = True
        reply, operation = None, None
    with database(write=True) as db:
        row = get_project_row(db, project_id)
        state = project_state(db, project_id)
        if (protein_view and state["protein"] != protein) or (not protein_view and row["current_revision_id"] != revision_id):
            raise HTTPException(409, "O projeto mudou. Atualize a seleção.")
        chat_preview = None
        highlight = operation if operation and operation.get("type") == "highlight_atom" else None
        if operation and not highlight:
            try:
                chat_preview = make_preview(db, row, molecule, [operation_adapter.validate_python(operation)])
            except HTTPException as error:
                reply = str(error.detail)
            except ValidationError:
                reply = "A alteração sugerida não está disponível no editor."
        messages = [("user", message, timestamp())]
        if reply:
            messages.append(("assistant", reply, timestamp()))
        if protein_view:
            db.executemany("INSERT INTO protein_messages VALUES (?, ?, ?, ?)",
                           [(protein["id"], *item) for item in messages])
        else:
            db.executemany("INSERT INTO messages VALUES (?, ?, ?, ?, ?)",
                           [(project_id, revision_id, *item) for item in messages])
        state = project_state(db, project_id)
        if highlight:
            state["highlight_atom_id"] = highlight["atom_id"]
        if chat_preview:
            state["preview"] = chat_preview
    if provider_failed:
        raise HTTPException(503, "O provedor do chat está indisponível. Sua mensagem foi salva.")
    return state
