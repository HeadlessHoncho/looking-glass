# Looking Glass

This is Grok's working fork of [Fourier Pictionary](https://github.com/HeadlessHoncho/fourier-pictionary). Releases stay on Fourier Pictionary. New work lands here.

The same steps are in `START HERE.txt`, which is included in the download.

Play online: <https://headlesshoncho.github.io/looking-glass/>

## Open it

Double-click `RUN ME_THIS_ONE_IGNORE_THE_OTHER_FILES_AND_CLICK_HERE_DAD.html`. That opens the game. Click Play. The picture comes out of the fog inside the mirror.

Manage images turns each picture on or off, removes one, and sets its answer. On has a light edge. Off stays lit, and only its thumbnail fades. Remove asks for a second click, and a removed example stays in the list as Put back. While that list is open, the button says Close images. Example pictures turns off every picture that came with the game, and those thumbnails fade. If nothing is left on, the mirror goes dark and the page says every picture is turned off. Add group stays dim until the name is new, and Enter adds the collection. A half-typed answer or group name stays in its box when that list updates. Each collection can be included or excluded. Include has a light edge, and Exclude stays lit. Add Images, at the bottom right, brings in a picture from this computer. The answer is typed there too. Remove on that page stays lit, and the picture leaves only on the second click. Check “create fourier sequence?” or “create circle sequence?” when you want that animation saved. Reveal shows the picture with the fog gone, and shows the answer. The button says Revealed until you click it again, which puts the fog back.

The fifty core photographs are in `importance/pictures/`, and three toggleable public-domain / CC0 themed decks (**Famous Paintings**, **Animals**, and **Landmarks**, 12 pictures each) live in `decks/` (`resources/decks.js`) and load lazily on demand. Toggle any themed deck on or off under **More… → Manage images**. All licenses and photographers are in `importance/CREDITS.md`, `CREDITS.md`, and the in-game `credits.html` page (see also `THIRD_PARTY_NOTICES.md`). The code is MIT. The photographs keep their own licenses. `mirror.png` is the frame. User-added images stay local in your browser and are never uploaded.

## Get it

This repository has no releases of its own. Download it from GitHub, or clone it.

1. Open <https://github.com/HeadlessHoncho/looking-glass>.
2. Click the green **Code** button, then click **Download ZIP**. Wait until the download finishes.
3. If the browser warns you about the download, choose Keep. That choice is sometimes under the three dots, or under More actions.
4. Open your Downloads folder. Right-click `looking-glass-main.zip`. Click Extract All. Click Extract.
5. Open the folder that opens, then open the `looking-glass-main` folder inside it.
6. Double-click `RUN ME_THIS_ONE_IGNORE_THE_OTHER_FILES_AND_CLICK_HERE_DAD.html`. On Windows, you can double-click `Play.bat` instead.
7. The game opens in the browser. Click Play.

From a clone of this repository, open the same file or `Play.html`. `Add.html` opens the add-pictures page.

The pictures and the compiled engine are in the download. (Note: `installer/build-release.ps1` uses Windows-only IExpress to build a setup `.exe`, so the setup `.exe` and Start menu shortcuts still need a check on Windows.) A browser is enough to play, and no server is needed. On Windows, `Play.bat` opens the game in Edge, Chrome, or Firefox. If none of those is found, it offers to install Microsoft Edge. Rebuilding the engine needs Rust and the `wasm32-unknown-unknown` target.

## Play

1. The game starts in the mirror. The picture is hidden in fog.
2. Click Play. The important parts come out of the fog first. It stops when the picture is whole.
3. Click Next for another picture. Click Previous to go back. Both are dim when only one picture is on.
4. Click Stop to pause. Stop is dim when the round is not running. Click Play to go on from the same place. While it is running, that button says Playing, and clicking it again pauses. When the picture is whole, it says Replay, and the next click starts again from the beginning. The space bar does the same thing as Play and Stop.
5. Click Step forward or Step back to move one clear step. Step back is dim at the first step, and Step forward is dim when the picture is whole. The buttons are a column on the brick to the right of the mirror.
6. Click Reveal. The fog goes away and the button says Revealed. When the picture has a name, it is scorched into the tapestry, bent along the sag and the wrinkles. Click Revealed to put the fog back. The answer hides again.
7. Click Shuffle to change the order of the pictures. It is dim when only one picture is on.
8. Click Manage images. Each picture has On, Off, Remove, and a box for the answer. On has a light edge. Off stays lit, and only its thumbnail fades. Remove changes to Remove now, and the picture leaves on that second click. A removed example stays in the list as Put back. Click Close images to put the list away. Example pictures turns off every picture that came with the game, and those thumbnails fade. If nothing is left on, the mirror goes dark and the page says every picture is turned off. Add group stays dim until the name is new, and Enter adds the collection. A half-typed answer or group name stays in its box when that list updates. A collection button says Include or Exclude. Include has a light edge, and Exclude stays lit. Check a collection on a picture to put that picture in it.
9. To add a photo of your own, click Add Images. Click Choose pictures and pick a photo. Type an answer if you want one. Leave both sequence boxes empty. Click Add to the game. Then click Open the game. A picture already added on this computer is listed there too. Remove stays lit, and the picture leaves only on the second click.
10. The box "create fourier sequence?" saves a drawing sequence. The box "create circle sequence?" saves a circle sequence. Check a box when you want that, then click Add to the game. Saving one of those can take a few minutes. With both boxes empty, the photo is used in the mirror.
11. Click Autoscale to fit a wide picture entirely inside the oval. That button says Autoscale on while it is set, and Autoscale off otherwise. Click Graphics to hide or show the mirror and the banner. It says Graphics on or Graphics off. Both stay lit, so they do not look like a button that cannot be clicked.

## Split Gaze mode

Click **Split Gaze** to play a self-drawn canvas mini-game alongside the mirror while the picture rises from the fog (off by default):

- **Mirror Shards** (`1`): an Asteroids-style shooter — rotate, thrust, and blast splitting shards across progressive waves.
- **Glass Ascent** (`2`): a vertical tower climber — steer between solid, spring, crumbling, and moving platforms as the shaft scrolls upward.
- **Mirror Chimes** (`3`): a reflection-matching rhythm & memory game — listen/watch the stained-glass rune sequence and echo it back with keys, touch buttons, or direct canvas taps.

Surviving and scoring in the mini-game speeds up the mirror reveal (up to 1.5×). Crashing, falling, or missing a chime triggers a **Fog Surge** with a brief crack flash & shake that pushes the reveal back 5%, stalls it for 2.2s, and costs 60 points. Optional **SFX** (self-synthesized WebAudio blips, muted by default) and **Hard** mode (mirror stalls if you stop playing, heavier Fog Surge, 1.5× score) live right in the Split Gaze header. Press **Reveal** (`R`) when you recognize the picture to lock in your combined score; per-game last and best scores are tracked separately and saved in your browser.

While Split Gaze is on, **WASD** or **Arrow keys** and **Space** / **J** control the mini-game (touch buttons are provided on phones), **1** / **2** / **3** switch mini-games, **P** plays or pauses the round, **R** reveals, and **[** / **]** switch pictures.

- **Mirror Chimes touch labels** match the rune hints: **↑ W** (amber), **→ D** (emerald), **↓ S** (ruby), and **← A** (sapphire), colored like the runes.
- **Gauntlet** rotates Mirror Shards → Glass Ascent → Mirror Chimes every 25 seconds, and also after each new picture, with a short **GET READY** warning before each switch. The mini-game score carries across switches.
- **Saboteur** is a local two-player twist. One player plays the mini-game to keep the fog thick: steady play slows the reveal (down to about 0.3×). A crash, fall, or missed chime makes the fog slip, clearing 6% and speeding the reveal to 1.6× for a moment, which helps the other player, who watches the mirror and presses Reveal. At the guess, the status shows both a Guesser score (early guesses score more) and a Saboteur score (thicker fog scores more).
- **Trophies** are saved in `localStorage` (`looking-glass-split-awards-v1`) and listed in a small panel under the mini-game: Unbroken Glass, Early Glimpse, Shard Ace (unlocks a gilded ship), High Climber (unlocks an ember climber), Echo Keeper (unlocks prism runes), Gauntlet Runner, Fog Keeper, and Triple Gaze (unlocks a mirror sheen).

Difficulty ramps over time or height: Mirror Shards rocks start slow and speed up over about 75 seconds, Glass Ascent adds fragile, narrow, and moving platforms as you climb, and Mirror Chimes gives two free replays per round before a miss causes a Fog Surge (none in Hard mode). Scripted casual bots had a median time to first Fog Surge of about 35 s (Shards), 33 s (Ascent), and 39 s (Chimes).

## Remove it

Delete the folder you extracted or cloned. If you installed an older release with the setup program, click the Start button, type Uninstall Fourier, and click Uninstall Fourier Pictionary. That removes the Start menu shortcuts and the installed copy.

The game plays in the mirror. Under **More… → Fog Settings**, you can also switch the Reveal Style to **Epicycles** (or **Epicycles (Light)** for slower devices): rotating Fourier circles trace the picture's outline in a glowing ghost line while the fog thins slowly behind it.

The game plays in the mirror. Play walks the picture out of the fog, about forty seconds, then holds. Step back and Step forward land on the next fully clear step. Step back stays dim on the first step, and Step forward stays dim when the picture is whole. Reveal shows the picture with the fog gone, and shows the answer when one is set. Click it again to put the fog back. The game never shows a file name.

Pictures can be turned on or off from Manage images. Previous and Next move through the ones that are on, and wrap around. They are dim when only one picture is on. Play starts the round. While it is running, that button says Playing, and clicking it again pauses. When the picture is whole, it says Replay, and the next click starts again from the beginning. Stop pauses, and it is dim when the round is not running. Shuffle reorders the pictures that are on, and it is dim when only one is on. The space bar starts the round and pauses it, the same as Play and Stop. It does not press whichever button was clicked last. Space is left alone while typing.

`Add.html` adds pictures to the pool. Each one is shown beside a drawing at 500 transformations. Check “create fourier sequence?” to store that sequence. Check “create circle sequence?” to store the circle sequence. Both boxes start clear. A picture left with both clear is used in the mirror. The sequence frames are PNG for now. Nothing is published.

The included pool has six public-domain pictures, each at 90 transformations. Credits are in `CREDITS.md`. The MIT license covers the code only.

`fourier/fourier_line.py` is the same contour process. It needs Python 3, numpy, and Pillow.
