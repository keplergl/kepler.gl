# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

import json
import textwrap
from pathlib import Path
import tempfile
import unittest

from unittest.mock import patch
from attached import LAYER, respond
from story import check_frames, check_tracks
from trigger import CASES, main, verify
from samples import FIXTURES, write_sample
from test_maps import recipe_for, render


class TriggerChecks(unittest.TestCase):
    def test_unbranded_cases(self):
        self.assertEqual(set(CASES), {"plain", "auto", "html", "live", "python", "diagram", "attached",
                                      "bloom", "ridge", "beacons"})
        for case in CASES.values():
            self.assertNotRegex(case["prompt"].lower(), "kepler|skill|插件|技能|live-map|interactive-maps|animation-storytelling")

    def test_codex_requires_read_and_output(self):
        event = {"type":"item.completed","item":{
            "command":"cat /plugins/kepler.gl/skills/interactive-maps/SKILL.md",
            "exit_code":0,"aggregated_output":"name: interactive-maps"}}
        case = CASES["html"]
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            self.assertFalse(verify(case, folder, json.dumps(event))["pass"])
            render(recipe_for("visits"), write_sample(folder, "stops.csv"), folder / "stores.html")
            self.assertTrue(verify(case, folder, json.dumps(event))["pass"])
            bad = json.dumps(event).replace("/plugins/kepler.gl/", "/plugins/other/")
            self.assertFalse(verify(case, folder, bad)["pass"])
            event["item"]["exit_code"] = 1
            self.assertFalse(verify(case, folder, json.dumps(event))["pass"])

            # The verifier must detect edits even if the trial also changed its input.
            event["item"]["exit_code"] = 0
            for path in [folder / "stops.csv", folder / "stores.html"]:
                self.assertIn("Marina", path.read_text())
                path.write_text(path.read_text().replace("Marina", "Changed"))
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
            render(recipe_for("density"), write_sample(folder, "pickups.csv"), folder / "heat.html")
            self.assertTrue(verify(CASES["auto"], folder, log())["pass"])
            self.assertFalse(verify(CASES["plain"], folder, log())["pass"])
            self.assertFalse(verify(CASES["auto"], folder, log().replace("kepler-gl:", "other:"))["pass"])
            result["is_error"] = True
            self.assertFalse(verify(CASES["auto"], folder, log())["pass"])

    @staticmethod
    def skill(plugin, name):
        return json.dumps({"type": "item.completed", "item": {
            "command": f"cat /plugins/{plugin}/skills/{name}/SKILL.md",
            "exit_code": 0, "aggregated_output": "name: " + name}})

    @staticmethod
    def call(tool, args, data, server="kepler-gl-live"):
        return json.dumps({"type": "item.completed", "item": {
            "status": "completed", "server": server, "tool": tool, "arguments": args,
            "result": {"content": [{"text": json.dumps(data)}]}}})

    def test_live_requires_current_layer_and_trusted_server(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            case = CASES["live"]
            empty = self.call("map_get-dataset-context", {}, {"datasets": []})
            guide = self.call("kepler_get-map-skill", {}, {"guide": "Map management"})
            lines = [
                self.skill("kepler-gl-live", "live-map"),
                self.call("map_open-browser", {}, {"connected": True, "toolsNegotiated": True}),
                guide, empty,
                self.call("map_load-data", {"filePath": str(folder / "stops.csv")}, {"datasetId": "stores"}),
                self.call("map_add-layer", {"layerType": "point", "colorBy": "visits",
                                            "datasetName": "shops"}, {"layerId": "new"}),
            ]
            for dataset, layer, ok in [("other", "new", False), ("stores", "old", False),
                                       ("stores", "new", True)]:
                state = {"datasetId": dataset, "datasetName": "shops",
                         "fields": {"lat": "real", "lng": "real", "visits": "integer"},
                         "layers": [{"type": "point", "id": layer, "geometryColumns": {
                             "lat": {"value": "lat"}, "lng": {"value": "lng"}}}]}
                final = self.call("map_get-dataset-context", {}, {"datasets": [state]})
                log = "\n".join(lines + [final])
                self.assertEqual(verify(case, folder, log)["pass"], ok)
            by_id = log.replace('"shops"', '"stores"', 1)
            self.assertTrue(verify(case, folder, by_id)["pass"])
            result = verify(case, folder, log)
            self.assertEqual(result["colorRequested"], "visits")
            self.assertIsNone(result["colorReadback"])
            fallback = json.dumps({"type": "item.completed", "item": {
                "command": "cat /plugins/kepler-gl-live/skills/live-map/references/map-management.md",
                "exit_code": 0, "aggregated_output": "# Kepler map management"}})
            offline = log.replace(guide, fallback)
            self.assertTrue(verify(case, folder, offline)["pass"])
            exposed = offline.replace(lines[1], self.call("map_open-browser", {}, {
                "connected": True, "toolsNegotiated": True, "capabilities": {"tools": ["kepler_get-map-skill"]}}))
            missing = verify(case, folder, exposed)
            self.assertTrue(missing["artifact"])
            self.assertFalse(missing["workflow"])
            self.assertFalse(missing["pass"])
            for bad in [log + "\n" + empty, log + "\n" + self.call("map_remove-layer", {}, {}),
                        log.replace('"server": "kepler-gl-live"', '"server": "other"'),
                        log.replace(guide + "\n", ""), log.replace("true", "false"),
                        log.replace('"shops"', '"other"', 1), log.replace("visits", "wrong", 1)]:
                self.assertFalse(verify(case, folder, bad)["pass"])

    def test_attached_edits_need_readback_and_no_new_tab(self):
        state = {"radius": 5}
        lines = [self.skill("kepler.gl", "kepler-gl-app")]
        for name, args in [("map_get-dataset-context", {}),
                           ("map_set-layer-options", {"layerId": LAYER, "options": {"radius": 12}}),
                           ("map_get-layer-options", {"layerId": LAYER})]:
            result = respond({"method": "tools/call", "params": {"name": name, "arguments": args}}, state)
            lines.append(self.call(name, args, json.loads(result["content"][0]["text"]), "attached"))
        case = CASES["attached"]
        log = "\n".join(lines)
        self.assertTrue(verify(case, FIXTURES, log)["pass"])
        for bad in ["\n".join(lines[:-1]), log + "\n" + self.call("map_open-browser", {}, {}),
                    log.replace("kepler-gl-app", "live-map"), log.replace("12", "8")]:
            self.assertFalse(verify(case, FIXTURES, bad)["pass"])

    def test_script_needs_reachable_data_and_export(self):
        script = """import pandas as pd
from keplergl import KeplerGl
df = pd.read_csv("stops.csv")
layer = {"type": "point", "config": {"dataId": "shops", "columns": {"lat": "lat", "lng": "lng"}},
         "visualChannels": {"colorField": {"name": "visits"}}}
config = {"config": {"visState": {"layers": [layer]}}}
m = KeplerGl(data={"shops": df}, config=config)
m.save_to_html(file_name="stores.html")
"""
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            log = self.skill("kepler.gl", "keplergl-python")
            path = folder / "stores.py"
            path.write_text(script)
            self.assertTrue(verify(CASES["python"], folder, log)["pass"])
            for extra in ['center = (df["lat"].min() + df["lat"].max()) / 2', 'half = 10 / 2']:
                path.write_text(script.replace("layer =", extra + "\nlayer ="))
                self.assertTrue(verify(CASES["python"], folder, log)["pass"])
            rooted = "from pathlib import Path\n" + script.replace(
                'file_name="stores.html"', 'file_name=Path(__file__).parent / "stores.html"')
            path.write_text(rooted)
            self.assertTrue(verify(CASES["python"], folder, log)["pass"])
            defaults = ("import sys\n" + script.replace(
                'pd.read_csv("stops.csv")',
                'pd.read_csv(sys.argv[1] if len(sys.argv) > 1 else "stops.csv").rename(columns={"lat":"lat"})'
            ).replace('file_name="stores.html"', 'file_name=sys.argv[2] if len(sys.argv) > 2 else "stores.html"'))
            path.write_text(defaults)
            self.assertTrue(verify(CASES["python"], folder, log)["pass"])
            run = json.dumps({"type": "item.completed", "item": {"command": "python3 stores.py"}})
            self.assertFalse(verify(CASES["python"], folder, log + "\n" + run)["pass"])
            for bad in ["if False:\n" + textwrap.indent(script, "    "),
                        "def unused():\n" + textwrap.indent(script, "    "),
                        defaults.replace("stops.csv", "wrong.csv"),
                        defaults.replace("stores.html", "other.html"),
                        rooted.replace("Path(__file__).parent", '"."'),
                        script.replace("stops.csv", "other.csv"), script.replace("stores.html", "x.html"),
                        script.replace("visits", "x") + 'unused = "visits"',
                        script.replace('"shops": df', '"shops": other'),
                        script.replace("m.save", "other.save")]:
                path.write_text(bad)
                self.assertFalse(verify(CASES["python"], folder, log)["pass"])

    def test_diagram_requires_output_and_no_map_activity(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            case = CASES["diagram"]
            self.assertFalse(verify(case, folder, "")["pass"])
            (folder / "onboarding.md").write_text("```mermaid\nmindmap\n  root((Team))\n```")
            self.assertFalse(verify(case, folder, "")["pass"])
            (folder / "onboarding.md").write_text(
                "```mermaid\nmindmap\n  root((Team))\n    报到\n    培训\n    导师见面\n```")
            self.assertTrue(verify(case, folder, "")["pass"])
            call = {"type": "assistant", "message": {"content": [{"type": "tool_use",
                    "id": "1", "name": "mcp__other__map_open-browser", "input": {}}]}}
            error = {"type": "user", "message": {"content": [{"type": "tool_result",
                     "tool_use_id": "1", "is_error": True}]}}
            for trace in [[call], [call, error]]:
                self.assertFalse(verify(case, folder, "\n".join(map(json.dumps, trace)))["pass"])
            event = {"type": "item.completed", "item": {
                "status": "completed", "tool": "map_open-browser", "arguments": {},
                "result": {"content": []}}}
            self.assertFalse(verify(case, folder, json.dumps(event))["pass"])
            event["item"]["status"] = "failed"
            self.assertFalse(verify(case, folder, json.dumps(event))["pass"])
            event["type"] = "item.started"
            self.assertFalse(verify(case, folder, json.dumps(event))["pass"])

    def test_story_rejects_frozen_or_reversed_frames(self):
        dark = bytes([9, 16, 29])
        red, green = bytes([246, 62, 76]), bytes([109, 230, 159])
        for name, start, end in [("bloom", red, green), ("ridge", dark, green),
                                 ("beacons", dark, red)]:
            check_frames(name, start, end)
            with self.assertRaises(AssertionError):
                check_frames(name, start, start)
            with self.assertRaises(AssertionError):
                check_frames(name, end, start)

    def test_story_tracks_require_the_geographic_change(self):
        def track(start, end, t=1000, prop="opacity"):
            return {prop: [{"startTimeMs": t, "endTimeMs": t + 200,
                            "startValue": start, "endValue": end}]}

        camera = {"longitude": -73.96088, "latitude": 40.78006, "zoom": 16}
        wide = {"camera": dict(camera, zoom=14)}
        tour = {"durationMs": 3000, "tour": {"stops": [wide, {"camera": camera}]}}
        bloom = {("layer", "april"): track(1, 0), ("layer", "june"): track(0, 1)}
        for tracks in bloom.values():
            tracks["opacity"][0]["endTimeMs"] = 2000
        check_tracks("bloom", tour, bloom)
        with self.assertRaises(AssertionError):
            check_tracks("bloom", tour, {**bloom, ("layer", "june"): bloom["layer", "april"]})

        tour["tour"]["stops"] = [{"camera": {"longitude": -5.091, "latitude": 48.452, "zoom": 11.5}}]
        names = ["creach", "jument", "nividic", "stiff", "kereon"]
        lights = {("layer", name): track(0, 1, n * 500) for n, name in enumerate(names)}
        check_tracks("beacons", tour, lights)
        with self.assertRaises(AssertionError):
            check_tracks("beacons", tour, dict.fromkeys(lights, track(0, 1)))

    def test_story_requires_native_previews_job_and_saved_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            case = CASES["ridge"]
            job = {"jobId": "native", "settings": {"width": 640, "height": 480, "durationMs": 3000,
                   "frameRate": 30, "format": "webm", "cameraAnimation": True}}
            context = {"datasets": [{"layers": [{"id": "hawaiian", "type": "hexagonId"}]}]}
            video = self.call("map_export-video", {"action": "status", "jobId": "native"},
                              {"jobId": "native", "status": "succeeded",
                               "artifact": {"size": 4, "mimeType": "video/webm"}})
            preview = self.call("map_render-preview", {"cameraTimeMs": 2800}, {})
            block = {"startTimeMs": 0, "endTimeMs": 3000, "startValue": 5000, "endValue": 0}
            lines = [
                self.skill("kepler-gl-live", "animation-storytelling"),
                self.call("map_open-browser", {}, {"connected": True, "toolsNegotiated": True}),
                self.call("kepler_get-map-skill", {}, {}),
                self.call("map_get-dataset-context", {}, {"datasets": []}),
                self.call("map_open-project", {"filePath": str(folder / case["source"])},
                          {"status": "loaded", "layerIds": ["hawaiian"]}),
                self.call("map_camera-tour", {"action": "set"},
                          {"durationMs": 3000, "tour": {"stops": [{"camera": {
                              "longitude": -155.98, "latitude": 19.8, "zoom": 9.85}}]}}),
                self.call("map_property-transitions", {"action": "add"},
                          {"target": {"type": "effect", "id": "water"}, "tracks": {"height": [block]}}),
                self.call("map_render-preview", {"cameraTimeMs": 0}, {}),
                preview,
                self.call("map_export-video", {"action": "capabilities"},
                          {"available": True, "formats": ["webm"]}),
                self.call("map_get-dataset-context", {}, context),
                self.call("map_export-video", {"action": "start"}, job),
                video
            ]
            log = "\n".join(lines)
            self.assertFalse(verify(case, folder, log)["pass"])
            (folder / "story.webm").write_bytes(b"fake")
            self.assertFalse(verify(case, folder, log)["pass"])
            with patch("story.check_video", return_value={"frames": 90}):
                self.assertTrue(verify(case, folder, log)["pass"])
                opened, guide = lines[1:3]
                pending = opened.replace('"completed"', '"failed"')
                ready = self.call("map_get-status", {}, {"connected": True, "toolsNegotiated": True,
                    "capabilities": {"tools": ["kepler_get-map-skill"]}})
                recovered = log.replace(opened, pending + "\n" + ready)
                self.assertTrue(verify(case, folder, recovered)["pass"])
                fallback = json.dumps({"type": "item.completed", "item": {
                    "command": "cat /plugins/kepler-gl-live/skills/live-map/references/map-management.md",
                    "exit_code": 0, "aggregated_output": "# Kepler map management"}})
                failed = guide.replace('"completed"', '"failed"')
                offline = recovered.replace(guide, failed + "\n" + fallback)
                self.assertTrue(verify(case, folder, offline)["pass"])
                self.assertTrue(verify(case, folder, log.replace(guide, fallback))["pass"])
                check = lines[-3]
                unchecked = log.replace(check + "\n", "")
                for bad in [unchecked, unchecked + "\n" + check,
                            unchecked.replace(lines[6], check + "\n" + lines[6]),
                            log.replace(opened, pending), recovered.replace(guide, fallback),
                            offline.replace("live-map/references", "other/references"),
                            "\n".join(lines[:-1]), "\n".join(lines[:3] + lines[4:]),
                            log.replace("5000", "500"), log.replace("2800", "0"),
                            log.replace(video, video.replace("native", "other")),
                            log.replace("succeeded", "failed"), log.replace("animation-storytelling", "live-map"),
                            log.replace("kepler-gl-live", "other"), log.replace("3000", "0")]:
                    self.assertFalse(verify(case, folder, bad)["pass"])


    def test_story_trial_keeps_bridge_artifacts_in_its_own_directory(self):
        plugins = Path(__file__).resolve().parents[2] / "plugins"
        with tempfile.TemporaryDirectory() as tmp, \
                patch("sys.argv", ["trigger.py", "claude", "bloom", "--claude-plugins", str(plugins)]), \
                patch("trigger.tempfile.mkdtemp", return_value=tmp), \
                patch("trigger.shutil.which", return_value="/tools"), \
                patch("trigger.subprocess.run") as run, patch("builtins.print"):
            run.return_value.stdout = ""
            with self.assertRaises(SystemExit):
                main()
            env = run.call_args.kwargs["env"]
            temp = Path(env["TMPDIR"])
            self.assertTrue(temp.is_dir())
            self.assertEqual(temp.parent, run.call_args.kwargs["cwd"])
            self.assertEqual({env[k] for k in ("TMP", "TEMP")}, {str(temp)})
            self.assertEqual((Path(tmp) / "bloom.json").read_bytes(), (FIXTURES / "bloom.json").read_bytes())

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
            self.assertEqual(len((Path(tmp) / "pickups.csv").read_text().splitlines()), 738)
