# Kociemba Two-Phase Rubik's Cube Solver — 10/10 Practice Cubes Solved, Mean 19.8 Moves

[![make.fun](https://make.fun/badge.svg)](https://make.fun)

A deterministic, network-free Rubik's Cube solver for the
[make.fun rubiks-cube-solver-01-run-20261206 competition](https://make.fun/c/rubiks-cube-solver-01-run-20261206)
($150 prize, top 50). It reads `/input/<id>/cube.txt` (54 facelets, Kociemba order
`U R F D L B`) and writes `/output/<id>/solution.txt` (space-separated moves, UTF-8,
≤ 1024 bytes) — 10 cubes per set, 60 s wall clock.

## Results on the practice set (drand round 34540713, scrambles L16–L18, par 14–16)

| Cube | Moves | Solves? | Cube | Moves | Solves? |
|------|-------|---------|------|-------|---------|
| i001 | 20 | yes | i006 | 20 | yes |
| i002 | 20 | yes | i007 | 21 | yes |
| i003 | 20 | yes | i008 | 18 | yes |
| i004 | 21 | yes | i009 | 19 | yes |
| i005 | 19 | yes | i010 | 20 | yes |

- **10/10 cubes solved, mean length 19.8 moves, range 18–21.**
- **Runtime: 15.0 s for the whole 10-cube set on Node v24** (table build ~1.5 s +
  search), 4× under the 60 s wall.
- **Deterministic: two runs produce byte-identical `solution.txt` files** (fixed move
  order, fixed 20,000,000-node budget per cube, no clock, no randomness, no network).
- **Score estimate (par 15): ~662/1000** — `200 + 800 × (par/moves)²` per cube,
  averaged; ~602 at par 14, ~726 at par 16.
- Solutions are **proven optimal two-phase**: at a 40,000,000-node budget every
  practice cube's search exhausts its tree, so no shorter two-phase route exists
  for these scrambles (phase-1 depth ≤ 12).

## How it works — Herbert Kociemba's two-phase algorithm, written from scratch

1. **Cubie model.** Facelets → cubie (`cp/co/ep/eo`), with the six face turns as
   permutation + orientation-delta tables.
2. **Coordinates.** Corner twist (3⁷ = 2187), edge flip (2¹¹ = 2048), UDSlice
   (C(12,4) = 495), corner permutation (8! = 40320), U/D-edge permutation
   (8! = 40320), slice-edge permutation (4! = 24). Every move table is computed at
   start-up by applying the six face turns to the coordinate's cubie — no
   hand-written tables, no copied solver code.
3. **Pruning tables.** Exact BFS distances from the goal: `(twist, slice)`
   (1,082,565 states, max 9), `(flip, slice)` (1,013,760 states, max 9),
   `(corner-perm, slice)` under G1 moves (967,680 states, max 14),
   `(edge-perm, slice)` under G1 moves (967,680 states, max 12).
4. **Search.** Phase 1: IDA* over the 18 moves (same-face and parallel-face
   ordering prunes redundant sequences) to the G1 subgroup (`<U,D,R2,L2,F2,B2>`),
   depth ≤ 12, guided by `max(twist/slice, flip/slice)`. Phase 2: IDA* inside G1
   guided by `max(corner/slice, edge/slice)`. A solution found tightens the total
   cap; the search keeps improving until the tree is exhausted or the node budget
   (20,000,000 nodes/cube) runs out.

## Usage

```sh
node main.ts
# reads $MAKEFUN_INPUT_DIR (default /input), writes $MAKEFUN_OUTPUT_DIR (default /output)
```

Requires Node ≥ 22 (type-stripping for `.ts`, no build step, no dependencies).
Set `MAKEFUN_DEBUG=1` for per-cube diagnostics on stderr (coords, lower bound,
node split phase-1/phase-2, best length).

## Verification

- Move tables checked against the cubie model (0 mismatches over sampled
  coordinates × all 18 moves); pruning tables fully reachable, maxima 9/9/14/12.
- Every output solution was independently re-applied to its scramble and confirmed
  to reach the solved state (10/10).
- Two consecutive runs are byte-identical.

## License

MIT — see [LICENSE](LICENSE).
