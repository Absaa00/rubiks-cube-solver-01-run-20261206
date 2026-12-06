// Kociemba Two-Phase Cube Solver — 18-move solution search, 10 cubes per set, 60 s wall.
// Written from scratch for the make.fun rubiks-cube-solver-01-run-20261206 competition.
// The algorithm is Herbert Kociemba's published two-phase algorithm; every table below is
// computed at run time from the six face turns, and every line of code here is original.
// Deterministic: fixed move order, fixed node budget, no clock, no randomness, no network.
// Reads /input/<id>/cube.txt (or $MAKEFUN_INPUT_DIR), writes /output/<id>/solution.txt.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------------------
// Cube model (Kociemba's facelet order U,R,F,D,L,B; cubie model from the kit spec)
// ---------------------------------------------------------------------------
const FACES = 'URFDLB';
const MOVE_NAMES: string[] = [];
for (let f = 0; f < 6; f++) for (let p = 0; p < 3; p++) MOVE_NAMES.push(FACES[f] + ['', '2', "'"][p]);

// The six face turns as cubie permutations + orientation deltas (U R F D L B).
// cp/co: corners URF,UFL,ULB,UBR,DFR,DLF,DBL,DRB. ep/eo: edges UR,UF,UL,UB,DR,DF,DL,DB,FR,FL,BL,BR.
interface BasicMove { cp: number[]; co: number[]; ep: number[]; eo: number[]; }
const BASIC: BasicMove[] = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// Facelet positions (0..53) of each cubie, U/D facelet first for corners.
const CORNER_FACELET: number[][] = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET: number[][] = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

interface Cubie { cp: number[]; co: number[]; ep: number[]; eo: number[]; }
function solvedCubie(): Cubie {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}
function cloneCubie(c: Cubie): Cubie {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}
// Apply one move (0..17: face*3 + power, power 0 quarter, 1 half, 2 counter-quarter).
function applyMove(c: Cubie, m: number): void {
  const face = BASIC[(m / 3) | 0];
  const times = (m % 3) + 1;
  for (let k = 0; k < times; k++) {
    const ncp = new Array<number>(8); const nco = new Array<number>(8);
    const nep = new Array<number>(12); const neo = new Array<number>(12);
    for (let to = 0; to < 8; to++) {
      const from = face.cp[to];
      ncp[to] = c.cp[from];
      nco[to] = (c.co[from] + face.co[to]) % 3;
    }
    for (let to = 0; to < 12; to++) {
      const from = face.ep[to];
      nep[to] = c.ep[from];
      neo[to] = (c.eo[from] + face.eo[to]) % 2;
    }
    c.cp = ncp; c.co = nco; c.ep = nep; c.eo = neo;
  }
}
function applyMoves(c: Cubie, moves: number[]): void {
  for (const m of moves) applyMove(c, m);
}
function isSolved(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

// Facelet string (54 letters) -> cubie. Orientation: co[i] is the slot holding the
// piece's U/D colour; eo[i] is 0 when the piece's primary colour sits on its home facelet.
function faceletsToCubie(s: string): Cubie {
  const c = solvedCubie();
  for (let i = 0; i < 8; i++) {
    const f0 = s[CORNER_FACELET[i][0]]; const f1 = s[CORNER_FACELET[i][1]]; const f2 = s[CORNER_FACELET[i][2]];
    let piece = -1;
    for (let p = 0; p < 8; p++) {
      const col = CORNER_COLOR[p];
      if ((col.includes(f0) && col.includes(f1) && col.includes(f2))) { piece = p; break; }
    }
    if (piece < 0) throw new Error('bad corner facelets');
    c.cp[i] = piece;
    c.co[i] = (f0 === 'U' || f0 === 'D') ? 0 : (f1 === 'U' || f1 === 'D') ? 1 : 2;
  }
  for (let i = 0; i < 12; i++) {
    const f0 = s[EDGE_FACELET[i][0]]; const f1 = s[EDGE_FACELET[i][1]];
    let piece = -1;
    for (let p = 0; p < 12; p++) {
      const col = EDGE_COLOR[p];
      if (col.includes(f0) && col.includes(f1)) { piece = p; break; }
    }
    if (piece < 0) throw new Error('bad edge facelets');
    c.ep[i] = piece;
    c.eo[i] = (f0 === EDGE_COLOR[piece][0]) ? 0 : 1;
  }
  return c;
}

// ---------------------------------------------------------------------------
// Coordinates
// ---------------------------------------------------------------------------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function binom(n: number, k: number): number {
  if (k < 0 || k > n || n < 0) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return Math.round(r);
}
function twistOf(co: number[]): number {
  let t = 0;
  for (let i = 0; i < 7; i++) t = t * 3 + co[i];
  return t;
}
function twistToCo(twist: number, co: number[]): void {
  let sum = 0;
  for (let i = 6; i >= 0; i--) { co[i] = twist % 3; sum += co[i]; twist = (twist / 3) | 0; }
  co[7] = (3 - (sum % 3)) % 3;
}
function flipOf(eo: number[]): number {
  let f = 0;
  for (let i = 0; i < 11; i++) f = f * 2 + eo[i];
  return f;
}
function flipToEo(flip: number, eo: number[]): void {
  let sum = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = flip % 2; sum += eo[i]; flip = (flip / 2) | 0; }
  eo[11] = sum % 2;
}
// UDSlice: rank of the 4 slice-edge slots, reversed so 0 = slice edges in slice slots.
function sliceOf(ep: number[]): number {
  const q: number[] = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) q.push(i);
  let rank = 0;
  for (let j = 0; j < 4; j++) rank += binom(q[3 - j], 4 - j);
  return 494 - rank;
}
function sliceToEp(slice: number, ep: number[]): void {
  let rank = 494 - slice;
  const q = [0, 0, 0, 0];
  for (let j = 3; j >= 0; j--) {
    let n = j;
    while (binom(n + 1, j + 1) <= rank) n++;
    q[j] = n;
    rank -= binom(n, j + 1);
  }
  // q ascending: q[0]<q[1]<q[2]<q[3]; slice edges FR,FL,BL,BR go there in order.
  let u = 0;
  for (let i = 0; i < 12; i++) {
    if (q.includes(i)) ep[i] = 8 + q.indexOf(i);
    else { ep[i] = u; u++; }
  }
}
function permIndex(p: number[]): number {
  let idx = 0;
  for (let i = 0; i < p.length; i++) {
    let cnt = 0;
    for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) cnt++;
    idx += cnt * FACT[p.length - 1 - i];
  }
  return idx;
}
function permFromIndex(idx: number, n: number, out: number[]): void {
  const rem: number[] = [];
  for (let i = 0; i < n; i++) rem.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const d = (idx / f) | 0;
    idx -= d * f;
    out[i] = rem.splice(d, 1)[0];
  }
}
function cp8Of(cp: number[]): number { return permIndex(cp); }
function ep8Of(ep: number[]): number { return permIndex(ep.slice(0, 8)); }
function sp4Of(ep: number[]): number {
  return permIndex([ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8]);
}

// ---------------------------------------------------------------------------
// Move tables (computed once at start-up from the six face turns)
// ---------------------------------------------------------------------------
const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_CP8 = 40320, N_EP8 = 40320, N_SP4 = 24;
let twistMove: Int32Array, flipMove: Int32Array, sliceMove: Int32Array;
let cp8Move: Int32Array, ep8Move: Int32Array, sp4Move: Int32Array;

function buildMoveTables(): void {
  twistMove = new Int32Array(N_TWIST * 18);
  flipMove = new Int32Array(N_FLIP * 18);
  sliceMove = new Int32Array(N_SLICE * 18);
  cp8Move = new Int32Array(N_CP8 * 18);
  ep8Move = new Int32Array(N_EP8 * 18);
  sp4Move = new Int32Array(N_SP4 * 18);
  const co = new Array<number>(8); const eo = new Array<number>(12); const ep = new Array<number>(12);
  const cp = new Array<number>(8);
  for (let t = 0; t < N_TWIST; t++) {
    twistToCo(t, co);
    const c = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: co.slice(), ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
    for (let m = 0; m < 18; m++) { const d = cloneCubie(c); applyMove(d, m); twistMove[t * 18 + m] = twistOf(d.co); }
  }
  for (let f = 0; f < N_FLIP; f++) {
    flipToEo(f, eo);
    const c = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: eo.slice() };
    for (let m = 0; m < 18; m++) { const d = cloneCubie(c); applyMove(d, m); flipMove[f * 18 + m] = flipOf(d.eo); }
  }
  for (let s = 0; s < N_SLICE; s++) {
    sliceToEp(s, ep);
    const c = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: ep.slice(), eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
    for (let m = 0; m < 18; m++) { const d = cloneCubie(c); applyMove(d, m); sliceMove[s * 18 + m] = sliceOf(d.ep); }
  }
  for (let v = 0; v < N_CP8; v++) {
    permFromIndex(v, 8, cp);
    const c = { cp: cp.slice(), co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
    for (let m = 0; m < 18; m++) { const d = cloneCubie(c); applyMove(d, m); cp8Move[v * 18 + m] = permIndex(d.cp); }
  }
  for (let v = 0; v < N_EP8; v++) {
    permFromIndex(v, 8, cp);
    const c = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: cp.slice().concat([8, 9, 10, 11]), eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
    for (let m = 0; m < 18; m++) { const d = cloneCubie(c); applyMove(d, m); ep8Move[v * 18 + m] = permIndex(d.ep.slice(0, 8)); }
  }
  for (let v = 0; v < N_SP4; v++) {
    permFromIndex(v, 4, cp);
    const e = [0, 1, 2, 3, 4, 5, 6, 7, 8 + cp[0], 8 + cp[1], 8 + cp[2], 8 + cp[3]];
    const c = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: e, eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
    for (let m = 0; m < 18; m++) { const d = cloneCubie(c); applyMove(d, m); sp4Move[v * 18 + m] = permIndex([d.ep[8] - 8, d.ep[9] - 8, d.ep[10] - 8, d.ep[11] - 8]); }
  }
}

// ---------------------------------------------------------------------------
// Pruning tables (breadth-first search, deterministic)
// ---------------------------------------------------------------------------
let sliceTwistPrun: Int8Array, sliceFlipPrun: Int8Array, sliceCPPrun: Int8Array, sliceEPPrun: Int8Array;

function bfsFill(prun: Int8Array, size: number, moves: number[], next: (s: number, m: number) => number): void {
  prun.fill(-1);
  prun[0] = 0;
  const queue = new Int32Array(size);
  let qh = 0, qt = 0;
  queue[qt++] = 0;
  while (qh < qt) {
    const s = queue[qh++];
    const d = prun[s];
    for (const m of moves) {
      const ns = next(s, m);
      if (prun[ns] < 0) { prun[ns] = d + 1; queue[qt++] = ns; }
    }
  }
}
const ALL18: number[] = [];
for (let m = 0; m < 18; m++) ALL18.push(m);
// Phase-2 moves only: U,U2,U',D,D2,D',R2,L2,F2,B2.
const G1MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];

function buildPruningTables(): void {
  sliceTwistPrun = new Int8Array(N_TWIST * N_SLICE);
  bfsFill(sliceTwistPrun, N_TWIST * N_SLICE, ALL18, (s, m) => {
    const tw = (s / N_SLICE) | 0; const sl = s % N_SLICE;
    return twistMove[tw * 18 + m] * N_SLICE + sliceMove[sl * 18 + m];
  });
  sliceFlipPrun = new Int8Array(N_FLIP * N_SLICE);
  bfsFill(sliceFlipPrun, N_FLIP * N_SLICE, ALL18, (s, m) => {
    const fl = (s / N_SLICE) | 0; const sl = s % N_SLICE;
    return flipMove[fl * 18 + m] * N_SLICE + sliceMove[sl * 18 + m];
  });
  sliceCPPrun = new Int8Array(N_CP8 * N_SP4);
  bfsFill(sliceCPPrun, N_CP8 * N_SP4, G1MOVES, (s, m) => {
    const cp = (s / N_SP4) | 0; const sp = s % N_SP4;
    return cp8Move[cp * 18 + m] * N_SP4 + sp4Move[sp * 18 + m];
  });
  sliceEPPrun = new Int8Array(N_EP8 * N_SP4);
  bfsFill(sliceEPPrun, N_EP8 * N_SP4, G1MOVES, (s, m) => {
    const ep = (s / N_SP4) | 0; const sp = s % N_SP4;
    return ep8Move[ep * 18 + m] * N_SP4 + sp4Move[sp * 18 + m];
  });
}

// ---------------------------------------------------------------------------
// Search: IDA* phase 1 (to G1) + IDA* phase 2 (inside G1), node-budgeted.
// A solution found tightens the cap; enumeration continues until the tree at the
// current cap is exhausted or the node budget runs out. Fully deterministic.
// ---------------------------------------------------------------------------
const NODE_BUDGET = 20000000; // nodes per cube; tuned after local grading
const ABORT = Symbol('abort');

let nodes = 0;
let nodes1 = 0;
let nodes2 = 0;
let startCubie: Cubie = solvedCubie();
let twist0 = 0, flip0 = 0, slice0 = 0;
let curTwist = 0, curFlip = 0, curSlice = 0;
let curCp = 0, curEp = 0, curSp = 0;
let best: number[] | null = null;
let bestLen = Infinity;
let maxTotal = 22;
const path1 = new Array<number>(30);
const path2 = new Array<number>(30);

function opposite(f: number, g: number): boolean { return (f + 3) % 6 === g; }

function dfs2(depth: number, target: number, lastFace: number): boolean {
  nodes++;
  nodes2++;
  if (nodes > NODE_BUDGET) throw ABORT;
  const b1 = sliceCPPrun[curCp * N_SP4 + curSp];
  const b2 = sliceEPPrun[curEp * N_SP4 + curSp];
  const b = b1 > b2 ? b1 : b2;
  if (depth + b > target) return false;
  if (depth === target) return curCp === 0 && curEp === 0 && curSp === 0;
  for (const m of G1MOVES) {
    const f = (m / 3) | 0;
    if (f === lastFace) continue;
    if (lastFace >= 0 && opposite(f, lastFace) && f < lastFace) continue;
    const oc = curCp, oe = curEp, os = curSp;
    curCp = cp8Move[oc * 18 + m];
    curEp = ep8Move[oe * 18 + m];
    curSp = sp4Move[os * 18 + m];
    path2[depth] = m;
    if (dfs2(depth + 1, target, f)) return true;
    curCp = oc; curEp = oe; curSp = os;
  }
  return false;
}

// Try phase 2 from the current phase-1 leaf (path1[0..d1) applied). Records a
// better solution when found; always returns false so phase-1 enumeration goes on.
function tryPhase2(d1: number): boolean {
  const c = cloneCubie(startCubie);
  for (let i = 0; i < d1; i++) applyMove(c, path1[i]);
  curCp = permIndex(c.cp);
  curEp = permIndex(c.ep.slice(0, 8));
  curSp = permIndex([c.ep[8] - 8, c.ep[9] - 8, c.ep[10] - 8, c.ep[11] - 8]);
  const lb2 = Math.max(sliceCPPrun[curCp * N_SP4 + curSp], sliceEPPrun[curEp * N_SP4 + curSp]);
  const limit = maxTotal - d1;
  for (let t2 = lb2; t2 <= limit; t2++) {
    if (dfs2(0, t2, -1)) {
      const total = d1 + t2;
      if (total < bestLen) {
        best = path1.slice(0, d1).concat(path2.slice(0, t2));
        bestLen = total;
        maxTotal = total - 1;
      }
      return false;
    }
  }
  return false;
}

function dfs1(depth: number, target: number, lastFace: number): void {
  nodes++;
  nodes1++;
  if (nodes > NODE_BUDGET) throw ABORT;
  const b1 = sliceTwistPrun[curTwist * N_SLICE + curSlice];
  const b2 = sliceFlipPrun[curFlip * N_SLICE + curSlice];
  const b = b1 > b2 ? b1 : b2;
  if (depth + b > target) return;
  if (depth === target) {
    if (curTwist === 0 && curFlip === 0 && curSlice === 0) tryPhase2(depth);
    return;
  }
  for (let m = 0; m < 18; m++) {
    const f = (m / 3) | 0;
    if (f === lastFace) continue;
    if (lastFace >= 0 && opposite(f, lastFace) && f < lastFace) continue;
    const ot = curTwist, of = curFlip, os = curSlice;
    curTwist = twistMove[ot * 18 + m];
    curFlip = flipMove[of * 18 + m];
    curSlice = sliceMove[os * 18 + m];
    path1[depth] = m;
    dfs1(depth + 1, target, f);
    curTwist = ot; curFlip = of; curSlice = os;
  }
}

function solveCube(facelets: string): number[] {
  startCubie = faceletsToCubie(facelets);
  if (isSolved(startCubie)) return [];
  twist0 = twistOf(startCubie.co);
  flip0 = flipOf(startCubie.eo);
  slice0 = sliceOf(startCubie.ep);
  nodes = 0;
  nodes1 = 0;
  nodes2 = 0;
  best = null;
  bestLen = Infinity;
  const lb1 = Math.max(sliceTwistPrun[twist0 * N_SLICE + slice0], sliceFlipPrun[flip0 * N_SLICE + slice0]);
  const dbg = !!process.env.MAKEFUN_DEBUG;
  if (dbg) console.error(`solve: twist=${twist0} flip=${flip0} slice=${slice0} lb1=${lb1} stw=${sliceTwistPrun[twist0 * N_SLICE + slice0]} sfl=${sliceFlipPrun[flip0 * N_SLICE + slice0]}`);
  try {
    let cap = 22;
    while (best === null && cap <= 30) {
      maxTotal = cap;
      for (let d1 = lb1; d1 <= 12; d1++) {
        if (d1 >= bestLen) break; // a longer phase 1 cannot beat the best total
        curTwist = twist0; curFlip = flip0; curSlice = slice0;
        dfs1(0, d1, -1);
      }
      cap += 2;
    }
  } catch (e) {
    if (e !== ABORT) throw e;
  }
  if (dbg) console.error(`solve: nodes=${nodes} (p1=${nodes1} p2=${nodes2}) bestLen=${bestLen}`);
  if (best !== null) return best;
  // Last resort (should never happen): one more pass at cap 30 with a fresh budget.
  nodes = 0;
  nodes1 = 0;
  nodes2 = 0;
  best = null;
  bestLen = Infinity;
  maxTotal = 30;
  try {
    for (let d1 = lb1; d1 <= 12; d1++) {
      if (d1 >= bestLen) break;
      curTwist = twist0; curFlip = flip0; curSlice = slice0;
      dfs1(0, d1, -1);
    }
  } catch (e) {
    if (e !== ABORT) throw e;
  }
  return best ?? [];
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------
import { pathToFileURL } from 'node:url';

function main(): void {
  buildMoveTables();
  buildPruningTables();
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  for (const id of readdirSync(I).sort()) {
    const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
    const moves = solveCube(facelets);
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), moves.map((m) => MOVE_NAMES[m]).join(' ') + '\n');
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
export { faceletsToCubie, solvedCubie, applyMove, applyMoves, isSolved, twistOf, flipOf, sliceOf, cp8Of, ep8Of, sp4Of, twistToCo, flipToEo, sliceToEp, permIndex, permFromIndex, buildMoveTables, buildPruningTables, solveCube, MOVE_NAMES, twistMove, flipMove, sliceMove, cp8Move, ep8Move, sp4Move, sliceTwistPrun, sliceFlipPrun, sliceCPPrun, sliceEPPrun };
