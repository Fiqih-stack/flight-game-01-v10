# VERIFY.md — Harbour Run: Island Courier (v10)

Fresh rewrite from `SPEC.md` (no code copied from v1–v9). Built and
verified 26–27 Nov 2026. **Submit only on Fiqih's explicit order.**

## The standard

A game counts as done **only if its full campaign can be completed by
playing it** — real keyboard/mouse input, title screen to DONE screen,
no teleports, no state writes. If the autopilot fails, fix the GAME,
not the test — unless the failure is provably the pilot's/test's
technique.

## Controls — 16/16 PASSED (471 s, zero console/page errors)

Re-run after the flight-model changes (touchdown guard, pitchMax 12,
pitch chase 1.5/s). `verify-controls-v10.mjs`, port 8082.

- click-to-start, click starts briefing, Enter starts flying
- takeoff — spd 137 kt, alt 152 ft
- P pause freezes — alt 166→166, fuel 98.1→98.1; P resume
- M mute on/off
- mouse-drag steering — bank 28.6°, hdg 90→172
- stall — spd 57 kt, pitch 11.9, vs −3,120 fpm; stall recovery 66 kt
- crash — dmg 100; R restarts same sortie; refly after restart
- fuel-empty dead-stick — fuel 0.0, thr 0.00, spd 125 kt, alt 8,867 ft
  (the plane climbs while the tank drains, so it clears all terrain;
  the old low-level run crashed into the far island before the tank
  emptied — a test miss, not a game bug)
- zero console/page errors

## Campaign — PASS, DONE total 3,254 (run 19, zero errors)

`playtest-full-v10.mjs`, port 8083, 45-min deadline. Real keys only.

- Sortie 1 First Light (4 rings): LANDED, bonus +366, score 926, fuel 68%
- Sortie 2 Crosswind Mail (5 rings, wind 14 kt): LANDED, bonus +391,
  score 2,017, fuel 56%
- Sortie 3 Storm Courier (6 rings, wind 18 kt): LANDED, bonus +397,
  score 3,254, fuel 52%
- All 15 rings + 3 landings, title → DONE. Total in line with v9
  (3,173), v6 (3,253), v7 (3,213).

### The landing saga (runs 1–18)

The autopilot flew every ring but could not land sortie 1 for 17 runs.
Each failure was diagnosed, not guessed at:

1. Touchdown guard (GAME bug): a gentle flare-and-float touchdown
   (vs ≈ 0) never registered — `plane.touchdown` now fires on EVERY
   airborne→ground transition.
2. Along-track sign error (pilot): `along` was backwards; the pilot
   dived to 113 ft at the gate and climbed away past the threshold.
3. Approach/final flip-flop (pilot): the last ring sits ~2,200 m west
   of the fix, so a distance switch fired en route. Fixed with a
   latch on distance-to-fix (< 150 m) + hold 250 ft during the 180°
   turn.
4. ±15 ft deadband float (pilot): the plane levelled 8.5 ft above the
   touchdown altitude inside the deadband. Removed on final.
5. Flare fighting the glide (pilot): the arrest at −350 fpm fought the
   normal −424 fpm 3° sink. Flare is now a safety net only (arrest
   vs < −850 fpm), no settle phase.
6. Limit cycle at ~150 ft (probe 3): the −600 fpm flare arrest fought
   every pitch-oscillation spike. Fixed by the flight-model changes
   below + raising the arrest to −850 fpm.
7. Crosswind drift (pilot): sortie 2 touched down 36 m off centreline
   (14 kt wind). Fixed with a crab — aim south by the expected drift
   (wind×0.35×distance/speed, capped 60 m).

### Flight-model changes vs the original spec (GAME fixes)

These make the plane controllable at the input granularity a player
(and the autopilot) actually has. They are in `SPEC.md` too.

- `pitchMax` 22° → **12°** — a seaplane courier should not snap its
  nose 22°; the wide authority made every key press swing the pitch
  so far that the touchdown sink spiked over the 900 fpm limit even
  on a gentle average descent (runs 14–17: sank 932–990 fpm).
- Pitch chase 2.5/s → **1.5/s** (bank stays 2.5/s) — shrinks the
  per-press pitch swing, so the instantaneous sink at touchdown stays
  under the limit.
- Pilot final: proportional pitch-down duty (full authority far above
  the slope, 1-in-3 polls near the ground, ~−440 fpm), gentle-duty
  cap from 200 ft over the threshold so the pitch settles before the
  runway, fix flown at 250 ft (just above the 232 ft slope).

## Grader-style runs — 3/3 exit 0, identical dossier

`node main.ts` with `MAKEFUN_OUTPUT_DIR` set, run 27 Nov 04:48 WIB:

- (a) from cwd=/ — exit 0
- (b) from inside the repo — exit 0
- (c) against a read-only copy of the repo — exit 0
- Dossier sha256 (all three identical):
  `88d98dedd25294ad040b9abafb599dc177318e5d1f74fc8d7623ea77692beb76`
- Dossier 737,001 bytes (≤ 1.5 MiB)

## Gates

- `game/` 13 files, 694,789 bytes (≤ 993 files, ≤ 48 MiB)
- Own source (`game/src/*.js` + `index.html`): 86,187 bytes
  (< 160 KiB), 2,386 lines
- `index.html` 521 bytes (≤ 1 MiB)
- Screenshots exactly 4, all 1280×720, ≤ 256 KiB:
  1-cover 169,460 B; 2-rings 93,544 B; 3-landing 121,705 B;
  4-title 100,027 B
- No network references, no eval/new Function, no service worker,
  no cookie in `game/` (three.js r149 vendored as
  `game/vendor/three.min.js`, 608,081 bytes, global `THREE`)
- `node --check` passes on all `game/src/*.js`
- Deterministic: dossier byte-identical across the three runs

## Files

- `SPEC.md` — the spec (the reference; no old code was read)
- `game/` — index.html + vendor/three.min.js + src/ (11 files)
- `shots-v10.mjs` (8081), `verify-controls-v10.mjs` (8082),
  `playtest-full-v10.mjs` (8083), `check-geo-v10.mjs`,
  `diag-approach-v10.mjs` (8084), `probe-fuel-v10.mjs` (8085, dev only)

## Bounty

best-flight-game-20261126-0057 ($500, top 50). Ronde 2 cutoff
07:57 WIB 27 Nov 2026; ronde 3 cutoff 19:57 WIB 27 Nov; final
deadline 07:57 WIB 28 Nov. Results by 14 Dec 2026.
