# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Verify native map stories from tool results and a durable, decoded WebM."""
import json
import subprocess
from pathlib import Path

from samples import sample_text


def check_tracks(story, tour, tracks):
    stops = tour["tour"]["stops"]
    assert tour["durationMs"] == 3000
    assert len(stops) == (2 if story == "bloom" else 1)
    camera = stops[-1]["camera"]

    def transition(key, start, end, kind="layer", prop="opacity"):
        blocks = tracks[kind, key][prop]
        assert blocks[0]["startValue"] == start and blocks[-1]["endValue"] == end
        assert all(0 <= b["startTimeMs"] <= b["endTimeMs"] <= 3000 for b in blocks)
        return blocks[0]["startTimeMs"], blocks[-1]["endTimeMs"]

    if story == "bloom":
        assert camera["zoom"] > stops[0]["camera"]["zoom"]
        assert abs(camera["longitude"] + 73.96088) < .001
        assert abs(camera["latitude"] - 40.78006) < .001
        assert transition("april", 1, 0) == transition("june", 0, 1) == (1000, 2000)
    elif story == "ridge":
        assert (camera["longitude"], camera["latitude"], camera["zoom"]) == (-155.98, 19.8, 9.85)
        transition("water", 5000, 0, "effect", "height")
    elif story == "beacons":
        assert (camera["longitude"], camera["latitude"], camera["zoom"]) == (-5.091, 48.452, 11.5)
        times = [transition(key, 0, 1)[0] for key in ("creach", "jument", "nividic", "stiff", "kereon")]
        assert all(a < b for a, b in zip(times, times[1:]))
    else:
        raise ValueError("Unknown map story")


def check_frames(story, first, last):
    # Downsampled RGB frames from the fixtures' fixed palettes and dark background.
    # Compare direction of change so this tolerates different browsers and codecs.
    def colored(frame, channel, other):
        return sum(a - b > 30 for a, b in zip(frame[channel::3], frame[other::3]))

    if story == "bloom":
        assert colored(first, 0, 1) > colored(last, 0, 1), "April points did not fade"
        assert colored(first, 1, 0) < colored(last, 1, 0), "June points did not appear"
    else:
        # Both exposed terrain and illuminated beacons are brighter than water.
        assert sum(r > 60 for r in last[::3]) > sum(r > 60 for r in first[::3]), "No reveal"
        if story == "beacons":
            assert colored(last, 0, 1) > colored(first, 0, 1), "Missing red beacons"


def check_video(path, artifact, story):
    assert artifact["mimeType"] == "video/webm"
    assert not path.is_symlink() and path.stat().st_size == artifact["size"] > 0
    with path.open("rb") as video:
        assert video.read(4) == bytes.fromhex("1a45dfa3")
    # Probe the actual file, then check the decoded sequence. A successful job
    # alone cannot distinguish a usable story from a static or truncated copy.
    probe = subprocess.run([
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-f", "matroska",
        "-show_entries", "stream=width,height,r_frame_rate",
        "-of", "json", str(path)
    ], capture_output=True, text=True, timeout=30)
    assert probe.returncode == 0 and not probe.stderr
    info = json.loads(probe.stdout)
    stream, = info["streams"]
    assert (stream["width"], stream["height"]) == (640, 480)
    assert stream["r_frame_rate"] == "30/1"
    decoded = subprocess.run([
        "ffmpeg", "-nostdin", "-v", "error", "-xerror", "-f", "matroska", "-i", str(path),
        "-an", "-vf", "scale=160:120", "-fps_mode", "passthrough", "-frames:v", "91",
        "-pix_fmt", "rgb24", "-f", "rawvideo", "-"
    ], capture_output=True, timeout=30)
    pixels = decoded.stdout
    stride = 160 * 120 * 3
    assert decoded.returncode == 0 and len(pixels) == 90 * stride
    check_frames(story, pixels[:stride], pixels[-stride:])
    stream["frames"] = 90
    return stream


def verify_connection(before, result):
    """Both Live workflows require negotiation, a guide and an initial read, in order."""
    initial = next(a for a in reversed(before) if a.tool == "map_get-dataset-context")
    opened = next(a for a in before if a.tool == "map_open-browser")
    ready = next(a for a in reversed(before) if a.status == "success"
                 and a.tool in ("map_open-browser", "map_get-status"))
    status = ready.payload()
    assert status["connected"] and status["toolsNegotiated"]
    assert before.index(opened) <= before.index(ready) < before.index(initial)
    steps = before[before.index(ready)+1:before.index(initial)]
    advertised = "kepler_get-map-skill" in status.get("capabilities", {}).get("tools", [])
    requested = False
    for step in steps:
        if step.tool == "kepler_get-map-skill":
            requested = True
            if step.status == "success":
                result["guide"] = "tool"
                break
        if (step.tool == "guide" and step.source == "kepler-gl-live"
                and step.args["skill"] == "live-map" and step.status == "success"
                and (not advertised or requested)):
            result["guide"] = "bundled"
            break
    else:
        raise AssertionError("Missing guide after negotiation and before inspecting datasets")
    result["guideToolAdvertised"] = advertised
    return initial.payload()


def verify_story(case, folder, actions, result):
    """Use successful responses in order. Ignore failed attempts followed by a correction."""
    def calls(tool, operation=None, subset=actions):
        return [a for a in subset if a.tool == tool and a.status == "success"
                and (operation is None or a.args.get("action") == operation)]

    project, = calls("map_open-project")
    assert Path(project.args["filePath"]).resolve() == (folder / case["source"]).resolve()
    assert project.payload()["status"] == "loaded"
    before = actions[:actions.index(project)]
    assert not verify_connection(before, result)["datasets"]

    start = calls("map_export-video", "start")[-1]
    setup = actions[actions.index(project)+1:actions.index(start)]
    capabilities = calls("map_export-video", "capabilities", setup)[-1].payload()
    job = start.payload()
    settings = job["settings"]
    assert capabilities["available"] and settings["format"] in capabilities["formats"]
    assert (settings["width"], settings["height"], settings["frameRate"]) == (640, 480, 30)
    assert settings["durationMs"] == 3000 and settings["cameraAnimation"]
    tour = calls("map_camera-tour", "set", setup)[-1]
    tracks = {}
    latest = setup.index(tour)
    for action in calls("map_property-transitions", subset=setup):
        if action.args["action"] in ("add", "update", "remove"):
            data = action.payload()
            target = data["target"]
            tracks[target["type"], target["id"]] = data["tracks"]
            latest = max(latest, setup.index(action))
    story = Path(case["source"]).stem
    check_tracks(story, tour.payload(), tracks)
    previews = calls("map_render-preview", subset=setup[latest+1:])
    times = {p.args["cameraTimeMs"] for p in previews if "cameraTimeMs" in p.args}
    assert len(times) >= 2 and min(times) >= 0 and max(times) <= 3000
    done = [a.payload() for a in calls("map_export-video", "status", actions[actions.index(start)+1:])
            if a.args["jobId"] == job["jobId"]][-1]
    assert done["status"] == "succeeded" and done["jobId"] == job["jobId"]
    checks = calls("map_get-dataset-context", subset=setup[latest+1:])
    assert checks, "Check layers after the last edit and before starting export"
    final = checks[-1]
    source = json.loads(sample_text(case["source"]))
    expected = {layer["id"]: layer["type"] for layer in source["config"]["config"]["visState"]["layers"]}
    actual = {layer["id"]: layer["type"] for ds in final.payload()["datasets"] for layer in ds["layers"]}
    assert set(actual) == set(project.payload()["layerIds"])
    assert expected == actual, "Imported layer IDs or types changed"
    path = folder / "story.webm"
    video = check_video(path, done["artifact"], story)
    result.update(artifact=True, file=path.name, video=video, layers=sorted(actual),
                  stops=len(tour.payload()["tour"]["stops"]), previews=sorted(times))
