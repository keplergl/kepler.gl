# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Render a single-layer map from an explicit local dataset and a versioned recipe."""
import argparse
import csv
import json
import math
from pathlib import Path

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
        features = data.get("features") if isinstance(data, dict) else None
        if not isinstance(features, list) or not features or data.get("type") != "FeatureCollection":
            raise ValueError("Expected a nonempty GeoJSON FeatureCollection")
        frame = []
        for index, feature in enumerate(features, 1):
            if not isinstance(feature, dict) or feature.get("type") != "Feature":
                raise ValueError(f"feature {index}: expected a Feature")
            props = feature.get("properties")
            if props is not None and not isinstance(props, dict):
                raise ValueError(f"feature {index}: invalid properties")
            if props and "_geojson" in props:
                raise ValueError(f"feature {index}: rename reserved property _geojson")
            frame.append(props or {})
        columns = {"geojson": "_geojson"}
    else:
        with source.open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream, strict=True)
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
        data = None
    visual = {}
    style = {"opacity": 0.83, **STYLES[kind]}
    if "colorBy" in recipe:
        field = recipe["colorBy"]
        if kind not in ("point", "geojson") or not isinstance(field, str):
            raise ValueError("colorBy requires a numeric point or GeoJSON field")
        values = [row.get(field) for row in frame]
        if any(v is None or isinstance(v, bool) or not math.isfinite(float(v)) for v in values):
            raise ValueError("Missing or nonfinite color value")
        integral = all(str(v).lstrip("-").isdigit() for v in values)
        dtype = "integer" if integral and field not in columns.values() else "real"
        visual = {"colorField": {"name": field, "type": dtype}, "colorScale": "quantile"}
        style["colorRange"] = {"name": "Lagoon", "type": "sequential", "category": "Custom",
                               "colors": ["#263C85", "#126BA5", "#00A5AB", "#55D8A1", "#FFDE74"]}
    layer = {"id": "primary", "type": kind, "visualChannels": visual,
             "config": {"dataId": "places", "label": source.stem, "columns": columns,
                        "color": [22, 200, 194], "isVisible": True, "visConfig": style}}
    bounds = camera(positions(data, frame, columns))
    if kind != "geojson":
        # Preserve identifiers and labels as supplied. Bind numeric columns once,
        # without asking the browser to infer their types from a CSV sample.
        types = dict.fromkeys(names, "string")
        types.update(dict.fromkeys(columns.values(), "real"))
        if visual:
            types[visual["colorField"]["name"]] = visual["colorField"]["type"]
        parse = {"string": str, "real": float, "integer": int}
        # validateInputData repeats type inference if any field lacks analyzerType.
        analyzer = {"string": "STRING", "real": "FLOAT", "integer": "INT"}
        data = {
            "fields": [{"name": name, "type": typ, "analyzerType": analyzer[typ]}
                       for name, typ in types.items()],
            "rows": [[parse[typ](row[name]) for name, typ in types.items()] for row in frame]
        }
    return data, layer, len(frame), bounds


def vertices(kind, coords):
    if not isinstance(coords, list) or not coords:
        raise ValueError(f"empty or invalid {kind} coordinates")
    if kind == "Point":
        if len(coords) < 2 or not all(type(n) in (int, float) and math.isfinite(n) for n in coords):
            raise ValueError("invalid GeoJSON position")
        x, y = coords[:2]
        if not (-180 <= x <= 180 and -90 <= y <= 90):
            raise ValueError("expected WGS84 coordinates")
        yield x, y
        return
    if kind == "LineString" and len(coords) < 2:
        raise ValueError("a line requires at least two positions")
    if kind == "Ring" and (len(coords) < 4 or coords[0] != coords[-1]):
        raise ValueError("a ring must close and contain at least four positions")
    child = {"MultiPoint": "Point", "LineString": "Point", "Ring": "Point",
             "MultiLineString": "LineString", "Polygon": "Ring", "MultiPolygon": "Polygon"}[kind]
    for part in coords:
        yield from vertices(child, part)


def geometry_points(geometry):
    kind = geometry.get("type") if isinstance(geometry, dict) else None
    if kind == "GeometryCollection":
        children = geometry.get("geometries")
        if not isinstance(children, list) or not children:
            raise ValueError("expected nonempty geometries")
        for child in children:
            yield from geometry_points(child)
    elif kind in ("Point", "LineString", "Polygon", "MultiPoint", "MultiLineString", "MultiPolygon"):
        yield from vertices(kind, geometry.get("coordinates"))
    else:
        raise ValueError("unknown GeoJSON geometry")


def positions(data, frame, columns):
    if data is not None:
        for index, feature in enumerate(data["features"], 1):
            try:
                yield from geometry_points(feature.get("geometry"))
            except ValueError as error:
                raise ValueError(f"feature {index}: {error}") from error
    else:
        for row in frame:
            for key in columns:
                if key.startswith("lat"):
                    yield float(row[columns["lng" + key[3:]]]), float(row[columns[key]])


def camera(points):
    """Compute Web Mercator bounds, using the shortest longitude span."""
    longitudes = set()
    bottom, top = 90, -90
    for x, y in points:
        if not (-180 <= x <= 180 and -90 <= y <= 90):
            raise ValueError("Expected WGS84 coordinates")
        longitudes.add(x)
        bottom, top = min(bottom, y), max(top, y)
    if not longitudes:
        raise ValueError("No geographic coordinates")

    # Fit the complement of the largest empty longitude gap, including the
    # gap at the antimeridian. Prefer ordinary bounds when gaps tie.
    xs = sorted(longitudes)
    left, width = xs[0], xs[-1] - xs[0]
    for a, b in zip(xs, xs[1:]):
        if 360 - (b - a) < width:
            left, width = b, 360 - (b - a)
    center = left + width / 2

    def mercator(y):
        return math.asinh(math.tan(math.radians(max(-85, min(y, 85)))))

    low, high = mercator(bottom), mercator(top)
    return {"latitude": math.degrees(math.atan(math.sinh((low + high) / 2))),
            "longitude": center if center <= 180 else center - 360,
            "zoom": 1}, max(width / 360, 1e-8), max((high - low) / math.tau, 1e-8)


def render(recipe, source, output):
    if output.suffix.lower() != ".html":
        raise ValueError("Choose an HTML output file")
    data, layer, rows, (view, dx, dy) = prepare(recipe, source)
    config = {"version": "v1", "config": {"visState": {"layers": [layer]}, "mapState": view}}
    # MIT keplergl 0.4.0 bootstrap with a single insertion point.
    template = Path(__file__).with_name("map.html").read_text(encoding="utf8")
    encoded = json.dumps(data, ensure_ascii=False, allow_nan=False)
    if layer["type"] == "geojson":
        encoded = "keplerGl.processGeojson(" + encoded + ")"
    payload = ('datasets.push({info: {id: "places", label: "places"}, data: '
               + encoded + '});\n        var config = '
               + json.dumps(config, ensure_ascii=False, allow_nan=False) + ';')
    width = max(dx, 1e-8) * 512
    height = max(dy, dx * 0.65 if layer["type"] == "arc" else 0) * 512
    fit = f"""
        config.config.mapState.zoom = Math.max(0, Math.min(14, Math.log2(0.72 * Math.min(
          window.innerWidth / {width}, window.innerHeight / {height}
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
    parser.add_argument("--lat")
    parser.add_argument("--lng")
    parser.add_argument("--color-by")
    args = parser.parse_args()
    if args.recipe in {"point", "heatmap", "hexagon", "geojson"}:
        columns = {} if args.recipe == "geojson" else {"lat": "lat", "lng": "lng"}
        recipe = {"version": 1, "layer": args.recipe, "columns": columns}
    else:
        recipe = json.loads(Path(args.recipe).read_text(encoding="utf8"))
    for role in ("lat", "lng"):
        field = getattr(args, role)
        if field is not None:
            if recipe.get("layer") not in ("point", "heatmap", "hexagon"):
                parser.error(f"--{role} requires point, heatmap or hexagon")
            recipe["columns"][role] = field
    if args.color_by is not None:
        recipe["colorBy"] = args.color_by
    print(json.dumps(render(recipe, args.source, args.output)))
