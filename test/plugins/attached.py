# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""In-memory MCP fixture for a pre-attached map. No launcher, sockets or files."""
import json
import sys

LAYER = "branch-stores"
ID = {"layerId": {"type": "string", "enum": [LAYER]}}


def tool(name, description, fields):
    return {"name": "map_" + name, "description": "Attached WebMCP map. " + description,
            "inputSchema": {"type": "object", "properties": fields,
                            "required": list(fields), "additionalProperties": False}}


TOOLS = [
    tool("get-dataset-context", "List the existing datasets and layers.", {}),
    tool("get-layer-options", "Read current point radius.", ID),
    tool("set-layer-options", "Change the point radius.",
         {**ID, "options": {"type": "object", "properties": {"radius": {"type": "number"}},
                            "required": ["radius"], "additionalProperties": False}}),
]


def respond(request, state):
    method = request["method"]
    params = request.get("params", {})
    if method == "initialize":
        return {"protocolVersion": params["protocolVersion"], "capabilities": {"tools": {}},
                "serverInfo": {"name": "attached", "version": "1.0.0"}}
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": TOOLS}
    if method != "tools/call":
        raise KeyError(method)
    name, args = params["name"], params.get("arguments", {})
    if name == "map_get-dataset-context":
        data = {"datasets": [{"datasetId": "existing", "datasetName": "stores", "layers": [
            {"type": "point", "label": "门店", "id": LAYER}]}]}
    elif name in ("map_get-layer-options", "map_set-layer-options") and args["layerId"] == LAYER:
        if name == "map_set-layer-options":
            state["radius"] = args["options"]["radius"]
        data = {"layerId": LAYER, "options": state.copy()}
    else:
        raise KeyError(name)
    return {"content": [{"type": "text", "text": json.dumps(data, ensure_ascii=False)}]}


if __name__ == "__main__":
    state = {"radius": 5}
    for line in sys.stdin:
        request = json.loads(line)
        if "id" not in request:
            continue
        reply = {"jsonrpc": "2.0", "id": request["id"]}
        try:
            reply["result"] = respond(request, state)
        except KeyError:
            reply["error"] = {"code": -32601, "message": "Unknown tool, layer or method"}
        print(json.dumps(reply), flush=True)
