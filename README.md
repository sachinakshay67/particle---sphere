# Particle Sphere — Gesture Instrument

A hand-tracked 3D particle sphere in the browser. Move a hand to steer and spin it, pinch and hold to charge an explosion, bring two hands together or apart to resize it, and change your finger count to shift its color. Built with Three.js + MediaPipe's HandLandmarker, no frameworks, no build step.

## Files
- `index.html` — structure, loads Three.js + the script
- `style.css` — all styling
- `script.js` — scene, particle system, gesture logic

## Run locally
Camera access needs a real server, not a double-clicked file:
```
python3 -m http.server 8000
```
Then open `http://localhost:8000`.

## Deploy for free

**GitHub Pages** (recommended — you likely already have the account):
1. Create a new GitHub repo and push these three files.
2. Go to **Settings → Pages**.
3. Under **Build and deployment → Source**, pick **Deploy from a branch** → branch `main`, folder `/ (root)` → **Save**.
4. After a minute, it's live at `https://<username>.github.io/<repo-name>/`.

**Netlify** (fastest — no git needed): go to [app.netlify.com/drop](https://app.netlify.com/drop) and drag the folder in. Live instantly.

Both are free static hosts and this project needs nothing else (no server, no database, no signup for the hand-tracking model itself).

## Tuning
Every feel constant — pinch thresholds, colors, timings, sensitivities — lives in the `CONFIG` object at the top of `script.js`.
