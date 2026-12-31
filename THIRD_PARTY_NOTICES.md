# Third-Party Notices & Disclaimers

## Code License & Upstream Attribution
- **Looking Glass** is licensed under the MIT License (Copyright (c) 2026 Daniel G.). See `LICENSE`.
- Looking Glass is a fork of **Fourier Pictionary** (<https://github.com/HeadlessHoncho/fourier-pictionary>), also licensed under the MIT License (Copyright (c) 2026 Daniel G.).
- **Bundled third-party code:** None. The browser game uses vanilla HTML, CSS, and JavaScript with no external scripts or CDN dependencies, and the Rust crate in `engine/` (`fourier_engine`) has no third-party crate dependencies in `engine/Cargo.toml`.
- **Optional local Python script (`fourier/fourier_line.py`):** Not bundled or run by the browser game. If you run it locally, it imports [NumPy](https://numpy.org/) (BSD-3-Clause) and [Pillow](https://python-pillow.org/) (MIT-CMU).

## Mirror, Frame, Tapestry & Wall Artwork
- **Original game artwork** (`importance/mirror.png`, `importance/mirror.webp`, `importance/mirror-frame.png`, `importance/mirror-frame.webp`, `importance/tapestry.png`, `importance/tapestry.webp`, and `importance/tapestry-warp.js`): **Daniel R. Gross (HeadlessHoncho), AI-assisted generation**. Covered by the repository's MIT License (see `LICENSE`).

## Included Images & Share-Alike Notice
The MIT License applies to the code only. It does **not** apply to the included photographs or artworks:
- **50 Wikimedia Commons photographs** (`importance/pictures/` and `importance/sources.js`): licensed individually under CC BY-SA 4.0 (20), CC BY-SA 3.0 (17), CC BY-SA 3.0 de (1), CC BY-SA 2.5 (2), CC BY 2.0 (3), CC BY 4.0 (2), CC0 1.0 (3), and Public Domain (2). Full title, author, license links, source links, and changes made are listed in `credits.html` and `importance/CREDITS.md`.
  - **CC BY-SA Share-Alike:** Adapted/resized versions of CC BY-SA photographs (including the resized copies in `importance/pictures/` and `importance/sources.js`) are distributed under the same CC BY-SA license as the original photograph.
- **6 Public-Domain artworks** (`resources/pack.js`): listed with Wikimedia Commons sources and public-domain basis in `credits.html` and `CREDITS.md`.

## Privacy & Local Storage
Looking Glass runs entirely in your browser. User-added images, answers, groups, and settings are saved locally in `IndexedDB` and `localStorage`. No images or user data are uploaded to any server, and the game includes no analytics, cookies, or third-party tracking. On your first visit the game randomly picks a featured start mode (Classic or Mirror Rush) and stores that choice only in your browser's `localStorage`; it is never sent anywhere.

## Trademark Disclaimer
"Pictionary" (referenced in the name of the upstream project, Fourier Pictionary) is a registered trademark of Mattel, Inc. Looking Glass is an independent project and is not affiliated with, sponsored by, or endorsed by Mattel.
