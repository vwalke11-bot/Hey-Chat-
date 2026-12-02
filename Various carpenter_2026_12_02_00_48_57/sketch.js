// hey chat… — a performance in six acts
// Tory Walker · p5.js + ml5 handPose
//
// 1 DESTROY  type a prompt; every keystroke degrades the marsh (~100 characters to black)
// 2 VOID     black screen; stand still and a single seed appears
// 3 SPIRAL   circle your hand to grow the Fibonacci spiral; a fact appears at each spiralStep
// 4 BLOOM    the spiral breaks into a tree swallow murmuration; your hand is the falcon
// 5 DESCENT  the flock spirals down into the reeds
// 6 REST     the same marsh at dusk — survived, not undone
//
// PERFORMER CONTROLS (nothing on screen gives these away)
//   → right arrow   skip ahead to the next moment if tracking stalls
//   ↓ down arrow    show/hide rehearsal timer
//   ↑ up arrow      show/hide the webcam preview (for checking tracking before class)
//   double-click / Esc   reset to the beginning
// If no hand is detected, the mouse does everything the hand does.

// ---------- tweak these ----------
const DAMAGE_PER_KEY = 1 / 100;   // ~100 characters to total darkness
const DAMAGE_PER_SEND = 0.03;     // extra damage when Enter is pressed
const VOID_MIN_SECONDS = 10;      // the void lasts at least this long
const STILL_SECONDS = 3;          // ...then you must hold still this long for the seed
const TURNS_PER_STEP = 0.6;       // hand circles needed per spiral square (either direction)
const AUTO_GROW_AFTER = 5;        // if no motion is picked up for this many seconds, the spiral grows on its own
const FACT_SECONDS = 4.5;         // how long each fact holds on screen
const MURM_SECONDS = 60;          // how long the murmuration runs before the finale
const SPIRAL_FORM = 7, SPIRAL_HOLD = 2, SPIRAL_SCATTER = 4; // finale: seconds to form the spiral, hold it, release the birds
const FLOCK_SIZE = 700;           // number of swallows (lower to ~400 if it lags)
const SOUND_ON = true;
const REGROW_SECONDS = 150;      // rewilding: how long the trees take to regrow if you just watch
const REGROW_PLAY_BOOST = 4;      // ...and how much faster they grow while you play with the flock
const HALFTONE = true;            // the dotted/crosshatch print look (false = plain pixels)
const CELLS_ACROSS = 190;         // halftone cells across the screen (lower = chunkier)
// ---------------------------------

const FACTS = [
  ["1", "every number in the sequence is the sum of the two before it."],
  ["1", "divide any number by the one before it and you close in on 1.618, the golden ratio."],
  ["2", "many plants place each new leaf about 137.5° around the stem from the last: the golden angle."],
  ["3", "trillium, a wildflower of New York's woods, grows in threes: 3 petals, 3 sepals, 3 leaves."],
  ["5", "wild roses and apple blossoms open with 5 petals."],
  ["8", "pinecones spiral both ways at once, often 8 rows one way and 13 the other."],
  ["13", "a pineapple's scales run in spirals of 8, 13 and 21."],
  ["21", "wetlands slow floodwater and trap sediment and pollution before it reaches rivers and lakes."],
  ["34", "sunflower heads pack their seeds in crossing spirals, often 34 one way and 55 the other."],
  ["55", "the Interior Department's 2026–2030 plan proposes selling off some federal public lands, and there are already efforts to permit data centers on public land in the West."],
  ["89", "each fall, hundreds of thousands of tree swallows gather to roost in Northeast marshes before migrating south."],
];

const W = 320, H = 180;
let pg, duskPg;
let act = "destroy", actStart = 0, perfStart = null;

// destroy
let damage = 0, shown = 0, prompt = "", lastKeyTime = -10000;
let reedBreak = [];
let pines = [], buildings = [], swallowsDay = [], deadFish = [], trash = [], smoke = [];
let jump = null;

// pointer (hand or mouse)
let handPose = null, video = null, hands = [], lastHandTime = -10000;
let ptr = { x: 0, y: 0 }, prevPtr = { x: 0, y: 0 }, prevV = { x: 0, y: 0 };
let ptrSpeed = 0, turn = 0, stillTime = 0;

// void + spiral
let seedTime = null;
let spiralStep = 0, stepProg = 0, holdUntil = 0, factStep = -1, factStart = 0, lastGrow = 0;
let cam = { x: 0, y: 0, s: 1 };
let SQ = [];

// bloom + descent
let boids = [], bloomStart = 0, descentStart = 0;
let actx = null, whooshGain = null;

let showDebug = false, showVideo = false, lastError = "", errorCount = 0;
let fx = null, CELL = 8;
let regrow = 0, fleeFrac = 0, saplings = [];

function setup() {
  createCanvas(windowWidth, windowHeight);
  pixelDensity(1);
  noSmooth();
  pg = createGraphics(W, H); pg.pixelDensity(1); pg.noSmooth();
  duskPg = createGraphics(W, H); duskPg.pixelDensity(1); duskPg.noSmooth();
  buildWorld();
  SQ = fibSquares(FACTS.length);
  CELL = max(4, round(width / CELLS_ACROSS));
  if (HALFTONE) { try { fx = createFilterShader(FX_FRAG); } catch (e) { fx = null; console.error(e); } }
  // hand tracking loads in the background; the mouse works until it's ready
  if (typeof ml5 !== "undefined") {
    try {
      video = createCapture(VIDEO, { flipped: true });
      video.size(640, 480);
      video.hide();
      handPose = ml5.handPose({ flipped: true, maxHands: 1 }, () => {
        handPose.detectStart(video, (r) => { hands = r; });
      });
    } catch (e) { handPose = null; }
  }
  ptr = { x: width / 2, y: height / 2 };
  prevPtr = { ...ptr };
  actStart = millis();
}

// =================== world ===================

function buildWorld() {
  randomSeed(7); noiseSeed(7);
  for (let x = 0; x < W; x++) { reedBreak[x] = random(); }
  // trees on the lower slopes of the left peak (they die off)
  pines = [];
  for (let i = 0; i < 26; i++) {
    const x = floor(random(6, 150));
    pines.push({ x, y: floor(min(ridgeY(LEFT_PK, x) + random(20, 48), 136)), h: floor(random(8, 14)), t: random(0.12, 0.85) });
  }
  for (const x of [304, 310, 316]) { pines.push({ x, y: 137, h: floor(random(9, 13)), t: random(0.3, 0.8) }); }
  pines.sort((a, b) => a.y - b.y);
  // data centers fill the valley between the peaks
  const specs = [[172, 24, 13, 0.06], [196, 30, 17, 0.15], [146, 22, 11, 0.25], [222, 26, 12, 0.36],
    [248, 34, 15, 0.48], [118, 22, 10, 0.58], [272, 28, 13, 0.67], [88, 26, 11, 0.75]];
  buildings = specs.map(([x, w, h, t]) => ({ x, w, h, t, active: false }));
  swallowsDay = [];
  for (let i = 0; i < 7; i++) { swallowsDay.push({ x: random(W), y: random(15, 55), s: random(0.25, 0.5), p: random(TWO_PI) }); }
  deadFish = [];
  for (let i = 0; i < 12; i++) { deadFish.push({ x: random(75, 300), y: random(156, 176), p: random(TWO_PI) }); }
  trash = [];
  const junk = [[220, 60, 50], [60, 120, 220], [235, 235, 235], [240, 200, 40], [90, 200, 120]];
  for (let i = 0; i < 36; i++) {
    const left = random() < 0.3;
    trash.push({ x: floor(left ? random(0, 40) : random(W)), y: floor(left ? random(152, 178) : random(137, 147)), c: random(junk), w: random([1, 2, 3]) });
  }
  mist = [];
  for (let i = 0; i < 16; i++) { mist.push({ x: random(262, 330), y: random(96, 142), w: random(18, 40), h: random(8, 18), s: random(0.01, 0.04) }); }
  for (let i = 0; i < 7; i++) { mist.push({ x: random(112, 160), y: random(96, 110), w: random(14, 26), h: random(4, 7), s: random(0.01, 0.03) }); }
  saplings = [];
  for (const x of [26, 36, 44, 54, 66, 78, 90, 100, 112, 122, 134, 146, 156]) {
    saplings.push({ x, y: floor(min(ridgeY(LEFT_PK, x) + random(24, 50), 134)), h: floor(random(13, 21)), s: random(0, 0.6) });
  }
  for (const x of [8, 30, 62, 150, 228, 244, 262, 280, 300, 312]) { saplings.push({ x, y: floor(meadowTop(x) + random(3, 9)), h: floor(random(12, 18)), s: random(0.15, 0.7) }); }
  saplings.sort((a, b) => a.y - b.y);
  regrow = 0;
  smoke = []; jump = null;
  terrainClean = makeTerrain(0);
  terrainSpoiled = makeTerrain(1);
  if (duskPg) { duskPg.image(makeTerrain(2), 0, 0); drawDuskExtras(duskPg); }
}

// ---------- the landscape (based on Tory's alpine tarn photo) ----------
const LEFT_PK = [[-2, 96], [8, 90], [16, 86], [24, 80], [30, 75], [36, 70], [42, 67], [46, 63], [50, 60], [53, 58], [56, 60],
  [58, 64], [61, 66], [64, 70], [67, 73], [70, 71], [73, 68], [76, 67], [79, 70], [82, 72], [85, 74], [88, 79], [92, 84],
  [97, 89], [103, 93], [110, 96], [116, 99], [121, 103], [126, 108], [132, 113], [138, 117], [144, 120], [150, 124],
  [156, 127], [162, 130], [166, 134]];
const RIGHT_PK = [[200, 140], [204, 132], [207, 124], [211, 116], [214, 108], [217, 101], [221, 95], [225, 90], [229, 86],
  [232, 83], [235, 80], [237, 79], [239, 81], [242, 84], [245, 86], [248, 84], [251, 83], [254, 86], [257, 88], [260, 89],
  [264, 91], [268, 95], [273, 99], [279, 102], [286, 104], [296, 103], [306, 102], [322, 103]];
const KNOB = [[163, 136], [166, 128], [169, 122], [172, 118], [176, 116], [180, 119], [184, 124], [188, 130], [193, 136]];
let terrainClean = null, terrainSpoiled = null, mist = [];

function ridgeY(pts, x) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (x >= a[0] && x <= b[0]) { return lerp(a[1], b[1], (x - a[0]) / max(1, b[0] - a[0])); }
  }
  return pts[pts.length - 1][1];
}
function tarnTop(x) { return 149 + sin(x * 0.05) * 1.5 + (x < 60 ? (60 - x) * 0.15 : 0); }
function tarnLeft(y) { return 44 + max(0, y - 152) * 0.35; }
function meadowTop(x) { return 133 + sin(x * 0.04) * 1.2; }

// mode 0 = clean day, 1 = spoiled day, 2 = dusk
function makeTerrain(mode) {
  const g = createGraphics(W, H); g.pixelDensity(1); g.noSmooth(); g.noStroke();
  randomSeed(21); noiseSeed(21);
  const P = (a, b, c) => color(...(mode === 0 ? a : mode === 1 ? b : c));
  // sky
  const skyT = P([48, 112, 208], [92, 90, 86], [96, 84, 168]), skyB = P([150, 196, 242], [150, 140, 122], [255, 206, 124]);
  const skyM = P([96, 156, 228], [118, 112, 104], [242, 136, 124]);
  for (let y = 0; y < 140; y++) {
    const t = y / 95;
    g.stroke(t < 0.6 ? lerpColor(skyT, skyM, t / 0.6) : lerpColor(skyM, skyB, constrain((t - 0.6) / 0.4, 0, 1))); g.line(0, y, W, y);
  }
  g.noStroke();
  if (mode === 2) { // low sunset sun between the peaks
    for (let r = 46; r > 14; r -= 4) { g.fill(255, 214, 150, 26); g.circle(160, 86, r); }
    g.fill(255, 236, 182); g.circle(160, 86, 15);
  }
  // a few small clouds low on the horizon
  g.fill(P([255, 255, 255], [175, 168, 158], [255, 196, 150]));
  for (const [cx, cy, cw] of [[18, 80, 14], [128, 84, 18], [168, 86, 10], [205, 83, 12], [96, 70, 8]]) {
    for (let j = 0; j < 4; j++) { g.ellipse(cx + (j - 1.5) * cw * 0.35, cy + (j % 2) * 1.2, cw * 0.6, cw * 0.28); }
  }
  // distant range with snow
  const far = P([128, 152, 192], [120, 116, 112], [204, 124, 142]), snow = P([250, 252, 255], [150, 144, 136], [255, 222, 186]);
  for (let x = 0; x < W; x++) {
    const y = 88 + noise(x * 0.06) * 7 - (x > 140 && x < 200 ? 3 : 0);
    g.fill(far); g.rect(x, y, 1, 30);
    if (mode !== 1 && y < 88.5) { g.fill(snow); g.rect(x, y, 1, 2 + (noise(x * 0.3) > 0.5 ? 1 : 0)); }
  }
  // mid ridges
  const r1 = P([74, 112, 128], [104, 100, 94], [174, 102, 122]), r2 = P([56, 96, 84], [96, 90, 80], [134, 82, 110]);
  for (let x = 100; x < 280; x++) { g.fill(r1); g.rect(x, 94 + noise(x * 0.05, 4) * 8, 1, 40); }
  for (let x = 120; x < 260; x++) { g.fill(r2); g.rect(x, 103 + noise(x * 0.04, 8) * 9, 1, 40); }
  // right peak (in shadow)
  g.fill(P([52, 62, 86], [76, 74, 72], [98, 60, 92]));
  g.beginShape(); RIGHT_PK.forEach((p) => g.vertex(p[0] + noise(p[1]) * 2 - 1, p[1])); g.vertex(322, 145); g.vertex(200, 145); g.endShape(CLOSE);
  g.fill(P([70, 82, 104], [88, 86, 82], [214, 128, 112])); // lit rim
  for (let x = 206; x < 236; x++) { const y = ridgeY(RIGHT_PK, x); g.rect(x, y + 1, 1, 10 + noise(x * 0.4) * 14); }
  // center knob
  g.fill(P([42, 58, 46], [78, 74, 68], [92, 60, 86]));
  g.beginShape(); KNOB.forEach((p) => g.vertex(p[0], p[1])); g.endShape(CLOSE);
  // left peak: rock, scree, green slopes
  g.fill(P([60, 62, 60], [86, 84, 80], [112, 70, 96]));
  g.beginShape(); LEFT_PK.forEach((p) => g.vertex(p[0] + noise(p[1] * 0.3) * 2 - 1, p[1])); g.vertex(166, 145); g.vertex(-2, 145); g.endShape(CLOSE);
  g.fill(P([138, 136, 128], [130, 124, 116], [224, 150, 136]));
  g.beginShape(); [[60, 72], [76, 69], [96, 90], [122, 106], [146, 122], [120, 112], [96, 99], [72, 84]].forEach((p) => g.vertex(p[0], p[1])); g.endShape(CLOSE);
  const greens = mode === 0 ? [[82, 132, 56], [104, 150, 60], [66, 112, 50]] : mode === 1 ? [[120, 104, 74], [108, 96, 70], [130, 114, 80]] : [[130, 92, 92], [150, 100, 96], [104, 74, 84]];
  for (let i = 0; i < 700; i++) {
    const x = random(-2, 166), top = ridgeY(LEFT_PK, x), y = top + 14 + pow(random(), 0.7) * 50;
    if (y > 140 || noise(x * 0.08, y * 0.08) < 0.42) { continue; }
    g.fill(...random(greens)); g.ellipse(x, y, random(2, 6), random(1.5, 3.5));
  }
  // meadow + heather
  g.fill(P([92, 140, 58], [122, 108, 76], [128, 84, 80]));
  g.beginShape(); for (let x = 0; x <= W; x += 4) { g.vertex(x, meadowTop(x)); } g.vertex(W, H); g.vertex(0, H); g.endShape(CLOSE);
  const heather = mode === 0 ? [[120, 160, 68], [70, 118, 46], [150, 150, 80], [96, 140, 56]] : mode === 1 ? [[136, 120, 86], [104, 92, 70], [150, 136, 100]] : [[172, 110, 92], [110, 70, 80], [204, 142, 104]];
  for (let i = 0; i < 1400; i++) {
    const x = random(W), y = random(meadowTop(x), H);
    g.fill(...random(heather)); g.rect(floor(x), floor(y), random([1, 2]), 1);
  }
  g.fill(P([156, 128, 96], [146, 128, 100], [232, 172, 130])); // trail
  for (let x = 110; x < W; x++) { g.rect(x, 146 - (x - 110) * 0.025 + sin(x * 0.1) * 0.6, 1, 1.5); }
  // snag + little fir on the right (they stay)
  g.fill(P([70, 66, 60], [70, 66, 60], [70, 42, 66])); g.rect(296, 124, 2, 14);
  // grain: soft per-pixel texture so the print has something to bite into
  g.loadPixels();
  const d = g.pixelDensity();
  for (let y = 0; y < H * d; y++) {
    for (let x = 0; x < W * d; x++) {
      const i = 4 * (y * W * d + x), n = (noise(x * 0.18, y * 0.18, mode) - 0.5) * (y < 90 ? 14 : 30);
      g.pixels[i] = constrain(g.pixels[i] + n, 0, 255); g.pixels[i + 1] = constrain(g.pixels[i + 1] + n, 0, 255); g.pixels[i + 2] = constrain(g.pixels[i + 2] + n, 0, 255);
    }
  }
  g.updatePixels();
  return g;
}

function drawWater(g, top, bot, glintA) {
  for (let y = 147; y < H; y++) {
    g.stroke(lerpColor(top, bot, (y - 147) / (H - 147)));
    for (let x = floor(tarnLeft(y)); x < W; x++) { if (y >= tarnTop(x)) { g.point(x, y); } }
  }
  g.noStroke();
  g.fill(255, 255, 255, glintA);
  for (let i = 0; i < 16; i++) { g.rect(floor(70 + (i * 37 + frameCount * 0.15) % 245), 154 + (i * 7) % 22, 3 + i % 4, 1); }
}

function drawMist(g, c) {
  g.fill(c);
  for (const m of mist) {
    m.x += m.s; if (m.x - m.w > W + 10) { m.x = 250 - m.w; }
    g.ellipse(m.x, m.y, m.w, m.h);
  }
}

function drawDay(g, d) {
  g.noTint(); g.image(terrainClean, 0, 0);
  if (d > 0.002) { g.tint(255, d * 255); g.image(terrainSpoiled, 0, 0); g.noTint(); }
  g.noStroke();
  drawMist(g, lerpColor(color(255, 255, 255, 120), color(120, 110, 100, 150), d));

  // data centers in the valley
  for (const b of buildings) {
    const gr = constrain(map(d, b.t, b.t + 0.12, 0, 1), 0, 1);
    b.active = false;
    if (gr <= 0) { continue; }
    const base = 136, hh = floor(b.h * gr);
    g.fill(160, 162, 166); g.rect(b.x, base - hh, b.w, hh);
    g.fill(120, 122, 128); g.rect(b.x, base - hh, b.w, 2);
    for (let lx = b.x + 2; lx < b.x + b.w - 1; lx += 4) {
      for (let ly = base - hh + 4; ly < base - 1; ly += 4) {
        g.fill(noise(lx * 0.3, ly * 0.3, frameCount * 0.05) > 0.45 ? color(90, 230, 255) : color(60, 70, 80));
        g.rect(lx, ly, 1, 1);
      }
    }
    if (gr >= 1) {
      g.fill(125, 125, 130); g.rect(b.x + b.w - 5, base - hh - 7, 3, 7);
      b.sx = b.x + b.w - 3.5; b.sy = base - hh - 8; b.active = true;
    }
  }

  // trees on the slopes
  const k = constrain(d * 1.3, 0, 1);
  const leaf = lerpColor(color(34, 96, 52), color(105, 105, 55), k), leafD = lerpColor(color(22, 74, 40), color(85, 85, 45), k);
  for (const p of pines) {
    if (d < p.t) {
      g.fill(80, 56, 36); g.rect(p.x, p.y - 2, 1, 2);
      for (let i = 0; i < 3; i++) {
        const w = 6 - i * 2, tp = p.y - 2 - p.h + i * (p.h / 3.5);
        g.fill(i % 2 ? leafD : leaf);
        g.triangle(p.x - w / 2, tp + p.h / 2.2, p.x + w / 2 + 1, tp + p.h / 2.2, p.x + 0.5, tp);
      }
    } else if (d < p.t + 0.15) {
      g.fill(96, 90, 82); g.rect(p.x, p.y - p.h + 2, 1, p.h - 2); g.rect(p.x - 2, p.y - p.h + 5, 2, 1); g.rect(p.x + 1, p.y - p.h + 7, 2, 1);
    } else { g.fill(84, 74, 64); g.rect(p.x - 1, p.y - 2, 3, 2); }
  }

  // the tarn
  let wt, wb;
  if (d < 0.5) { wt = lerpColor(color(40, 70, 120), color(90, 104, 64), d / 0.5); wb = lerpColor(color(12, 24, 50), color(56, 66, 40), d / 0.5); }
  else { wt = lerpColor(color(90, 104, 64), color(40, 40, 30), (d - 0.5) / 0.5); wb = lerpColor(color(56, 66, 40), color(20, 20, 16), (d - 0.5) / 0.5); }
  drawWater(g, wt, wb, constrain(1 - d * 1.5, 0, 1) * 160);
  if (d > 0.3) {
    const a = map(d, 0.3, 0.8, 0, 200, true);
    for (let i = 0; i < 12; i++) {
      const x = 70 + (i * 53) % 240 + sin(frameCount * 0.01 + i) * 3, y = 154 + (i * 17) % 22;
      g.fill(70, 60, 35, a); g.ellipse(x, y, 16 + (i % 4) * 4, 3);
      if (i % 3 === 0) { g.fill(140, 80, 160, a * 0.6); g.rect(floor(x) - 3, floor(y), 3, 1); g.fill(80, 160, 150, a * 0.6); g.rect(floor(x), floor(y), 3, 1); }
    }
  }
  if (!jump && random() < 0.012 * sq(1 - d)) { jump = { x: random(90, 280), y: random(160, 172), f: 0 }; }
  if (jump) {
    const t = jump.f / 36, fx = jump.x + t * 14, fy = jump.y - sin(t * PI) * 10;
    g.fill(235, 140, 70); g.rect(floor(fx), floor(fy), 4, 2); g.rect(floor(fx) - 1, floor(fy) - 1, 1, 4);
    if (++jump.f > 36) { jump = null; }
  }
  const nf = floor(map(d, 0.3, 0.9, 0, deadFish.length, true));
  for (let i = 0; i < nf; i++) {
    const f = deadFish[i], by = floor(f.y + sin(frameCount * 0.04 + f.p) * 0.6);
    g.fill(210, 205, 190); g.rect(floor(f.x), by, 5, 2); g.rect(floor(f.x) + 5, by - 1, 1, 4);
    g.fill(40); g.rect(floor(f.x) + 1, by, 1, 1);
  }

  drawDeer(g, d, 18, 151);
  const nt = floor(map(d, 0.22, 0.8, 0, trash.length, true));
  for (let i = 0; i < nt; i++) { const t = trash[i]; g.fill(t.c[0], t.c[1], t.c[2]); g.rect(t.x, t.y, t.w, 1); }

  // smoke
  for (const b of buildings) { if (b.active && random() < 0.08 + d * 0.5) { puff(b, false); } }
  for (let i = smoke.length - 1; i >= 0; i--) {
    const p = smoke[i]; p.x += p.vx; p.y += p.vy; p.r += 0.06; p.a -= 0.7;
    if (p.a <= 0) { smoke.splice(i, 1); continue; }
    g.fill(95, 92, 88, p.a); g.circle(p.x, p.y, p.r);
  }
  if (smoke.length > 600) { smoke.splice(0, smoke.length - 600); }

  // swallows (fewer as it gets worse)
  const nb = round((1 - constrain(d * 1.4, 0, 1)) * swallowsDay.length);
  g.stroke(lerpColor(color(30, 40, 70), color(70, 70, 70), d));
  for (let i = 0; i < nb; i++) {
    const b = swallowsDay[i]; b.x = (b.x + b.s) % (W + 10);
    const fl = sin(frameCount * 0.2 + b.p) > 0 ? -1 : 1, bx = floor(b.x), by = floor(b.y + sin(frameCount * 0.03 + b.p) * 2);
    g.line(bx - 2, by + fl, bx, by); g.line(bx, by, bx + 2, by + fl);
  }
  g.noStroke();

  g.fill(115, 105, 90, d * 150); g.rect(0, 0, W, 140);
  g.fill(35, 30, 25, d * 110); g.rect(0, 0, W, H);
  g.fill(0, constrain(map(d, 0.8, 1, 0, 1), 0, 1) * 255); g.rect(0, 0, W, H);
}


function blit(g, alpha = 255) {
  const s = max(width / W, height / H);
  if (alpha < 255) { tint(255, alpha); } else { noTint(); }
  image(g, (width - W * s) / 2, (height - H * s) / 2, W * s, H * s);
  noTint();
}
function toScreenY(py) { const s = max(width / W, height / H); return (height - H * s) / 2 + py * s; }
function toScreenX(px) { const s = max(width / W, height / H); return (width - W * s) / 2 + px * s; }

function puff(b, big) {
  smoke.push({ x: b.sx + random(-1, 1), y: b.sy, r: big ? random(4, 6) : random(2, 4), a: big ? 200 : 150, vx: random(0.05, 0.25), vy: random(-0.35, -0.15) });
}

function drawDeer(g, d, x, y) {
  g.fill(lerpColor(color(160, 100, 55), color(115, 108, 100), d));
  if (d < 0.85) {
    g.rect(x, y - 11, 15, 6);
    g.rect(x + 1, y - 5, 1, 5); g.rect(x + 4, y - 5, 1, 5); g.rect(x + 11, y - 5, 1, 5); g.rect(x + 13, y - 5, 1, 5);
    g.rect(x - 1, y - 11, 1, 2);
    if (d < 0.5) {
      g.rect(x + 13, y - 16, 2, 6); g.rect(x + 13, y - 18, 5, 3); g.rect(x + 13, y - 20, 1, 2);
      g.fill(20); g.rect(x + 15, y - 17, 1, 1);
    } else {
      g.rect(x + 14, y - 10, 2, 4); g.rect(x + 15, y - 7, 5, 3);
      g.fill(20); g.rect(x + 17, y - 6, 1, 1);
      g.fill(90, 85, 80); g.rect(x + 4, y - 9, 1, 3); g.rect(x + 6, y - 9, 1, 3); g.rect(x + 8, y - 9, 1, 3);
    }
  } else {
    g.rect(x, y - 4, 16, 4); g.rect(x + 16, y - 3, 5, 3); g.rect(x + 2, y - 1, 6, 1);
    g.fill(20); g.rect(x + 18, y - 2, 1, 1);
  }
}

// the same marsh at dusk — survived, with a scar
// rewilding: young firs sprout and grow back while you play with the swallows
function drawRegrowth(g, r) {
  g.noStroke();
  for (const p of saplings) {
    const k = constrain((r - p.s) / 0.35, 0, 1);
    if (k <= 0) { continue; }
    if (k < 0.15) { // a sprout
      g.fill(150, 190, 90); g.rect(p.x, p.y - 1, 1, 1); if (k > 0.07) { g.rect(p.x - 1, p.y - 2, 3, 1); }
      continue;
    }
    const h = max(3, floor(p.h * k));
    g.fill(110, 70, 50); g.rect(p.x, p.y - 2, 1, 2);
    for (let i = 0; i < 3; i++) {
      const w = max(2, (10 - i * 2.6) * k), tp = p.y - 2 - h + i * (h / 3.5);
      g.fill(i % 2 ? color(58, 104, 66) : color(92, 140, 76));
      g.triangle(p.x - w / 2, tp + h / 2.2, p.x + w / 2 + 1, tp + h / 2.2, p.x + 0.5, tp);
    }
    g.fill(255, 196, 130, 110); g.triangle(p.x + 1, p.y - 2 - h + 2, p.x + 1, p.y - 3, p.x + max(2, 4 * k), p.y - 3); // sunset catches one side
  }
}
function duskScene(alpha = 255) {
  pg.noTint(); pg.image(duskPg, 0, 0);
  drawRegrowth(pg, regrow);
  blit(pg, alpha);
}

// the same tarn at dusk — survived, with a scar
function drawDuskExtras(g) {
  g.noStroke();
  drawWater(g, color(255, 198, 138), color(150, 88, 118), 170);
  g.fill(255, 204, 172, 120);
  for (const m of mist) { g.ellipse(m.x, m.y, m.w, m.h); }
  g.fill(64, 38, 62);
  for (const sx of [40, 46, 92, 118]) { const y = min(ridgeY(LEFT_PK, sx) + 34, 134); g.rect(sx, y - 14, 1, 14); g.rect(sx - 2, y - 10, 2, 1); g.rect(sx + 1, y - 7, 2, 1); }
  g.rect(190, 121, 30, 15); g.rect(215, 113, 3, 8);
}

// =================== halftone print look ===================
// Every frame is redrawn as a grid of glyphs: · + × and a crosshatch lattice, each in the
// color underneath it and chosen by how dark that spot is. Mode A: daylight print. Mode B: glow on black.

const FX_FRAG = `
precision highp float;
varying vec2 vTexCoord;
uniform sampler2D tex0;
uniform vec2 canvasSize;
uniform float uCell;
uniform float uMix;
uniform float uGamma;

float bayer2(vec2 a) { a = floor(a); return fract(a.x * 0.5 + a.y * a.y * 0.75); }
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }

float glyph(float L, vec2 c) {
  vec2 a = abs(c);
  float d = abs(a.x - a.y);
  float m = max(a.x, a.y);
  if (L < 0.5) return 0.0;
  if (L < 1.5) return step(length(c), 0.17);
  if (L < 2.5) return max(step(a.x, 0.09) * step(a.y, 0.32), step(a.y, 0.09) * step(a.x, 0.32));
  if (L < 3.5) return step(d, 0.11) * step(m, 0.36);
  if (L < 4.5) return step(d, 0.13);
  if (L < 5.5) return step(d, 0.24);
  return 1.0;
}

float level(float t, vec2 ci) {
  float x = clamp(t, 0.0, 1.0) * 6.0;
  float b = floor(x);
  return b + step(bayer4(ci) + 0.0001, x - b);
}

void main() {
  vec2 px = vTexCoord * canvasSize;
  vec2 ci = floor(px / uCell);
  vec2 c = fract(px / uCell) - 0.5;
  vec2 o = ci * uCell;
  vec3 col = 0.25 * (texture2D(tex0, (o + vec2(0.25, 0.25) * uCell) / canvasSize).rgb + texture2D(tex0, (o + vec2(0.75, 0.25) * uCell) / canvasSize).rgb
                   + texture2D(tex0, (o + vec2(0.25, 0.75) * uCell) / canvasSize).rgb + texture2D(tex0, (o + vec2(0.75, 0.75) * uCell) / canvasSize).rgb);
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  // A: ink is a deeper version of the color, paper a pale version (daylight scenes)
  vec3 inkA = col * 0.72;
  vec3 paperA = mix(col, vec3(1.0), 0.6);
  vec3 outA = mix(paperA, inkA, glyph(level(pow(clamp(1.0 - l, 0.0, 1.0), uGamma), ci), c));
  // B: glowing marks on darkness (void + spiral)
  vec3 inkB = min(col * 1.3 + 0.04, vec3(1.0));
  vec3 paperB = col * 0.22;
  vec3 outB = mix(paperB, inkB, glyph(level(l, ci), c));
  gl_FragColor = vec4(mix(outA, outB, uMix), 1.0);
}
`;

// palettes
const VOID_INK = [188, 245, 200], DUSK_INK = [24, 12, 30];   // swallow colors: glowing → dusk silhouette

function mixRGB(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

// turn what's on the canvas into the print. A = "dark gets ink" palette, B = "bright gets ink" palette.
function halftone(mixB, gamma = 0.7) {
  if (!fx) { return; }
  fx.setUniform("uCell", CELL);
  fx.setUniform("uMix", mixB);
  fx.setUniform("uGamma", gamma);
  filter(fx);
}

// a little × snapped to the halftone grid (used for the swallows so they match the print)
function cellX(x, y) {
  const gx = floor(x / CELL) * CELL + CELL / 2, gy = floor(y / CELL) * CELL + CELL / 2, u = CELL * 0.4;
  line(gx - u, gy - u, gx + u, gy + u); line(gx - u, gy + u, gx + u, gy - u);
}

// =================== pointer: hand or mouse ===================

function updatePointer() {
  let raw = null;
  if (hands.length > 0 && video && video.width > 0) {
    const kp = hands[0].keypoints;
    if (kp && kp.length > 9) {
      raw = { x: (kp[0].x + kp[9].x) / 2 * width / video.width, y: (kp[0].y + kp[9].y) / 2 * height / video.height };
      lastHandTime = millis();
    }
  }
  if (!raw) { raw = { x: mouseX, y: mouseY }; }
  prevPtr = { ...ptr };
  ptr.x = lerp(ptr.x, raw.x, 0.35);
  ptr.y = lerp(ptr.y, raw.y, 0.35);
  const v = { x: ptr.x - prevPtr.x, y: ptr.y - prevPtr.y };
  ptrSpeed = lerp(ptrSpeed, mag(v.x, v.y), 0.2);
  turn = 0;
  const minV = 1.5 * height / 900;
  if (mag(v.x, v.y) > minV) {
    if (mag(prevV.x, prevV.y) > minV) {
      const cross = prevV.x * v.y - prevV.y * v.x, dot = prevV.x * v.x + prevV.y * v.y;
      turn = constrain(atan2(cross, dot), -0.6, 0.6); // + = clockwise on screen
    }
    prevV = v;
  }
}
function usingHand() { return millis() - lastHandTime < 400; }

function drawPointer(alpha = 180) {
  noFill(); stroke(255, 255, 255, alpha); strokeWeight(3);
  circle(ptr.x, ptr.y, 28 * height / 900);
}

// =================== main loop ===================

function draw() {
  updatePointer();
  const t = (millis() - actStart) / 1000;
  try {
    if (act === "destroy") { actDestroy(); }
    else if (act === "void") { actVoid(t); }
    else if (act === "spiral") { actSpiral(); }
    else if (act === "bloom") { actBloom(t); }
    else if (act === "descent") { actDescent(t); }
    else if (act === "rest") { actRest(t); }
  } catch (e) {
    // never let an error freeze the performance: note it and move on
    console.error(e);
    lastError = act + ": " + e.message;
    if (++errorCount > 30) { errorCount = 0; advance(); if (act === "descent") { go("rest"); } }
  }
  if (lastError) { noStroke(); fill(255, 120, 120); textSize(12); textFont("monospace"); textAlign(LEFT, BASELINE); text("error: " + lastError, 12, height - 12); }
  drawVideo();
  drawDebug(t);
}

function go(next) { act = next; actStart = millis(); }

function actDestroy() {
  shown = lerp(shown, damage, 0.05);
  drawDay(pg, shown);
  background(0); blit(pg);
  const fade = constrain(map(shown, 0.8, 1, 0, 1), 0, 1);
  halftone(0, 0.6);
  const textInk = lerpColor(color(30, 50, 110), color(255), fade);
  chatText(textInk, millis() - lastKeyTime < 800 ? 0.3 : 0.12);
  if (prompt.length > 0 || millis() - lastKeyTime < 800) {
    const ts = chatSize();
    fill(red(textInk), green(textInk), blue(textInk), (1 - fade) * 255);
    textSize(ts * 0.7);
    const shownText = prompt.length > 240 ? "…" + prompt.slice(-240) : prompt;
    text(shownText + (frameCount % 60 < 30 ? "_" : " "), ts * 1.2, ts * 1.8 + ts * 0.9, min(width * 0.5, 640), height);
  }
  if (damage >= 1 && shown > 0.995) { stillTime = 0; seedTime = null; go("void"); }
}

function actVoid(t) {
  background(0);
  if (ptrSpeed < 1.2 * height / 900) { stillTime += deltaTime / 1000; } else { stillTime = 0; }
  if (seedTime === null && t >= VOID_MIN_SECONDS && stillTime >= STILL_SECONDS) { seedTime = millis(); }
  if (seedTime !== null) {
    const a = constrain((millis() - seedTime) / 3000, 0, 1);
    cam = targetCam(0, 1); // frame the first square
    drawSpiral(0, 0, a);
    if (a >= 1) { spiralStep = 0; stepProg = 0; holdUntil = 0; factStep = -1; lastGrow = millis(); go("spiral"); }
  }
  halftone(1);
  chatText(color(255), 0.12);
}

function actSpiral() {
  background(0);
  const now = millis();
  const last = FACTS.length - 1;
  if (now >= holdUntil) {
    if (factStep === last) { startBloom(); return; }
    // any circling counts, plus a little credit for just moving
    let gain = abs(turn) / (TURNS_PER_STEP * TWO_PI) + min(ptrSpeed, 20) * 0.00015;
    if (gain > 0.0004) { lastGrow = now; }
    if (now - lastGrow > AUTO_GROW_AFTER * 1000) { gain += deltaTime / 1000 / 3; } // never get stuck
    stepProg = constrain(stepProg + gain, 0, 1);
    if (stepProg >= 1) {
      chime(spiralStep);
      factStep = spiralStep; factStart = now; holdUntil = now + FACT_SECONDS * 1000; lastGrow = now + FACT_SECONDS * 1000;
      if (spiralStep < last) { spiralStep++; stepProg = 0; }
    }
  }
  // while a fact holds, the next square waits at zero
  const growing = now < holdUntil && factStep === spiralStep ? spiralStep : spiralStep;
  const prog = (factStep === spiralStep) ? 1 : stepProg;
  const tc = targetCam(growing, max(prog, 0.15));
  cam.x = lerp(cam.x, tc.x, 0.04); cam.y = lerp(cam.y, tc.y, 0.04); cam.s = lerp(cam.s, tc.s, 0.04);
  drawSpiral(growing, prog, 1);
  halftone(1);
  chatText(color(255), 0.12);
  if (factStep >= 0) {
    const age = (now - factStart) / 1000;
    const a = min(constrain(age / 1, 0, 1), constrain((FACT_SECONDS - age) / 1.2, 0, 1));
    if (a > 0) { drawFact(FACTS[factStep], a); }
  }
  drawPointer(usingHand() ? 200 : 110);
}

// ---------- Fibonacci geometry ----------

function fibSquares(n) {
  const sq = [{ x: 0, y: 0, s: 1, dir: "up" }];
  let bx = 0, by = 0, bw = 1, bh = 1;
  const order = ["right", "down", "left", "up"];
  for (let i = 1; i < n; i++) {
    const dir = order[(i - 1) % 4];
    let x, y, s;
    if (dir === "right") { s = bh; x = bx + bw; y = by; }
    if (dir === "down") { s = bw; x = bx; y = by + bh; }
    if (dir === "left") { s = bh; x = bx - s; y = by; }
    if (dir === "up") { s = bw; x = bx; y = by - s; }
    sq.push({ x, y, s, dir });
    const x0 = min(bx, x), y0 = min(by, y), x1 = max(bx + bw, x + s), y1 = max(by + bh, y + s);
    bx = x0; by = y0; bw = x1 - x0; bh = y1 - y0;
  }
  return sq;
}

function arcPts(q, frac = 1, steps = 40) {
  const { x, y, s, dir } = q;
  let c, a, b;
  if (dir === "right") { c = [x, y + s]; a = [x, y]; b = [x + s, y + s]; }
  if (dir === "down") { c = [x, y]; a = [x + s, y]; b = [x, y + s]; }
  if (dir === "left") { c = [x + s, y]; a = [x + s, y + s]; b = [x, y]; }
  if (dir === "up") { c = [x + s, y + s]; a = [x, y + s]; b = [x + s, y]; }
  const a0 = atan2(a[1] - c[1], a[0] - c[0]);
  let dd = atan2(b[1] - c[1], b[0] - c[0]) - a0;
  if (dd > PI) { dd -= TWO_PI; } if (dd < -PI) { dd += TWO_PI; }
  const pts = [], n = max(1, ceil(steps * frac));
  for (let i = 0; i <= n; i++) { const t = a0 + dd * frac * i / n; pts.push([c[0] + cos(t) * s, c[1] + sin(t) * s]); }
  return pts;
}

function targetCam(k, prog) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i <= k; i++) {
    const q = SQ[i];
    x0 = min(x0, q.x); y0 = min(y0, q.y); x1 = max(x1, q.x + q.s); y1 = max(y1, q.y + q.s);
  }
  const s = min(width * 0.6 / (x1 - x0), height * 0.6 / (y1 - y0));
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, s };
}
function sx(x) { return width / 2 + (x - cam.x) * cam.s; }
function sy(y) { return height / 2 + 10 + (y - cam.y) * cam.s; }

const GREENS = [[60, 110, 80], [70, 130, 85], [90, 150, 90], [110, 160, 95], [130, 170, 100], [90, 140, 120], [70, 120, 130], [60, 110, 140], [80, 100, 150], [100, 90, 150], [120, 100, 140]];

function drawSpiral(k, prog, alpha) {
  for (let i = 0; i <= k; i++) {
    const q = SQ[i], g = GREENS[i % GREENS.length];
    const grow = i < k ? 1 : constrain(prog * 3, 0, 1);
    const S = q.s * cam.s, X = sx(q.x), Y = sy(q.y);
    const cx = X + S / 2, cy = Y + S / 2, s2 = S * grow;
    noStroke(); fill(g[0], g[1], g[2], 70 * alpha * grow); rect(cx - s2 / 2, cy - s2 / 2, s2, s2);
    stroke(g[0] + 60, g[1] + 60, g[2] + 60, 160 * alpha * grow); strokeWeight(2); noFill(); rect(cx - s2 / 2, cy - s2 / 2, s2, s2);
  }
  const pts = [];
  for (let i = 0; i <= k; i++) { arcPts(SQ[i], i < k ? 1 : prog).forEach((p) => pts.push(p)); }
  noFill();
  for (const [w, a] of [[14, 25], [7, 60], [3, 255]]) {
    stroke(210, 255, 190, a * alpha); strokeWeight(w);
    beginShape(); pts.forEach((p) => vertex(sx(p[0]), sy(p[1]))); endShape();
  }
  if (k === 0 && prog === 0) {
    // the seed: a glowing square
    noStroke();
    const S = CELL * 4, X = sx(0.5), Y = sy(0.5);
    for (let r = S * 2.5; r > S / 2; r -= 4) { fill(150, 230, 170, 6 * alpha); rect(X - r, Y - r, r * 2, r * 2); }
    fill(190, 255, 200, 255 * alpha); rect(X - S / 2, Y - S / 2, S, S);
  }
}

// =================== bloom: murmuration ===================

function startBloom() {
  // seed the flock from the spiral itself
  const src = [];
  const k = FACTS.length - 1;
  for (let i = 0; i <= k; i++) {
    arcPts(SQ[i], 1, 120).forEach((p) => src.push([sx(p[0]), sy(p[1])]));
    const q = SQ[i], S = q.s * cam.s, X = sx(q.x), Y = sy(q.y);
    for (let j = 0; j < 60; j++) { const u = random(); src.push(random([[X + u * S, Y], [X + S, Y + u * S], [X + u * S, Y + S], [X, Y + u * S]])); }
  }
  boids = [];
  for (let i = 0; i < FLOCK_SIZE; i++) {
    const p = random(src), a = random(TWO_PI);
    boids.push({ x: p[0] + random(-18, 18), y: p[1] + random(-18, 18), vx: cos(a) * 0.5, vy: sin(a) * 0.5 - 0.6, alive: true });
  }
  bloomStart = millis();
  startWhoosh();
  go("bloom");
}

function flockStep(tB, mode, tD) {
  const k = height / 900;
  const perc = 42 * k, sep = 11 * k, cell = perc;
  const cols = ceil(width / cell) + 2, rows = ceil(height / cell) + 2;
  const grid = new Map();
  for (let i = 0; i < boids.length; i++) {
    const b = boids[i]; if (!b.alive) { continue; }
    const key = (floor(b.x / cell) + 1) + (floor(b.y / cell) + 1) * cols;
    let arr = grid.get(key); if (!arr) { grid.set(key, (arr = [])); } arr.push(i);
  }
  const w = constrain(map(tB, 0, 5, 0.05, 1), 0, 1);
  const horizon = toScreenY(124);
  const cxW = width * (0.5 + (noise(tB * 0.05) - 0.5) * 0.6), cyW = height * 0.18 + (horizon - height * 0.18) * 0.45 * noise(tB * 0.05, 9) + height * 0.08;
  const maxS = (mode === "descent" ? 4.8 : 4.2) * k, minS = 1.8 * k;
  const R = { x: toScreenX(120), y: toScreenY(143) };
  let fleeing = 0;
  for (let i = 0; i < boids.length; i++) {
    const b = boids[i]; if (!b.alive) { continue; }
    const gx = floor(b.x / cell) + 1, gy = floor(b.y / cell) + 1;
    let n = 0, avx = 0, avy = 0, cx = 0, cy = 0, sx_ = 0, sy_ = 0;
    for (let ox = -1; ox <= 1; ox++) { for (let oy = -1; oy <= 1; oy++) {
      const arr = grid.get(gx + ox + (gy + oy) * cols); if (!arr) { continue; }
      for (const j of arr) {
        if (j === i) { continue; }
        const o = boids[j], dx = o.x - b.x, dy = o.y - b.y, d2 = dx * dx + dy * dy;
        if (d2 > perc * perc) { continue; }
        n++; avx += o.vx; avy += o.vy; cx += o.x; cy += o.y;
        if (d2 < sep * sep && d2 > 0) { const d = sqrt(d2); sx_ -= dx / d * (sep - d) / sep; sy_ -= dy / d * (sep - d) / sep; }
      }
    } }
    let ax = 0, ay = 0;
    if (n > 0) {
      ax += (avx / n - b.vx) * 0.11 * w; ay += (avy / n - b.vy) * 0.11 * w;
      ax += (cx / n - b.x) * 0.0022 * w; ay += (cy / n - b.y) * 0.0022 * w;
    }
    ax += sx_ * 0.35; ay += sy_ * 0.35;
    if (mode === "bloom") {
      ax += (cxW - b.x) * 0.00012 * w; ay += (cyW - b.y) * 0.00012 * w;
      const m = 40 * k;
      if (b.x < m) { ax += 0.25 * k; } if (b.x > width - m) { ax -= 0.25 * k; }
      if (b.y < m) { ay += 0.25 * k; } if (b.y > horizon - 30 * k) { ay -= 0.35 * k; }
      if (tB < 4) { ay -= 0.04 * k; } // lift off
    } else {
      // finale: the flock draws a loose golden spiral in the sky, holds it, then peels off the screen
      const C = { x: width * 0.5, y: height * 0.34 }, rMax = min(width * 0.34, height * 0.3);
      const GB = 0.3063, TH = 3.6 * PI, spin = tD * 0.22;          // golden spiral: r grows by φ every quarter turn
      const th = b.su * TH, r = rMax * exp(GB * (th - TH)) + 3 * k;
      const loose = (0.35 + b.su) * k;                               // arms get wider toward the outside
      const wob = 20 * loose * (noise(b.su * 6, tD * 0.25, 3) - 0.5), wob2 = 20 * loose * (noise(b.su * 6 + 50, tD * 0.25) - 0.5);
      const tx = C.x + cos(th + spin) * r + b.jx * loose + wob, ty = C.y + sin(th + spin) * r + b.jy * loose + wob2;
      if (tD < b.jt) {
        // still murmurating until it's this bird's turn to join
        ax += (C.x - b.x) * 0.0004 * k; ay += (C.y - b.y) * 0.0004 * k;
        const m = 40 * k;
        if (b.y > horizon - 30 * k) { ay -= 0.35 * k; }
        if (b.x < m) { ax += 0.25 * k; } if (b.x > width - m) { ax -= 0.25 * k; }
        if (b.y < m) { ay += 0.25 * k; }
      } else if (tD < b.rt) {
        // stream in along a curving path (the same swoop they leave with)
        const dx = tx - b.x, dy = ty - b.y, d = max(1, sqrt(dx * dx + dy * dy));
        const curve = 0.8 * constrain((d - 20 * k) / (220 * k), 0, 1), ca = cos(curve), sa = sin(curve);
        const sp = min(d * 0.14, 7 * k);
        const ux = dx / d, uy = dy / d;
        b.vx = lerp(b.vx, (ux * ca - uy * sa) * sp, 0.12);
        b.vy = lerp(b.vy, (ux * sa + uy * ca) * sp, 0.12);
        b.x += b.vx; b.y += b.vy;
        continue;
      } else {
        // released: fly off along the spiral's curve, faster and faster
        const ox = b.x - C.x, oy = b.y - C.y, d = max(1, sqrt(ox * ox + oy * oy));
        const sp = (2 + (tD - b.rt) * 3) * k;
        b.vx = lerp(b.vx, (ox / d * 0.8 - oy / d * 0.6) * sp, 0.08);
        b.vy = lerp(b.vy, (oy / d * 0.8 + ox / d * 0.6) * sp, 0.08);
        if (b.x < -40 || b.x > width + 40 || b.y < -40 || b.y > height + 40) { b.alive = false; }
        b.x += b.vx; b.y += b.vy;
        continue;
      }
    }
    // the falcon
    const fdx = b.x - ptr.x, fdy = b.y - ptr.y, fd = sqrt(fdx * fdx + fdy * fdy), fr = 150 * k;
    if (mode === "bloom" && fd < fr && fd > 0) { ax += fdx / fd * (fr - fd) / fr * 1.1 * k; ay += fdy / fd * (fr - fd) / fr * 1.1 * k; fleeing++; }
    ax += random(-0.04, 0.04) * k; ay += random(-0.04, 0.04) * k;
    const mf = (fd < fr && mode === "bloom" ? 1.2 : 0.22) * k, am = sqrt(ax * ax + ay * ay);
    if (am > mf) { ax *= mf / am; ay *= mf / am; }
    b.vx += ax; b.vy += ay;
    const sp = sqrt(b.vx * b.vx + b.vy * b.vy);
    const lim = tB < 3 ? maxS * 0.5 : maxS;
    if (sp > lim) { b.vx *= lim / sp; b.vy *= lim / sp; }
    else if (sp < minS && tB > 3) { b.vx *= minS / max(sp, 0.01); b.vy *= minS / max(sp, 0.01); }
    b.x += b.vx; b.y += b.vy;
  }
  fleeFrac = fleeing / max(1, boids.length);
  setWhoosh(fleeFrac);
}

function drawBoids(tB) {
  const c = mixRGB(VOID_INK, DUSK_INK, constrain(map(tB, 2, 8, 0, 1), 0, 1));
  stroke(c[0], c[1], c[2]); strokeWeight(max(1.5, CELL * 0.24)); noFill();
  const seen = new Set();
  for (const b of boids) {
    if (!b.alive) { continue; }
    const key = floor(b.x / CELL) + "," + floor(b.y / CELL);
    if (seen.has(key)) { continue; }
    seen.add(key); cellX(b.x, b.y);
  }
  noStroke();
}

function actBloom(t) {
  background(0);
  regrow = min(1, regrow + deltaTime / 1000 / REGROW_SECONDS * (1 + REGROW_PLAY_BOOST * min(1, fleeFrac * 5)));
  duskScene(constrain(map(t, 1, 9, 0, 1), 0, 1) * 255);
  const sa = constrain(1 - t / 3, 0, 1);
  if (sa > 0) { drawSpiral(FACTS.length - 1, 1, sa); }
  halftone(1 - constrain(map(t, 1, 8, 0, 1), 0, 1), 0.6);
  flockStep(t, "bloom", 0);
  drawBoids(t);
  chatText(color(255, 255, 255, map(constrain(t, 0, 6), 0, 6, 255, 110)), 0.12, 0);
  drawPointer(usingHand() ? 130 : 70);
  if (t > MURM_SECONDS) { startDescent(); }
}

function startDescent() {
  // each swallow gets a spot along the spiral; the outer tail lets go first
  const n = boids.length;
  boids.forEach((b, i) => {
    b.su = (i + 0.5) / n;
    b.jx = randomGaussian() * 8; b.jy = randomGaussian() * 8;
    b.jt = b.su * SPIRAL_FORM * 0.6 + random(0, 0.8);               // the center fills first, then the arms grow outward
    b.rt = SPIRAL_FORM + SPIRAL_HOLD + (1 - b.su) * SPIRAL_SCATTER * 0.6 + random(0, SPIRAL_SCATTER * 0.4);
  });
  descentStart = millis();
  go("descent");
}

function actDescent(t) {
  regrow = min(1, regrow + deltaTime / 1000 / REGROW_SECONDS);
  background(0); duskScene();
  halftone(0, 0.6);
  flockStep(MURM_SECONDS + t, "descent", t);
  drawBoids(99);
  chatText(color(255, 255, 255, 110), 0.12, 0);
  if (boids.every((b) => !b.alive) || t > SPIRAL_FORM + SPIRAL_HOLD + SPIRAL_SCATTER + 8) { setWhoosh(0); go("rest"); }
}

function actRest(t) {
  regrow = min(1, regrow + deltaTime / 1000 / 40); // keeps growing in the quiet
  background(0); duskScene();
  halftone(0, 0.6);
  // a few late swallows drifting home
  const k = height / 900;
  stroke(DUSK_INK[0], DUSK_INK[1], DUSK_INK[2]); strokeWeight(max(2, 3 * k));
  for (let i = 0; i < 6; i++) {
    const x = (width * (0.35 + i * 0.07) + t * 12 * (1 + i * 0.1)) % (width + 40) - 20, y = height * (0.38 + ((i * 13) % 30) / 180) + sin(t * 0.8 + i) * 6;
    const fl = sin(t * 7 + i) > 0 ? -1 : 1, u = 7 * k;
    line(x - u, y + fl * u * 0.5, x, y); line(x, y, x + u, y + fl * u * 0.5);
  }
  const a = constrain(map(t, 2, 6, 0, 1), 0, 1);
  chatText(color(255, 255, 255, map(a, 0, 1, 110, 235)), 0.12, a);
}

// =================== text ===================

function chatSize() { return constrain(width * 0.022, 16, 30); }
function chatText(ink, speed, dotsAlpha = 1) {
  const ts = chatSize(), x0 = ts * 1.2, y0 = ts * 1.8;
  textFont("monospace"); textSize(ts); textAlign(LEFT, BASELINE); noStroke();
  fill(ink); text("hey chat", x0, y0);
  const dx = x0 + textWidth("hey chat") + ts * 0.35;
  for (let i = 0; i < 3; i++) {
    const a = map(sin(frameCount * speed - i * 0.9), -1, 1, 60, 255) * dotsAlpha * alpha(ink) / 255;
    fill(red(ink), green(ink), blue(ink), a); circle(dx + i * ts * 0.45, y0 - ts * 0.25, ts * 0.22);
  }
}

function drawFact([num, line], a) {
  const ts = chatSize() * 0.8, x0 = chatSize() * 1.2, boxW = min(width * 0.55, 760);
  textFont("monospace"); textAlign(LEFT, BOTTOM); noStroke();
  textSize(ts); textLeading(ts * 1.35);
  const lines = ceil(textWidth(line) / boxW) + 1;
  const yb = height - ts * 1.4;
  fill(0, 0, 0, 150 * a); rect(x0 - 14, yb - ts * 1.35 * (lines + 1) - 10, boxW + 28, ts * 1.35 * (lines + 1) + 24, 6);
  fill(255, 255, 255, 130 * a); textSize(ts * 0.8); text(num + " —", x0, yb - ts * 1.35 * lines - ts * 0.35);
  fill(255, 255, 255, 255 * a); textSize(ts); textAlign(LEFT, TOP);
  text(line, x0, yb - ts * 1.35 * lines, boxW, ts * 1.35 * lines + 4);
  textAlign(LEFT, BASELINE);
}

// =================== sound (plain Web Audio, no library) ===================

function audio() {
  if (!SOUND_ON) { return null; }
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
  if (actx.state === "suspended") { actx.resume(); }
  return actx;
}
const PENTA = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
function chime(i) {
  const ac = audio(); if (!ac) { return; }
  const t0 = ac.currentTime;
  [[PENTA[i % PENTA.length], 0.18], [PENTA[i % PENTA.length] * 1.5, 0.06]].forEach(([f, v]) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = "sine"; o.frequency.value = f;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(v, t0 + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3);
    o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + 3.1);
  });
}
function startWhoosh() {
  const ac = audio(); if (!ac || whooshGain) { return; }
  const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) { data[i] = Math.random() * 2 - 1; }
  const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
  const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 700;
  whooshGain = ac.createGain(); whooshGain.gain.value = 0;
  src.connect(lp).connect(whooshGain).connect(ac.destination); src.start();
}
function setWhoosh(v) {
  if (!whooshGain || !actx) { return; }
  whooshGain.gain.setTargetAtTime(constrain(0.03 + v * 1.2, 0, 0.35) * (act === "rest" ? 0 : 1), actx.currentTime, 0.3);
}

// =================== performer tools ===================

function drawVideo() {
  if (!showVideo || !video) { return; }
  const w = 240, h = 180, x = width - w - 16, y = height - h - 16;
  image(video, x, y, w, h);
  noFill(); stroke(255); strokeWeight(1); rect(x, y, w, h);
  noStroke(); fill(usingHand() ? color(120, 255, 140) : color(255, 120, 120));
  textSize(12); textFont("monospace"); text(usingHand() ? "hand tracked" : "no hand (mouse)", x + 6, y + 16);
}

function drawDebug(t) {
  if (!showDebug) { return; }
  const total = perfStart ? (millis() - perfStart) / 1000 : 0;
  const fmt = (s) => floor(s / 60) + ":" + nf(floor(s % 60), 2);
  const lines = [`act: ${act}  (${fmt(t)})`, `total: ${fmt(total)}`, `input: ${usingHand() ? "hand" : "mouse"}`];
  if (act === "spiral") { lines.push(`square ${spiralStep + 1}/${FACTS.length}  ${nf(stepProg * 100, 0, 0)}%`); }
  if (act === "void") { lines.push(`still: ${nf(stillTime, 0, 1)}s`); }
  if (act === "bloom" || act === "descent" || act === "rest") { lines.push(`regrowth: ${nf(regrow * 100, 0, 0)}%`); }
  textFont("monospace"); textSize(14); noStroke();
  fill(0, 160); rect(width - 270, 12, 258, 22 + lines.length * 18, 4);
  fill(120, 255, 160); lines.forEach((l, i) => text(l, width - 258, 32 + i * 18));
}

// =================== input ===================

function keyTyped() {
  if (key === "Enter" || key.length !== 1) { return false; }
  audio();
  if (act !== "destroy") { return false; }
  if (!perfStart) { perfStart = millis(); }
  prompt += key;
  damage = min(1, damage + DAMAGE_PER_KEY);
  lastKeyTime = millis();
  const active = buildings.filter((b) => b.active);
  if (active.length) { puff(random(active), true); }
  return false;
}

function keyPressed() {
  audio();
  if (key === "ArrowRight" || keyCode === 39) { advance(); return false; }
  if (key === "ArrowDown" || keyCode === 40) { showDebug = !showDebug; return false; }
  if (key === "ArrowUp" || keyCode === 38) { showVideo = !showVideo; return false; }
  if (key === "Escape" || keyCode === 27) { resetAll(); return false; }
  if (act !== "destroy") { return; }
  if (key === "Backspace" || keyCode === 8) { prompt = prompt.slice(0, -1); lastKeyTime = millis(); return false; }
  if (key === "Enter" || keyCode === 13) {
    if (!perfStart) { perfStart = millis(); }
    prompt = ""; damage = min(1, damage + DAMAGE_PER_SEND); lastKeyTime = millis();
    for (const b of buildings) { if (b.active) { for (let i = 0; i < 4; i++) { puff(b, true); } } }
    return false;
  }
}

// hidden skip for live performance
function advance() {
  if (act === "destroy") { damage = 1; shown = 1; }
  else if (act === "void") { if (seedTime === null) { seedTime = millis(); } }
  else if (act === "spiral") { if (millis() >= holdUntil) { stepProg = 1; } else { holdUntil = millis(); } }
  else if (act === "bloom") { startDescent(); }
  else if (act === "descent") { boids.forEach((b) => (b.alive = false)); }
}

function mousePressed() { audio(); }
function doubleClicked() { resetAll(); return false; }

function resetAll() {
  damage = 0; shown = 0; prompt = ""; perfStart = null;
  seedTime = null; spiralStep = 0; stepProg = 0; holdUntil = 0; factStep = -1;
  boids = []; setWhoosh(0); regrow = 0;
  buildWorld();
  go("destroy");
}

function windowResized() { resizeCanvas(windowWidth, windowHeight); CELL = max(4, round(width / CELLS_ACROSS)); }