from pathlib import Path

import gemmi


def read_protein(filename, content):
    suffix = Path(filename).suffix.lower()
    try:
        if suffix in {".cif", ".mmcif"}:
            format_name = "cif"
            structure = gemmi.make_structure_from_block(gemmi.cif.read_string(content).sole_block())
        elif suffix in {".pdb", ".ent"}:
            format_name = "pdb"
            structure = gemmi.read_pdb_string(content)
        else:
            raise ValueError("Use um arquivo PDB ou mmCIF.")
    except RuntimeError as error:
        raise ValueError("Arquivo de estrutura inválido.") from error
    residues = {}
    if len(structure):
        for chain in structure[0]:
            for residue in chain:
                if not gemmi.find_tabulated_residue(residue.name).is_amino_acid():
                    continue
                key = (chain.name, str(residue.seqid))
                entry = {"chain": chain.name, "residue": str(residue.seqid), "name": residue.name}
                alpha = residue.find_atom("CA", "*")
                if alpha is not None:
                    entry["alpha_carbon_xyz_angstrom"] = list(alpha.pos)
                residues[key] = entry
    if not residues or len(residues) > 10000:
        raise ValueError("O arquivo deve conter entre 1 e 10.000 resíduos.")
    return {
        "filename": Path(filename).name, "format": format_name, "content": content,
        "residues": list(residues.values()),
    }
