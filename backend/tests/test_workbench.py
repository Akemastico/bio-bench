import json
import math
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import assistant
import main


@pytest.fixture
def bench(tmp_path, monkeypatch):
    monkeypatch.setenv("BIO_BENCH_DB", str(tmp_path / "bench.sqlite3"))
    with TestClient(main.app) as client:
        project = client.post("/api/projects", json={"name": "Laboratório"}).json()
        yield client, "/api/projects/" + project["id"]


def test_review_apply_undo_and_reject_stale_preview(bench, monkeypatch):
    client, path = bench
    original = client.post(path + "/molecule/import", json={"smiles": "CCO"}).json()
    molecule = original["molecule"]
    assert molecule["is_3d"]
    oxygen = next(a["id"] for a in molecule["atoms"] if a["element"] == "O")
    op = {"type": "set_element", "atom_id": oxygen, "element": "S"}
    base = {"base_revision_id": original["current_revision_id"]}
    preview = client.post(path + "/molecule/preview", json={**base, "operations": [op]}).json()
    monkeypatch.setattr(main, "classroom_reply", lambda *args, **kwargs: ("Trocar O por S.", op))
    chat = client.post(path + "/chat", json={**base, "message": "Trocar O por S", "selected_atom_ids": [oxygen]}).json()
    assert chat["preview"]["molecule"]["smiles"] == preview["molecule"]["smiles"] == "CCS"
    assert client.get(path).json()["molecule"]["smiles"] == "CCO"
    applied = client.post(path + "/molecule/apply", json={"preview_id": preview["preview_id"]}).json()
    assert applied["molecule"]["smiles"] == "CCS"
    stale = client.post(path + "/molecule/apply", json={"preview_id": chat["preview"]["preview_id"]})
    assert stale.status_code == 409
    undone = client.post(path + "/molecule/undo").json()
    assert undone["current_revision_id"] == original["current_revision_id"]
    assert undone["messages"][-1]["content"] == "Trocar O por S."


def test_invalid_input_preserves_structure(bench, monkeypatch):
    client, path = bench
    p = client.post(path + "/molecule/import", json={"smiles": "CCO"}).json()
    bad = client.post(path + "/molecule/import", json={"smiles": "C("})
    assert bad.status_code == 422
    revision = p["current_revision_id"]
    first, _, last = p["molecule"]["atoms"]
    invalid_bond = {"type": "add_bond", "source": first["id"], "target": last["id"], "order": 3}
    assert client.post(path + "/molecule/preview", json={
        "base_revision_id": revision, "operations": [invalid_bond]}).status_code == 422
    def unavailable(*args, **kwargs):
        raise main.ProviderError("offline")
    monkeypatch.setattr(main, "classroom_reply", unavailable)
    assert client.post(path + "/chat", json={"message": "Explique o etanol"}).status_code == 503
    from rdkit.Chem import AllChem
    monkeypatch.setattr(AllChem, "EmbedMolecule", lambda *args: -1)
    assert client.post(path + "/molecule/import", json={"smiles": "CCC"}).status_code == 422
    assert client.get(path).json()["molecule"] == p["molecule"]


def test_residue_annotation_survives_reopening(bench):
    client, path = bench
    cif = Path(__file__).resolve().parents[2] / "frontend/public/myoglobin.cif"
    p = client.post(path + "/protein/import", json={"filename": cif.name, "content": cif.read_text()}).json()
    assert len(p["protein"]["residues"]) == 153
    residue = p["protein"]["residues"][4]
    assert client.post(path + "/annotations", json={**residue, "label": "Observação"}).status_code == 201
    saved = client.get(path).json()["annotations"][0]
    assert (saved["chain"], saved["residue"]) == (residue["chain"], residue["residue"])


def test_expanded_3d_collection_molecules_and_proteins(bench, monkeypatch):
    client, path = bench
    expanded_molecules = [
        ("ATP", "Nc1ncnc2c1ncn2[C@@H]1O[C@H](COP(=O)(O)OP(=O)(O)OP(=O)(O)O)[C@@H](O)[C@H]1O"),
        ("Penicilina G", "CC1(C)S[C@@H]2[C@H](NC(=O)Cc3ccccc3)C(=O)N2[C@@H]1C(=O)O"),
        ("Glicose", "OC[C@H]1O[C@@H](O)[C@H](O)[C@@H](O)[C@@H]1O"),
    ]
    glucose_state = None
    for name, smiles in expanded_molecules:
        res = client.post(path + "/molecule/import", json={"smiles": smiles})
        assert res.status_code == 200, name
        state = res.json()
        molecule = state["molecule"]
        assert molecule["is_3d"] is True
        assert molecule["atoms"]
        assert all(
            math.isfinite(atom["x"]) and math.isfinite(atom["y"]) and math.isfinite(atom["z"])
            for atom in molecule["atoms"]
        )
        if name == "Glicose":
            glucose_state = state

    assert glucose_state is not None
    oxygen = next(atom["id"] for atom in glucose_state["molecule"]["atoms"] if atom["element"] == "O")
    payload = json.dumps({
        "choices": [{
            "message": {
                "content": json.dumps({
                    "answer": "Sugestão didática: substituir o oxigênio selecionado por enxofre na glicose.",
                    "operation": {"type": "set_element", "atom_id": oxygen, "element": "S"},
                })
            }
        }]
    }).encode()

    class FakeResponse:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self, _limit=-1):
            return payload

    monkeypatch.setattr(assistant, "urlopen", lambda *args, **kwargs: FakeResponse())
    chat_res = client.post(
        path + "/chat",
        json={
            "base_revision_id": glucose_state["current_revision_id"],
            "message": "Trocar o oxigênio selecionado por enxofre",
            "selected_atom_ids": [oxygen],
        },
    )
    assert chat_res.status_code == 200
    chat_data = chat_res.json()
    assert chat_data["preview"] is not None
    assert chat_data["preview"]["molecule"]["is_3d"] is True
    assert any(
        atom["id"] == oxygen and atom["element"] == "S"
        for atom in chat_data["preview"]["molecule"]["atoms"]
    )

    proteins_dir = Path(__file__).resolve().parents[2] / "frontend/public/proteins"
    expected_proteins = [
        ("crambin.pdb", 46),
        ("ubiquitin.pdb", 76),
        ("insulin.pdb", 102),
        ("lysozyme.pdb", 129),
    ]
    for filename, expected_residues in expected_proteins:
        pdb_path = proteins_dir / filename
        res = client.post(
            path + "/protein/import",
            json={"filename": pdb_path.name, "content": pdb_path.read_text()},
        )
        assert res.status_code == 200, filename
        assert len(res.json()["protein"]["residues"]) == expected_residues


def test_educational_edit_error_explanations(bench):
    client, path = bench
    prefix = "A edição gera uma estrutura ou ligação inválida"

    ethanol = client.post(path + "/molecule/import", json={"smiles": "CCO"}).json()
    rev = ethanol["current_revision_id"]
    first, middle, last = ethanol["molecule"]["atoms"]

    duplicate_bond = client.post(
        path + "/molecule/preview",
        json={
            "base_revision_id": rev,
            "operations": [{"type": "add_bond", "source": first["id"], "target": middle["id"], "order": 1}],
        },
    )
    assert duplicate_bond.status_code == 422
    detail = duplicate_bond.json()["detail"]
    assert detail.startswith(prefix)
    assert "já existe uma ligação" in detail
    assert "Alterar ligação" in detail

    missing_bond = client.post(
        path + "/molecule/preview",
        json={
            "base_revision_id": rev,
            "operations": [{"type": "set_bond", "source": first["id"], "target": last["id"], "order": 2}],
        },
    )
    assert missing_bond.status_code == 422
    detail = missing_bond.json()["detail"]
    assert detail.startswith(prefix)
    assert "não estão conectados diretamente" in detail

    exceeded_valence = client.post(
        path + "/molecule/preview",
        json={
            "base_revision_id": rev,
            "operations": [{"type": "set_element", "atom_id": middle["id"], "element": "F"}],
        },
    )
    assert exceeded_valence.status_code == 422
    detail = exceeded_valence.json()["detail"]
    assert detail.startswith(prefix)
    assert "valência" in detail.lower()

    methane = client.post(path + "/molecule/import", json={"smiles": "C"}).json()
    only_atom = methane["molecule"]["atoms"][0]
    remove_last = client.post(
        path + "/molecule/preview",
        json={
            "base_revision_id": methane["current_revision_id"],
            "operations": [{"type": "remove_atom", "atom_id": only_atom["id"]}],
        },
    )
    assert remove_last.status_code == 422
    detail = remove_last.json()["detail"]
    assert detail.startswith(prefix)
    assert "1 átomo" in detail


def test_chat_receives_atom_situation_and_edit_context(bench, monkeypatch):
    client, path = bench
    ethanol = client.post(path + "/molecule/import", json={"smiles": "CCO"}).json()
    _, carbon, oxygen = ethanol["molecule"]["atoms"]
    assert carbon["element"] == "C" and oxygen["element"] == "O"

    captured = {}
    reply_payload = json.dumps({
        "choices": [{
            "message": {
                "content": json.dumps({
                    "answer": "O átomo já possui ligação.",
                    "operation": None,
                })
            }
        }]
    }).encode()

    class FakeResponse:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self, _limit=-1):
            return reply_payload

    def fake_urlopen(req, *args, **kwargs):
        captured["body"] = json.loads(req.data.decode())
        return FakeResponse()

    monkeypatch.setattr(assistant, "urlopen", fake_urlopen)

    reason = "Já existe uma ligação direta entre os átomos selecionados."
    res = client.post(
        path + "/chat",
        json={
            "base_revision_id": ethanol["current_revision_id"],
            "message": "Por que não posso adicionar essa ligação?",
            "selected_atom_ids": [carbon["id"], oxygen["id"]],
            "edit_context": {
                "operation": "add_bond",
                "atom_id": carbon["id"],
                "target_atom_id": oxygen["id"],
                "bond_order": 2,
                "live_invalid_reason": reason,
            },
        },
    )
    assert res.status_code == 200
    assert "body" in captured

    last_user_msg = json.loads(captured["body"]["messages"][-1]["content"])
    estrutura = last_user_msg["estrutura_aberta"]

    statuses = {item["id"]: item for item in estrutura["selected_atoms_status"]}
    assert set(statuses) == {carbon["id"], oxygen["id"]}

    ox_status = statuses[oxygen["id"]]
    assert ox_status["element"] == "O"
    assert ox_status["max_valence"] == 2
    assert ox_status["explicit_bond_order_sum"] == 1
    assert ox_status["implicit_hydrogens"] == 1
    assert ox_status["free_valence_for_new_bonds"] == 1
    assert any(
        nb["atom_id"] == carbon["id"] and nb["element"] == "C" and nb["bond_order"] == 1
        for nb in ox_status["neighbors"]
    )

    c_status = statuses[carbon["id"]]
    assert c_status["element"] == "C"
    assert c_status["max_valence"] == 4
    assert c_status["explicit_bond_order_sum"] == 2
    assert c_status["implicit_hydrogens"] == 2
    assert c_status["free_valence_for_new_bonds"] == 2
    assert any(nb["atom_id"] == oxygen["id"] for nb in c_status["neighbors"])

    editor_state = estrutura["editor_state"]
    assert editor_state["operation"] == "add_bond"
    assert editor_state["atom_id"] == carbon["id"]
    assert editor_state["target_atom_id"] == oxygen["id"]
    assert editor_state["bond_order"] == 2
    assert editor_state["live_invalid_reason"] == reason
