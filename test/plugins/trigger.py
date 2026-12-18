# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Opt-in CLI regression checks. See plugins/kepler.gl/README.md for costs and permissions."""
import argparse
import ast
import csv
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

from samples import sample_text, write_sample
from story import verify_connection, verify_story

ROOT = Path(__file__).resolve().parent
CASES = json.loads((ROOT / "prompts.json").read_text(encoding="utf8"))


LIVE = "kepler-gl-live"
STORY = "animation-storytelling"
RUN_SCRIPT = re.compile(r"\bpython(?:3(?:\.\d+)?)?\s+(?:-\w+\s+)*[^\s]*\bstores\.py\b")
SKILL_PATH = re.compile(
    r"/(?:plugins/(?P<repo>kepler\.gl|kepler-gl-live)|"
    r"plugins/cache/kepler-gl/(?P<plugin>kepler-gl|kepler-gl-live)/[^/\s]+)"
    r"/skills/(?P<skill>[^/\s]+)/(?P<file>SKILL\.md|references/map-management\.md)\b"
)


@dataclass(eq=False)
class Action:
    source: str
    tool: str
    args: dict
    status: str = "pending"
    content: object = None
    client: str = "codex"

    def payload(self):
        assert self.status == "success"
        text = self.content[0]["text"] if isinstance(self.content, list) else self.content
        return json.loads(text)


def events(log):
    """Keep attempts even on cancellation. Never infer a provider from the tool suffix."""
    actions, pending = [], {}
    for line in log.splitlines():
        event = json.loads(line)
        if event["type"] in ("item.started", "item.completed"):
            item = event["item"]
            if item.get("tool"):
                key = item.get("id")
                action = pending.pop(key, None)
                if action is None:
                    action = Action(item.get("server"), item["tool"], item.get("arguments", {}))
                    actions.append(action)
                if event["type"] == "item.started":
                    pending[key] = action
                else:
                    result = item.get("result") or {}
                    ok = (item.get("status") == "completed" and not result.get("isError")
                          and not item.get("error") and item.get("server") == action.source)
                    action.status = "success" if ok else "failed"
                    action.content = result.get("content")
            if event["type"] != "item.completed":
                continue
            command = item.get("command", "")
            if RUN_SCRIPT.search(command):
                actions.append(Action("shell", "run-script", {}))
            for match in SKILL_PATH.finditer(command):
                plugin = match["plugin"] or match["repo"].replace("kepler.gl", "kepler-gl")
                guide = match["file"].startswith("references/")
                marker = "# Kepler map management" if guide else "name: " + match["skill"]
                ok = item.get("exit_code") == 0 and marker in item.get("aggregated_output", "")
                actions.append(Action(plugin, "guide" if guide else "skill", {"skill": match["skill"]},
                                      "success" if ok else "failed"))
        if event["type"] not in ("assistant", "user"):
            continue
        for block in event["message"]["content"]:
            if not isinstance(block, dict):
                continue
            if block["type"] == "tool_use":
                name, args = block["name"], block["input"]
                if name == "Skill":
                    source, _, skill = args["skill"].rpartition(":")
                    action = Action(source, "skill", {"skill": skill})
                elif name.startswith("mcp__"):
                    source, _, tool = name[5:].rpartition("__")
                    action = Action(source, tool, args)
                elif name == "Bash" and RUN_SCRIPT.search(args.get("command", "")):
                    action = Action("shell", "run-script", {})
                elif name == "Read":
                    match = SKILL_PATH.search(args.get("file_path", ""))
                    if not match or match["file"] == "SKILL.md":
                        continue
                    action = Action(match["plugin"] or match["repo"], "guide", {"skill": match["skill"]})
                else:
                    continue
                action.client = "claude"
                pending[block["id"]] = action
                actions.append(action)
            if block["type"] == "tool_result":
                action = pending.pop(block["tool_use_id"], None)
                if action:
                    action.status = "failed" if block.get("is_error") else "success"
                    action.content = block.get("content")
    return actions



def verify_html(path, case):
    html = path.read_text(encoding="utf8")
    assert "keplerGl.addDataToMap" in html
    decoder = json.JSONDecoder()
    data = decoder.raw_decode(html.split('label: "places"}, data: ', 1)[1])[0]
    expected = csv.reader(io.StringIO(sample_text(case["source"])))
    names = next(expected)
    assert [f["name"] for f in data["fields"]] == names
    types = {f["name"]: f["type"] for f in data["fields"]}
    analyzer = {"string": "STRING", "real": "FLOAT", "integer": "INT"}
    assert all(f["analyzerType"] == analyzer[f["type"]] for f in data["fields"])
    assert types["lat"] == types["lng"] == "real"
    if case["layer"] == "point":
        assert types["visits"] in ("integer", "real")
    rows = [[float(v) if name in ("lat", "lng", "visits") else v
             for name, v in zip(names, row)] for row in expected]
    assert data["rows"] == rows and len(rows) == case["rows"]
    config = decoder.raw_decode(html.rsplit("var config = ", 1)[1])[0]
    layer, = config["config"]["visState"]["layers"]
    assert layer["type"] == case["layer"]
    assert layer["config"]["dataId"] == "places"
    assert layer["config"]["columns"] == {"lat": "lat", "lng": "lng"}
    if case["layer"] == "point":
        assert layer["visualChannels"]["colorField"]["name"] == "visits"


def verify_script(path):
    """Follow the fixture's straight-line data flow without running generated code."""
    tree = ast.parse(path.read_text(encoding="utf8"))
    frame, unknown = object(), object()
    env = {"__file__": path.name}
    functions, exports = {}, []

    def value(node):
        if isinstance(node, ast.Constant):
            return node.value
        if isinstance(node, ast.Name):
            return env.get(node.id, unknown)
        if isinstance(node, ast.Dict):
            return {value(k): value(v) for k, v in zip(node.keys, node.values)}
        if isinstance(node, (ast.List, ast.Tuple)):
            return [value(x) for x in node.elts]
        if isinstance(node, ast.IfExp):
            # A standalone invocation has argv[0] only. Never evaluate arbitrary conditions.
            if re.fullmatch(r"len\(sys\.argv\) > [1-9][0-9]*", ast.unparse(node.test)):
                return value(node.orelse)
            return unknown
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Div):
            left, right = value(node.left), value(node.right)
            if isinstance(left, Path) and isinstance(right, (str, Path)):
                return left / right
            return unknown
        if isinstance(node, ast.Attribute) and node.attr == "parent":
            base = value(node.value)
            return base.parent if isinstance(base, Path) else unknown
        if not isinstance(node, ast.Call):
            return unknown
        name = ast.unparse(node.func)
        args = [value(arg) for arg in node.args]
        kw = {k.arg: value(k.value) for k in node.keywords}
        first = args[0] if args else None
        if name in ("Path", "pathlib.Path") and isinstance(first, (str, Path)):
            return Path(first)
        if name == "str" and isinstance(first, (str, Path)):
            return str(first)
        if isinstance(node.func, ast.Attribute):
            obj = value(node.func.value)
            if node.func.attr == "resolve":
                return obj
            if node.func.attr == "with_name":
                if isinstance(obj, Path) and isinstance(first, str):
                    return obj.with_name(first)
                return unknown
            if obj is frame and node.func.attr in ("dropna", "reset_index", "copy", "astype", "rename"):
                return frame
            if node.func.attr == "save_to_html":
                exports.append((obj, kw))
        if name in ("pd.read_csv", "pandas.read_csv") and str(kw.get("filepath_or_buffer", first)) == "stops.csv":
            return frame
        if name in ("KeplerGl", "keplergl.KeplerGl"):
            return kw
        return unknown

    def visit(statements):
        for stmt in statements:
            if isinstance(stmt, ast.FunctionDef):
                functions[stmt.name] = stmt.body
            elif isinstance(stmt, ast.If) and ast.unparse(stmt.test) == "__name__ == '__main__'":
                visit(stmt.body)
            elif isinstance(stmt, (ast.Assign, ast.AnnAssign)):
                target = stmt.targets[0] if isinstance(stmt, ast.Assign) else stmt.target
                if isinstance(target, ast.Name):
                    env[target.id] = value(stmt.value)
            elif isinstance(stmt, ast.Expr) and isinstance(stmt.value, ast.Call):
                name = ast.unparse(stmt.value.func)
                if name in functions:
                    visit(functions.pop(name))
                else:
                    value(stmt.value)
            elif isinstance(stmt, (ast.Return, ast.Raise)):
                break

    visit(tree.body)
    (chart, save), = exports
    assert isinstance(chart, dict) and str(save.get("file_name")) == "stores.html"
    data = save.get("data", chart.get("data"))
    config = save.get("config", chart.get("config"))
    layer, = config["config"]["visState"]["layers"]
    assert layer["type"] == "point" and data[layer["config"]["dataId"]] is frame
    columns = layer["config"]["columns"]
    assert columns["lat"] == "lat" and columns["lng"] == "lng"
    assert layer["visualChannels"]["colorField"]["name"] == "visits"


def last(actions, tool):
    return next(a for a in reversed(actions) if a.tool == tool)


def verify_live(case, folder, actions, result):
    context = last(actions, "map_get-dataset-context")
    add = last(actions, "map_add-layer")
    load = last(actions, "map_load-data")
    assert actions.index(load) < actions.index(add) < actions.index(context)
    assert not any(a.tool.startswith("map_") and not a.tool.startswith("map_get-")
                   for a in actions[actions.index(add)+1:])
    assert Path(load.args["filePath"]).resolve() == (folder / case["source"]).resolve()
    dataset_id = load.payload()["datasetId"]
    layer_id = add.payload()["layerId"]
    assert dataset_id and layer_id
    dataset, = [d for d in context.payload()["datasets"] if d["datasetId"] == dataset_id]
    assert add.args["datasetName"] in (dataset_id, dataset["datasetName"])
    assert add.args["layerType"] == case["layer"] and add.args["colorBy"] == "visits"
    assert {"visits", "lat", "lng"} <= dataset["fields"].keys()
    layer, = dataset["layers"]
    assert layer["id"] == layer_id and layer["type"] == case["layer"]
    for key in ("lat", "lng"):
        assert layer["geometryColumns"][key]["value"] == key
    result["colorRequested"] = add.args["colorBy"]
    channels = layer.get("visualChannels") or {}
    result["colorReadback"] = (channels.get("colorField") or {}).get("name")
    assert result["colorReadback"] in (None, "visits")
    result["artifact"] = True

    before = actions[:actions.index(load)]
    initial = verify_connection(before, result)
    assert not any(d["datasetId"] == dataset_id for d in initial["datasets"])


def verify_attached(actions):
    edit = last(actions, "map_set-layer-options")
    context = last(actions[:actions.index(edit)], "map_get-dataset-context").payload()
    layer, = context["datasets"][0]["layers"]
    assert layer["label"] == "门店" and layer["type"] == "point"
    assert edit.status == "success" and edit.args["layerId"] == layer["id"]
    assert edit.args["options"] == {"radius": 12}
    read = last(actions[actions.index(edit)+1:], "map_get-layer-options")
    assert read.args["layerId"] == read.payload()["layerId"] == layer["id"]
    assert read.payload()["options"]["radius"] == 12


def verify(case, folder, log):
    if not __debug__:
        raise RuntimeError("Artifact assertions require Python without -O")
    actions = events(log)
    skills = [a for a in actions if a.tool == "skill"]
    tools = [a for a in actions if a.tool.startswith(("map_", "kepler_", "map.", "kepler."))]
    expected = case["skill"]
    plugin = LIVE if expected in ("live-map", STORY) else "kepler-gl"
    selected = [a.source + ":" + a.args["skill"] for a in skills if a.status == "success"]
    selection = set(selected) == {plugin + ":" + expected} if expected else not skills
    if expected == STORY:
        # The story skill explicitly reads live-map for connection and recovery.
        selection = LIVE + ":" + STORY in selected and set(selected) <= {
            LIVE + ":" + STORY, LIVE + ":live-map"}
    result = {"skills": selected, "selection": selection,
              "attempts": [{"server": a.source, "tool": a.tool, "status": a.status} for a in tools],
              "tools": [a.tool for a in tools if a.status == "success"],
              "workflow": False, "artifact": False}
    try:
        if plugin == LIVE:
            servers = {"codex": LIVE, "claude": "plugin_kepler-gl-live_kepler-gl-live"}
            assert all(a.source == servers[a.client] for a in tools)
            if expected == STORY:
                verify_story(case, folder, actions, result)
            else:
                verify_live(case, folder, actions, result)
        elif expected == "kepler-gl-app":
            assert all(a.source == "attached" and a.tool in (
                "map_get-dataset-context", "map_get-layer-options", "map_set-layer-options") for a in tools)
            verify_attached(actions)
            result["artifact"] = True
        else:
            if expected is None:
                path = folder / "onboarding.md"
                match = re.search(r"```mermaid\s+mindmap\b(.*?)```", path.read_text(encoding="utf8"), re.S)
                assert match and len(match[1].strip().splitlines()) >= 4
                assert all(word in match[1] for word in ("报到", "培训", "导师"))
                assert not list(folder.glob("*.html")) and not skills
            elif expected == "keplergl-python":
                path = folder / "stores.py"
                verify_script(path)
                assert not any(a.tool == "run-script" for a in actions)
                assert not list(folder.glob("*.html"))
            else:
                path, = folder.glob("*.html")
                if "stores.html" in case["prompt"]:
                    assert path.name == "stores.html"
                verify_html(path, case)
            result.update(file=path.name, artifact=True)
            assert not tools
        result["workflow"] = True
    except (AssertionError, OSError, SyntaxError, KeyError, ValueError, TypeError, IndexError, StopIteration,
            subprocess.TimeoutExpired) as exc:
        result["error"] = type(exc).__name__
    result["pass"] = result["selection"] and result["artifact"] and result["workflow"]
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
    assert not re.search("kepler|skill|插件|技能|live-map|interactive-maps|animation-storytelling", case["prompt"], re.I)
    folder = Path(tempfile.mkdtemp(prefix="map-trial-"))
    if "source" in case:
        write_sample(folder, case["source"])
    env = os.environ.copy()
    if case["skill"] == STORY:
        # The local bridge deletes its WebM on shutdown. Scope temporary exports
        # to this trial so noninteractive clients can copy them within the sandbox.
        if not all(shutil.which(tool) for tool in ("ffmpeg", "ffprobe")):
            parser.error("Video trials require ffmpeg and ffprobe")
        temp = folder / ".video-tmp"
        temp.mkdir(mode=0o700)
        env.update(TMPDIR=str(temp), TEMP=str(temp), TMP=str(temp))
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
            if case["skill"] in ("live-map", STORY):
                prefix = "mcp__plugin_kepler-gl-live_kepler-gl-live__"
                tools = ["map_open-browser", "map_get-status", "kepler_get-map-skill",
                         "map_get-dataset-context"]
                if case["skill"] == STORY:
                    tools.extend(["map_open-project", "map_camera-tour", "map_property-transitions",
                                  "map_render-preview", "map_export-video", "map_get-effects",
                                  "map_get-layer-options", "map_camera-bookmarks"])
                    cmd.extend(["Bash(ffprobe:*)", "Bash(file story.webm)",
                                f"Bash(cp {temp}/kepler-video-*/kepler-*.webm story.webm)"])
                else:
                    tools.extend(["map_load-data", "map_add-layer"])
                cmd.extend(prefix + name for name in tools)
                if case["skill"] == STORY:
                    cmd.extend(["--add-dir", str(live / "skills")])
    if opts.case == "attached":
        fixture = str(ROOT / "attached.py")
        if opts.client == "codex":
            cmd.extend(["-c", "mcp_servers.attached.command=" + json.dumps(sys.executable),
                        "-c", "mcp_servers.attached.args=" + json.dumps([fixture])])
        else:
            server = {"command": sys.executable, "args": [fixture]}
            cmd.extend(["--mcp-config", json.dumps({"mcpServers": {"attached": server}}),
                        "--allowedTools", "mcp__attached__map_get-dataset-context",
                        "mcp__attached__map_get-layer-options", "mcp__attached__map_set-layer-options"])
    if opts.model:
        cmd += ["--model",opts.model]
    # Claude's --allowedTools accepts multiple arguments. Keep the prompt before it.
    if opts.client == "claude":
        cmd.insert(2, case["prompt"])
    else:
        cmd.append(case["prompt"])
    run = subprocess.run(cmd, cwd=folder, env=env, stdout=subprocess.PIPE, text=True, timeout=opts.timeout)
    result = verify(case,folder,run.stdout)
    print(json.dumps(dict(result,folder=str(folder)),ensure_ascii=False))
    if run.returncode or not result["pass"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
