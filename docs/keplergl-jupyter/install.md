# Installation

## Prerequisites

- Python >= 3.9
- JupyterLab >= 4.0 or Notebook >= 7.0

## Install with pip

```bash
$ pip install keplergl
```

The widget is built on [anywidget](https://anywidget.dev/) and works out of the box in modern Jupyter environments — no extra `nbextension` or `labextension` install steps are needed.

## Map images

`save_to_image()` writes a PNG from a notebook or a plain Python script. It needs Playwright's Chromium in addition to the widget:

```bash
$ pip install 'keplergl[image]'
$ python -m playwright install chromium
```
