# Peak: web port

<img src="cover.png" alt="Peak cover art: the climber on a rock ledge, looking across the clouds at the mountain" width="360">

**Play:** https://ekremfast.github.io/peakey-dude/ (works once GitHub Pages is on, see below)

A browser version of Peak, a small climbing game by **Yoyoyollie and Astolsko**.
Original: https://yoyoyollie.itch.io/peak

## Controls

| Input | What it does |
| --- | --- |
| Left drag | Pull back and let go to launch |
| Right button or Space | Hold to aim the crutches, let go to throw, click again to call them back |
| Middle click or R | Back to the last flag |
| Esc, P or the Menu button | Pause: keep climbing, back to last flag, or Rehike (start over) |
| M | Sound on or off |

On a touchscreen, the first finger launches and a second finger aims the crutches.
Your climb saves by itself in the browser, so you come back to the last spot you were holding on to.
The save stays on that device and browser, and clearing site data erases it.
The original game had no saving; this was added for the web port.

## Turn on GitHub Pages

Settings > Pages > Deploy from a branch > `main` and `/ (root)` > Save.
Opening `index.html` by double-clicking does not work; it has to be on a web host.

## How it was made

The level, art, sounds, collision shapes and effect settings come from the Windows build.
The game code was rewritten in JavaScript from the original logic, so tiny differences in physics or effects are possible.
Physics uses [Planck.js](https://github.com/piqnt/planck.js) (MIT, license in `lib/`).

- `game.js`: game logic
- `render.js`: graphics
- `particles.js`: effects
- `home.js`: the home menu, drawn from the game's own sprites plus `assets/home/`
- `cover.png`, `switch-icon.png`: box art, tall and square
- `share.png`: the picture shown when the link is shared
- `menu.css`: menu styles

Menu fonts are [Jersey 20](https://github.com/scfried/soft-type-jersey) and [Cinzel](https://github.com/NDISCOVER/Cinzel) (SIL Open Font License, licenses in `fonts/`).
