# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Render a kepler.gl map to a PNG without a Jupyter frontend.

``save_to_html()`` already describes the map as a standalone page. Image export
opens that page in headless Chromium and runs the same Export Image action the
kepler.gl UI uses, so a notebook and a plain Python script share one path.
Batch reports do not need a displayed widget. Playwright is an optional
dependency because the base widget install should stay free of a browser.
"""

from __future__ import annotations

import base64
import binascii
from concurrent.futures import ThreadPoolExecutor
import pathlib
import tempfile

# Keep these aligned with MAX_CUSTOM_PNG_EDGE and MAX_CUSTOM_PNG_PIXELS in
# src/utils/src/export-utils.ts. The export reducer rejects anything larger.
MAX_IMAGE_EDGE = 8192
MAX_IMAGE_PIXELS = 25_000_000

# Time for the CDN bundle to download after the document is committed.
# ``timeout`` itself is how long the map may spend rendering.
_PAGE_LOAD_GRACE_MS = 30_000

_INSTALL_HINT = (
    "save_to_image() needs Playwright and Chromium. Install them with: "
    "pip install 'keplergl[image]' && python -m playwright install chromium"
)
_CHROMIUM_HINT = (
    "Chromium is not installed for Playwright. "
    "Run: python -m playwright install chromium"
)

_REQUIRED_OPTIONS = (
    "width",
    "height",
    "legend",
    "charts",
    "transparentBackground",
    "timeoutMs",
)

_BOOTSTRAP = """\
function exportMapImage(keplerGl, store, datasetCount) {
  var statusNode = document.createElement("div");
  statusNode.id = "kepler-image-export";
  statusNode.setAttribute("data-status", "pending");
  statusNode.hidden = true;
  document.body.appendChild(statusNode);

  function publish(state) {
    window.__KEPLER_IMAGE_EXPORT__ = state;
    statusNode.setAttribute("data-status", state.status);
    if (state.error) statusNode.setAttribute("data-error", state.error);
  }

  var options = __KEPLER_IMAGE_EXPORT_OPTIONS__;
  if (!keplerGl || typeof keplerGl.setExportImageSetting !== "function" || !store) {
    publish({
      status: "error",
      error: "This kepler.gl bundle does not support image export."
    });
    return;
  }

  var started = Date.now();
  var exportStarted = false;
  var timer = window.setInterval(function() {
    try {
      if (Date.now() - started > options.timeoutMs) {
        window.clearInterval(timer);
        publish({status: "error", error: "Timed out waiting for the map image."});
        return;
      }
      var root = store.getState().keplerGl;
      var instance = root && root.map;
      if (!instance || !instance.mapState) return;
      var datasets = (instance.visState && instance.visState.datasets) || {};
      var loaded = datasets && typeof datasets === "object" ? Object.keys(datasets).length : 0;
      if (loaded < datasetCount) return;
      var mapWidth = instance.mapState.width;
      var mapHeight = instance.mapState.height;
      if (!(mapWidth > 0) || !(mapHeight > 0)) return;

      var exportImage = (instance.uiState && instance.uiState.exportImage) || {};
      if (!exportStarted) {
        exportStarted = true;
        store.dispatch(keplerGl.setExportImageSetting({
          ratio: "CUSTOM",
          legend: options.legend,
          charts: options.charts,
          transparentBackground: options.transparentBackground,
          center: false,
          mapW: mapWidth,
          mapH: mapHeight,
          customDimensions: {width: options.width, height: options.height},
          exporting: true
        }));
        return;
      }
      if (exportImage.error) {
        window.clearInterval(timer);
        var exportError = exportImage.error;
        var message = exportError && exportError.message ? exportError.message : String(exportError);
        publish({status: "error", error: message});
        return;
      }
      if (exportImage.imageDataUri) {
        window.clearInterval(timer);
        publish({status: "done", dataUri: exportImage.imageDataUri});
      }
    } catch (err) {
      window.clearInterval(timer);
      publish({
        status: "error",
        error: err && err.message ? String(err.message) : String(err)
      });
    }
  }, 200);
}
"""

_EXPORT_RESULT_JS = """() => {
  const node = document.getElementById('kepler-image-export');
  if (!node) return null;
  const status = node.getAttribute('data-status');
  if (status !== 'done' && status !== 'error') return null;
  return window.__KEPLER_IMAGE_EXPORT__ || null;
}"""

_EXPORT_STATUS_JS = """() => {
  const node = document.getElementById('kepler-image-export');
  return node ? node.getAttribute('data-status') : 'missing';
}"""


def _require_bool(name, value):
    if not isinstance(value, bool):
        raise TypeError(f"{name} must be true or false, got {value!r}")
    return value


def _require_edge(name, value):
    # bool is an int subclass; reject it before the integer check.
    if isinstance(value, bool) or not isinstance(value, int):
        raise TypeError(f"{name} must be a positive integer of pixels, got {value!r}")
    if value <= 0 or value > MAX_IMAGE_EDGE:
        raise ValueError(f"{name} must be from 1 to {MAX_IMAGE_EDGE} pixels, got {value}")
    return value


def validate_image_export(*, width, height, legend, charts, transparent_background, timeout):
    """Return the export options embedded in the capture page.

    The size limits are the same ones the Export Image dialog enforces.
    """
    width = _require_edge("width", width)
    height = _require_edge("height", height)
    if width * height > MAX_IMAGE_PIXELS:
        raise ValueError(
            f"width x height must be at most {MAX_IMAGE_PIXELS} pixels, "
            f"got {width} x {height}"
        )
    if isinstance(timeout, bool) or not isinstance(timeout, (int, float)):
        raise TypeError(f"timeout must be a positive number of seconds, got {timeout!r}")
    if not (timeout > 0) or timeout == float("inf"):
        raise ValueError(f"timeout must be a positive number of seconds, got {timeout!r}")
    timeout_ms = int(round(float(timeout) * 1000))
    if timeout_ms < 1:
        raise ValueError(f"timeout must be at least 1 millisecond, got {timeout!r}")
    return {
        "width": width,
        "height": height,
        "legend": _require_bool("legend", legend),
        "charts": _require_bool("charts", charts),
        "transparentBackground": _require_bool(
            "transparent_background", transparent_background
        ),
        "timeoutMs": timeout_ms,
    }


def image_export_script(options: dict) -> str:
    """Bootstrap script that publishes the Export Image PNG on ``window``."""
    missing = [key for key in _REQUIRED_OPTIONS if key not in options]
    if missing:
        raise ValueError(f"image export options missing {missing}")
    # Imported lazily so this module can be loaded while _html_export is initializing.
    from ._html_export import _json_for_script

    payload = _json_for_script({key: options[key] for key in _REQUIRED_OPTIONS})
    return _BOOTSTRAP.replace("__KEPLER_IMAGE_EXPORT_OPTIONS__", payload)


def _load_playwright():
    from playwright.sync_api import TimeoutError as PlaywrightTimeout
    from playwright.sync_api import sync_playwright

    return sync_playwright, PlaywrightTimeout


def _missing_browser(exc: BaseException) -> bool:
    return "Executable doesn't exist" in str(exc)


def _timeout_message(status, page_errors) -> str:
    if status == "missing":
        detail = " kepler.gl did not load. Check network access to unpkg.com."
    elif status == "pending":
        detail = " The map was still rendering. Raise timeout= for a large map."
    else:
        detail = ""
    if page_errors:
        detail += f" Last page error: {page_errors[-1]}"
    return (
        "Timed out waiting for the map image. save_to_image() loads kepler.gl "
        "from the unpkg CDN and renders it in headless Chromium."
        + detail
    )


def _png_bytes(result) -> bytes:
    if not isinstance(result, dict):
        raise RuntimeError("map image export did not return a result")
    if result.get("status") == "error":
        message = str(result.get("error") or "map image export failed")
        if len(message) > 500:
            message = message[:500] + "..."
        raise RuntimeError(message)
    data_uri = result.get("dataUri")
    if not isinstance(data_uri, str) or "," not in data_uri:
        raise RuntimeError("map image export did not return a PNG data URI")
    header, encoded = data_uri.split(",", 1)
    if not header.startswith("data:image/png") or "base64" not in header:
        raise RuntimeError("map image export did not return a base64 PNG")
    try:
        data = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise RuntimeError("map image export returned invalid PNG data") from exc
    if not data.startswith(b"\x89PNG\r\n\x1a\n"):
        raise RuntimeError("map image export returned data that is not a PNG")
    return data


def capture_html_png(html: str, *, width: int, height: int, timeout: float) -> bytes:
    """Open exported map HTML in headless Chromium and return the PNG bytes."""
    # Playwright owns its event loop and must stay on the same thread through
    # browser.close(). A Jupyter kernel already has a loop on the calling thread.
    with ThreadPoolExecutor(max_workers=1) as worker:
        return worker.submit(_capture_html_png, html, width, height, timeout).result()


def _capture_html_png(html: str, width: int, height: int, timeout: float) -> bytes:
    try:
        sync_playwright, playwright_timeout = _load_playwright()
    except ImportError as exc:
        raise ImportError(_INSTALL_HINT) from exc
    timeout_ms = int(round(float(timeout) * 1000))
    wait_ms = timeout_ms + _PAGE_LOAD_GRACE_MS
    with tempfile.TemporaryDirectory(prefix="keplergl-image-") as tmp:
        html_path = pathlib.Path(tmp) / "map.html"
        html_path.write_text(html, encoding="utf-8")
        with sync_playwright() as playwright:
            try:
                browser = playwright.chromium.launch(
                    headless=True,
                    args=["--disable-dev-shm-usage"],
                )
            except Exception as exc:
                if _missing_browser(exc):
                    raise RuntimeError(_CHROMIUM_HINT) from exc
                raise
            try:
                page = browser.new_page(
                    viewport={"width": width, "height": height},
                    device_scale_factor=1,
                )
                page_errors = []
                page.on("pageerror", lambda error: page_errors.append(str(error)))
                try:
                    page.goto(html_path.as_uri(), wait_until="commit", timeout=wait_ms)
                    result = page.wait_for_function(
                        _EXPORT_RESULT_JS, timeout=wait_ms
                    ).json_value()
                except playwright_timeout as exc:
                    try:
                        status = page.evaluate(_EXPORT_STATUS_JS)
                    except Exception:
                        status = "unavailable"
                    raise TimeoutError(_timeout_message(status, page_errors)) from exc
            finally:
                browser.close()
    return _png_bytes(result)
