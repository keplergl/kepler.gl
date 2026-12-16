import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
EX = Path(__file__).resolve().parent / "examples"
SCRIPTS = ROOT / "plugins/kepler.gl/skills/interactive-maps/scripts"
sys.path.insert(0, str(SCRIPTS))
from render import render, prepare

CASES = {
    "visits": ("stops.csv", "point", 6),
    "density": ("pickups.csv", "heatmap", 737),
    "hexagons": ("pickups.csv", "hexagon", 737),
    "districts": ("districts.geojson", "geojson", 6),
    "routes": ("routes.csv", "arc", 6),
}


class Maps(unittest.TestCase):
    def test_exports(self):
        with tempfile.TemporaryDirectory() as tmp:
            for name, (source, kind, rows) in CASES.items():
                with self.subTest(name=name):
                    out = Path(tmp) / (name + ".html")
                    recipe = json.loads((EX / (name + ".json")).read_text())
                    result = render(recipe, EX / source, out)
                    self.assertEqual(result["rows"], rows)
                    html = out.read_text()
                    self.assertEqual(html.count("datasets.push("), 1)
                    config = json.JSONDecoder().raw_decode(html.rsplit("var config = ", 1)[1])[0]
                    self.assertIn("config.config.mapState.zoom =", html)
                    self.assertIn("latitude", config["config"]["mapState"])
                    layer, = config["config"]["visState"]["layers"]
                    self.assertEqual(layer["type"], kind)
                    self.assertEqual(layer["config"]["dataId"], "places")
                    if "colorBy" in recipe:
                        self.assertEqual(layer["visualChannels"]["colorField"]["name"], recipe["colorBy"])
                    with self.assertRaises(FileExistsError):
                        render(recipe, EX / source, out)

    def test_invalid_bindings(self):
        valid = json.loads((EX / "visits.json").read_text())
        for change in [{"version": 2}, {"layer": "arc"}, {"columns": {"lat":"lng","lng":"lat"}},
                       {"columns":{"lat":"lat","lng":"lat"}}, {"colorBy":"name"}, {"path":"other.csv"}]:
            with self.assertRaises(ValueError):
                prepare({**valid, **change}, EX / "stops.csv")

    def test_untrusted_values(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, out = Path(tmp) / "data.csv", Path(tmp) / "map.html"
            source.write_text("lat,lng,visits,label\n30,-100,7,</ScRiPt><b>\n")
            render(json.loads((EX / "visits.json").read_text()), source, out)
            self.assertNotIn("</ScRiPt>", out.read_text())

    def test_presets_no_site_packages(self):
        import subprocess
        with tempfile.TemporaryDirectory() as tmp:
            for layer, source, rows in [("point","stops.csv",6),("heatmap","pickups.csv",737)]:
                args = [sys.executable, "-I", "-S", str(SCRIPTS / "render.py"),
                        layer, str(EX / source), str(Path(tmp)/(layer+".html"))]
                if layer == "point":
                    args += ["--color-by","visits"]
                result = json.loads(subprocess.check_output(args, cwd=tmp))
                self.assertEqual(result["rows"], rows)
                self.assertEqual(result["layers"], [layer])
                self.assertEqual(result["colorBy"], "visits" if layer == "point" else None)

    def test_unknown_coordinates_and_duplicate_headers(self):
        with tempfile.TemporaryDirectory() as tmp:
            f = Path(tmp)/"broken.csv"
            for text in ["lat,lng,lat,visits\n32,-100,31,1", "lat,lng,visits\nnan,-100,1",
                         "lat,lng,visits\n20,180,Infinity"]:
                f.write_text(text)
                with self.assertRaises(ValueError):
                    prepare(json.loads((EX/"visits.json").read_text()), f)
