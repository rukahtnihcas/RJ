# Interior Studio

A browser-based home interior planner and renderer. Upload a floor plan or a sketch, set the ceiling height and a style, then describe what you want in plain words. The app places furniture, furnishings, finishes, lighting, appliances, doors and windows in a 3D model you can move around, and records walkthrough videos, including 360° ones.

Open `index.html` through any static web server (for example `python3 -m http.server` in this folder). No build step is needed. Three.js r147 and fflate are bundled in `lib/`.

## What it does

| Step | What you get |
|---|---|
| 1. Floor plan | Upload an image or sketch. Inside Claude, the app reads rooms, doors and windows from it with Claude's vision. Anywhere else, you set the scale on a known wall and trace rooms with the Room tool. Templates: Studio, 2 BHK, 3 BHK. You can resize rooms by their corners, and add or drag doors, windows, sliding doors and archways along walls. |
| 2. Height & taste | Ceiling height in metres (feet are shown too), 10 style palettes and a free-text taste note. **Design my home** furnishes every room for its type. |
| 3. Library & your assets | About 50 parametric pieces: living, dining, bedroom, kitchen, bath, lighting, appliances, decor, finishes and outdoor. **From photo** removes the background and either builds a 3D model in the photo's colours or uses the photo itself as a cut-out. Inside Claude, it also identifies the item's type, size and colours. **Import .glb** places real 3D models, with mm/cm units detected automatically. |
| 4. Lighting & render | Time of day with sun and sky, light colour temperature (K), artificial light level, cove lighting, and quality presets. Exports a 4K still and a 360° panorama (equirectangular PNG). |
| 5. Walkthrough | An automatic route through the home via its doors. It can turn 360° in each main room. You can preview it, record a normal video (720p/1080p/4K) or record a 360° VR video (equirectangular). |
| 6. Save & export | A project file (JSON), a bill of quantities (CSV: floor and paint areas, cove length, openings, every item with its size) and a 3D model (`.glb` inside a zip). |

**The prompt bar** accepts free-form requests when the page runs inside Claude: "Make the living room Japandi with a walnut floor and an L-sofa facing the TV". Claude turns them into edit operations (add, move, update or remove items; finishes; style; furnish; lighting; ceiling; rooms; openings; walkthrough). Outside Claude, a built-in parser handles common commands such as "add a plant in the bedroom", "sage green walls in the living room", "walnut floor", "make it Japandi", "furnish the kitchen" and "night render".

**Editing**: click to select, drag to move (in 2D or 3D), **R** to rotate 15° (Shift for 90°), **Del** to remove, **Ctrl D** to duplicate, arrow keys to nudge, **Ctrl Z / Ctrl Y** to undo and redo. Wall pieces snap to the nearest wall. Walk mode uses W A S D or the arrow keys, and you drag to look.

## Honest limits

- **Photo → 3D is not true reconstruction.** A single photo becomes either a matched parametric model (correct type, size and colours, not the exact shape) or a 2.5D cut-out (the exact look, but flat). For real meshes, import a `.glb`, for example from a photogrammetry app or a product's 3D file.
- **Plan reading** works best on clean plans that show dimensions. Rooms are rectangles, so L-shaped rooms need to be drawn as two rooms. Always check the result and drag corners to fix it.
- **Rendering is real-time WebGL**, not path-traced. It has soft sun shadows and tone mapping, but no global illumination.
- **Videos record in real time** in the browser, so a slow GPU gives choppy frames. 360° files have no spatial metadata: add it, for example with Google's Spatial Media Metadata Injector, before uploading to YouTube or VR players.
- The automatic layout is rule-based (clearances, door avoidance, pairing). It is a strong first draft, not a final design.
