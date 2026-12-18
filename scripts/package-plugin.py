#!/usr/bin/env python3

# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Package plugin clients independently. A release tag selects exactly one version."""
import argparse
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
TARGETS = {
    "kepler.gl": "plugin-v",
    "kepler-gl-live": "plugin-live-v",
}
CLIENT_FILES = {
    "claude": {".claude-plugin", ".mcp.json"},
    "codex": {"plugin.json", "mcp.json"},
    "cursor": {".cursor-plugin"},
}


def package(output, tag=None):
    archives = []
    for folder, prefix in TARGETS.items():
        root = ROOT / "plugins" / folder
        manifest = json.loads((root / "plugin.json").read_text())
        if tag and tag != prefix + manifest["version"]:
            continue
        directory = output / (prefix + manifest["version"])
        directory.mkdir(parents=True, exist_ok=True)
        shared = {"skills", "assets", "README.md", "LICENSE", "bridge.cjs"}
        clients = {**CLIENT_FILES, "source": set().union(*CLIENT_FILES.values())}
        for client, include in clients.items():
            if client == "cursor" and not (root / ".cursor-plugin").is_dir():
                continue
            suffix = "plugin-source" if client == "source" else client
            dest = directory / f'{manifest["name"]}-{suffix}.zip'
            with ZipFile(dest, "w", compression=ZIP_DEFLATED) as archive:
                for path in sorted(root.rglob("*")):
                    rel = path.relative_to(root)
                    if rel.parts[0] not in shared | include or not path.is_file():
                        continue
                    if "__pycache__" in rel.parts or path.name == ".DS_Store":
                        continue
                    if path.name != "LICENSE" and path.suffix not in {
                        ".md", ".py", ".html", ".json", ".svg", ".png", ".cjs"
                    }:
                        continue
                    if path.is_symlink():
                        raise ValueError(f"Plugin file must be self-contained: {rel}")
                    archive.write(path, rel)
            archives.append(dest)
    if not archives:
        raise ValueError(f"Release tag {tag!r} does not match a plugin version")
    return archives


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--tag")
    options = parser.parse_args()
    for artifact in package(options.output, options.tag):
        print(artifact)
