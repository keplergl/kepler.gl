# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[2]


class PluginPackages(unittest.TestCase):
    def build(self, tag=None):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        cmd = [sys.executable, "scripts/package-plugin.py", tmp.name]
        subprocess.run(cmd + (["--tag", tag] if tag else []), cwd=ROOT, check=True,
                       capture_output=True)
        return {p.name: p for p in Path(tmp.name).glob("*.zip")}

    def test_separate_release_tags_and_client_contents(self):
        builds = self.build()
        names = set()
        for folder, prefix in [("kepler.gl", "plugin-v"), ("kepler-gl-live", "plugin-live-v")]:
            root = ROOT / "plugins" / folder
            manifest = json.loads((root / "plugin.json").read_text())
            live = folder == "kepler-gl-live"
            by_tag = self.build(prefix + manifest["version"])
            clients = ["claude", "codex", "plugin-source"] + ([] if live else ["cursor"])
            expected = {manifest["name"] + "-" + client + ".zip" for client in clients}
            self.assertEqual(set(by_tag), expected)
            names.update(expected)
            for client in clients:
                name = manifest["name"] + "-" + client + ".zip"
                with ZipFile(by_tag[name]) as archive:
                    files = set(archive.namelist())
                    for target, file in [("claude", ".claude-plugin/plugin.json"),
                                         ("codex", "plugin.json"), ("cursor", ".cursor-plugin/plugin.json")]:
                        has_manifest = target in clients and client in (target, "plugin-source")
                        self.assertEqual(file in files, has_manifest)
                        if has_manifest:
                            self.assertEqual(json.loads(archive.read(file))["name"], manifest["name"])
                    self.assertEqual("mcp.json" in files, live and client in ("codex", "plugin-source"))
                    self.assertEqual(".mcp.json" in files, live and client in ("claude", "plugin-source"))
                    self.assertEqual("bridge.cjs" in files, live)
                    self.assertFalse(any("__pycache__" in path for path in files))
                    if live:
                        self.assertIn("skills/live-map/references/map-management.md", files)
                    else:
                        for resource in ["scripts/render.py", "scripts/map.html", "SKILL.md"]:
                            self.assertIn("skills/interactive-maps/" + resource, files)
                        self.assertIn("skills/keplergl-python/SKILL.md", files)
                        self.assertIn("skills/kepler-gl-app/SKILL.md", files)
        self.assertEqual(set(builds), names)

    def test_wrong_version_does_not_build(self):
        with self.assertRaises(subprocess.CalledProcessError):
            self.build("plugin-live-v999.999.999")
