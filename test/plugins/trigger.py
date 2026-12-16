"""Opt-in CLI regression checks. See plugins/kepler.gl/README.md for costs and permissions."""
import argparse
import ast
import csv
import io
import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CASES = json.loads((ROOT / "prompts.json").read_text(encoding="utf8"))


def events(log):
    calls = {}
    for line in log.splitlines():
        event = json.loads(line)
        if event["type"] == "item.completed":
            item = event["item"]
            if item.get("exit_code") == 0:
                for name in re.findall(r"/skills/(interactive-maps|live-map|keplergl-python|kepler-gl-app)/SKILL.md", item.get("command", "")):
                    if "name: " + name in item.get("aggregated_output", ""):
                        yield "skill", name, None
            if item.get("tool") and item["status"] == "completed" and not (item.get("result") or {}).get("isError"):
                yield item["tool"], item["arguments"], item["result"]["content"]
        if event["type"] not in ("assistant", "user"):
            continue
        for b in event["message"]["content"]:
            if not isinstance(b, dict):
                continue
            if b["type"] == "tool_use":
                calls[b["id"]] = b
            if b["type"] == "tool_result" and not b.get("is_error"):
                call = calls.get(b["tool_use_id"])
                if not call:
                    continue
                if call["name"] == "Skill":
                    yield "skill", call["input"]["skill"].split(":")[-1], None
                elif call["name"].startswith("mcp__"):
                    yield call["name"].split("__")[-1], call["input"], b["content"]


def verify_html(path, case):
    html = path.read_text(encoding="utf8")
    assert "keplerGl.addDataToMap" in html
    decoder = json.JSONDecoder()
    source = decoder.raw_decode(html.split("keplerGl.processCsvData(", 1)[1])[0]
    expected = (ROOT / "examples" / case["source"]).read_text(encoding="utf8")
    rows = list(csv.reader(io.StringIO(source)))
    assert rows == list(csv.reader(io.StringIO(expected))) and len(rows)-1 == case["rows"]
    config = decoder.raw_decode(html.rsplit("var config = ", 1)[1])[0]
    layer, = config["config"]["visState"]["layers"]
    assert layer["type"] == case["layer"]
    if case["layer"] == "point":
        assert layer["visualChannels"]["colorField"]["name"] == "visits"


def verify(case, folder, log):
    actions = list(events(log))
    skills = [name for tool,name,_ in actions if tool == "skill"]
    result = {"skills":skills, "tools":[t for t,_,_ in actions if t != "skill"], "artifact":False}
    try:
        if case["skill"] is None:
            diagram = folder / "onboarding.md"
            assert re.search(r"```mermaid\s+mindmap\b", diagram.read_text(encoding="utf8"))
            assert not list(folder.glob("*.html"))
            result["file"] = diagram.name
        elif case["skill"] == "keplergl-python":
            script = folder / "stores.py"
            tree = ast.parse(script.read_text(encoding="utf8"))
            calls = {n.func.attr for n in ast.walk(tree)
                     if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)}
            assert {"read_csv", "save_to_html"} <= calls
            strings = {n.value for n in ast.walk(tree) if isinstance(n, ast.Constant)}
            assert {"visits", "colorField", "stores.html"} <= strings
            assert not list(folder.glob("*.html"))
            result["file"] = script.name
        elif case["skill"] == "live-map":
            needed = iter(actions)
            dataset_id = layer_id = None
            for tool in ["map_open-browser", "map_load-data", "map_add-layer", "map_get-dataset-context"]:
                _, args, content = next(entry for entry in needed if entry[0] == tool)
                text = content[0]["text"] if isinstance(content, list) else content
                payload = json.loads(text)
                if tool == "map_load-data":
                    dataset_id = payload["datasetId"]
                    assert Path(args["filePath"]).resolve() == (folder / case["source"]).resolve()
                if tool == "map_add-layer":
                    assert args["layerType"] == case["layer"] and args["colorBy"] == "visits"
                    layer_id = payload["layerId"]
            assert dataset_id and layer_id
            assert any(layer["id"] == layer_id and layer["type"] == case["layer"]
                       for d in payload["datasets"] if d["datasetId"] == dataset_id
                       for layer in d["layers"])
        else:
            path, = folder.glob("*.html")
            if "stores.html" in case["prompt"]:
                assert path.name == "stores.html"
            verify_html(path, case)
            result["file"] = path.name
        if case["skill"] != "live-map":
            assert not any(t.startswith(("map_", "kepler_")) for t in result["tools"])
        result["artifact"] = True
    except (AssertionError, OSError, SyntaxError, KeyError, ValueError, TypeError, IndexError, StopIteration) as exc:
        result["error"] = type(exc).__name__
    expected = {case["skill"]} if case["skill"] else set()
    result["pass"] = set(skills) == expected and result["artifact"]
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("client", choices=["codex", "claude"])
    parser.add_argument("case", choices=CASES)
    parser.add_argument("--model")
    parser.add_argument("--claude-plugins", type=Path, metavar="DIR",
                        help="Load both plugins from a trusted checkout or extracted package tree")
    parser.add_argument("--timeout", type=int, default=600)
    opts = parser.parse_args()
    if not __debug__:
        parser.error("Run without -O so artifact assertions are enabled")
    if opts.claude_plugins and opts.client != "claude":
        parser.error("--claude-plugins only applies to Claude Code")
    case = CASES[opts.case]
    assert not re.search("kepler|skill|插件|技能|live-map|interactive-maps", case["prompt"], re.I)
    folder = Path(tempfile.mkdtemp(prefix="map-trial-"))
    if "source" in case:
        shutil.copyfile(ROOT / "examples" / case["source"], folder / case["source"])
    if opts.client == "codex":
        cmd = ["codex","exec","--approve-for-me","--skip-git-repo-check","--ephemeral","--json"]
    else:
        cmd = ["claude","-p","--output-format","stream-json","--verbose","--no-session-persistence",
               "--permission-mode","acceptEdits"]
        if opts.claude_plugins:
            plugins = opts.claude_plugins.resolve()
            base = plugins / "kepler.gl"
            live = plugins / "kepler-gl-live"
            renderer = base / "skills/interactive-maps"
            for plugin in [base, live]:
                if not (plugin / ".claude-plugin/plugin.json").is_file():
                    parser.error(f"Missing Claude plugin in {plugin}")
            cmd.extend(["--plugin-dir", str(base), "--plugin-dir", str(live),
                        "--setting-sources", "project", "--add-dir", str(renderer),
                        "--allowedTools", "Skill", "Read", "Bash(head:*)", "Bash(ls:*)",
                        "Bash(wc:*)", "Bash(python3:*)", "Bash(python:*)"])
            if case["skill"] == "live-map":
                prefix = "mcp__plugin_kepler-gl-live_kepler-gl-live__"
                cmd.extend(prefix + name for name in [
                    "map_open-browser", "map_get-status", "kepler_get-map-skill",
                    "map_get-dataset-context", "map_load-data", "map_add-layer"])
    if opts.model:
        cmd += ["--model",opts.model]
    # Claude's --allowedTools accepts multiple arguments. Keep the prompt before it.
    if opts.client == "claude":
        cmd.insert(2, case["prompt"])
    else:
        cmd.append(case["prompt"])
    run = subprocess.run(cmd,cwd=folder,stdout=subprocess.PIPE,text=True,timeout=opts.timeout)
    result = verify(case,folder,run.stdout)
    print(json.dumps(dict(result,folder=str(folder)),ensure_ascii=False))
    if run.returncode or not result["pass"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
