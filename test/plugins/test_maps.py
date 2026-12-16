import csv
import io
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from samples import write_sample

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / "plugins/kepler.gl/skills/interactive-maps/scripts"
sys.path.insert(0, str(SCRIPTS))
from render import camera, render, prepare

LAT_LNG = {"lat": "lat", "lng": "lng"}
CASES = {
    "visits": ("stops.csv", "point", 6, {"columns": LAT_LNG, "colorBy": "visits"}),
    "density": ("pickups.csv", "heatmap", 737, {"columns": LAT_LNG}),
    "hexagons": ("pickups.csv", "hexagon", 737, {"columns": LAT_LNG}),
    "districts": ("districts.geojson", "geojson", 6, {"columns": {}, "colorBy": "rate"}),
    "routes": ("routes.csv", "arc", 6, {
        "columns": {"lat0": "from_lat", "lng0": "from_lng", "lat1": "to_lat", "lng1": "to_lng"}
    }),
}


def recipe_for(name):
    _, kind, _, options = CASES[name]
    return {"version": 1, "layer": kind, **options}


class Maps(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.inputs = Path(tmp.name)
        for name in {source for source, *_ in CASES.values()}:
            write_sample(cls.inputs, name)

    def test_exports(self):
        with tempfile.TemporaryDirectory() as tmp:
            for name, (source, kind, rows, _) in CASES.items():
                with self.subTest(name=name):
                    out = Path(tmp) / (name + ".html")
                    recipe = recipe_for(name)
                    result = render(recipe, self.inputs / source, out)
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
                        render(recipe, self.inputs / source, out)

    def test_invalid_bindings(self):
        valid = recipe_for("visits")
        for change in [{"version": 2}, {"layer": "arc"}, {"columns": {"lat":"lng","lng":"lat"}},
                       {"columns":{"lat":"lat","lng":"lat"}}, {"colorBy":"name"}, {"path":"other.csv"}]:
            with self.assertRaises(ValueError):
                prepare({**valid, **change}, self.inputs / "stops.csv")

    def test_untrusted_values(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, out = Path(tmp) / "data.csv", Path(tmp) / "map.html"
            source.write_text("lat,lng,visits,label\n30,-100,7,</ScRiPt><b>\n")
            render(recipe_for("visits"), source, out)
            self.assertNotIn("</ScRiPt>", out.read_text())

    def test_presets_no_site_packages(self):
        import subprocess
        with tempfile.TemporaryDirectory() as tmp:
            for layer, source, rows in [("point","stops.csv",6),("heatmap","pickups.csv",737)]:
                args = [sys.executable, "-I", "-S", str(SCRIPTS / "render.py"),
                        layer, str(self.inputs / source), str(Path(tmp)/(layer+".html"))]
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
                    prepare(recipe_for("visits"), f)

    def test_explicit_recipe_overrides(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / "point.json"
            source.write_text(json.dumps({"version": 1, "layer": "point",
                                          "columns": {"lat": "old", "lng": "old2"}}))
            out = Path(tmp) / "point.html"
            cmd = [sys.executable, str(SCRIPTS / "render.py")]
            subprocess.run(cmd + [str(source), str(self.inputs / "stops.csv"), str(out),
                                   "--lat", "lat", "--lng", "lng", "--color-by", "visits"],
                           capture_output=True, check=True)
            config = json.JSONDecoder().raw_decode(out.read_text().rsplit("var config = ", 1)[1])[0]
            layer, = config["config"]["visState"]["layers"]
            self.assertEqual(layer["config"]["columns"], {"lat": "lat", "lng": "lng"})
            self.assertEqual(layer["visualChannels"]["colorField"]["name"], "visits")
            route = Path(tmp) / "routes.json"
            route.write_text(json.dumps(recipe_for("routes")))
            for args in [["--lat", "a"], ["--color-by", "visits"]]:
                bad = subprocess.run(cmd + [str(route), str(self.inputs / "routes.csv"),
                                            str(Path(tmp) / "bad.html")] + args, capture_output=True)
                self.assertNotEqual(bad.returncode, 0)

    def test_geojson_geometry_contracts(self):
        recipe = {"version": 1, "layer": "geojson", "columns": {}}
        ring = [[0, 0], [0, 1], [1, 1], [0, 0]]
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "shapes.geojson"

            def check(geometry):
                path.write_text(json.dumps({"type": "FeatureCollection", "features": [
                    {"type": "Feature", "properties": {}, "geometry": geometry}]}))
                return prepare(recipe, path)

            for kind, coords in [("Point", ring), ("LineString", [[2, 3]]),
                                 ("Polygon", [ring[:3]]), ("Polygon", [ring[:-1]+[[0, 2]]]),
                                 ("MultiPolygon", [ring]), ("MultiPoint", [[0, False]]),
                                 ("MultiLineString", [[[4, 3]]]), ("Point", [181, 1])]:
                with self.subTest(kind=kind, coords=coords), self.assertRaisesRegex(ValueError, "feature 1"):
                    check({"type": kind, "coordinates": coords})
            valid = [{"type": "Point", "coordinates": [1, 2, 3]},
                     {"type": "MultiPolygon", "coordinates": [[ring]]},
                     {"type": "MultiLineString", "coordinates": [ring]}]
            self.assertEqual(check({"type": "GeometryCollection", "geometries": valid})[2], 1)

    def test_longitude_extent(self):
        for xs, center, width in [([179.9, -179.9], 180, .2), ([-122, -120], -121, 2),
                                  ([-180, 180], 180, 0), ([123], 123, 0),
                                  (list(range(-180, 180, 10)), None, 350)]:
            view, dx, _ = camera((x, 20) for x in xs)
            if center is not None:
                self.assertAlmostEqual((view["longitude"] - center + 180) % 360, 180)
            self.assertAlmostEqual(dx * 360, width, places=4)

    def test_csv_record_boundaries(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / "places.csv"
            source.write_text('lat,lng,visits,note\n1,2,3,"a,b"\n\n4,5,6,"c\n\nd"\n\n')
            recipe = recipe_for("visits")
            data, _, count, _ = prepare(recipe, source)
            rows = list(csv.reader(io.StringIO(data)))
            self.assertEqual(count, 2)
            self.assertEqual(len(rows), 3)
            self.assertEqual([r[-1] for r in rows[1:]], ["a,b", "c\n\nd"])
