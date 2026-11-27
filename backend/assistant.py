import json
import math
import os
from urllib.error import URLError
from urllib.request import Request, urlopen

from rdkit import Chem


class ProviderError(Exception):
    """The configured chat service could not complete a turn."""


TYPICAL_VALENCE = {
    "H": 1,
    "B": 3,
    "C": 4,
    "N": 3,
    "O": 2,
    "F": 1,
    "Si": 4,
    "P": 5,
    "S": 6,
    "Cl": 1,
    "Br": 1,
    "I": 1,
}
DEFAULT_NEUTRAL_VALENCE = {**TYPICAL_VALENCE, "P": 3, "S": 2}


SYSTEM = """Você é o tutor de biologia de uma bancada de estudo. Responda em português,
em até três frases diretamente à pergunta, considerando as mensagens anteriores e a estrutura selecionada.
Explique química e biologia educacionais e diferencie a geometria calculada de dados
experimentais apenas quando relevante. Em pequenas moléculas identifique os átomos por elemento e ID. Use somente os identificadores presentes no contexto.
Considere `selected_atoms_status` e `editor_state` quando presentes para explicar vizinhos, ligações explícitas, hidrogênios implícitos, valência livre e eventuais erros de edição.
Para proteínas, explique estruturas conhecidas e resíduos. Não forneça orientação para
projetar patógenos, toxinas, disseminação, evasão ou aumento de dano biológico.
Você pode sugerir uma edição didática simples em uma pequena molécula da biblioteca
quando solicitada. A operação é apenas uma prévia pendente de confirmação.
Responda com um único objeto JSON com "answer" (texto) e "operation" (null por padrão).
Para substituir um átomo use {"type":"set_element","atom_id":"ID","element":"S"}.
Para indicar visualmente um átomo da molécula use {"type":"highlight_atom","atom_id":"ID"}.
Para adicionar um átomo use {"type":"add_atom","attach_to":"ID","element":"O","order":1}.
Nunca afirme que uma alteração já foi aplicada. Se a seleção for ambígua, peça esclarecimento."""
EXAMPLES = {
    # Exemplos simples didáticos
    "CCS",
    "CC",
    "CO",
    "CCC",
    "CC(C)O",
    "CC(=O)O",
    # Fármacos
    "Cn1c(=O)c2c(ncn2C)n(C)c1=O",
    "CC(=O)Oc1ccccc1C(=O)O",
    "CCO",
    "CC(=O)Nc1ccc(O)cc1",
    "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
    "CC1(C)S[C@@H]2[C@H](NC(=O)Cc3ccccc3)C(=O)N2[C@@H]1C(=O)O",
    # Metabolismo
    "OC[C@H]1O[C@@H](O)[C@H](O)[C@@H](O)[C@@H]1O",
    "CC(=O)C(=O)O",
    "C[C@H](O)C(=O)O",
    "O=C(O)CC(O)(CC(=O)O)C(=O)O",
    "Nc1ncnc2c1ncn2[C@@H]1O[C@H](COP(=O)(O)OP(=O)(O)OP(=O)(O)O)[C@@H](O)[C@H]1O",
    "O=C1O[C@H]([C@@H](O)CO)C(O)=C1O",
    # Aminoácidos
    "C[C@H](N)C(=O)O",
    "N[C@@H](CS)C(=O)O",
    "N[C@@H](Cc1c[nH]cn1)C(=O)O",
    "N[C@@H](Cc1c[nH]c2ccccc12)C(=O)O",
    "N[C@@H](CCC(=O)N[C@@H](CS)C(=O)NCC(=O)O)C(=O)O",
    # Ácidos Nucleicos & Neuro
    "Nc1ncnc2[nH]cnc12",
    "NCCc1ccc(O)c(O)c1",
    "NCCc1c[nH]c2ccc(O)cc12",
}


def _max_valence(element: str, charge: int = 0) -> int:
    if element == "N" and charge == 1:
        return 4
    if element == "O" and charge == 1:
        return 3
    return TYPICAL_VALENCE.get(element, 4)


def _clean_number(value: float):
    return int(value) if float(value).is_integer() else round(float(value), 2)


def describe_atom_states(molecule, selected_atom_ids=None) -> list[dict]:
    """Summarize connectivity, bond-order sum, implicit hydrogens, and free valence for target atoms."""
    if not molecule:
        return []
    atoms = molecule.get("atoms") or []
    if not atoms:
        return []
    bonds = molecule.get("bonds") or []
    atom_by_id = {str(atom["id"]): atom for atom in atoms}
    index_by_id = {str(atom["id"]): idx for idx, atom in enumerate(atoms)}

    seen = set()
    target_ids = []
    for raw_id in selected_atom_ids or []:
        atom_id = str(raw_id)
        if atom_id in atom_by_id and atom_id not in seen:
            seen.add(atom_id)
            target_ids.append(atom_id)
    if not target_ids:
        if not selected_atom_ids and len(atoms) <= 12:
            target_ids = [str(atom["id"]) for atom in atoms]
        else:
            return []

    rdkit_mol = None
    molblock = molecule.get("molblock")
    if molblock:
        try:
            candidate = Chem.MolFromMolBlock(molblock, removeHs=False)
            if candidate is not None and candidate.GetNumAtoms() == len(atoms):
                try:
                    Chem.Kekulize(candidate, clearAromaticFlags=True)
                except Exception:
                    pass
                rdkit_mol = candidate
        except Exception:
            rdkit_mol = None

    states = []
    for atom_id in target_ids:
        saved = atom_by_id[atom_id]
        element = saved["element"]
        charge = int(saved.get("charge", 0))
        max_valence = _max_valence(element, charge)

        if rdkit_mol is not None:
            idx = index_by_id[atom_id]
            rd_atom = rdkit_mol.GetAtomWithIdx(idx)
            neighbors = []
            for bond in rd_atom.GetBonds():
                other_idx = bond.GetOtherAtomIdx(idx)
                other_saved = atoms[other_idx]
                neighbors.append({
                    "atom_id": str(other_saved["id"]),
                    "element": other_saved["element"],
                    "bond_order": _clean_number(bond.GetBondTypeAsDouble()),
                })
            explicit_sum = _clean_number(sum(nb["bond_order"] for nb in neighbors))
            implicit_hs = int(rd_atom.GetTotalNumHs())
        else:
            neighbors = []
            for bond in bonds:
                src, dst = str(bond["source"]), str(bond["target"])
                if src == atom_id or dst == atom_id:
                    nb_id = dst if src == atom_id else src
                    nb_saved = atom_by_id.get(nb_id, {})
                    neighbors.append({
                        "atom_id": nb_id,
                        "element": nb_saved.get("element", "?"),
                        "bond_order": _clean_number(bond["order"]),
                    })
            explicit_sum = _clean_number(sum(nb["bond_order"] for nb in neighbors))
            neutral_val = DEFAULT_NEUTRAL_VALENCE.get(element, max_valence)
            if element in {"N", "O"} and charge == 1:
                neutral_val = max_valence
            implicit_hs = max(0, int(math.floor(neutral_val - explicit_sum)))

        free_valence = _clean_number(max(0, max_valence - explicit_sum))
        states.append({
            "id": atom_id,
            "element": element,
            "charge": charge,
            "neighbors": neighbors,
            "explicit_bond_order_sum": explicit_sum,
            "implicit_hydrogens": implicit_hs,
            "max_valence": max_valence,
            "free_valence_for_new_bonds": free_valence,
        })
    return states


def classroom_reply(
    message,
    selected_atoms,
    residue,
    molecule,
    history=None,
    protein_name=None,
    edit_context=None,
):
    endpoint = os.environ.get("BIO_BENCH_CHAT_URL", "http://127.0.0.1:11434/v1/chat/completions")
    model = os.environ.get("BIO_BENCH_CHAT_MODEL", "qwen3:4b-instruct")
    headers = {"Content-Type": "application/json"}
    key = os.environ.get("BIO_BENCH_CHAT_KEY")
    if key:
        headers["Authorization"] = f"Bearer {key}"
    context = {"selected_residue": residue, "protein": protein_name,
               "selected_atoms": [a["id"] for a in selected_atoms]}
    if molecule:
        context.update(
            smiles=molecule["smiles"],
            revision=molecule["revision_id"],
            atoms=[(a["id"], a["element"], a["charge"]) for a in molecule["atoms"]],
            bonds=molecule["bonds"],
            selected_atoms_status=describe_atom_states(
                molecule, [a["id"] for a in selected_atoms]
            ),
        )
    if edit_context is not None:
        editor_state = (
            edit_context.model_dump(exclude_none=True)
            if hasattr(edit_context, "model_dump")
            else {k: v for k, v in dict(edit_context).items() if v is not None}
        )
        if editor_state:
            context["editor_state"] = editor_state
    messages = [{"role": "system", "content": SYSTEM}]
    messages.extend({"role": m["role"], "content": m["content"]} for m in (history or [])[-12:])
    messages.append({"role": "user", "content": json.dumps(
        {"estrutura_aberta": context, "pergunta": message}, ensure_ascii=False)})
    body = {"model": model, "messages": messages, "temperature": 0.2,
            "response_format": {"type": "json_object"}, "max_tokens": 320, "stream": False}
    if endpoint.startswith("http://127.0.0.1:11434/"):
        body["think"] = False
    try:
        req = Request(endpoint, data=json.dumps(body).encode(), headers=headers)
        with urlopen(req, timeout=180) as response:
            raw = json.loads(response.read(200_000))["choices"][0]["message"]["content"]
        result = json.loads(raw)
        answer = result["answer"].strip()
        if not answer:
            raise ValueError("empty response")
    except (OSError, URLError, ValueError, KeyError, IndexError, TypeError, AttributeError) as exc:
        raise ProviderError("A IA está indisponível ou retornou uma resposta inválida. Confira o provedor e tente novamente.") from exc
    op = result.get("operation")
    if not op:
        return answer, None
    if isinstance(op, dict) and op.get("type") == "highlight_atom":
        atom_id = str(op.get("atom_id"))
        if molecule and any(a["id"] == atom_id for a in molecule["atoms"]):
            return answer, {"type": "highlight_atom", "atom_id": atom_id}
        return answer, None
    if not molecule or molecule["smiles"] not in EXAMPLES or not isinstance(op, dict):
        return answer + " A prévia de edição por IA está disponível nos exemplos de pequenas moléculas.", None
    key = {"add_atom": "attach_to", "set_element": "atom_id"}.get(op.get("type"))
    ids = {a["id"] for a in selected_atoms or molecule["atoms"]}
    if key is None or str(op.get(key)) not in ids or op.get("element") not in {"C", "N", "O", "S", "H"}:
        return "A sugestão não identificou uma edição válida. Selecione o átomo e especifique a alteração.", None
    operation = {"type": op["type"], key: str(op[key]), "element": op["element"]}
    if key == "attach_to":
        operation["order"] = 1
    return answer, operation
