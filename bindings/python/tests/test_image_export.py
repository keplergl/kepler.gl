# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Tests for save_to_image. The browser is faked; Chromium is not launched."""

import asyncio
import base64
from pathlib import Path
import shutil
import subprocess

import pytest

from keplergl import KeplerGl
from keplergl._image_export import capture_html_png

_PNG_B64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)
_PNG = base64.b64decode(_PNG_B64)
_DATA_URI = "data:image/png;base64," + _PNG_B64

_VIEWPORT = {
    "version": "v1",
    "config": {"mapState": {"latitude": 37.7, "longitude": -122.4, "zoom": 10}},
}


class _Handle:
    def __init__(self, value):
        self._value = value

    def json_value(self):
        return self._value


class _Page:
    def __init__(self, result, status="done"):
        self.result = result
        self.status = status
        self.viewport = None
        self.device_scale_factor = None
        self.url = None
        self.timeouts = []
        self.events = {}

    def on(self, event, handler):
        self.events[event] = handler

    def goto(self, url, **kwargs):
        self.url = url
        self.timeouts.append(kwargs.get("timeout"))

    def wait_for_function(self, expression, timeout=None):
        self.expression = expression
        self.timeouts.append(timeout)
        if isinstance(self.result, Exception):
            if "pageerror" in self.events:
                self.events["pageerror"](RuntimeError("map exploded"))
            raise self.result
        return _Handle(self.result)

    def evaluate(self, script):
        return self.status


class _Browser:
    def __init__(self, page):
        self.page = page
        self.closed = False
        self.viewport = None

    def new_page(self, **kwargs):
        self.viewport = kwargs.get("viewport")
        self.page.viewport = kwargs.get("viewport")
        self.page.device_scale_factor = kwargs.get("device_scale_factor")
        return self.page

    def close(self):
        self.closed = True


class _Chromium:
    def __init__(self, browser):
        self.browser = browser
        self.kwargs = None

    def launch(self, **kwargs):
        self.kwargs = kwargs
        if isinstance(self.browser, Exception):
            raise self.browser
        return self.browser


class _Playwright:
    def __init__(self, browser):
        self.chromium = _Chromium(browser)

    def __enter__(self):
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return self
        raise RuntimeError("Playwright Sync API inside the asyncio loop")

    def __exit__(self, exc_type, exc, tb):
        return False


class _PlaywrightTimeout(Exception):
    pass


def _install(monkeypatch, browser):
    def sync_playwright():
        return _Playwright(browser)

    def load():
        return sync_playwright, _PlaywrightTimeout

    monkeypatch.setattr("keplergl._image_export._load_playwright", load)


def _capture_with(monkeypatch, result, status="done"):
    page = _Page(result, status=status)
    browser = _Browser(page)
    _install(monkeypatch, browser)
    return page, browser


def _fake_capture(monkeypatch):
    seen = {}

    def capture(html, *, width, height, timeout):
        seen["html"] = html
        seen["width"] = width
        seen["height"] = height
        seen["timeout"] = timeout
        return _PNG

    monkeypatch.setattr("keplergl.widget.capture_html_png", capture)
    return seen


class TestSaveToImage:
    def test_writes_png_and_returns_bytes(self, sample_df, tmp_path, monkeypatch):
        seen = _fake_capture(monkeypatch)
        widget = KeplerGl(height=400, data={"cities": sample_df}, mapbox_token="pk.widget")
        out = tmp_path / "map.png"
        png = widget.save_to_image(
            file_name=out,
            width=800,
            height=600,
            legend=True,
            charts=True,
            transparent_background=True,
            theme="light",
            timeout=12,
        )
        assert png == _PNG
        assert out.read_bytes() == _PNG
        assert seen["width"] == 800
        assert seen["height"] == 600
        assert seen["timeout"] == 12
        html = seen["html"]
        assert html.index("addDataToMap") < html.index("setExportImageSetting")
        assert 'id: "map"' in html
        assert "readOnly: true" in html
        assert "#app {position: relative; height: 600px;}" in html
        assert "#app {position: relative; height: 400px;}" not in html
        assert "overflow-y: hidden" in html
        assert '"width": 800' in html
        assert '"height": 600' in html
        assert '"legend": true' in html
        assert '"charts": true' in html
        assert '"transparentBackground": true' in html
        assert '"timeoutMs": 12000' in html
        assert "kepler-image-export" in html
        assert "pk.widget" in html
        assert "37.7749" in html
        assert '"light"' in html
        # No saved center, so the capture page fits the data.
        assert "centerMap: true" in html

    def test_keeps_saved_viewport(self, sample_df, tmp_path, monkeypatch):
        seen = _fake_capture(monkeypatch)
        widget = KeplerGl(data={"cities": sample_df}, config=_VIEWPORT)
        widget.save_to_image(file_name=tmp_path / "map.png", width=640, height=480)
        assert "centerMap: false" in seen["html"]

    def test_center_map_override(self, sample_df, tmp_path, monkeypatch):
        seen = _fake_capture(monkeypatch)
        widget = KeplerGl(data={"cities": sample_df}, config=_VIEWPORT)
        widget.save_to_image(file_name=tmp_path / "map.png", center_map=True)
        assert "centerMap: true" in seen["html"]

    @pytest.mark.skipif(shutil.which("node") is None, reason="the export bootstrap runs in JavaScript")
    @pytest.mark.parametrize("with_data", [False, True])
    def test_export_waits_for_config_and_datasets(self, sample_df, with_data, monkeypatch):
        seen = _fake_capture(monkeypatch)
        data = {"cities": sample_df} if with_data else {}
        KeplerGl(data=data, config=_VIEWPORT).save_to_image(file_name=None)
        script = Path(__file__).with_name("check-image-export.cjs")
        subprocess.run(["node", script], input=seen["html"], text=True, check=True)

    def test_notebook_with_running_event_loop(self, monkeypatch):
        _capture_with(monkeypatch, {"status": "done", "dataUri": _DATA_URI})

        async def notebook_cell():
            return KeplerGl().save_to_image(file_name=None)

        assert asyncio.run(notebook_cell()) == _PNG

    def test_file_name_none_returns_bytes_without_writing(self, sample_df, tmp_path, monkeypatch):
        _fake_capture(monkeypatch)
        monkeypatch.chdir(tmp_path)
        png = KeplerGl(data={"cities": sample_df}).save_to_image(file_name=None, width=320, height=240)
        assert png == _PNG
        assert list(tmp_path.iterdir()) == []

    def test_html_export_does_not_embed_the_image_bootstrap(self, sample_df, tmp_path):
        out = tmp_path / "map.html"
        KeplerGl(data={"cities": sample_df}).save_to_html(file_name=out)
        html = out.read_text()
        assert "kepler-image-export" not in html
        assert "setExportImageSetting" not in html

    @pytest.mark.parametrize(
        ("kwargs", "error"),
        [
            ({"width": True, "height": 10}, TypeError),
            ({"width": 1.5, "height": 10}, TypeError),
            ({"width": 0, "height": 10}, ValueError),
            ({"width": 8193, "height": 10}, ValueError),
            ({"width": 5000, "height": 5001}, ValueError),
            ({"width": 10, "height": 10, "legend": "yes"}, TypeError),
            ({"width": 10, "height": 10, "timeout": True}, TypeError),
            ({"width": 10, "height": 10, "timeout": 0}, ValueError),
            ({"width": 10, "height": 10, "timeout": float("nan")}, ValueError),
        ],
    )
    def test_rejects_invalid_options_before_launch(self, monkeypatch, kwargs, error):
        def fail(*args, **kwargs):
            raise AssertionError("browser should not launch")

        monkeypatch.setattr("keplergl.widget.capture_html_png", fail)
        with pytest.raises(error):
            KeplerGl().save_to_image(file_name=None, **kwargs)


class TestCaptureHtmlPng:
    def test_decodes_png_and_sizes_the_browser(self, monkeypatch):
        page, browser = _capture_with(monkeypatch, {"status": "done", "dataUri": _DATA_URI})
        png = capture_html_png("<html></html>", width=640, height=480, timeout=3)
        assert png == _PNG
        assert page.viewport == {"width": 640, "height": 480}
        assert page.device_scale_factor == 1
        assert page.url.startswith("file:")
        assert page.timeouts == [33000, 33000]
        assert browser.closed
        assert browser.page is page

    def test_raises_page_error_message(self, monkeypatch):
        _capture_with(monkeypatch, {"status": "error", "error": "deck failed"})
        with pytest.raises(RuntimeError, match="deck failed"):
            capture_html_png("<html></html>", width=10, height=10, timeout=1)

    def test_rejects_a_non_png_payload(self, monkeypatch):
        _capture_with(
            monkeypatch,
            {"status": "done", "dataUri": "data:text/plain;base64,YQ=="},
        )
        with pytest.raises(RuntimeError, match="base64 PNG"):
            capture_html_png("<html></html>", width=10, height=10, timeout=1)

    def test_timeout_reports_a_missing_library(self, monkeypatch):
        page, browser = _capture_with(
            monkeypatch, _PlaywrightTimeout("timed out"), status="missing"
        )
        with pytest.raises(TimeoutError, match="unpkg.com") as caught:
            capture_html_png("<html></html>", width=10, height=10, timeout=1)
        assert "map exploded" in str(caught.value)
        assert page.status == "missing"
        assert browser.closed

    def test_missing_playwright_explains_the_extra(self, monkeypatch):
        def load():
            raise ImportError("no playwright")

        monkeypatch.setattr("keplergl._image_export._load_playwright", load)
        with pytest.raises(ImportError, match=r"keplergl\[image\]"):
            capture_html_png("<html></html>", width=10, height=10, timeout=1)

    def test_missing_chromium_explains_the_install(self, monkeypatch):
        _install(monkeypatch, RuntimeError("Executable doesn't exist at /tmp/chrome"))
        with pytest.raises(RuntimeError, match="playwright install chromium"):
            capture_html_png("<html></html>", width=10, height=10, timeout=1)
