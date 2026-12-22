# Live Wall

One wall, the same on every screen. Move a tile on one computer and it moves on
the others while you are still holding it.

It is an Application for Frontier, and it shows what Frontier is for: your
computers, tablets and displays as one system. No account is needed. A device
joins with a code, and from then on it shows the same wall.

## Try it

1. Install Live Wall. It comes with a deck of its own, **Live Wall**, and a few
   tiles already hung.
2. Open that deck on a second screen. To add one, open **Devices** and choose
   **Pair a device**, and give the new device the code shown there.
3. Drag a tile.

On the other screen the tile follows, lit in the color of the screen that moves
it and carrying that screen's name. The names at the top are the screens showing
the wall now.

## What you can do

- Drag a tile with a mouse or a finger. With a keyboard, go to a tile with Tab
  and move it with the arrow keys, in larger steps with Shift.
- Press a tile to choose it, then give it a color, write on it or take it down.
  Pressing it twice, or Enter, writes on it too. The others see every letter as
  you type.
- Choose **Add a tile** for a new one. The wall holds thirty.
- Ask an agent. The action **Put a message on the wall** hangs a tile with a
  message, and an agent can run it as well as you can.

Beside the tiles is every Worker of the installation, with the processor and
memory in use on it over the last minutes.

## How it works

It is small enough to read in one sitting.

- **The tiles are in the store**, one document each, so they are there tomorrow.
  `src/tiles.ts` writes each change on the condition that nobody wrote the tile
  meanwhile; if somebody did, it reads the tile again and makes the change to
  what is there now. Two people who move and color one tile at once both get
  what they did.
- **Every screen watches the store.** A watch does not repeat what a dropped
  connection missed, and its `onLost` says when one dropped, so
  `src/watching.ts` opens the watch again and `src/follow.ts` reads the tiles
  again then.
- **Dragging writes at most five times a second**, and once more on release.
  `src/view/motion.ts` draws the movement in between, as a spring that never
  swings past its place. Where reduced motion is asked for, tiles go straight to
  their places.
- **Who is here, and how hard each Worker is working, is never stored.** A small
  daemon on each Worker (`src/load.ts`) measures it every two seconds while
  somebody looks at the wall and every ten otherwise, and hands it to the host.
  The host (`src/gathering.ts`) passes it on to the screens that show the wall.

| File | Runs on | Holds |
| --- | --- | --- |
| `surface.ts`, `src/view/` | every screen | the wall, and the action |
| `host.ts`, `src/gathering.ts` | the host | who shows the wall, and the latest measurements |
| `worker.ts`, `src/load.ts` | every Worker | the measuring |
| `translations.json` | | every word a person reads |

Live Wall uses no packages and no network. The method `describe` says that it is
installed, for another Application that wants to know.

## Working on it

    FRONTIER_REPO=/path/to/frontier node scripts/check.mjs

runs the typecheck, the tests and the bundle, with a checkout of Frontier at
that path. The tests draw two screens side by side in a browser and move tiles
between them; `WALL_SHOTS=<directory>` keeps pictures of them.

## License

MIT. See [LICENSE](LICENSE).
