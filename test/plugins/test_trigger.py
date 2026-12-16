import json
from pathlib import Path
import tempfile
import unittest

from unittest.mock import patch
from trigger import CASES, main, verify
from test_maps import EX, render


class TriggerChecks(unittest.TestCase):
    def test_unbranded_cases(self):
        self.assertEqual(set(CASES), {"plain", "auto", "html", "live", "python", "diagram"})
        for case in CASES.values():
            self.assertNotRegex(case["prompt"].lower(), "kepler|skill|插件|技能|live-map|interactive-maps")

    def test_codex_requires_read_and_output(self):
        event = {"type":"item.completed","item":{
            "command":"cat /plugin/skills/interactive-maps/SKILL.md",
            "exit_code":0,"aggregated_output":"name: interactive-maps"}}
        case = CASES["html"]
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            self.assertFalse(verify(case, folder, json.dumps(event))["pass"])
            render(json.loads((EX / "visits.json").read_text()), EX / "stops.csv", folder / "stores.html")
            self.assertTrue(verify(case, folder, json.dumps(event))["pass"])
            event["item"]["exit_code"] = 1
            self.assertFalse(verify(case, folder, json.dumps(event))["pass"])

    def test_claude_requires_tool_result_and_correct_layer(self):
        call = {"type":"tool_use","id":"call","name":"Skill",
                "input":{"skill":"kepler-gl:interactive-maps"}}
        result = {"type":"tool_result","tool_use_id":"call"}
        def log():
            return "\n".join(json.dumps({"type":role,"message":{"content":[block]}})
                             for role, block in [("assistant",call),("user",result)])
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            render(json.loads((EX / "density.json").read_text()), EX / "pickups.csv", folder / "heat.html")
            self.assertTrue(verify(CASES["auto"], folder, log())["pass"])
            self.assertFalse(verify(CASES["plain"], folder, log())["pass"])
            result["is_error"] = True
            self.assertFalse(verify(CASES["auto"], folder, log())["pass"])

    def test_live_rejects_a_different_existing_layer(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            lines = [json.dumps({"type": "item.completed", "item": {
                "command": "cat /plugin/skills/live-map/SKILL.md",
                "exit_code": 0, "aggregated_output": "name: live-map"}})]

            def add(tool, args, output):
                lines.append(json.dumps({"type": "item.completed", "item": {
                    "status": "completed", "tool": tool, "arguments": args,
                    "result": {"content": [{"text": json.dumps(output)}]}}}))

            add("map_open-browser", {}, {})
            add("map_load-data", {"filePath": str(folder / "stops.csv")}, {"datasetId": "stores"})
            add("map_add-layer", {"layerType": "point", "colorBy": "visits"}, {"layerId": "new"})
            for dataset, layer, ok in [("other", "new", False), ("stores", "old", False),
                                       ("stores", "new", True)]:
                add("map_get-dataset-context", {}, {"datasets": [
                    {"datasetId": dataset, "layers": [{"type": "point", "id": layer}]}]})
                self.assertEqual(verify(CASES["live"], folder, "\n".join(lines))["pass"], ok)
                lines.pop()

    def test_diagram_requires_output_and_no_map_activity(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            case = CASES["diagram"]
            self.assertFalse(verify(case, folder, "")["pass"])
            (folder / "onboarding.md").write_text("```mermaid\nmindmap\n  root((Team))\n```")
            self.assertTrue(verify(case, folder, "")["pass"])
            event = {"type": "item.completed", "item": {
                "status": "completed", "tool": "map_open-browser", "arguments": {},
                "result": {"content": []}}}
            self.assertFalse(verify(case, folder, json.dumps(event))["pass"])

    def test_claude_checkout_keeps_fixture_working_directory(self):
        plugins = Path(__file__).resolve().parents[2] / "plugins"
        with tempfile.TemporaryDirectory() as tmp, \
                patch("sys.argv", ["trigger.py", "claude", "auto", "--claude-plugins", str(plugins)]), \
                patch("trigger.tempfile.mkdtemp", return_value=tmp), \
                patch("trigger.subprocess.run") as run, patch("builtins.print"):
            run.return_value.stdout = ""
            with self.assertRaises(SystemExit):
                main()
            self.assertEqual(run.call_args.kwargs["cwd"], Path(tmp))
            self.assertTrue((Path(tmp) / "pickups.csv").is_file())
