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
    config = traitlets.Dict({}).tag(sync=True)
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
        self.theme = theme
        self.app_name = app_name
        if height is not _UNSPECIFIED_HEIGHT:
            self.height = height
        self.mapbox_token = mapbox_token

        if config:
            self.config = config

        if data:
            self._add_data_dict(data)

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

        if self.data.get(name) is data and isinstance(data, pd.DataFrame):
            # Dict equality treats identical values as equal before comparing
            # contents, so an in-place edit or an encoding-only resend is silent.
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
        data_to_save = data if data is not None else self.data
        config_to_save = config if config is not None else self.config
        token = mapbox_token if mapbox_token is not None else self.mapbox_token
        resolved_theme = theme if theme is not None else self.theme
        resolved_app_name = app_name if app_name is not None else self.app_name
        if height is not None:
            resolved_height = height
        elif self._height_explicit:
            resolved_height = self.height
        else:
            resolved_height = None

        if center_map is None:
            center_map = not _config_has_viewport(config_to_save)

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
