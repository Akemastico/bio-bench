import math

from rdkit import Chem
from rdkit.Chem import AllChem, rdDepictor, rdMolAlign


BOND_TYPES = {1: Chem.BondType.SINGLE, 2: Chem.BondType.DOUBLE, 3: Chem.BondType.TRIPLE}


class ConformerError(ValueError):
    """RDKit was unable to generate a 3D conformer."""


def read_molecule(smiles, sdf):
    if bool(smiles) == bool(sdf):
        raise ValueError("Envie SMILES ou SDF.")
    if sdf:
        records = [record for record in sdf.split("$$$$") if record.strip()]
        if len(records) != 1:
            raise ValueError("Importe uma molécula por arquivo.")
        record = records[0]
        if "M  END" not in record:
            raise ValueError("Arquivo SDF inválido.")
        molecule = Chem.MolFromMolBlock(record.split("M  END", 1)[0] + "M  END\n", removeHs=False)
    else:
        params = Chem.SmilesParserParams()
        params.parseName = False
        params.allowCXSMILES = False
        molecule = Chem.MolFromSmiles(smiles, params)
    if molecule is None or not 1 <= molecule.GetNumAtoms() <= 250:
        raise ValueError("A molécula deve ser válida e ter entre 1 e 250 átomos.")
    for atom in molecule.GetAtoms():
        atom.SetAtomMapNum(0)
    return molecule


def build_conformer(molecule):
    try:
        hydrogenated = Chem.AddHs(molecule)
        parameters = AllChem.ETKDGv3()
        parameters.randomSeed = 2026
        parameters.timeout = 4
        if AllChem.EmbedMolecule(hydrogenated, parameters) >= 0:
            original = hydrogenated.GetConformer()
            conformer = Chem.Conformer(molecule.GetNumAtoms())
            conformer.Set3D(True)
            for index in range(molecule.GetNumAtoms()):
                conformer.SetAtomPosition(index, original.GetAtomPosition(index))
            fragments = Chem.GetMolFrags(molecule)
            if len(fragments) > 1:
                next_x = 0.0
                for fragment in fragments:
                    points = [conformer.GetAtomPosition(i) for i in fragment]
                    offset = next_x - min(point.x for point in points)
                    for atom_index, point in zip(fragment, points):
                        conformer.SetAtomPosition(atom_index, (point.x + offset, point.y, point.z))
                    next_x = max(point.x for point in points) + offset + 4.0
            molecule.RemoveAllConformers()
            molecule.AddConformer(conformer, assignId=True)
            return
    except (RuntimeError, ValueError) as error:
        raise ConformerError("Não foi possível gerar a geometria 3D para esta estrutura.") from error
    raise ConformerError("Não foi possível gerar a geometria 3D para esta estrutura.")


def molblock_with_stereo(molecule):
    # A conformer can depict one orientation even when the graph has no specified stereoisomer.
    output = Chem.Mol(molecule)
    for center in Chem.FindPotentialStereo(output):
        if center.type != Chem.StereoType.Atom_Tetrahedral or center.specified == Chem.StereoSpecified.Specified:
            continue
        atom = output.GetAtomWithIdx(center.centeredOn)
        bond = next((bond for bond in atom.GetBonds()
                     if bond.GetBeginAtomIdx() == atom.GetIdx()
                     and bond.GetBondType() == Chem.BondType.SINGLE
                     and bond.GetBondDir() in (Chem.BondDir.NONE, Chem.BondDir.UNKNOWN)), None)
        if bond is not None:
            bond.SetBondDir(Chem.BondDir.UNKNOWN)
    return Chem.MolToMolBlock(output)


def serialize(molecule, atom_ids, revision_id=None):
    if not molecule.GetNumConformers() or not molecule.GetConformer().Is3D():
        build_conformer(molecule)
    original = molecule.GetConformer()
    depiction = Chem.Mol(molecule)
    rdDepictor.Compute2DCoords(depiction)
    layout = depiction.GetConformer()
    atoms = []
    for atom, atom_id in zip(molecule.GetAtoms(), atom_ids):
        index = atom.GetIdx()
        point = original.GetAtomPosition(index)
        planar = layout.GetAtomPosition(index)
        if not all(math.isfinite(value) for value in (point.x, point.y, point.z)):
            raise ValueError("A estrutura contém coordenadas inválidas.")
        atoms.append({
            "id": atom_id, "element": atom.GetSymbol(), "x": point.x, "y": point.y,
            "z": point.z, "x2d": planar.x, "y2d": planar.y, "charge": atom.GetFormalCharge(),
            "stereo_specified": atom.GetChiralTag() != Chem.ChiralType.CHI_UNSPECIFIED,
        })
    bonds = []
    for bond in molecule.GetBonds():
        source, target = atom_ids[bond.GetBeginAtomIdx()], atom_ids[bond.GetEndAtomIdx()]
        bonds.append({"id": "-".join(sorted((source, target), key=int)), "source": source,
                      "target": target, "order": bond.GetBondTypeAsDouble()})
    return {
        "smiles": Chem.MolToSmiles(molecule), "molblock": molblock_with_stereo(molecule),
        "atoms": atoms, "bonds": bonds, "revision_id": revision_id, "is_3d": original.Is3D(),
    }


def edit(current, operations, next_atom):
    source = Chem.MolFromMolBlock(current["molblock"], removeHs=False)
    molecule = Chem.RWMol(source)
    for atom, saved in zip(molecule.GetAtoms(), current["atoms"]):
        if saved.get("stereo_specified") is False:
            atom.SetChiralTag(Chem.ChiralType.CHI_UNSPECIFIED)
    Chem.Kekulize(molecule, clearAromaticFlags=True)
    atom_ids = [atom["id"] for atom in current["atoms"]]

    def index(atom_id):
        if atom_id not in atom_ids:
            raise ValueError("O átomo selecionado não existe nesta revisão.")
        return atom_ids.index(atom_id)

    for operation in operations:
        kind = operation.type
        if kind == "add_atom":
            new_index = molecule.AddAtom(Chem.Atom(operation.element))
            atom_ids.append(str(next_atom))
            next_atom += 1
            if operation.attach_to is not None:
                molecule.AddBond(index(operation.attach_to), new_index, BOND_TYPES[operation.order])
        elif kind == "remove_atom":
            atom_index = index(operation.atom_id)
            molecule.RemoveAtom(atom_index)
            atom_ids.pop(atom_index)
        elif kind == "set_element":
            atom = molecule.GetAtomWithIdx(index(operation.atom_id))
            atom.SetAtomicNum(Chem.GetPeriodicTable().GetAtomicNumber(operation.element))
        elif kind == "set_charge":
            molecule.GetAtomWithIdx(index(operation.atom_id)).SetFormalCharge(operation.charge)
        else:
            source_index, target_index = index(operation.source), index(operation.target)
            if source_index == target_index:
                raise ValueError("Uma ligação precisa conectar dois átomos diferentes.")
            bond = molecule.GetBondBetweenAtoms(source_index, target_index)
            if kind == "add_bond" and bond is None:
                molecule.AddBond(source_index, target_index, BOND_TYPES[operation.order])
            elif kind == "set_bond" and bond is not None:
                bond.SetBondType(BOND_TYPES[operation.order])
                bond.SetIsAromatic(False)
            elif kind == "remove_bond" and bond is not None:
                molecule.RemoveBond(source_index, target_index)
            else:
                raise ValueError("Esta edição não corresponde ao estado atual da ligação.")
    if not 1 <= molecule.GetNumAtoms() <= 250:
        raise ValueError("A molécula deve ter entre 1 e 250 átomos.")
    Chem.SanitizeMol(molecule)
    molecule.RemoveAllConformers()
    build_conformer(molecule)
    source_indices = {atom["id"]: index for index, atom in enumerate(current["atoms"])}
    shared_atoms = [(index, source_indices[atom_id]) for index, atom_id in enumerate(atom_ids)
                    if atom_id in source_indices]
    if shared_atoms:
        rdMolAlign.AlignMol(molecule, source, atomMap=shared_atoms)
    candidate = serialize(molecule, atom_ids)
    warnings = []
    if len(Chem.GetMolFrags(molecule)) > 1:
        warnings.append("A estrutura contém fragmentos desconectados.")
    return candidate, next_atom, warnings
