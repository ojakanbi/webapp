# Studio

Offline tools for Nightframe's pictures and its copy of Three.js. The website never uses this folder, and the Pi doesn't need Node.

You need Node 20 or newer, and Chrome on a computer with a graphics chip. Set `CHROME` to its path if you aren't on a Mac.

```bash
cd nightframe/studio
npm install
mkdir -p out
```

| Command | What it does |
| --- | --- |
| `npm run vendor` | Rebuilds `static/vendor/three.js` with only the parts listed in `three.entry.js` |
| `npm run seats -- W2 E4 wide` | Photographs the 3D room from those tables, plus the wide shot. The site must be running (`SITE` sets its address) |
| `npm run trace -- kiln` | Path-traces a venue from `venues.js`. `SECONDS=200` gives a cleaner picture |

Pictures go to `out/`. Convert them to JPEG and put them in `static/img/`: `<venue>.jpg` at 1600 × 1000 and `<venue>-<TABLE>.jpg` at 1200 × 750. After changing the 3D room, photograph its seats again so the pictures match.

Two versions of Three.js are installed on purpose. The website uses 0.188. The path tracer (`three-gpu-pathtracer` 0.0.23) needs 0.170, installed as `three-tracer`.

Everything here was modelled in code for this project. No stock images or downloaded models are used. Three.js is MIT licensed and Sofia Sans uses the SIL Open Font License; both licence files sit beside the files they cover.
