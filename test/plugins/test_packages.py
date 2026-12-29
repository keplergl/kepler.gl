# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

import json
import shutil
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
        return {p.name: p for p in Path(tmp.name).rglob("*.zip")}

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
                        self.assertIn("skills/animation-storytelling/SKILL.md", files)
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

    def test_release_isolation(self):
        workflow = (ROOT / ".github/workflows/publish-plugin.yml").read_text()
        self.assertIn("path: ${{ steps.packages.outputs.paths }}", workflow)
        self.assertNotIn("path: dist/plugins/*.zip", workflow)
        release = workflow.split("uses: softprops/action-gh-release@", 1)[1]
        self.assertRegex(release, r"""(?m)^\s+make_latest:\s*['"]?false['"]?\s*$""")
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp)
            for name, prefix, count in [("kepler.gl", "plugin-v", 4),
                                         ("kepler-gl-live", "plugin-live-v", 3)]:
                version = json.loads((ROOT / "plugins" / name / "plugin.json").read_text())["version"]
                tag = prefix + version
                cmd = [sys.executable, "scripts/package-plugin.py", tmp, "--tag", tag]
                files = subprocess.check_output(cmd, cwd=ROOT, text=True).splitlines()
                self.assertEqual(len(files), count)
                self.assertEqual({Path(f).parent for f in files}, {output / tag})
                self.assertEqual(set(map(Path, files)), set((output / tag).glob("*.zip")))

    def test_no_hidden_servers_or_command_drift(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for folder in ["plugins", ".agents/plugins", ".claude-plugin", "src/mcp/skill/kepler"]:
                shutil.copytree(ROOT / folder, root / folder)
            validator = Path("scripts/validate-plugin-manifests.js")
            (root / "scripts").mkdir()
            shutil.copy(ROOT / validator, root / validator)

            def validate():
                return subprocess.run(["node", str(validator)], cwd=root, capture_output=True)

            self.assertEqual(validate().returncode, 0)
            path = root / "plugins/kepler.gl/plugin.json"
            original = path.read_text()
            data = json.loads(original)
            data["extensions"]["com.openai"]["interface"]["category"] = "Data Visualization"
            path.write_text(json.dumps(data))
            result = validate()
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(b"not an OpenAI directory category", result.stderr)
            path.write_text(original)
            for file, key, value in [
                ("kepler.gl/.claude-plugin/plugin.json", "mcpServers", {"other": {"command": "node"}}),
                ("kepler.gl/plugin.json", "mcpServers", "./custom.json"),
                ("kepler-gl-live/mcp.json", "mcpServers", {"extra": {"command": "node"}}),
                ("kepler-gl-live/.mcp.json", "mcpServers", {"extra": {"command": "node"}}),
            ]:
                path = root / "plugins" / file
                original = path.read_text()
                data = json.loads(original)
                if key in data:
                    data[key].update(value)
                else:
                    data[key] = value
                path.write_text(json.dumps(data))
                with self.subTest(file=file):
                    self.assertNotEqual(validate().returncode, 0)
                path.write_text(original)
            for filename in ["mcp.json", ".mcp.json"]:
                path = root / "plugins/kepler-gl-live" / filename
                original = path.read_text()
                for change in [{"env": {"EXTRA": "1"}}, {"command": "node"}, {"args": ["--version"]}]:
                    data = json.loads(original)
                    data["mcpServers"]["kepler-gl-live"].update(change)
                    path.write_text(json.dumps(data))
                    with self.subTest(filename=filename, change=change):
                        self.assertNotEqual(validate().returncode, 0)
                path.write_text(original)
