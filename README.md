# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/chenweibo751-blip/botarena-duel-20261223/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/chenweibo751-blip/botarena-duel-20261223/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two autonomous bot strategies bid on delivery orders in sealed-bid duels.
Watch a duel live, replay a loss order by order, run a round-robin
leaderboard, compare two versions of your bot on identical tasks, and
export/import full duel logs as JSON. Everything is deterministic: the same
seed and the same two bots always produce exactly the same duel log, and the
seed plus a short hash of the log are shown large on the Arena and Replay
screens. No network requests, no external fonts or scripts, no sign-in, no
money — points only.

## How to open

The app is plain static files under `game/` with no build step. Serve the
folder with any static HTTP server and open it in desktop Chrome:

```sh
node serve.ts            # serves game/ on http://localhost:8080
# or: python3 -m http.server -d game 8080
```

Deep links for screenshots/replays: `?screen=arena|replay|leaderboard|compare|developer&seed=20261223&a=Taktik&b=Sprint&step=37`.

## Rules (sealed-bid delivery orders)

- A duel has exactly **30 delivery orders**. Each needs **1–5 capacity
  units** and pays at most a **ceiling of 8–28 points**.
- Each bot starts each playing with **24 capacity units**.
- On every order both bots see the order size, the price ceiling and their
  own remaining capacity, then submit one hidden **integer bid**, or pass.
- A bid is valid only if it is **above cost (3 points per capacity unit)**,
  **not above the ceiling**, and the bot has enough capacity left.
- The **lowest valid bid wins**; on equal bids **Seat A has fixed priority**
  (shown on screen). The winner spends the capacity and earns
  **bid − cost**. No valid bid → the order goes to nobody.
- The same 30-order sequence is **played twice with the seats swapped**;
  the higher total wins, equal totals are a draw.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play/pause/step forward/back
   through all 60 orders (both playings) with bids, winner, capacity bars,
   running score and a score-progression chart.
2. **Replay** — reopen any finished duel from its seed and step every order;
   each order explains why it was won or lost (lower bid, tie priority,
   pass, invalid bid reason). Seed and log hash in large type.
3. **Leaderboard** — round-robin of all six built-in bots, each pair in
   both seat orders (30 duels), with W/D/L, league points (3/1/0), average
   score and a head-to-head matrix — computed live by the engine.
4. **Version comparison** — two parameter variants of one adaptive strategy
   (aggression / capacity reserve / minimum headroom) against the same
   three opponents on the same seeds; score difference plus every order
   where the result changed.
5. **Developer** — the bot interface with example code, plus JSON export
   (download/copy) and import of a full duel log that then replays.

## Built-in bots (all deterministic)

| Bot | Strategy |
|---|---|
| Sprint | volume/low bidder — bids cost+1 on everything it can carry |
| Marge | margin bidder — bids cost + 70% of the headroom |
| Taktik | adaptive, capacity-aware — margin follows capacity scarcity |
| Zufall-fix | seeded pseudo-random margin (replays identically per seed) |
| Sniper | passes early unless headroom is huge, sweeps the endgame |
| Prudence | conservative passer — only small orders with fat headroom |

## Bot interface

A bot is a JavaScript object with a `bid(state, rng)` function. It receives
only the visible state and returns an integer bid or `null` to pass:

```js
export const myBot = {
  id: 'MyBot', name: 'MyBot', tag: 'my strategy', color: '#9be7ff',
  bid(state, rng) {
    // state = { orderIndex, ordersLeft, size, ceiling, cost, capacity, seat }
    // rng   = seeded stream from the engine — use it, never Math.random,
    //         so the same seed always replays the identical duel.
    const headroom = state.ceiling - state.cost;
    if (headroom <= 0 || state.capacity < state.size) return null; // pass
    const share = state.capacity / state.ordersLeft < 1 ? 0.6 : 0.2;
    return state.cost + Math.max(1, Math.round(share * headroom));
  },
};
```

## How to add a bot

1. Add your bot object to `game/reference-bots.js`.
2. Append it to the `REFERENCE_BOTS` array.
3. It now appears in the Arena/Replay pickers and the round-robin
   leaderboard automatically — no other wiring needed.

## Source layout

- `game/duel-engine.js` — deterministic engine: seeded PRNG, order
  generation, bid judging, `runDuel(botA, botB, seed)`, log hashing.
- `game/reference-bots.js` — the six built-in bots + `makeVariantBot`.
- `game/log-export.js` — `exportDuelLogJson` / `downloadDuelLog` /
  `importDuelLogJson`.
- `game/app.js` — the five screens, all driven live by the engine.
- `main.ts` — copies `game/` and `screenshots/` to `/output` and writes
  `dossier.json` with the vendored make.fun library (`vendor/makefun-game.ts`).

## License

MIT — see [LICENSE](LICENSE).
