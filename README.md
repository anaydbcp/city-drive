# City Drive

A browser driving game set in a layered low-poly city, built with [three.js](https://threejs.org).

**Play: https://anaydbcp.github.io/city-drive/**

Smash things up and your debt grows; the deeper it gets, the harder the police come after you.
Follow the arrows on the road to pick up and drop off packages. Each delivery clears your debt.
Get caught and the run is over, so stay out as long as you can.

## Everybody shares one city

Open the page and you are in, with whoever else is there. It is co-op: one debt, one clock and one count of
packages for all players. Anybody's delivery clears the debt; anybody's arrest ends the run for everyone.
Packages wait all over the city, and each goes to whoever gets there first.

All players drive the same magenta car, a colour nothing else in the city wears.
Pull up next to one and press E to race: you are both put on a starting line, and red arrows lead to the finish.

| Key | Action |
|---|---|
| WASD / arrow keys | Drive |
| Space (hold) | Rear-view mirror |
| E, next to another player | Race |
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
