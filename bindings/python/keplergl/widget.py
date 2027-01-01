# SPDX-License-Identifier: MIT
# Copyright contributors to the kepler.gl project

"""Kepler.gl Jupyter Widget using anywidget."""

import pathlib
import copy
import anywidget
import geopandas as gpd
import pandas as pd
import pyarrow as pa
import traitlets

from .serializers import _use_arrow_for_dataset, data_to_json, data_from_json
from ._html_export import (
    DEFAULT_KEPLER_GL_CDN_VERSION,
    _config_has_viewport,
    export_map_html,
)
from ._image_export import capture_html_png, validate_image_export

_STATIC_DIR = pathlib.Path(__file__).parent / "static"


class _UnspecifiedHeight(int):
    """Default ``height`` argument, distinct from an explicit ``400``."""


# Subclass of int so ``help(KeplerGl)`` still shows ``height=400``.
_UNSPECIFIED_HEIGHT = _UnspecifiedHeight(400)


class _WidgetHeight(traitlets.Int):
    def set(self, obj, value):
        # Traitlets suppresses change notifications for equal assignments.
        was_explicit = obj._height_explicit
        obj._height_explicit = True
        try:
            super().set(obj, value)
        except traitlets.TraitError:
            obj._height_explicit = was_explicit
            raise


class _WidgetData(traitlets.Dict):
    def set(self, obj, value):
        super().set(obj, value)
        # A removed name can be reused, even while notifications are held.
        for name in obj._dataset_use_arrow.keys() - obj.data.keys():
            del obj._dataset_use_arrow[name]


class KeplerGl(anywidget.AnyWidget):
    """Kepler.gl Jupyter Widget using anywidget."""

    _esm = _STATIC_DIR / "widget.js"
    _css = _STATIC_DIR / "widget.css"

    data = _WidgetData({}).tag(sync=True, to_json=data_to_json, from_json=data_from_json)
    config = traitlets.Dict({}).tag(sync=True, echo_update=False)
    # Counts the configs assigned in Python. The browser returns the count its map is based on,
    # so that a config it sent before it received the latest assignment can be recognized.
    _config_revision = traitlets.Int(0).tag(sync=True)
    # The last config the browser sent. Pages that show this widget follow it, and Colab, which
    # starts each output from the state Python has sent, needs it to show the current map.
    # `config` itself is not sent back, because that could undo a newer change on the map.
    _browser_config = traitlets.Dict({}).tag(sync=True)
    _received_config = None
    _height_explicit = False
    height = _WidgetHeight(400).tag(sync=True)
    mapbox_token = traitlets.Unicode("").tag(sync=True)
    theme = traitlets.Unicode("").tag(sync=True)
    app_name = traitlets.Unicode("kepler.gl").tag(sync=True)

    def __init__(self, data=None, config=None, height=_UNSPECIFIED_HEIGHT, mapbox_token="", use_arrow=False, show_docs=False, theme="", app_name="kepler.gl", **kwargs):
        """
        Initialize KeplerGl widget.

        Args:
            data: Dict of dataset name to data (DataFrame, GeoDataFrame, CSV, GeoJSON,
                or a PyArrow table)
            config: Kepler.gl config dict
            height: Widget height in pixels. Defaults to 400. An explicit
                value, including a later assignment to ``widget.height``,
                is also used by ``save_to_html()``. Omitting it leaves the
                notebook widget at 400px and lets the exported HTML fill
                the browser viewport.
            mapbox_token: Mapbox API access token for Mapbox basemap styles
            use_arrow: If True, serialize DataFrames as Arrow IPC (more compact, preserves types)
            show_docs: Deprecated, kept for compatibility
            theme: UI theme for exported maps. Accepted values are
                "light", "dark", "base", or "" (default dark theme).
            app_name: Application name shown in the side panel header
                and used as HTML ``<title>`` when exporting. Defaults to
                ``"kepler.gl"``.
        """
        self._use_arrow = use_arrow
        self._dataset_use_arrow = {}
        super().__init__(**kwargs)
        self.on_msg(self._on_browser_message)
        self.theme = theme
        self.app_name = app_name
        if height is not _UNSPECIFIED_HEIGHT:
            self.height = height
        self.mapbox_token = mapbox_token

        if config:
            self.config = config

        if data:
            self._add_data_dict(data)

    def notify_change(self, change):
        if change["name"] == "config" and change["new"] is not self._received_config:
            # Send both in one message. The browser must not see a revision without its config.
            with self.hold_sync():
                self._config_revision += 1
                super().notify_change(change)
        else:
            super().notify_change(change)

    def _on_browser_message(self, _widget, content, _buffers):
        """Store a config that the browser sent, unless Python has assigned one since."""
        if not isinstance(content, dict) or content.get("type") != "config":
            return
        config, revision = content["config"], content["revision"]
        try:
            if revision == self._config_revision:
                self._received_config = config
                self.set_state({"config": config})
            if revision == self._config_revision:
                self._browser_config = {
                    "id": content["id"],
                    "config": config,
                    "revision": revision,
                }
        finally:
            self._received_config = None
            self.send({"type": "config_received", "id": content["id"]})

    def add_data(self, data, name="data", use_arrow=None):
        """Add data to the map.

        Args:
            data: DataFrame, GeoDataFrame, CSV string, GeoJSON dict/string, or a
                PyArrow table
            name: Dataset name/identifier
            use_arrow: If True, serialize this DataFrame as Arrow IPC. If False,
                serialize it as JSON. If None (default), use the widget-level
                use_arrow setting. Applies only to this dataset; other datasets
                keep the format they were added with. A PyArrow table is always
                sent as Arrow IPC.
        """
        if use_arrow is None:
            self._dataset_use_arrow.pop(name, None)
        else:
            self._dataset_use_arrow[name] = use_arrow

        if self.data.get(name) is data and isinstance(data, (pd.DataFrame, dict)):
            # Dict equality treats identical values as equal before comparing
            # contents, so an in-place edit or an encoding-only resend is silent.
            # A GeoJSON dictionary is stored by identity and can be mutated
            # the same way as a DataFrame.
            self._notify_trait("data", self.data, self.data)
            return

        updated = copy.deepcopy(self.data)
        updated[name] = data
        self.data = updated

    def _add_data_dict(self, data_dict):
        """Add multiple datasets from a dict."""
        updated = copy.deepcopy(self.data)
        for name, data in data_dict.items():
            updated[name] = data
        self.data = updated

    def _export_map_inputs(self, data, config, center_map, mapbox_token, app_name, theme):
        """Resolve the data, config, and viewport shared by HTML and PNG export."""
        data_to_save = self.data if data is None else data
        config_to_save = self.config if config is None else config
        token = self.mapbox_token if mapbox_token is None else mapbox_token
        resolved_theme = self.theme if theme is None else theme
        resolved_app_name = self.app_name if app_name is None else app_name
        if center_map is None:
            center_map = not _config_has_viewport(config_to_save)
        return (
            data_to_save,
            config_to_save,
            center_map,
            token,
            resolved_theme,
            resolved_app_name,
        )

    def save_to_html(
        self,
        file_name="keplergl_map.html",
        data=None,
        config=None,
        read_only=False,
        center_map=None,
        mapbox_token=None,
        json_encoder=str,
        app_name=None,
        theme=None,
        height=None,
    ):
        """Export the map to a standalone HTML file.

        The exported HTML loads kepler.gl from the unpkg CDN (no local build needed)
        and embeds the current data and configuration.

        Args:
            file_name: Output HTML file path (default: 'keplergl_map.html')
            data: Dict of dataset name to data. If None, uses current widget data.
                If the export has one dataset and the config references one
                dataset ID, a name mismatch triggers a warning and the file
                uses the config's ID.
            config: Map config dict. If None, uses current widget config.
                Layers and filters match datasets by ``dataId``.
            read_only: If True, hide side panel to disable map customization.
            center_map: If True, fit the map to the data. That replaces the
                latitude, longitude, and zoom saved in the config. If False,
                keep the saved viewport. If None (default), keep a saved
                latitude and longitude. Without a complete center, fit the data.
            mapbox_token: Mapbox access token. Required for Mapbox basemap styles
                (e.g. "Dark", "Muted Light"). If None, uses the token set at
                widget creation. Pass ``""`` to export without a token, for free
                MapLibre styles.
            json_encoder: Fallback function passed as ``default`` when
                JSON-serializing GeoDataFrame data.  Defaults to ``str`` so
                that ``datetime`` and similar types are converted automatically.
                Pass ``None`` to disable (will raise on non-serializable types).
            app_name: Application name shown in the side panel header and used
                as HTML ``<title>``.  If None, uses the value set at widget
                creation (default ``"kepler.gl"``).
            theme: UI theme for the kepler.gl component (``"light"``,
                ``"dark"``, ``"base"``, or ``""``).  If None, uses the value
                set at widget creation.
            height: Exported map height in pixels. If omitted, uses the
                widget height when the caller set one. Otherwise the page
                fills the browser viewport. Pass an integer to override the
                widget height for this file.
        """
        (
            data_to_save,
            config_to_save,
            center_map,
            token,
            resolved_theme,
            resolved_app_name,
        ) = self._export_map_inputs(data, config, center_map, mapbox_token, app_name, theme)
        if height is not None:
            resolved_height = height
        elif self._height_explicit:
            resolved_height = self.height
        else:
            resolved_height = None

        html = export_map_html(
            data=data_to_save,
            config=config_to_save,
            read_only=read_only,
            center_map=center_map,
            mapbox_token=token,
            kepler_gl_version=DEFAULT_KEPLER_GL_CDN_VERSION,
            json_encoder=json_encoder,
            app_name=resolved_app_name,
            theme=resolved_theme,
            height=resolved_height,
        )

        with open(file_name, "w", encoding="utf-8") as f:
            f.write(html)

        print(f"Map saved to {file_name}!")

    def save_to_json(
        self,
        file_name="keplergl_map.json",
        data=None,
        config=None,
        json_encoder=str,
        app_name=None,
    ):
        """Export the map as Kepler JSON for kepler.gl to import.

        The file contains the datasets and the map config, including layer
        bindings and the saved camera. Open it in kepler.gl with Load Map
        or any ``processKeplerglJSON`` importer.

        Args:
            file_name: Output JSON file path (default: ``keplergl_map.json``).
            data: Dict of dataset name to data. If None, uses current widget data.
                If the export has one dataset and the config references one
                dataset ID, a name mismatch triggers a warning and the file
                uses the config's ID.
            config: Map config dict. If None, uses current widget config.
                Layers and filters match datasets by ``dataId``. The saved
                ``mapState`` is the camera kepler.gl restores.
            json_encoder: Fallback function passed as ``default`` when
                JSON-serializing values such as ``datetime`` in a GeoDataFrame.
                Defaults to ``str``. Pass ``None`` to raise on those values.
            app_name: Name stored in the file's ``info`` block. If None, uses
                the value set at widget creation (default ``"kepler.gl"``).
        """
        from ._json_export import export_map_json_text

        data_to_save = data if data is not None else self.data
        config_to_save = config if config is not None else self.config
        resolved_app_name = app_name if app_name is not None else self.app_name
        # Arrow-backed frames carry physical index columns and typed strings.
        # Export the same table the notebook sent to its renderer.
        datasets = dict(data_to_save)
        for name, frame in data_to_save.items():
            if (isinstance(frame, pd.DataFrame) and not isinstance(frame, gpd.GeoDataFrame)
                    and _use_arrow_for_dataset(self, name)):
                datasets[name] = pa.Table.from_pandas(frame)
        text = export_map_json_text(
            data=datasets,
            config=config_to_save,
            json_encoder=json_encoder,
            app_name=resolved_app_name,
        )
        with open(file_name, "w", encoding="utf-8") as f:
            f.write(text)
            f.write("\n")
        print(f"Map saved to {file_name}!")

    def save_to_image(
        self,
        file_name="keplergl_map.png",
        width=1280,
        height=720,
        legend=False,
        charts=False,
        transparent_background=False,
        data=None,
        config=None,
        center_map=None,
        mapbox_token=None,
        json_encoder=str,
        app_name=None,
        theme=None,
        timeout=90,
    ) -> bytes:
        """Export the map to a PNG file.

        This works from a Jupyter notebook and from a plain Python script. It
        does not read pixels from a displayed widget. The image is a fresh
        render of the same data and config ``save_to_html()`` writes, opened
        in headless Chromium, then captured with kepler.gl's Export Image
        action. Install the browser extra first::

            pip install 'keplergl[image]'
            python -m playwright install chromium

        The page loads kepler.gl and basemap tiles from the network. Mapbox
        styles need a Mapbox token. Pass ``mapbox_token=""`` for free MapLibre
        styles.

        Args:
            file_name: Output PNG path. Defaults to ``keplergl_map.png``.
                Pass ``None`` to return the bytes without writing a file.
            width: Image width in pixels. Defaults to 1280. This is the PNG
                size, not the notebook widget height. The maximum edge is
                8192, and width times height cannot exceed 25,000,000.
            height: Image height in pixels. Defaults to 720.
            legend: If True, include the map legend in the image.
            charts: If True, include charts in the image.
            transparent_background: If True, the basemap is omitted and the
                PNG background is transparent.
            data: Dataset dict. If None, uses the widget's current data.
            config: Map config dict. If None, uses the widget's current
                config. A script that never displayed the widget has an
                empty config unless one was passed in.
            center_map: If True, fit the map to the data. If False, keep a
                saved viewport. If None (default), keep a saved latitude and
                longitude, and fit the data when that center is missing.
            mapbox_token: Mapbox access token. If None, uses the token set
                at widget creation.
            json_encoder: Fallback encoder for GeoDataFrame values that are
                not JSON-native. Defaults to ``str``.
            app_name: Application name used as the HTML title. If None, uses
                the widget value.
            theme: UI theme (``"light"``, ``"dark"``, ``"base"``, or ``""``).
                If None, uses the widget value. Legend styling follows it.
            timeout: Seconds to wait for the map to render after kepler.gl
                loads. Defaults to 90.

        Returns:
            The PNG bytes. They are also written to ``file_name`` when it
            is not None.
        """
        options = validate_image_export(
            width=width,
            height=height,
            legend=legend,
            charts=charts,
            transparent_background=transparent_background,
            timeout=timeout,
        )
        (
            data_to_save,
            config_to_save,
            center_map,
            token,
            resolved_theme,
            resolved_app_name,
        ) = self._export_map_inputs(data, config, center_map, mapbox_token, app_name, theme)
        html = export_map_html(
            data=data_to_save,
            config=config_to_save,
            read_only=True,
            center_map=center_map,
            mapbox_token=token,
            kepler_gl_version=DEFAULT_KEPLER_GL_CDN_VERSION,
            json_encoder=json_encoder,
            app_name=resolved_app_name,
            theme=resolved_theme,
            height=options["height"],
            image_export=options,
        )
        png = capture_html_png(
            html,
            width=options["width"],
            height=options["height"],
            timeout=timeout,
        )
        if file_name is not None:
            with open(file_name, "wb") as handle:
                handle.write(png)
            print(f"Map image saved to {file_name}!")
        return png
