# qtile — quasicrystal tilings in the browser

An interactive tool for Penrose tilings, cut-and-project quasicrystals in 1D, 2D
and 3D (icosahedral), and photonic-quasicrystal interference patterns. It has
slider and checkbox controls, and exports **PNG**, **SVG** and **3D models**
(GLB, STL, OBJ, PLY).

![qtile in icosahedral mode (the 3D Penrose tiling of prolate and oblate rhombohedra), with, below it, the Penrose tiling, a 2D cut-and-project tiling, a 2D photonic interference pattern, the icosahedral tiling with atoms at the vertices, and the 3D photonic quasicrystal](README_IMAGES/qtile_montage.png)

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

  Controls: phason shift (3), phason strain, and slab cuts normal to the 5-,
  3- or 2-fold axis. Display: E∥ or E⊥ view with the window wireframe, cell
  shrink and opacity, vertices coloured by |E⊥|.

  **6D lattice: P or F.** P (primitive) is the tiling above. F (face-centred)
  is the lattice type of i-AlPdMn and i-AlCuFe: D6 = {n : Σn even}. The sites
  of the P cell split into four classes:
  - nodes n0 (Σn even) and n1 (Σn odd);
  - body centres n + ½(1,…,1): bc0 (Σn even) and bc1 (Σn odd).

  Each class has its own atomic surface: a triacontahedron, or a sphere of
  equal volume, scaled from the canonical P window. One slider per class sets
  the scale. A site is kept when π⊥(site) − A·π∥(site) lies inside its surface.

  The defaults follow the Katz–Gratias pattern: edges τ³ : τ² : τ for
  n0 : n1 : bc1, and bc0 empty. Around an n0 site this gives an n1 icosahedron
  (r = 1), an n0 icosidodecahedron (1.05) and a bc1 dodecahedron (1.47), the
  shell sequence of the pseudo-Mackay cluster. This is a simplified model: the
  published models carve and shell the surfaces and assign Al / Pd / Mn to the
  pieces, which is not done here. Atoms are coloured by site class. Phason
  shift and DMS strain apply as in P. Random offsets are ignored, so with the
  shifts at zero an n0 site sits at the origin.

  **Scaffold tiling (F).** F mode can draw a 3D Penrose tiling under the
  atoms. The 6D inflation S scales E∥ by τ and E⊥ by −1/τ. Applying Sᵏ to a
  canonical tiling (window centred at (−τ)ᵏ·c, strain (−1)ᵏτ²ᵏA) gives
  rhombohedra with edge τᵏ whose corners land on F sites:

  | edge | corners | atoms per cell (defaults) |
  |---|---|---|
  | 1 (default) | n0, n1 | ≈ 3 (the atomic scale) |
  | τ | n0, bc0 | ≈ 12; bc0 is empty by default, so these corners are unoccupied |
  | τ² | n0, bc1 | ≈ 50 |
  | τ³ | n0, n1 | ≈ 200 |

  With the default surfaces every corner is an occupied site for edges 1, τ²
  and τ³. Only cells lying wholly inside the radius are drawn, so every
  drawn corner carries its atom. The coarse scaffolds need a larger radius:
  τ² cells appear from radius 7, τ³ from radius 11. The remaining atoms decorate the cells, and the status bar counts the
  corners per class. The tests check the class of every corner for each edge,
  and for τ² also that each edge is exactly τ² and each 6D corner projects
  onto the drawn one. Under phason strain the scaffold comes from a strained
  multigrid, whose window is slightly sheared. A few corners can then land on
  unoccupied sites; the status bar reports them as "unoccupied".

  Display: edges, translucent rhombohedra or both. *Atoms shown* picks the
  atoms inside the scaffold cells (the default: corners plus the atoms inside
  cells or on their faces), all F sites in the radius, the corners only, or
  none. The status bar splits the atoms into corners and decoration. With the
  defaults the edge-1 scaffold carries about 2.1 decorating atoms per cell, all
  n0 or bc1; every n1 atom is a corner.

  A cut through a symmetric point (all shifts zero) is singular: hundreds of
  sites lie exactly on a surface boundary, and both members of each
  phason-flip pair would be accepted. F mode therefore adds a tiny generic
  offset (~10⁻⁶) to the window centre. The scaffold uses that same centre, so
  atoms and tiles agree on every boundary case.

  **Draw** switches between the rhombohedra, atoms at the vertices, or both.
  Atoms have their own radius and can be coloured by coordination number
  (tiling edges per vertex, 4–12; the status bar shows a histogram for the
  interior), by |E⊥|, or in one colour. Exports use the atom radius.

  **Phason strain from DMS fits.** Presets hold the i-AlPdMn fits: annealed,
  scan 913123 (slider state and tripfit), and not annealed, scan 913232.
  *Load DMS JSON* reads any icosahedral `slider_state_*.json` or fit config
  (`fit_result.res_x`, else `initial_guess[15:24]`) or tripfit config
  (`crystal.phason`). DMS applies M in reciprocal space, Q∥ → Q∥ + M·Q⊥. The
  equivalent real-space strain is A = Mᵀ: a point is kept when x⊥ − A·x∥ ∈ W,
  and the multigrid normals become e∥ + M·e⊥, which are exactly the DMS
  distorted vectors. Measured strains are ~10⁻³, so an amplification slider
  (default ×50) makes the effect visible over a few edges. The manual 3×3
  sliders (A, real space) are added on top. *E⊥ minus strain* plots
  x⊥ − A·x∥, which brings the strained cloud back inside the window. The window
  method keeps the triacontahedral atomic surface fixed. The strained multigrid
  matches a window whose generators are h_j − A·e∥_j; the tests check this
  equivalence exactly.
- **Photonic — 3D isosurface.** 12 icosahedral waves (or 6, or a cubic
  reference). Controls: iso level, resolution, phason shift and strain, and
  "cap at the box", which closes the surface so the STL can be printed.

**Visibility box** (3D modes, top of the panel; ported from RobotVisualisation).
Place an oriented box, then move, rotate or scale it with its gizmo (T / R / S).
Choose whether the inside or the outside stays visible. The scene itself is never
changed:
- Cells, atoms and bonds are kept or hidden whole, by their centre: the
  vertex shader collapses hidden ones.
- The photonic isosurface is cut per pixel.
- **Clear** removes the box; **Place** brings it back where it was.
- SVG and 3D exports apply the same test, so they match the view. PNG
  renders leave the box and gizmo out.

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
js/visbox.js      visibility clip box: gizmo, shader clip, export filter
js/export.js      extrusion, relief, ball-and-stick, GLB/STL/OBJ/PLY
js/math/          penrose, stars (incl. the DMS matrix), multigrid, cutproject,
                  zonotope (windows), ftype (F-type site classes), dms, photonic, surface (isolines, surface nets),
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
