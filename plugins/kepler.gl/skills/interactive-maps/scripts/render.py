"""Render a single-layer map from an explicit local dataset and a versioned recipe."""
import argparse
import json
import math
from pathlib import Path

import csv
import io

ROLES = {"point": {"lat", "lng"}, "heatmap": {"lat", "lng"}, "hexagon": {"lat", "lng"},
         "arc": {"lat0", "lng0", "lat1", "lng1"}, "geojson": set()}
STYLES = {"arc": {"thickness": 5, "targetColor": [255, 139, 92]},
          "heatmap": {"radius": 28, "intensity": 0.18}, "point": {"radius": 36, "filled": True},
          "hexagon": {"worldUnitSize": 0.8, "coverage": 0.88},
          "geojson": {"filled": True, "stroked": True, "strokeColor": [239, 248, 255]}}


def prepare(recipe, source):
    if set(recipe) - {"version", "layer", "columns", "colorBy"} or recipe.get("version") != 1:
        raise ValueError("Expected a v1 recipe with layer, columns and optional colorBy")
    kind, columns = recipe.get("layer"), recipe.get("columns")
    if kind not in ROLES or not isinstance(columns, dict) or set(columns) != ROLES[kind]:
        raise ValueError(f"Required column roles for each layer: {ROLES}")
    if not all(isinstance(s, str) and s.strip() for s in columns.values()):
        raise ValueError("Column names must be nonempty strings")
    if len(set(columns.values())) != len(columns):
        raise ValueError("Coordinates must use distinct fields")
    if kind == "geojson":
        data = json.loads(source.read_text(encoding="utf-8-sig"))
        if data.get("type") != "FeatureCollection" or not data.get("features"):
            raise ValueError("Expected a nonempty GeoJSON FeatureCollection")
        features = data["features"]
        if any(f.get("type") != "Feature" or not f.get("geometry") for f in features):
            raise ValueError("Expected a geometry on every feature")
        frame = [f.get("properties") or {} for f in features]
        columns = {"geojson": "_geojson"}
    else:
        data = source.read_text(encoding="utf-8-sig")
        reader = csv.DictReader(io.StringIO(data, newline=""))
        names = reader.fieldnames or []
        if not names or len(set(names)) != len(names) or not all(names):
            raise ValueError("Expected a CSV with unique nonempty column names")
        frame = list(reader)
        if not frame or any(None in row or None in row.values() for row in frame):
            raise ValueError("Empty CSV or inconsistent row widths")
        for role, field in columns.items():
            limit = 90 if role.startswith("lat") else 180
            if any(not -limit <= float(row.get(field, "nan")) <= limit for row in frame):
                raise ValueError(f"Missing or invalid {role} field: {field}")
    visual = {}
    style = {"opacity": 0.83, **STYLES[kind]}
    if "colorBy" in recipe:
        field = recipe["colorBy"]
        if kind not in ("point", "geojson") or not isinstance(field, str):
            raise ValueError("colorBy requires a numeric point or GeoJSON field")
        values = [row.get(field) for row in frame]
        if any(v is None or isinstance(v, bool) or not math.isfinite(float(v)) for v in values):
            raise ValueError("Missing or nonfinite color value")
        dtype = "integer" if all(str(v).lstrip("-").isdigit() for v in values) else "real"
        visual = {"colorField": {"name": field, "type": dtype}, "colorScale": "quantile"}
        style["colorRange"] = {"name": "Lagoon", "type": "sequential", "category": "Custom",
                               "colors": ["#263C85", "#126BA5", "#00A5AB", "#55D8A1", "#FFDE74"]}
    layer = {"id": "primary", "type": kind, "visualChannels": visual,
             "config": {"dataId": "places", "label": source.stem, "columns": columns,
                        "color": [22, 200, 194], "isVisible": True, "visConfig": style}}
    points = positions(data, frame, columns)
    return data, layer, len(frame), camera(points)


def vertices(coords):
    if not isinstance(coords, list) or not coords:
        raise ValueError("Empty or invalid GeoJSON geometry")
    if isinstance(coords[0], list):
        for part in coords:
            yield from vertices(part)
    elif len(coords) >= 2 and all(type(n) in (int, float) for n in coords):
        yield coords[0], coords[1]
    else:
        raise ValueError("Invalid GeoJSON position")


def geometry_points(geometry):
    if geometry["type"] == "GeometryCollection":
        for child in geometry["geometries"]:
            yield from geometry_points(child)
    elif geometry["type"] in {"Point","LineString","Polygon","MultiPoint","MultiLineString","MultiPolygon"}:
        yield from vertices(geometry["coordinates"])
    else:
        raise ValueError("Unknown GeoJSON geometry")


def positions(data, frame, columns):
    if isinstance(data, dict):
        for feature in data["features"]:
            yield from geometry_points(feature["geometry"])
    else:
        for row in frame:
            for key in columns:
                if key.startswith("lat"):
                    yield float(row[columns["lng" + key[3:]]]), float(row[columns[key]])


def camera(points):
    """Compute Web Mercator bounds, leaving space for the editor and arc curvature."""
    left, bottom, right, top = 180, 90, -180, -90
    for x, y in points:
        if not (-180 <= x <= 180 and -90 <= y <= 90):
            raise ValueError("Expected WGS84 coordinates")
        left, right = min(left, x), max(right, x)
        bottom, top = min(bottom, y), max(top, y)
    if left > right:
        raise ValueError("No geographic coordinates")

    def mercator(y):
        return math.asinh(math.tan(math.radians(max(-85, min(y, 85)))))

    low, high = mercator(bottom), mercator(top)
    return {"latitude": math.degrees(math.atan(math.sinh((low + high) / 2))),
            "longitude": float(left) / 2 + float(right) / 2,
            "zoom": 1}, max((float(right) - float(left)) / 360, 1e-8), max((high - low) / math.tau, 1e-8)


def render(recipe, source, output):
    if output.suffix.lower() != ".html":
        raise ValueError("Choose an HTML output file")
    data, layer, rows, (view, dx, dy) = prepare(recipe, source)
    config = {"version": "v1", "config": {"visState": {"layers": [layer]}, "mapState": view}}
    # MIT keplergl 0.4.0 bootstrap with a single insertion point.
    template = Path(__file__).with_name("map.html").read_text(encoding="utf8")
    processor = "processGeojson" if isinstance(data, dict) else "processCsvData"
    encoded = json.dumps(data, ensure_ascii=False, allow_nan=False)
    payload = ('datasets.push({info: {id: "places", label: "places"}, data: keplerGl.'
               + processor + '(' + encoded + ')});\n        var config = '
               + json.dumps(config, ensure_ascii=False, allow_nan=False) + ';')
    width = max(dx, 1e-8) * 512
    height = max(dy, dx * 0.65 if layer["type"] == "arc" else 0) * 512
    fit = f"""
        config.config.mapState.zoom = Math.max(0, Math.min(14, Math.log2(0.72 * Math.min(
          Math.max(240, window.innerWidth - 340) / {width}, window.innerHeight / {height}
        ))));
        """
    html = template.replace("/*MAP_PAYLOAD*/", payload.replace("<", r"\u003c") + fit)
    with output.open("x", encoding="utf8") as stream:
        stream.write(html)
    return {"path": str(output), "rows": rows, "layers": [layer["type"]],
            "colorBy": recipe.get("colorBy"), "bytes": output.stat().st_size}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recipe", help="JSON file or a layer preset")
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--lat", default="lat")
    parser.add_argument("--lng", default="lng")
    parser.add_argument("--color-by")
    args = parser.parse_args()
    if args.recipe in {"point", "heatmap", "hexagon", "geojson"}:
        columns = {} if args.recipe == "geojson" else {"lat": args.lat, "lng": args.lng}
        recipe = {"version": 1, "layer": args.recipe, "columns": columns}
        if args.color_by:
            recipe["colorBy"] = args.color_by
    else:
        recipe = json.loads(Path(args.recipe).read_text(encoding="utf8"))
    print(json.dumps(render(recipe, args.source, args.output)))
