from typing import Annotated, Literal

from pydantic import BaseModel, Field


TextId = Annotated[str, Field(min_length=1, max_length=40)]
Element = Literal["H", "B", "C", "N", "O", "F", "Si", "P", "S", "Cl", "Br", "I"]
BondOrder = Literal[1, 2, 3]


class NewProject(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class MoleculeImport(BaseModel):
    smiles: str | None = Field(default=None, max_length=5000)
    sdf: str | None = Field(default=None, max_length=500_000)


class ProteinImport(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    content: str = Field(min_length=1, max_length=5_000_000)


class AddAtom(BaseModel):
    type: Literal["add_atom"]
    element: Element
    attach_to: TextId | None = None
    order: BondOrder = 1


class RemoveAtom(BaseModel):
    type: Literal["remove_atom"]
    atom_id: TextId


class SetElement(BaseModel):
    type: Literal["set_element"]
    atom_id: TextId
    element: Element


class SetCharge(BaseModel):
    type: Literal["set_charge"]
    atom_id: TextId
    charge: int = Field(ge=-3, le=3)


class AddOrSetBond(BaseModel):
    type: Literal["add_bond", "set_bond"]
    source: TextId
    target: TextId
    order: BondOrder = 1


class RemoveBond(BaseModel):
    type: Literal["remove_bond"]
    source: TextId
    target: TextId


Operation = Annotated[
    AddAtom | RemoveAtom | SetElement | SetCharge | AddOrSetBond | RemoveBond,
    Field(discriminator="type"),
]


class PreviewRequest(BaseModel):
    operations: list[Operation] = Field(min_length=1, max_length=20)
    base_revision_id: TextId


class ApplyRequest(BaseModel):
    preview_id: TextId


class Residue(BaseModel):
    chain: str = Field(max_length=40)
    residue: TextId
    name: str | None = Field(default=None, max_length=20)


class Annotation(Residue):
    protein_id: TextId | None = None
    label: str = Field(min_length=1, max_length=100)
    note: str = Field(default="", max_length=2000)


class EditContext(BaseModel):
    operation: str | None = Field(default=None, max_length=40)
    atom_id: TextId | None = None
    target_atom_id: TextId | None = None
    element: str | None = Field(default=None, max_length=10)
    bond_order: int | None = Field(default=None, ge=1, le=3)
    charge: int | None = Field(default=None, ge=-3, le=3)
    live_invalid_reason: str | None = Field(default=None, max_length=500)
    live_suggestion: str | None = Field(default=None, max_length=500)


class ChatRequest(BaseModel):
    view: Literal["molecule", "protein"] = "molecule"
    message: str = Field(min_length=1, max_length=2000)
    selected_atom_ids: list[TextId] = Field(default_factory=list, max_length=20)
    selected_residue: Residue | None = None
    base_revision_id: TextId | None = None
    edit_context: EditContext | None = None
