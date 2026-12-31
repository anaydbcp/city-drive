# City Drive

A browser driving game set in a layered low-poly city, built with [three.js](https://threejs.org).

**Play: https://anaydbcp.github.io/city-drive/**

Smash things up and your debt grows; the deeper it gets, the harder the police come after you.
Follow the arrows on the road to pick up and drop off packages. Each delivery clears your debt.
Get caught and the run is over, so stay out as long as you can.

## Upgrades

Every delivery earns an upgrade: three cards come up and you pick one. Most can be picked three times and get better each time.
Being caught takes all of them away. Somebody else being caught does not.

| Works by itself | |
|---|---|
| Engine | More speed |
| Drift boost | A long slide kicks you on when it ends |
| Bull bar | Whoever you hit flies further, and you lose less speed |
| Shockwave (needs Springs) | A hard landing clears a ring around you |
| Pinball | A car you hit sets off the next one |
| Wrecking ball | A ball on a chain swings behind you |
| Express | Beat the clock on a delivery and pick twice |

| On a number key, four at most | |
|---|---|
| Nitro | Hold for speed; slides, jumps and near misses fill it up |
| Springs | Hop over traffic |
| Glider (needs Springs) | Unfold wings and fly: down (or S) climbs, up (or W) dives |
| Oil slick | Whoever drives through it spins out |
| EMP horn | Stops the police close by; every delivery charges it |

## Everybody shares one city

Open the page and you are in, with whoever else is there. It is co-op: one debt, one clock and one count of
packages for all players. Anybody's delivery clears the debt; anybody's arrest ends the run for everyone, but only the player who was caught loses their upgrades.
Packages wait all over the city, and each goes to whoever gets there first.

All players drive the same magenta car, a colour nothing else in the city wears.
Pull up next to one and press E to race: you are both put on a starting line, and red arrows lead to the finish.

| Key | Action |
|---|---|
| WASD / arrow keys | Drive |
| Space (hold) | Rear-view mirror |
| 1, 2, 3 | Pick an upgrade, while the cards are up |
| 1 to 4 | Use your upgrades: the first one you got that needs a key is on 1, the next on 2, and so on |
| E, next to another player | Race |
| R | Teleport to another player |
| Escape | Menu: volume, and the new or the old way of driving |

## Run it locally

```sh
npm install
npm run dev     # http://localhost:5173
npm test
npm run build
```

Every push to `main` is built and published to GitHub Pages.

The shared city runs on Cloudflare (`server/`, one Durable Object). `src/shared.js` holds its rules and is used by both sides.
Every player's browser simulates the traffic and police around its own car and shows them to players nearby;
without a connection the game carries on alone. The server is deployed by hand:

```sh
cd server
npx wrangler dev --port 8797   # try it locally: http://localhost:5173/?world=ws://127.0.0.1:8797/world
npx wrangler deploy
```

## Credits

3D models by [Kenney](https://kenney.nl) (CC0).
