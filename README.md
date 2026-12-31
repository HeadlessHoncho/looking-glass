# Looking Glass

**Can you tell what it is before the fog clears?** Looking Glass is a free picture-guessing game in your browser. A hidden picture slowly rises out of the fog inside an old mirror, and you try to name it as early as you can.

## [▶ Play now](https://headlesshoncho.github.io/looking-glass/)

No account, no download, and no tracking. It works on desktop and on phones.

[![The ornate mirror in Looking Glass, with Hokusai's Great Wave partly emerging from the fog](docs/media/hero.webp)](https://headlesshoncho.github.io/looking-glass/)

Looking Glass grew out of [Fourier Pictionary](https://github.com/HeadlessHoncho/fourier-pictionary).

## A round

Press **Play** and watch. The picture takes about 40 seconds to come into full view. **Stop** pauses the round, **Step forward** and **Step back** move through it, and **Shuffle** changes the order. Once you know the answer, press **Reveal** to clear the fog. If the picture has an answer set, it appears on the tapestry below the mirror. Press **Next** or **Previous** to change pictures.

Three built-in public-domain / CC0 themed decks (**Famous Paintings**, **Animals**, and **Landmarks**, 12 pictures each) live in `decks/` (`resources/decks.js`) and load lazily on demand. Toggle any themed deck on or off under **More… → Manage images**, and see `CREDITS.md` or the in-game `credits.html` page for full attribution.

<img src="docs/media/reveal.gif" width="480" alt="Animation of The Great Wave rising out of the fog in the mirror">

<sub>Sped-up animation. A normal round takes about 40 seconds.</sub>

## Ways to play

### Daily Mirror

One picture a day, with a category hint if you need it. When you think you know it, press **I know it!** and pick the answer from four choices (the same four for everyone that day). A correct pick records a solve; a wrong pick records a miss. Your browser keeps your streak and stats, and you can share a result without spoiling the picture.

<img src="docs/media/daily-mirror.webp" width="480" alt="Daily Mirror open at the start of a round">

### Split Gaze

Play a small game beside the mirror: **Mirror Shards** (an Asteroids-style shooter), **Glass Ascent** (a tower climber), or **Mirror Chimes** (a memory game). Staying in the game speeds up the reveal. A crash, a fall, or a missed chime pushes the picture back into the fog. There is also a **Hard** mode, a **Gauntlet** that switches between the three games, and **Saboteur**, where one person plays the mini-game to hold back the fog while another tries to guess. Playing earns trophies, and some of them unlock new looks. Phones get touch buttons.

<img src="docs/media/split-gaze.webp" width="480" alt="Split Gaze running the Glass Ascent climber beside the Mona Lisa">

### Party mode

Gather 2 to 6 teams around one screen. Each team has a buzzer, every round has an optional timer, and buzzing in early is worth more points.

<img src="docs/media/party.webp" width="480" alt="Party mode with three teams, one of which has buzzed in">

### Epicycles

Under **More… → Fog Settings**, choose **Epicycles** and spinning Fourier circles will trace the picture's outline. **Epicycles (Light)** is a simpler version for slower devices. The same settings let you change the reveal speed, the thickness of the fog, and the order in which the picture appears.

<img src="docs/media/epicycles.webp" width="480" alt="Fourier circles tracing the outline of The Great Wave">

### Share Deck

Choose which pictures to use in **Manage images**, then open **More… → Share Deck** to turn that selection into a link. You can also make a deck from up to 24 HTTPS image links. If someone opens a link with pictures from other websites, the game lists those sites and asks before loading anything.

<img src="docs/media/share-deck.webp" width="480" alt="The Share a Custom Deck dialog">

### Wipe the Glass

While a picture is coming out of the fog, drag across the mirror with your mouse or finger to wipe the fog away where you touch, like a hand on a fogged mirror. Wiping also nudges the overall reveal forward a little, and it costs score in proportion to how much you wipe; a small **Wiped X%** meter shows how much. It works with the WebGL fog, the Canvas 2D fallback, and Epicycles (where it speeds the tracing along). Turn it off under **More… → Fog Settings → Wipe the Glass**.

### Mirror Rush

Open **More… → Mirror Rush** (or press <kbd>G</kbd>) for a 60-second round: name as many pictures as you can. Each picture reveals as usual, and wiping is allowed. **I know it** opens the four-choice picker. A correct pick scores and loads the next picture right away; a wrong pick costs 3 seconds and moves on. The end screen shows how many you got, your accuracy, and a share text.

On a first visit, the game randomly features either the classic timed round or Mirror Rush as the start mode. That choice stays in your browser only, the How to play overlay says which one you got, and Daily and Rush share texts carry a small 🪞A / 🪞B tag. You can switch modes freely.

### More things you can change

- **Draw a Mirror:** Open **More… → Draw a Mirror** to sketch a picture with your mouse or finger, set an answer, and share it as a self-contained `#draw=` link that plays as a fog puzzle with no outside images.
- **Your own pictures:** Open **More… → Add Images** (or [Add.html](Add.html)) to add pictures from your device. They stay in your browser. **Manage images** lets you turn pictures on or off, remove them, set answers, and sort them into groups. In the add screen, ticking **create fourier sequence?** or **create circle sequence?** saves a drawing animation instead; that can take a few minutes.
- **Display and sound:** **Autoscale** fits the whole picture inside the mirror, and **Graphics** hides or shows the mirror artwork. Sound is off until you turn it on. The game also respects your system's reduced-motion setting.
- **Graphics card:** The fog is drawn with WebGL when available and falls back to Canvas 2D when it isn't.

## Keyboard shortcuts

| Key | Normal play |
| --- | --- |
| <kbd>Space</kbd> | Play or pause |
| <kbd>←</kbd> / <kbd>→</kbd> | Previous / next picture |
| <kbd>↑</kbd> / <kbd>↓</kbd> | Step reveal forward / back |
| <kbd>R</kbd> | Reveal the picture, or put the fog back |
| <kbd>S</kbd> | Shuffle |
| <kbd>D</kbd> | Open Daily Mirror |
| <kbd>G</kbd> | Start or end Mirror Rush |
| <kbd>1</kbd>–<kbd>4</kbd> | Pick an answer in the guess picker |
| <kbd>P</kbd> | Turn Party mode on or off |
| <kbd>1</kbd>–<kbd>6</kbd> | Buzz in for that team in Party mode |
| <kbd>M</kbd> | Turn sound on or off |
| <kbd>?</kbd> | Show or hide the shortcut list |
| <kbd>Esc</kbd> | Close a dialog, menu, or panel |

| Key | Split Gaze |
| --- | --- |
| <kbd>A</kbd> / <kbd>D</kbd> or <kbd>←</kbd> / <kbd>→</kbd> | Steer, turn, or echo a chime |
| <kbd>W</kbd> / <kbd>↑</kbd>, <kbd>S</kbd> / <kbd>↓</kbd> | Thrust, hop, drop, or echo a chime |
| <kbd>Space</kbd> / <kbd>J</kbd> / <kbd>Z</kbd> | Fire, hop, or echo a chime |
| <kbd>1</kbd> / <kbd>2</kbd> / <kbd>3</kbd> | Mirror Shards / Glass Ascent / Mirror Chimes |
| <kbd>P</kbd> | Play or pause the mirror and the mini-game |
| <kbd>[</kbd> / <kbd>]</kbd> | Previous / next picture |
| <kbd>R</kbd> | Reveal the picture and lock in your score |

While Split Gaze is on, Party mode teams can still buzz in with the on-screen buttons. Shortcuts don't fire while you're typing in a text field.

## Play offline or run locally

After you visit the [live demo](https://headlesshoncho.github.io/looking-glass/), your browser saves the game for offline play, including each picture you view. In browsers that support it, you can also install the game as an app.

To keep a full copy on your computer, download and extract this repository:

1. [Download the ZIP](https://github.com/HeadlessHoncho/looking-glass/archive/refs/heads/main.zip), or use **Code → Download ZIP** on GitHub.
2. Extract the whole ZIP. On Windows, right-click it and choose **Extract All**.
3. Open `Play.html` in your browser. Opening it directly as a `file://` page works, with no server and no internet connection needed.

You can also clone it:

```sh
git clone https://github.com/HeadlessHoncho/looking-glass.git
cd looking-glass
```

Then open `Play.html`, or serve the folder locally to use the installable app and offline caching:

```sh
python3 -m http.server 8000
```

and go to <http://localhost:8000/>.

**Windows:** `Play.bat` opens the game in Edge, Chrome, or Firefox. If none of those is found, it offers to install Microsoft Edge. There are no releases of this repository yet. `installer/build-release.ps1` uses Windows-only IExpress to build a setup `.exe`, and that setup program and its Start menu shortcuts still need a check on Windows. The same quick instructions are in `START HERE.txt`.

To remove a downloaded copy, delete its folder. If you installed the game with the setup program, open the Start menu, type **Uninstall Fourier**, and choose **Uninstall Fourier Pictionary**. That removes the Start menu shortcuts and the installed copy.

## Credits and licenses

- The code is under the [MIT License](LICENSE).
- The photographs are from Wikimedia Commons and keep their own licenses, mostly Creative Commons. Each photographer, license, and source is listed in [importance/CREDITS.md](importance/CREDITS.md). The six public-domain artworks are listed in [CREDITS.md](CREDITS.md).
- The mirror, frame, stone wall, and tapestry artwork were made by Daniel R. Gross with AI assistance.
- See the [online credits page](https://headlesshoncho.github.io/looking-glass/credits.html) (also under **More… → Credits** in the game) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for privacy and trademark notices.

## Contributing

Bug reports, ideas, and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to run the tests and send a change.
