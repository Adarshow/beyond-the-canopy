"""Trace the trusted publisher SpeciesNet crop classifier for offline inference."""

import argparse
import json
from pathlib import Path

import torch
from torch.jit._trace import trace


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    root = args.folder.resolve()
    info = json.loads((root / "info.json").read_text(encoding="utf-8"))
    if info["type"] != "always_crop":
        parser.error("Select the official SpeciesNet crop checkpoint.")
    source = root / Path(info["classifier"]).name
    model = torch.load(source, map_location="cpu", weights_only=False).eval()
    torch.set_num_threads(min(torch.get_num_threads(), 4))
    with torch.no_grad():
        sample = torch.zeros((1, 480, 480, 3), dtype=torch.float32)
        result = trace(model, sample, check_trace=False)
        # Compare on a different input and batch size before publishing.
        probe = torch.rand((2, 480, 480, 3), generator=torch.Generator().manual_seed(101))
        torch.testing.assert_close(result(probe), model(probe))
        destination = root / "classifier.torchscript.pt"
        temporary = root / "classifier.torchscript.tmp.pt"
        try:
            result.save(str(temporary))
            temporary.replace(destination)
        finally:
            temporary.unlink(missing_ok=True)
        print(destination)


if __name__ == "__main__":
    main()
