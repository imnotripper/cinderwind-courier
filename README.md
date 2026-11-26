[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/imnotripper/cinderwind-courier/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/imnotripper/cinderwind-courier/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

**▶ Play it live: https://imnotripper.github.io/cinderwind-courier/game/** — no install, opens in desktop Chrome. Entry for the make.fun bounty [Make the best flight game](https://make.fun/bounty/best-flight-game-20261126-0057).

# Cinderwind Courier

A flight game about flying the mail. You are the courier pilot of
Cinderwind Valley at golden hour: a winding river, a pine-covered valley
floor, one small village that wants its parcels, three windmills, and a
single dirt strip to come home to. Everything is drawn procedurally on a
2D canvas — terrain, sky, aircraft and instruments — with a synthesized
WebAudio engine, so the game is a handful of static files and plays fully
offline.

## Run it

Serve the `game/` folder with any static file server and open
`game/index.html` in desktop Chrome, e.g.:

```
cd game && python3 -m http.server 8080
# then open http://localhost:8080
```

No build step, no network requests, no external assets.

Tip: open the page with `?demo=1` and the autopilot flies the Ring Run
course by itself — handy for a first look at the valley.

## The sorties

Pick from the title screen (click, or keys 1–4):

1. **Ring Run** — thread 8 glowing rings scattered over the valley, in
   order, before the fuel runs out, then land at the strip. Ring points,
   a fuel bonus and a hull bonus make up the score.
2. **Mail Drop** — three parcels for the village. Fly below 110 m AGL
   over each glowing doorstep target and press SPACE to drop; the parcel
   falls ballistically and is scored by where it lands.
3. **Final Approach** — start high and far out, manage energy and sink
   rate, touch down inside the marked zone on the centreline and stop.
   Scored out of 1000 on zone, sink, centreline and arrival speed.
4. **Free Flight** — take off from the strip and explore; land when you
   are ready.

## Flying

| Input | Effect |
| --- | --- |
| W / S or Shift / Ctrl | throttle up / down |
| Arrow Up / Down | pitch (Up climbs, Down descends) |
| Arrow Left / Right | roll — bank to turn |
| A / D | rudder (yaw assist, ground steering) |
| SPACE | drop parcel (Mail Drop) / brake on the ground |
| P or Esc | pause |
| R | restart the sortie |
| M | sound on/off |

The physics keeps you honest: bank is what turns the plane, speed is
what keeps the wing flying, and below stall speed the nose drops and
the airframe buffets. Fuel burns with the throttle setting, so a heavy
right hand shortens the sortie; hard arrivals bend the hull, and a
bent-enough hull ends it. Gentle runway touchdowns count; arrivals in
the scenery are judged by sink rate and slope.

The cockpit panel is live: attitude indicator, altimeter, airspeed with
stall and cruise arcs, heading dial and a throttle gauge, under a HUD
with ALT / SPD / HDG, a compass strip, fuel and hull bars and the
current objective.

## Files

- `game/index.html` — the page shell; loads `js/main.js` as a module.
- `game/style.css` — page styling only.
- `game/js/main.js` — boot, game loop, screen state machine, chase camera.
- `game/js/world.js` — the valley: heightmap terrain, river, village,
  windmills, runway, sky, and the 3D projection.
- `game/js/aircraft.js` — flight physics and drawing the courier plane.
- `game/js/instruments.js` — HUD and the lit cockpit instrument panel.
- `game/js/missions.js` — the four sorties, scoring, markers, autopilot.
- `game/js/input.js` — keyboard and mouse state.
- `game/js/audio.js` — the WebAudio synth: engine, wind, chimes, thumps.
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to
  the output directory and writes `dossier.json` (see its header).
- `vendor/makefun-game.ts` — the make.fun dossier library, as shipped
  in the competition kit.

## Notes for fellow builders

- The terrain is one analytic height function, so the physics, the
  shadow, the parcel drops and the renderers all agree about where the
  ground is; the runway and the village plateau are blended into it.
- The judge-facing screenshots were captured from the `?demo=1`
  autopilot and from hand-flown sorties — what they show is the game
  itself, unedited.

## License

MIT — see `LICENSE`.
