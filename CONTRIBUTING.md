# Contributing to Looking Glass

Thanks for helping out! You can report a bug, suggest an idea, improve the docs, or send a pull request. Please be friendly and keep other people's images and licenses in mind.

## Run the game

The game is a static site made with plain HTML, CSS, and JavaScript. There's no build step and nothing to install.

```sh
git clone https://github.com/HeadlessHoncho/looking-glass.git
cd looking-glass
```

Open `Play.html` directly in your browser, or start a local server:

```sh
python3 -m http.server 8000
```

Then visit <http://localhost:8000/>. The offline cache only runs over HTTP (or HTTPS), not from `file://`.

| Path | What's there |
| --- | --- |
| `Play.html` | The main game page, its styles, and core controls |
| `resources/` | Game features: fog rendering, Split Gaze, Daily Mirror, Party mode, sharing, settings, and keyboard shortcuts |
| `importance/` | The mirror artwork, photographs, and their credits |
| `engine/` | Rust source for the Fourier drawing and circle builders |
| `fourier/fourier_line.py` | An optional Python version of the contour process (needs Python 3, NumPy, and Pillow) |
| `sw.js` | The service worker for offline play |
| `tools/smoke.js` | Local browser smoke test |
| `docs/` | Screenshots and other files for documentation |

## Run the tests

The default smoke test needs Node.js 22 or newer and Google Chrome or Chromium:

```sh
node tools/smoke.js
```

It checks the game over a local server, from `file://`, and under a subpath like the one GitHub Pages uses. If Chrome isn't on your PATH, set `CHROME`:

```sh
CHROME=/path/to/chrome node tools/smoke.js
```

With Playwright and its browsers installed, you can also run:

```sh
node tools/smoke.js --browser=webkit
node tools/smoke.js --browser=firefox
```

## Rebuild the engine (optional)

The compiled engine is already included in `resources/engine.js`. To rebuild it after changing `engine/`, install Rust and the WebAssembly target:

```sh
rustup target add wasm32-unknown-unknown
cargo build --release --target wasm32-unknown-unknown --manifest-path engine/Cargo.toml
node engine/pack.js
```

## Pull requests

1. For a larger change, open an issue first so we can agree on the approach.
2. Create a branch from the latest `main`, and keep each pull request to one fix or feature.
3. Run `node tools/smoke.js` before opening the pull request.
4. Check both a desktop-sized window and a narrow phone-sized window if the layout changes. Include a screenshot for visual changes.
5. Keep the game working from `file://` and offline. Don't add paid services, tracking, or required external downloads.
6. If you add a file the game needs, add it to `Install.ps1`, `installer/build-release.ps1`, and, if it should be cached right away, `sw.js`. Keep documentation and test-only files out of those lists so players don't download extra data.
7. Only add pictures, audio, or other material that you're allowed to share. Record the author, source, and license, and update the credits.
8. Update the README or in-game help when controls or features change.
9. Write a short description of what changed and how you tested it. Base the pull request on `main`; merging to `main` updates the live demo.

By contributing code, you agree that it will be available under the project's [MIT License](LICENSE).
