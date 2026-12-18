# qtile — quick start

## 1. Start it

```bash
cd ~/Dropbox/ClaudeCodeProjects/qtile
python3 serve.py
```

Open **http://127.0.0.1:8090**. No install is needed. It works offline. Stop the
server with Ctrl+C.

(Opening `index.html` straight from the file manager will not work: the page
needs the server.)

## 2. Pick a mode

Choose a mode from the drop-down at the top of the left panel:

| Mode | Try this first |
|---|---|
| Penrose — inflation | Move **Generations**, tick **Matching arcs** |
| Cut & project — 2D | Drag **Shift x⊥ / y⊥** and watch tiles flip; change **Grids N** to 4 (8-fold) |
| Cut & project — 1D strip | Drag **Phason shift**, then **Phason strain U** |
| Photonic — 2D interference | Change **Waves N**, tick **Threshold** for a mask |
| Icosahedral — 6D → 3D | Set **Space** to E⊥ to see the window; try **Slab cut → 5-fold axis** |
| Photonic — 3D isosurface | Move **Iso level** |

## 3. Move around

- **2D**: drag to pan, scroll to zoom, double-click to fit.
- **3D**: drag to rotate, right-drag to pan, scroll to zoom.
- **Visibility box** (3D, top of the panel): **Place** a box, then drag its
  arrows to move it, or switch to **Rotate** / **Scale** (keys T / R / S).
  **Showing: inside / outside** picks which side stays visible; **Clear**
  removes it, and placing it again brings it back where it was. Exports follow
  the box.
- **Fit** (bottom of the panel) recentres either view.
- Double-click any slider to reset it to its default.
- Click **⟨** at the top to hide the panel.

## 4. Export

Set the options in the **Export** section, then press a button:

- **PNG**: an image at the chosen width (up to 8000 px). Tick *Transparent
  background* if you need one.
- **SVG**: a vector drawing. For 3D modes it is drawn from the current camera
  angle, so rotate the view first.
- **3D**: saves in the format chosen in *3D format*:
  - **STL** for 3D printing.
  - **GLB** keeps colours (Blender, online viewers).
  - 2D tilings are extruded into tiles (*Extrude height*, *Tile gap*, *Base plate*).
  - In 3D modes, vertices and edges become balls and struts.

## 5. Keep a setup

- The page address updates as you change settings: bookmark it or copy it to
  share the exact view.
- **Save settings** writes a JSON file. **Load** reads one back.
- **Reset** returns the current mode to its defaults.

## More

`README.md` explains each mode, the methods and the file layout.
`npm test` runs the maths tests (needs Node).
