# qtile — quasicrystal tilings in the browser

An interactive tool for Penrose tilings, cut-and-project quasicrystals in 1D, 2D
and 3D (icosahedral), and photonic-quasicrystal interference patterns. It has
slider and checkbox controls, and exports **PNG**, **SVG** and **3D models**
(GLB, STL, OBJ, PLY).

It grew out of three earlier projects:

| Source | What came from it |
|---|---|
| `Quasicrystal/Penrose-Tiling` (`penrose.py`) | Robinson-triangle inflation, the start shapes of the examples, matching arcs |
| `Quasicrystal/Photonic` | N-wave interference (2D), the 12-wave icosahedral isosurface (3D, STL), phason strain, the Z² strip of `Quasi2dProjection.py` |
| `ClaudeCodeProjects/DMS` (`ts_quasi.py`) | the 6D → 3D projection matrix `m6d · mmm`, so the icosahedral mode uses the same Elser → Cahn indexing |

## Run

ES modules need an HTTP server (opening `index.html` as a file will not work):

```bash
python3 serve.py          # http://127.0.0.1:8090 (caching off)
npm test                  # node --test: the maths (no browser needed)
```

Nothing is fetched from the network: Three.js r168 is copied into `vendor/three/`.

## Modes

- **Penrose — inflation.** The P3 rhombus tiling from inflating Robinson triangles.
  Controls: start shape (sun, star, one triangle), generations, rhombuses or
  triangles, reflection, rotation and flips, colours, edge width, Conway arcs,
  vertex dots.
- **Cut & project — 2D.** A plane cut through Z^N for N = 3…12 (N = 4
  Ammann–Beenker, 5 Penrose, 6 twelve-fold, …).
  - **Multigrid**: de Bruijn's dual method, which gives the tiles.
  - **Window**: the DMS approach. Enumerate integer points, project them, and
    keep those whose E⊥ projection is inside the acceptance window. This works
    for N = 4 and 5, the cases with a perpendicular space the app can test exactly.

  The phason shift moves the window, Σγ gives generalised Penrose tilings, and
  phason strain (a 2×2 matrix) tilts the cut. There is an E⊥ inset or a
  full-size E⊥ view, an optional de Bruijn grid overlay, and colouring by
  rhombus shape, orientation or distance in E⊥.
- **Cut & project — 1D strip.** The textbook picture: Z², a strip of slope 1/α
  (golden, silver, bronze, √2, rational, custom), the accepted points and their
  projection into an L/S chain. Window scale, phason shift and the shear phason
  strain `U` of `Quasi2dProjection.py`.
- **Photonic — 2D interference.** I = |Σ exp(i k_j·r + φ_j)|² for N waves.
  Phason shift and strain act through the same E⊥ star as the tilings.
  Controls: colour maps, quantile clipping, gamma, a binary threshold (mask) and
  vector contours.
- **Icosahedral — 6D → 3D.**
  - **Multigrid**: the Ammann–Kramer–Neri tiling of prolate and oblate
    rhombohedra (3D Penrose).
  - **Window**: 6D points accepted by the rhombic triacontahedron or a sphere.

  Controls: phason shift (3), phason strain (3×3, DMS convention:
  Q⊥ − M·Q∥ is tested against the window), and slab cuts normal to the 5-, 3- or
  2-fold axis. Display: E∥ or E⊥ view with the window wireframe, cell shrink and
  opacity, vertices coloured by |E⊥|.
- **Photonic — 3D isosurface.** 12 icosahedral waves (or 6, or a cubic
  reference). Controls: iso level, resolution, phason shift and strain, and
  "cap at the box", which closes the surface so the STL can be printed.

Double-click a slider to reset it. The URL hash holds the mode and every
parameter you changed, so a link reproduces the view. **Save settings** and
**Load** do the same with JSON files.

## Export

- **PNG**: 1000–8000 px wide, optional transparent background. 2D modes can
  export the whole scene or only the current view.
- **SVG**: 2D scenes as true vector paths (the photonic image is embedded as a
  PNG, with its contours as vectors). 3D scenes are projected through the current
  camera into depth-sorted, flat-shaded polygons, lines and circles.
- **3D**:
  - 2D tilings: tiles extruded to a height, with a gap and an optional base plate.
  - Photonic 2D: a closed relief solid.
  - 3D modes: cells and surfaces, with vertices and edges as balls and struts.
    STL always uses balls and struts, because STL cannot hold points or lines.

## Layout

```
index.html, css/style.css, serve.py
js/main.js        app shell: modes, rebuild, export buttons, URL state
js/ui.js          panel built from each mode's parameter schema
js/view2d.js      canvas view (pan/zoom), scene → SVG / PNG
js/view3d.js      Three.js view, scene → depth-sorted SVG / PNG
js/export.js      extrusion, relief, ball-and-stick, GLB/STL/OBJ/PLY
js/math/          penrose, stars (incl. the DMS matrix), multigrid, cutproject,
                  zonotope (windows), photonic, surface (isolines, surface nets),
                  colormaps
js/modes/         one file per mode: schema + build(params) → scene
tests/            node --test (multigrid ≡ window method, for Penrose and icosahedral)
```

### How the methods fit together

Every tiling is a cut through Z^N. The *star* of a cut is the projection of
each unit vector e_j into E∥ (the tile edges) and into E⊥. The multigrid's
tile corners K are exactly the lattice points with π⊥(K) inside the window
−Σγ_j h_j + π⊥([0,1]^N). The tests check this: for the Penrose case and for the
icosahedral case, the vertex sets from the two methods are identical.
