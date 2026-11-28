/*! lanes-kit 0.1.0 | MIT | Kevin Rajan. Bundles thinking-orbs/engine (MIT, Jakub Antalik). */

// node_modules/thinking-orbs/dist/index-B8WsUNf5.js
function lerp(a, b, f) {
  return a + (b - a) * f;
}
function frac(x) {
  return x - Math.floor(x);
}
function vnoise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let fx = x - xi;
  let fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hashD(xi, yi);
  const b = hashD(xi + 1, yi);
  const c = hashD(xi, yi + 1);
  const d = hashD(xi + 1, yi + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
function hashD(a, b) {
  const h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return h - Math.floor(h);
}
function fibDir(i, n3) {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const y = 1 - 2 * (i + 0.5) / n3;
  const rad = Math.sqrt(1 - y * y);
  const a = i * golden;
  return [rad * Math.cos(a), y, rad * Math.sin(a)];
}
function angleDelta(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}
function makeProj(yaw, tilt, cx, cy, scale) {
  const st = Math.sin(tilt);
  const ct = Math.cos(tilt);
  const sy = Math.sin(yaw);
  const cyw = Math.cos(yaw);
  return (x, y, z) => {
    const x1 = x * cyw + z * sy;
    const z1 = -x * sy + z * cyw;
    const y1 = y * ct - z1 * st;
    const z2 = y * st + z1 * ct;
    return [cx + x1 * scale, cy - y1 * scale, z2];
  };
}
function inkColor(w, alpha, dark, tint) {
  if (!tint) {
    const g = Math.round((dark ? 1 - w : w) * 255);
    return `rgba(${g},${g},${g},${alpha})`;
  }
  const ramp = (c) => Math.round(dark ? c * (1 - w) : c + (255 - c) * w);
  return `rgba(${ramp(tint.r)},${ramp(tint.g)},${ramp(tint.b)},${alpha})`;
}
function paint(ctx, dots, dark, rMin = 0.3, tint) {
  for (const d of dots) {
    const alpha = d.a ?? 1;
    const w = Math.min(1, Math.max(0, d.white));
    ctx.fillStyle = inkColor(w, alpha, dark, tint);
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
}
function paintLines(ctx, lines, dark, tint) {
  for (const l of lines) {
    const alpha = l.a ?? 1;
    const w = Math.min(1, Math.max(0, l.white));
    ctx.strokeStyle = inkColor(w, alpha, dark, tint);
    ctx.lineWidth = l.w;
    ctx.beginPath();
    ctx.moveTo(l.x1, l.y1);
    ctx.lineTo(l.x2, l.y2);
    ctx.stroke();
  }
}
function finalizeFrame(dots, lines, rMin = 0.3) {
  const visible = [];
  for (const d of dots) {
    if ((d.a ?? 1) < 0.02) continue;
    d.r = Math.max(rMin, d.r);
    visible.push(d);
  }
  visible.sort((a, b) => a.z - b.z);
  return { dots: visible, lines: lines.filter((l) => (l.a ?? 1) >= 0.02) };
}
function paintFrame(ctx, frame, dark, tint) {
  if (frame.lines.length) paintLines(ctx, frame.lines, dark, tint);
  paint(ctx, frame.dots, dark, 0.3, tint);
}
function radiusScale(size, pow) {
  return (size / 300) ** pow;
}
var COUNT_PAIRS = [
  ["latRings", "lonDensity"],
  ["rings", "lonDensity"],
  ["lanes", "segs"]
];
var COUNT_KEYS = ["orbitN", "ghostN", "nodeN", "strandN", "signals"];
var ICON_DENSITY_KEYS = ["iconD"];
var RADIUS_KEYS = [
  "rBase",
  "rDepth",
  "rActive",
  "rDot",
  "ghostR",
  "partR",
  "partRDepth",
  "nodeR",
  "nodeRDepth"
];
function scaleCounts(opts, scale) {
  const out = { ...opts };
  const done = /* @__PURE__ */ new Set();
  const rt = Math.sqrt(scale);
  for (const [a, b] of COUNT_PAIRS) {
    const va = out[a];
    const vb = out[b];
    if (va != null && vb != null && !done.has(a) && !done.has(b)) {
      out[a] = Math.max(2, Math.round(va * rt));
      out[b] = Math.max(2, Math.round(vb * rt));
      done.add(a);
      done.add(b);
    }
  }
  for (const k of COUNT_KEYS) {
    const v = out[k];
    if (v != null && v !== 0 && !done.has(k)) out[k] = Math.max(1, Math.round(v * scale));
  }
  for (const k of ICON_DENSITY_KEYS) {
    const v = out[k];
    if (v != null) out[k] = Math.max(0.02, v * scale);
  }
  return out;
}
function scaleRadii(opts, scale) {
  const out = { ...opts };
  for (const k of RADIUS_KEYS) {
    const v = out[k];
    if (v != null) out[k] = v * scale;
  }
  out.rSizeMul = (out.rSizeMul ?? 1) * scale;
  return out;
}
var BASE_PROFILES = {
  globe: {
    latRings: 17,
    lonDensity: 44,
    rBase: 0.6,
    rDepth: 1.7,
    rBoost: 1,
    inkFar: 0.62,
    inkSpan: 0.54,
    rsPow: 0.6,
    rMin: 0.3
  },
  orbits: {
    orbitN: 12,
    ghostN: 40,
    ghostR: 0.9,
    ghostA: 0.5,
    particles: 3,
    partR: 1.2,
    partRDepth: 1.6,
    rsPow: 0.6,
    rMin: 0.3
  },
  rubik: {
    latRings: 15,
    lonDensity: 40,
    moveCount: 14,
    rBase: 0.6,
    rDepth: 1.7,
    rActive: 0.3,
    inkFar: 0.62,
    inkSpan: 0.54,
    rsPow: 0.6,
    rMin: 0.3
  },
  wave: {
    rings: 15,
    lonDensity: 40,
    rBase: 0.6,
    rDepth: 1.7,
    rsPow: 0.6,
    rMin: 0.3
  },
  web: {
    nodeN: 30,
    thr: 0.72,
    signals: 5,
    nodeR: 1.4,
    nodeRDepth: 1.8,
    lineW: 0.8,
    rsPow: 0.6,
    rMin: 0.3
  },
  braid: {
    strandN: 52,
    turns: 3,
    ghostN: 150,
    rBase: 1.2,
    rDepth: 1.8,
    rsPow: 0.6,
    rMin: 0.3
  },
  ribbon: {
    lanes: 5,
    segs: 88,
    ghostN: 150,
    rBase: 1.1,
    rDepth: 1.7,
    rsPow: 0.6,
    rMin: 0.3
  },
  // ring shares ribbon's painter; faceOn cancels the camera tilt and moves
  // the undulation onto the radius, and there is no ghost sphere behind it
  ring: {
    lanes: 5,
    segs: 88,
    ghostN: 0,
    faceOn: 1,
    rBase: 1.1,
    rDepth: 1.7,
    rsPow: 0.6,
    rMin: 0.3
  },
  morph: {
    rDot: 0.021,
    iconD: 1,
    rMin: 0.25
  }
};
var frameBraid = (size, t, o) => {
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2 * 0.76;
  const pt = makeProj(t * 0.4, 0.3, cx, cy, 1);
  const rs = radiusScale(size, o.rsPow ?? 0.6);
  const dots = [];
  const ghostN = o.ghostN ?? 150;
  for (let i = 0; i < ghostN; i++) {
    const d = fibDir(i, ghostN);
    const [px, py, z] = pt(d[0] * R, d[1] * R, d[2] * R);
    const depth = (z / R + 1) / 2;
    dots.push({ x: px, y: py, z, r: 0.8 * rs, white: 0.78, a: 0.1 + 0.22 * depth });
  }
  const strandN = o.strandN ?? 52;
  const turns = o.turns ?? 3;
  for (let s = 0; s < 3; s++) {
    const phase = s / 3 * 2 * Math.PI;
    for (let i = 0; i < strandN; i++) {
      const u = (frac(i / strandN + t * 0.045) * 2 - 1) * 0.96;
      const surf = Math.sqrt(Math.max(0, 1 - u * u));
      const endFade = Math.min(1, (1 - Math.abs(u)) / 0.1);
      const a = u * Math.PI * turns + phase;
      const weave = 1 + 0.075 * Math.sin(u * Math.PI * turns * 2 + phase * 2 + t * 0.8);
      const rr = surf * R * weave;
      const [px, py, zr] = pt(Math.cos(a) * rr, u * R * weave, Math.sin(a) * rr);
      const depth = (zr / R + 1) / 2;
      dots.push({
        x: px,
        y: py,
        z: zr,
        r: ((o.rBase ?? 1.2) + (o.rDepth ?? 1.8) * depth) * rs,
        white: 0.55 - 0.45 * depth,
        a: endFade * (0.45 + 0.55 * depth)
      });
    }
  }
  return finalizeFrame(dots, [], o.rMin);
};
function solveCycle(time, count, slotDur, rest) {
  const cyc = 2 * count * slotDur + rest;
  const tc = time % cyc;
  const amount = new Array(count).fill(0);
  let active = -1;
  if (tc < 2 * count * slotDur) {
    const slot = Math.floor(tc / slotDur);
    const p = (tc - slot * slotDur) / slotDur;
    const cl = Math.min(1, p / 0.7);
    const ep = 1 - (1 - cl) ** 3;
    if (slot < count) {
      for (let i = 0; i < slot; i++) amount[i] = 1;
      amount[slot] = ep;
      active = slot;
    } else {
      const u = 2 * count - 1 - slot;
      for (let i = 0; i < u; i++) amount[i] = 1;
      amount[u] = 1 - ep;
      active = u;
    }
  }
  return { amount, active };
}
function applyMoves(pt3, moves, sc) {
  let [x, y, z] = pt3;
  let inActive = false;
  for (let i = 0; i < moves.length; i++) {
    if (sc.amount[i] <= 0) continue;
    const mv = moves[i];
    const coord = mv.axis === 0 ? x : mv.axis === 1 ? y : z;
    if (coord < mv.lo || coord >= mv.hi) continue;
    if (i === sc.active) inActive = true;
    const a = mv.ang * sc.amount[i];
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    if (mv.axis === 0) {
      const y2 = y * ca - z * sa;
      z = y * sa + z * ca;
      y = y2;
    } else if (mv.axis === 1) {
      const x2 = x * ca + z * sa;
      z = -x * sa + z * ca;
      x = x2;
    } else {
      const x2 = x * ca - y * sa;
      y = x * sa + y * ca;
      x = x2;
    }
  }
  return [x, y, z, inActive];
}
function makeMoves(count) {
  const moves = [];
  for (let i = 0; i < count; i++) {
    const axis = Math.min(2, Math.floor(hashD(i, 2.3) * 3));
    const lo = -1 + 0.5 * Math.min(3, Math.floor(hashD(i, 5.9) * 4));
    const dir = hashD(i, 7.7) < 0.5 ? 1 : -1;
    moves.push({ axis, lo, hi: lo + 0.5, ang: dir * Math.PI / 2 });
  }
  return moves;
}
var frameGlobe = (size, t, o) => {
  const spin = 0.5;
  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2 * 0.82;
  const tilt = 0.4 + 0.06 * Math.sin(t * 0.35);
  const pt = makeProj(t * spin, tilt, cx, cy, radius);
  const scan = t * (spin + (1.7 - spin) * (o.scanMul ?? 1));
  const rs = radiusScale(size, o.rsPow ?? 0.6);
  const dimBase = o.dimBase ?? 1;
  const dots = [];
  const latRings = o.latRings ?? 17;
  const lonDensity = o.lonDensity ?? 44;
  for (let li = 0; li <= latRings; li++) {
    const lat = -Math.PI / 2 + li / latRings * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);
    const lonCount = Math.max(1, Math.round(Math.abs(cosLat) * lonDensity));
    for (let lj = 0; lj < lonCount; lj++) {
      const lon = lj / lonCount * 2 * Math.PI;
      const [px, py, z] = pt(cosLat * Math.cos(lon), sinLat, cosLat * Math.sin(lon));
      const depth = (z + 1) / 2;
      const d = angleDelta(lon + t * spin, scan);
      const boost = Math.exp(-(d * d) / 0.18) * Math.max(0, z);
      dots.push({
        x: px,
        y: py,
        z,
        r: ((o.rBase ?? 0.6) + (o.rDepth ?? 1.7) * depth + (o.rBoost ?? 1) * boost) * rs,
        white: (o.inkFar ?? 0.62) - (o.inkSpan ?? 0.54) * depth,
        // dimBase < 1 fades un-scanned dots so the meridian reads clearly
        a: dimBase + (1 - dimBase) * Math.min(1, boost)
      });
    }
  }
  return finalizeFrame(dots, [], o.rMin);
};
var frameRubik = (size, t, o) => {
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2 * 0.82;
  const pt = makeProj(t * 0.55, 0.35 + 0.1 * Math.sin(t * 0.9), cx, cy, R);
  const rs = radiusScale(size, o.rsPow ?? 0.6);
  const moveCount = o.moveCount ?? 14;
  const moves = makeMoves(moveCount);
  const sc = solveCycle(t, moveCount, 0.42, 1.2);
  const dots = [];
  const latRings = o.latRings ?? 15;
  const lonDensity = o.lonDensity ?? 40;
  for (let li = 0; li <= latRings; li++) {
    const lat = -Math.PI / 2 + li / latRings * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);
    const lonCount = Math.max(1, Math.round(Math.abs(cosLat) * lonDensity));
    for (let lj = 0; lj < lonCount; lj++) {
      const lon = lj / lonCount * 2 * Math.PI;
      const [x, y, z, inActive] = applyMoves([cosLat * Math.cos(lon), sinLat, cosLat * Math.sin(lon)], moves, sc);
      const [px, py, zr] = pt(x, y, z);
      const depth = (zr + 1) / 2;
      dots.push({
        x: px,
        y: py,
        z: zr,
        r: ((o.rBase ?? 0.6) + (o.rDepth ?? 1.7) * depth + (inActive ? o.rActive ?? 0.3 : 0)) * rs,
        white: (o.inkFar ?? 0.62) - (o.inkSpan ?? 0.54) * depth - (inActive ? 0.14 : 0)
      });
    }
  }
  return finalizeFrame(dots, [], o.rMin);
};
var frameWave = (size, t, o) => {
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2 * 0.874;
  const pt = makeProj(t * 0.18, 0.38, cx, cy, 1);
  const rs = radiusScale(size, o.rsPow ?? 0.6);
  const dots = [];
  const rings = o.rings ?? 15;
  const lonDensity = o.lonDensity ?? 40;
  for (let ri = 0; ri <= rings; ri++) {
    const lat = -Math.PI / 2 + ri / rings * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);
    const w = 0.62 * Math.sin(t * 2.1 - ri * 0.52) + 0.38 * Math.sin(t * 1.27 + ri * 0.83);
    const rr = R * (0.88 + 0.105 * w);
    const lonCount = Math.max(1, Math.round(Math.abs(cosLat) * lonDensity));
    for (let lj = 0; lj < lonCount; lj++) {
      const lon = lj / lonCount * 2 * Math.PI;
      const [px, py, z] = pt(cosLat * Math.cos(lon) * rr, sinLat * rr, cosLat * Math.sin(lon) * rr);
      const depth = (z / R + 1) / 2;
      const crest = Math.max(0, w);
      dots.push({
        x: px,
        y: py,
        z,
        r: ((o.rBase ?? 0.6) + (o.rDepth ?? 1.7) * depth) * (1 + 0.4 * crest) * rs,
        white: 0.66 - 0.56 * depth - 0.1 * crest
      });
    }
  }
  return finalizeFrame(dots, [], o.rMin);
};
function smoothE(x) {
  return x * x * (3 - 2 * x);
}
function polyPath(verts) {
  const V = verts.length;
  const L = [];
  let total = 0;
  for (let i = 0; i < V; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % V];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    L.push(l);
    total += l;
  }
  return (f) => {
    let target = f * total;
    let i = 0;
    while (target > L[i] && i < V - 1) {
      target -= L[i];
      i++;
    }
    const a = verts[i];
    const b = verts[(i + 1) % V];
    const ff = L[i] ? Math.min(1, target / L[i]) : 0;
    return [a[0] + (b[0] - a[0]) * ff, a[1] + (b[1] - a[1]) * ff];
  };
}
var CIRCLE = (f) => {
  const a = -Math.PI / 2 + f * 2 * Math.PI;
  return [Math.cos(a) * 0.24, Math.sin(a) * 0.24];
};
var TRIANGLE = polyPath([
  [0, -0.26],
  [0.24, 0.16],
  [-0.24, 0.16]
]);
var SQUARE = polyPath([
  [0, -0.2],
  [0.2, -0.2],
  [0.2, 0.2],
  [-0.2, 0.2],
  [-0.2, -0.2]
]);
var CYCLE = [CIRCLE, TRIANGLE, SQUARE];
function morphN(d) {
  return Math.max(6, Math.round(34 * d));
}
var HOLD = 1.4;
var MORPH = 0.9;
var SEG = HOLD + MORPH;
var frameMorph = (size, t, o) => {
  const K = CYCLE.length;
  const tc = t % (SEG * K);
  const held = o.shape != null && o.shape >= 0 && o.shape < K ? Math.floor(o.shape) : -1;
  const k = held >= 0 ? held : Math.floor(tc / SEG);
  const local = held >= 0 ? t % SEG : tc - k * SEG;
  const m = held >= 0 ? 0 : local > HOLD ? smoothE((local - HOLD) / MORPH) : 0;
  const sprd = o.spread ?? 1;
  const pA = CYCLE[k];
  const pB = held >= 0 ? pA : CYCLE[(k + 1) % K];
  const M = 160;
  const pts = [];
  for (let i = 0; i < M; i++) {
    const f = i / M;
    const a = pA(f);
    const b = pB(f);
    pts.push([(a[0] + (b[0] - a[0]) * m) * sprd, (a[1] + (b[1] - a[1]) * m) * sprd]);
  }
  const L = [];
  let total = 0;
  for (let i = 0; i < M; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % M];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    L.push(l);
    total += l;
  }
  const n3 = morphN(o.iconD ?? 1);
  const re = (o.rDot ?? 0.021) * 1.35 * sprd;
  const pulse = 1 + 0.02 * Math.sin(local * 3.1);
  const dots = [];
  const c2 = size / 2;
  let seg = 0;
  let acc = 0;
  for (let k2 = 0; k2 < n3; k2++) {
    const target = k2 / n3 * total;
    while (acc + L[seg] < target && seg < M - 1) {
      acc += L[seg];
      seg++;
    }
    const a = pts[seg];
    const b = pts[(seg + 1) % M];
    const f = L[seg] ? Math.min(1, (target - acc) / L[seg]) : 0;
    const x = (a[0] + (b[0] - a[0]) * f) * pulse;
    const y = (a[1] + (b[1] - a[1]) * f) * pulse;
    dots.push({
      x: c2 + x * size,
      y: c2 + y * size,
      z: 0,
      r: Math.max(0.35, re * size),
      white: 0.1
    });
  }
  return finalizeFrame(dots, [], o.rMin);
};
var frameOrbits = (size, t, o) => {
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2 * 0.82;
  const pt = makeProj(t * 0.12, 0.3, cx, cy, 1);
  const rs = radiusScale(size, o.rsPow ?? 0.6);
  const dots = [];
  const orbitN = o.orbitN ?? 12;
  const ghostN = o.ghostN ?? 40;
  const particles = o.particles ?? 3;
  for (let orb = 0; orb < orbitN; orb++) {
    const h1 = hashD(orb, 1.7);
    const h2 = hashD(orb, 5.2);
    const h3 = hashD(orb, 8.9);
    const ro = R * (0.45 + 0.52 * h1);
    const th = h1 * 2 * Math.PI;
    const phi = Math.acos(2 * h2 - 1);
    const nx = Math.sin(phi) * Math.cos(th);
    const ny = Math.cos(phi);
    const nz = Math.sin(phi) * Math.sin(th);
    let ux = -ny;
    let uy = nx;
    const uz = 0;
    const ul = Math.max(1e-6, Math.sqrt(ux * ux + uy * uy));
    ux /= ul;
    uy /= ul;
    const vx = ny * uz - nz * uy;
    const vy = nz * ux - nx * uz;
    const vz = nx * uy - ny * ux;
    const speed = (0.25 + 0.55 * h3) * (h3 > 0.5 ? 1 : -1);
    for (let k = 0; k < ghostN; k++) {
      const a = k / ghostN * 2 * Math.PI;
      const [px, py, z] = pt(
        (ux * Math.cos(a) + vx * Math.sin(a)) * ro,
        (uy * Math.cos(a) + vy * Math.sin(a)) * ro,
        (uz * Math.cos(a) + vz * Math.sin(a)) * ro
      );
      const depth = (z / ro + 1) / 2;
      dots.push({
        x: px,
        y: py,
        z,
        r: (o.ghostR ?? 0.9) * rs,
        white: 0.72,
        a: (o.ghostA ?? 0.5) * (0.4 + 0.6 * depth)
      });
    }
    for (let m = 0; m < particles; m++) {
      const a = t * speed + m / particles * 2 * Math.PI + h2 * 6;
      const [px, py, z] = pt(
        (ux * Math.cos(a) + vx * Math.sin(a)) * ro,
        (uy * Math.cos(a) + vy * Math.sin(a)) * ro,
        (uz * Math.cos(a) + vz * Math.sin(a)) * ro
      );
      const depth = (z / ro + 1) / 2;
      dots.push({
        x: px,
        y: py,
        z,
        r: ((o.partR ?? 1.2) + (o.partRDepth ?? 1.6) * depth) * rs,
        white: 0.3 - 0.22 * depth
      });
    }
  }
  return finalizeFrame(dots, [], o.rMin);
};
var frameRibbon = (size, t, o) => {
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2 * 0.78;
  const spin = o.spin ?? 1;
  const camTilt = 0.3;
  const pt = makeProj(t * 0.1 * spin, camTilt, cx, cy, 1);
  const rs = radiusScale(size, o.rsPow ?? 0.6);
  const dots = [];
  const ghostN = o.ghostN ?? 150;
  for (let i = 0; i < ghostN; i++) {
    const d = fibDir(i, ghostN);
    const [px, py, z] = pt(d[0] * R, d[1] * R, d[2] * R);
    const depth = (z / R + 1) / 2;
    dots.push({ x: px, y: py, z, r: 0.8 * rs, white: 0.78, a: 0.1 + 0.22 * depth });
  }
  const ya = t * 0.24 * spin;
  const ta = o.faceOn ? -camTilt : 0.55 + 0.3 * Math.sin(t * 0.18) * spin;
  const ux = Math.cos(ya);
  const uy = 0;
  const uz = Math.sin(ya);
  const vx = -uz * Math.sin(ta);
  const vy = Math.cos(ta);
  const vz = ux * Math.sin(ta);
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const wobAmp = 0.23 * (o.wobMul ?? 1);
  const baseR = o.faceOn ? R / (1 + 0.85 * wobAmp) : R;
  const baseLanes = o.lanes ?? 5;
  const segs = o.segs ?? 88;
  const lanes = Math.max(1, Math.round(baseLanes * (o.bandMul ?? 1)));
  for (let w = 0; w < lanes; w++) {
    const laneOff = (w - (lanes - 1) / 2) * 0.075;
    const edge = Math.abs(w - (lanes - 1) / 2) / Math.max(1, (lanes - 1) / 2);
    for (let k = 0; k < segs; k++) {
      const a = k / segs * 2 * Math.PI;
      const wob = (0.16 * Math.sin(a * 3 - t * 1.7 + w * 0.22) + 0.07 * Math.sin(a * 5 + t * 1.1)) * (o.wobMul ?? 1);
      const radial = o.faceOn ? 1 + wob : 1;
      const off = o.faceOn ? laneOff : laneOff + wob;
      const x = ux * Math.cos(a) + vx * Math.sin(a) + nx * off;
      const y = uy * Math.cos(a) + vy * Math.sin(a) + ny * off;
      const z = uz * Math.cos(a) + vz * Math.sin(a) + nz * off;
      const l = Math.sqrt(x * x + y * y + z * z);
      const rr = baseR * radial;
      const [px, py, zr] = pt(x / l * rr, y / l * rr, z / l * rr);
      const depth = (zr / R + 1) / 2;
      dots.push({
        x: px,
        y: py,
        z: zr,
        r: ((o.rBase ?? 1.1) + (o.rDepth ?? 1.7) * depth) * (1 - 0.25 * edge) * rs,
        white: 0.52 - 0.44 * depth + 0.18 * edge,
        a: 0.4 + 0.6 * depth
      });
    }
  }
  return finalizeFrame(dots, [], o.rMin);
};
var frameWeb = (size, t, o) => {
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2 * 0.8 * (o.spread ?? 1);
  const pt = makeProj(t * 0.12, 0.32, cx, cy, R);
  const rs = radiusScale(size, o.rsPow ?? 0.6);
  const nodeN = o.nodeN ?? 30;
  const thr = o.thr ?? 0.72;
  const nodeR = o.nodeR ?? 1.4;
  const nodeRDepth = o.nodeRDepth ?? 1.8;
  const nodes = [];
  for (let i = 0; i < nodeN; i++) {
    const d = fibDir(i, nodeN);
    const x = d[0] + 0.3 * (vnoise(i * 0.31 + 9, t * 0.24) - 0.5) * 2;
    const y = d[1] + 0.3 * (vnoise(i * 0.53 + 27, t * 0.21) - 0.5) * 2;
    const z = d[2] + 0.3 * (vnoise(i * 0.77 + 55, t * 0.27) - 0.5) * 2;
    const l = Math.sqrt(x * x + y * y + z * z);
    nodes.push([x / l, y / l, z / l]);
  }
  const lines = [];
  const dots = [];
  for (let i = 0; i < nodeN; i++) {
    for (let j = i + 1; j < nodeN; j++) {
      const dx = nodes[i][0] - nodes[j][0];
      const dy = nodes[i][1] - nodes[j][1];
      const dz = nodes[i][2] - nodes[j][2];
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist >= thr) continue;
      const [x1, y1, z1] = pt(nodes[i][0], nodes[i][1], nodes[i][2]);
      const [x2, y2, z2] = pt(nodes[j][0], nodes[j][1], nodes[j][2]);
      const depth = ((z1 + z2) / 2 + 1) / 2;
      lines.push({
        x1,
        y1,
        x2,
        y2,
        white: 0.42,
        a: (1 - dist / thr) * (0.3 + 0.55 * depth),
        w: Math.max(0.6, (o.lineW ?? 0.8) * rs)
      });
    }
  }
  for (let i = 0; i < nodeN; i++) {
    const [px, py, z] = pt(nodes[i][0], nodes[i][1], nodes[i][2]);
    const depth = (z + 1) / 2;
    const pulse = 1 + 0.25 * Math.sin(t * 1.4 + i * 2.7);
    dots.push({
      x: px,
      y: py,
      z,
      r: (nodeR + nodeRDepth * depth) * pulse * rs,
      white: 0.55 - 0.45 * depth
    });
  }
  const signals = o.signals ?? 5;
  for (let s = 0; s < signals; s++) {
    const seg = Math.floor(t * 0.55 + s * 7.31);
    const a = Math.floor(hashD(seg, s * 3.1 + 1.7) * nodeN);
    const b = Math.floor(hashD(seg, s * 5.7 + 4.2) * nodeN);
    if (a === b) continue;
    const f = frac(t * 0.55 + s * 7.31);
    const x = lerp(nodes[a][0], nodes[b][0], f);
    const y = lerp(nodes[a][1], nodes[b][1], f);
    const z = lerp(nodes[a][2], nodes[b][2], f);
    const l = Math.max(1e-6, Math.sqrt(x * x + y * y + z * z));
    const [px, py, zr] = pt(x / l, y / l, z / l);
    const depth = (zr + 1) / 2;
    dots.push({
      x: px,
      y: py,
      z: zr,
      r: (nodeR * 1.5 + nodeRDepth * depth) * rs,
      white: 0.05,
      a: 0.5 + 0.5 * depth
    });
  }
  return finalizeFrame(dots, lines, o.rMin);
};
var MODE_FRAMES = {
  orbits: frameOrbits,
  globe: frameGlobe,
  rubik: frameRubik,
  wave: frameWave,
  web: frameWeb,
  braid: frameBraid,
  ribbon: frameRibbon,
  // ring shares ribbon's geometry — the `faceOn` profile flag switches it
  ring: frameRibbon,
  morph: frameMorph
};
var MODE_DRAWS = Object.fromEntries(
  Object.entries(MODE_FRAMES).map(([key2, frame]) => [
    key2,
    (ctx, size, t, dark, opts) => paintFrame(ctx, frame(size, t, opts), dark)
  ])
);
var STATE_TO_MODE = {
  working: "orbits",
  searching: "globe",
  solving: "rubik",
  listening: "wave",
  connecting: "web",
  weaving: "braid",
  composing: "ribbon",
  breathing: "ring",
  shaping: "morph"
};
var PRESETS = {
  orbits: {
    64: { speed: 1.885, count: 1, size: 1 },
    32: { speed: 2.9072, count: 0.4251, size: 1.6849 },
    20: { speed: 3.9, count: 0.238, size: 2.4 }
  },
  globe: {
    64: { speed: 2.015, count: 0.42, size: 1.15, extra: { scanMul: 4.08, dimBase: 0.45 } },
    32: { speed: 2.3803, count: 0.1839, size: 1.4769, extra: { scanMul: 4.2301, dimBase: 0.45 } },
    20: { speed: 2.665, count: 0.105, size: 1.75, extra: { scanMul: 4.335, dimBase: 0.45 } }
  },
  rubik: {
    64: { speed: 1.82, count: 0.35, size: 1.05 },
    32: { speed: 1.8964, count: 0.1537, size: 1.4951 },
    20: { speed: 1.95, count: 0.088, size: 1.9 }
  },
  wave: {
    64: { speed: 4.388, count: 0.341, size: 1 },
    32: { speed: 4.1512, count: 0.169, size: 1.3232 },
    20: { speed: 3.998, count: 0.105, size: 1.6 }
  },
  web: {
    64: { speed: 3.315, count: 1.35, size: 0.95 },
    32: { speed: 5.0104, count: 0.4942, size: 1.2571 },
    20: { speed: 6.63, count: 0.25, size: 1.52 }
  },
  braid: {
    64: { speed: 1.625, count: 0.5, size: 1 },
    32: { speed: 2.2234, count: 0.2056, size: 1.2011 },
    20: { speed: 2.75, count: 0.1125, size: 1.36 }
  },
  ribbon: {
    64: { speed: 2.34, count: 0.25, size: 0.85, extra: { spin: 0, bandMul: 3.9, wobMul: 1 } },
    32: { speed: 2.7776, count: 0.0969, size: 0.9766, extra: { spin: 0, bandMul: 4.49, wobMul: 1 } },
    20: { speed: 3.12, count: 0.051, size: 1.073, extra: { spin: 0, bandMul: 4.94, wobMul: 1 } }
  },
  ring: {
    64: { speed: 3.24, count: 0.25, size: 0.956, extra: { spin: 0, bandMul: 3.627, wobMul: 0.368 } },
    32: { speed: 3.5517, count: 0.0678, size: 1.31, extra: { spin: 0, bandMul: 3.8265, wobMul: 0.4751 } },
    20: { speed: 3.78, count: 0.028, size: 1.622, extra: { spin: 0, bandMul: 3.968, wobMul: 0.565 } }
  },
  morph: {
    64: { speed: 2.405, count: 0.702, size: 0.395, extra: { spread: 1.45 } },
    32: { speed: 2.2057, count: 0.5937, size: 0.6916, extra: { spread: 1.45 } },
    20: { speed: 2.08, count: 0.53, size: 1.011, extra: { spread: 1.45 } }
  }
};
var cache = /* @__PURE__ */ new Map();
function resolvePreset(state, size) {
  const key2 = `${state}-${size}`;
  const hit = cache.get(key2);
  if (hit) return hit;
  const mode = STATE_TO_MODE[state];
  const preset = PRESETS[mode][size];
  let opts = { ...BASE_PROFILES[mode] };
  if (preset.count !== 1) opts = scaleCounts(opts, preset.count);
  if (preset.size !== 1) opts = scaleRadii(opts, preset.size);
  if (preset.extra) opts = { ...opts, ...preset.extra };
  const resolved = { mode, speed: preset.speed, opts };
  cache.set(key2, resolved);
  return resolved;
}

// src/math.js
var TAU = Math.PI * 2;
var clamp01 = (x) => x < 0 ? 0 : x > 1 ? 1 : x;
var prog = (t, a, b) => clamp01((t - a) / (b - a));
var eo = (x) => {
  x = clamp01(x);
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
};
var io = (x) => {
  x = clamp01(x);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
var spring = (x) => {
  x = clamp01(x);
  return x >= 1 ? 1 : 1 - Math.exp(-6.5 * x) * Math.cos(9 * x) * Math.pow(1 - x, 0.3);
};
var win = (t, a, b, f) => prog(t, a, a + f) * (1 - prog(t, b - f, b));
var n = (v) => {
  const s = (Math.round(v * 10) / 10).toFixed(1);
  return s === "-0.0" ? "0.0" : s;
};
var n2 = (v) => (Math.round(v * 100) / 100).toFixed(2);
var ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
var esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
function mix(a, b, k) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (sh) => Math.round((pa >> sh & 255) * (1 - k) + (pb >> sh & 255) * k);
  return "#" + [16, 8, 0].map((sh) => ch(sh).toString(16).padStart(2, "0")).join("");
}

// src/themes.js
var talk = {
  name: "talk",
  bg: "#101010",
  panel: "#141414",
  fg: "#f5f5f5",
  muted: "#8b8b8b",
  faint: "#2a2a2a",
  border: "#2a2a2a",
  accent: "#3b82f6",
  ok: "#22c55e",
  warn: "#f59e0b",
  bad: "#ef4444",
  info: "#38bdf8",
  // Voice orb ink: the library's depth shade runs from `near` (front dots) to `far` (back dots).
  orbNear: "#f5f5f5",
  orbFar: "#1c1c1c",
  glow: null,
  roles: { fast: "#f2b24c", small: "#3fc8b4", large: "#a98bf5", council: "#5aa7ff" },
  track: 0.55
};
var canvas = {
  name: "canvas",
  bg: "#0a2a3a",
  panel: "#0c2c3c",
  fg: "#f2f7ff",
  muted: "#8fa6ba",
  faint: "#1d4357",
  border: "#24495d",
  accent: "#9fc6ff",
  ok: "#7ccfd8",
  warn: "#e08a5e",
  bad: "#e0675a",
  info: "#cdd9ee",
  orbNear: "#ffffff",
  orbFar: "#123649",
  glow: { outer: "#9fc6ff", inner: "#f2f7ff" },
  roles: { fast: "#7ccfd8", small: "#a9c4f0", large: "#e7c08f", council: "#e0875a" },
  track: 0.38
};
var THEMES = { talk, canvas };
function theme(t) {
  if (!t) return talk;
  if (typeof t === "string") return THEMES[t] ?? talk;
  return { ...talk, ...t, roles: { ...talk.roles, ...t.roles ?? {} } };
}
var roleTint = (th, role) => th.roles[role] ?? th.muted;
function stateTone(th, state) {
  switch (state) {
    case "thinking":
      return th.accent;
    case "answered":
      return th.info;
    case "verified":
      return th.ok;
    case "corrected":
      return th.warn;
    case "failed":
    case "dead":
      return th.bad;
    default:
      return th.muted;
  }
}

// src/orb.js
var ORB_MODE = Object.freeze({
  idle: "breathing",
  // the still ring: nothing is happening
  listening: "listening",
  // a waveform rolling through the rings: the user is speaking
  speaking: "listening",
  thinking: "solving",
  // bands scramble and click back: lanes are reasoning
  working: "working",
  // particles on tilted orbits: tools running
  searching: "searching",
  answered: "composing",
  // an undulating sash: the voice is saying the answer
  verified: "weaving",
  // strands interlock: a slower lane confirmed a draft
  corrected: "shaping",
  // the form re-shapes: a draft was superseded
  "barge-in": "connecting",
  // the user cut in: links snap to the new turn
  error: "breathing"
});
var ORB_STATES = Object.freeze(Object.keys(ORB_MODE));
var STILL_STATES = /* @__PURE__ */ new Set(["idle", "error"]);
var orbMode = (state) => ORB_MODE[state] ?? ORB_MODE.idle;
var SOURCE = 64;
var STILL = 0.6;
function voiceOrbMarks(state, t, o = {}) {
  const th = theme(o.theme);
  const size = o.size ?? 64;
  const cx = o.cx ?? size / 2;
  const cy = o.cy ?? size / 2;
  const mode = orbMode(state);
  const preset = resolvePreset(mode, SOURCE);
  const animated = !o.reduce && !STILL_STATES.has(state);
  const frame = MODE_FRAMES[preset.mode](SOURCE, animated ? t * preset.speed : STILL, preset.opts);
  const err = state === "error";
  const ink = (w) => err ? th.bad : mix(th.orbNear, th.orbFar, Math.min(1, Math.max(0, w)));
  const out = [];
  if (th.glow) {
    const id = `lkg${Math.round(cx)}x${Math.round(cy)}`;
    const breathe = 1 + 0.03 * Math.sin((o.reduce ? 0 : t) * 2.1);
    out.push(
      `<defs><radialGradient id="${id}o"><stop offset="0" stop-color="${th.glow.outer}" stop-opacity="0.38"/><stop offset="1" stop-color="${th.glow.outer}" stop-opacity="0"/></radialGradient><radialGradient id="${id}i"><stop offset="0" stop-color="${th.glow.inner}" stop-opacity="0.22"/><stop offset="1" stop-color="${th.glow.inner}" stop-opacity="0"/></radialGradient></defs>`,
      `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(size * 0.95 * breathe)}" fill="url(#${id}o)"/>`,
      `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(size * 0.62 * breathe)}" fill="url(#${id}i)"/>`
    );
  }
  if (state === "listening" && !o.reduce) {
    for (let j = 0; j < 2; j++) {
      const ph = ((t * 0.9 + j * 0.5) % 1 + 1) % 1;
      out.push(`<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(size * 0.5 * (1.05 + 0.6 * ph))}" fill="none" stroke="${th.accent}" stroke-width="1.5" stroke-opacity="${n2(0.55 * (1 - ph))}"/>`);
    }
  }
  if (state === "barge-in") {
    out.push(`<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(size * 0.5)}" fill="none" stroke="${th.warn}" stroke-width="1.6" stroke-opacity="0.85"/>`);
  }
  const k = size / SOURCE;
  const marks = frame.lines.map((l) => `<line x1="${n(l.x1)}" y1="${n(l.y1)}" x2="${n(l.x2)}" y2="${n(l.y2)}" stroke="${ink(l.white)}" stroke-width="${n(l.w)}" stroke-opacity="${n2(l.a ?? 1)}"/>`);
  for (const d of frame.dots) {
    marks.push(`<circle cx="${n(d.x)}" cy="${n(d.y)}" r="${n(d.r)}" fill="${ink(d.white)}" fill-opacity="${n2(d.a ?? 1)}"/>`);
  }
  out.push(`<g data-orb="${state}" data-orb-mode="${mode}" transform="translate(${n(cx - size / 2)} ${n(cy - size / 2)}) scale(${k.toFixed(4)})">${marks.join("")}</g>`);
  return out.join("");
}
function renderVoiceOrb(state, t, o = {}) {
  const size = o.size ?? 64;
  const pad = theme(o.theme).glow ? size * 0.5 : 2;
  const w = size + pad * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="lk-orb" width="${n(w)}" height="${n(w)}" viewBox="0 0 ${n(w)} ${n(w)}" role="img" aria-label="voice: ${state}">` + voiceOrbMarks(state, t, { ...o, cx: w / 2, cy: w / 2, size }) + "</svg>";
}

// src/orbit.js
var ORBIT_R = Object.freeze({ fast: 52, small: 68, large: 84, council: 100 });
var PERIOD = Object.freeze({ fast: 2.4, small: 4.8, large: 9.6, council: 19.2 });
var LOOP = 19.2;
var PHASE = { fast: 0, small: Math.PI / 2, large: Math.PI, council: 3 * Math.PI / 2 };
var PLANET = 5.5;
var HALO = 12;
var VIEW = Math.ceil(2 * (ORBIT_R.council + HALO + 2));
var ORB = 60;
var SPLIT_S = 1.2;
var orbitRadius = (role) => ORBIT_R[role] ?? ORBIT_R.small;
var lanePeriod = (role) => PERIOD[role] ?? PERIOD.small;
var angularSpeed = (role) => TAU / lanePeriod(role);
function laneSplit(lane, t) {
  if (lane.since == null) return 1;
  return spring(prog(t, lane.since, lane.since + SPLIT_S));
}
function orbitLayout(lanes, t, reduce = false, splitT = t) {
  const count = /* @__PURE__ */ new Map();
  for (const l of lanes) if (l.state !== "failed") count.set(l.role, (count.get(l.role) ?? 0) + 1);
  const total = [...count.values()].reduce((a, b) => a + b, 0);
  const seat = /* @__PURE__ */ new Map();
  const parked = /* @__PURE__ */ new Map();
  let k = 0;
  return lanes.map((lane) => {
    const r = orbitRadius(lane.role);
    const split = reduce ? 1 : laneSplit(lane, splitT);
    if (lane.state === "failed") {
      const j2 = parked.get(r) ?? 0;
      parked.set(r, j2 + 1);
      const theta2 = Math.PI + j2 * 0.45;
      return { id: lane.id, role: lane.role, r, split, theta: theta2, x: r * split * Math.sin(theta2), y: r * split * Math.cos(theta2), parked: true };
    }
    const j = seat.get(lane.role) ?? 0;
    seat.set(lane.role, j + 1);
    const theta = reduce ? Math.PI * (k + 0.5) / Math.max(1, total) : Math.PI / 4 + (PHASE[lane.role] ?? 0) + TAU * j / (count.get(lane.role) ?? 1) + angularSpeed(lane.role) * t;
    k++;
    return { id: lane.id, role: lane.role, r, split, theta, x: r * split * Math.sin(theta), y: r * split * Math.cos(theta), parked: false };
  });
}
function trailPoint(lane, lanes, t, dt, splitT = t) {
  const s = orbitLayout(lanes, t - dt, false, splitT - dt).find((p) => p.id === lane.id);
  return s ? { x: s.x, y: s.y, split: s.split } : { x: 0, y: 0, split: 0 };
}
var TRAIL = 6;
function planetMarks(lane, s, lanes, t, th, o, st = t) {
  const c = lane.hue ?? roleTint(th, lane.role);
  const C = VIEW / 2;
  const a = clamp01(s.split * 1.6);
  if (a <= 3e-3) return "";
  const out = [];
  const title = `<title>${esc(lane.role.toUpperCase())} \xB7 ${esc(lane.label ?? lane.id)} \xB7 ${esc(lane.state ?? "idle")}</title>`;
  if (s.parked) {
    const r2 = PLANET;
    out.push(
      `<circle cx="${n(C + s.x)}" cy="${n(C + s.y)}" r="${n(r2)}" fill="none" stroke="${th.bad}" stroke-width="1.3"/>`,
      `<line x1="${n(C + s.x - r2 * 0.6)}" y1="${n(C + s.y - r2 * 0.6)}" x2="${n(C + s.x + r2 * 0.6)}" y2="${n(C + s.y + r2 * 0.6)}" stroke="${th.bad}" stroke-width="1.3"/>`
    );
    return `<g class="lk-planet" data-lane="${esc(lane.id)}" data-state="failed" opacity="${n2(a)}">${title}${out.join("")}</g>`;
  }
  if (lane.away) {
    out.push(`<circle cx="${n(C + s.x)}" cy="${n(C + s.y)}" r="${n(PLANET)}" fill="none" stroke="${c}" stroke-width="1.3" stroke-dasharray="2 2.4" stroke-opacity="0.8"/>`);
    return `<g class="lk-planet" data-lane="${esc(lane.id)}" data-state="away" opacity="${n2(a)}">${title}${out.join("")}</g>`;
  }
  if (!o.reduce && !o.paused) {
    const stretch = Math.sqrt(angularSpeed(lane.role) / angularSpeed("fast"));
    for (let k = TRAIL; k >= 1; k--) {
      const p = trailPoint(lane, lanes, t, k * 0.06 * stretch, st);
      out.push(`<circle cx="${n(C + p.x)}" cy="${n(C + p.y)}" r="${n(Math.max(1.1, PLANET * (1 - k * 0.12)))}" fill="${c}" fill-opacity="${n2((0.42 - k * 0.06) * clamp01(p.split * 1.6))}"/>`);
    }
  }
  const busy = lane.state === "thinking";
  if (busy) {
    const pulse = o.reduce ? 0.5 : 0.5 + 0.5 * Math.sin(st * 6);
    out.push(`<circle cx="${n(C + s.x)}" cy="${n(C + s.y)}" r="${n(PLANET * (1.9 + 0.35 * pulse))}" fill="${c}" fill-opacity="${n2(0.16 + 0.12 * pulse)}"/>`);
  }
  if (lane.pulseAt != null && st >= lane.pulseAt && st < lane.pulseAt + 0.9) {
    const ph = (st - lane.pulseAt) / 0.9;
    out.push(`<circle cx="${n(C + s.x)}" cy="${n(C + s.y)}" r="${n(PLANET * (1.2 + 2.2 * ph))}" fill="none" stroke="${c}" stroke-width="1.2" stroke-opacity="${n2(0.8 * (1 - ph))}"/>`);
  }
  const r = PLANET * (busy ? 1.1 : 1);
  out.push(
    `<circle cx="${n(C + s.x)}" cy="${n(C + s.y)}" r="${n(r)}" fill="${c}" stroke="${th.bg}" stroke-width="0.9"/>`,
    `<circle cx="${n(C + s.x - r * 0.3)}" cy="${n(C + s.y - r * 0.3)}" r="${n(r * 0.33)}" fill="#ffffff" fill-opacity="0.45"/>`
  );
  return `<g class="lk-planet" data-lane="${esc(lane.id)}" data-state="${esc(lane.state ?? "idle")}" opacity="${n2(a)}">${title}${out.join("")}</g>`;
}
function tracks(lanes, layout, th) {
  const C = VIEW / 2;
  const roles = [...new Set(lanes.map((l) => l.role))];
  return roles.map((role) => {
    const split = Math.max(...layout.filter((p) => p.role === role).map((p) => Math.min(1, p.split)));
    if (split <= 3e-3) return "";
    return `<circle class="lk-track" data-ring="${role}" cx="${C}" cy="${C}" r="${n(orbitRadius(role) * split)}" fill="none" stroke="${roleTint(th, role)}" stroke-width="1.1" stroke-dasharray="2 5" stroke-opacity="${n2(th.track * split)}"/>`;
  }).join("");
}
function renderLaneOrbit(view, t, o = {}) {
  const th = theme(o.theme);
  const lanes = view?.lanes ?? [];
  const ot = o.orbitT ?? t;
  const size = o.size ?? 240;
  const layout = orbitLayout(lanes, ot, o.reduce, t);
  const C = VIEW / 2;
  const state = view?.call?.state ?? "idle";
  const planets = lanes.map((l, i) => planetMarks(l, layout[i], lanes, ot, th, o, t)).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" class="lk-orbit" width="${size}" height="${size}" viewBox="0 0 ${VIEW} ${VIEW}" role="img" aria-label="voice ${esc(state)}, ${lanes.length} lanes">` + tracks(lanes, layout, th) + voiceOrbMarks(state, t, { cx: C, cy: C, size: ORB, theme: th, reduce: o.reduce }) + planets + "</svg>";
}

// src/model.js
var ROLES = Object.freeze(["fast", "small", "large", "council"]);
var LANE_STATES = Object.freeze(["idle", "thinking", "answered", "verified", "corrected", "failed"]);
var CATALOG = Object.freeze({
  "qwen3-0.6b-q8": { label: "Qwen3 0.6B Q8", provider: "local", billing: "free", effort: "min" },
  "qwen3-1.7b": { label: "Qwen3 1.7B", provider: "local", billing: "free", effort: "min" },
  "qwen3.5-4b": { label: "Qwen3.5 4B", provider: "local", billing: "free", effort: "standard" },
  "llama-3.1-8b-instant": { label: "Llama 3.1 8B", provider: "groq", billing: "free", effort: "min" },
  "claude-haiku-4-5": { label: "Claude Haiku 4.5", provider: "anthropic", billing: "subscription", effort: "min" },
  "claude-sonnet-5": { label: "Claude Sonnet 5", provider: "anthropic", billing: "subscription", effort: "high" },
  "claude-opus-5-5": { label: "Claude Opus 5.5", provider: "anthropic", billing: "subscription", effort: "high" },
  "deepseek-v4.1-flash-free": { label: "DeepSeek V4.1 Flash", provider: "opencode", billing: "free", effort: "standard" },
  "socratic-council": { label: "Socratic council", provider: "multi", billing: "subscription", effort: "max" }
});
var EFFORT_PIPS = Object.freeze({ min: 1, standard: 2, high: 3, max: 4 });
function inferRole(name, role) {
  if (role && ROLES.includes(role)) return role;
  const m = /fast|small|large|council/i.exec(String(name ?? ""));
  return m ? m[0].toLowerCase() : "small";
}
var laneStateOf = (s) => s === "dead" ? "failed" : LANE_STATES.includes(s) ? s : "idle";
var isLaneStatus = (x) => Boolean(x) && Array.isArray(x.lanes) && ("session_id" in x || "open" in x || "revision" in x);
function describe(cfg) {
  const known = CATALOG[cfg.model] ?? {};
  return {
    label: cfg.label ?? known.label ?? cfg.model ?? cfg.id,
    provider: cfg.provider ?? known.provider ?? null,
    billing: cfg.billing ?? known.billing ?? null,
    effort: cfg.effort ?? known.effort ?? null
  };
}
function normalize(input, config = []) {
  const src = input ?? {};
  if (isLaneStatus(src)) return fromLaneStatus(src);
  const entries = Array.isArray(src.entries) ? src.entries : [];
  const states = src.lanes && typeof src.lanes === "object" && !Array.isArray(src.lanes) ? src.lanes : {};
  const cfgs = Array.isArray(config) ? config : [];
  const ids = [...cfgs.map((c) => String(c.id ?? c.author)), ...Object.keys(states), ...entries.map((e) => String(e.author))];
  const seen = /* @__PURE__ */ new Set();
  const lanes = [];
  for (const id of ids) {
    if (!id || id === "undefined" || seen.has(id)) continue;
    seen.add(id);
    const cfg = cfgs.find((c) => String(c.id ?? c.author) === id) ?? { id };
    const own = entries.filter((e) => String(e.author) === id);
    const checked = entries.filter((e) => e.verified_by != null && String(e.verified_by) === id);
    const last = own[own.length - 1];
    const lastCheck = checked[checked.length - 1];
    const raw = states[id];
    let state = raw === "failed" ? "failed" : raw === "thinking" ? "thinking" : raw ? laneStateOf(raw) : "idle";
    let text = null;
    let entryId = null;
    const latest = lastCheck && (!last || (lastCheck.updated ?? 0) > (last.updated ?? 0)) ? lastCheck : last;
    if (latest) {
      text = latest.text;
      entryId = latest.id;
      if (state !== "thinking" && state !== "failed") {
        state = latest === lastCheck && latest !== last ? "verified" : latest.status === "verified" ? "verified" : latest.status === "corrected" ? "corrected" : "answered";
      }
    }
    lanes.push({ id, role: inferRole(id, cfg.role), model: cfg.model ?? null, ...describe(cfg), state, text, entryId, since: cfg.since, away: Boolean(cfg.away) });
  }
  return { epoch: Number(src.epoch ?? 0), entries, lanes, open: true };
}
function fromLaneStatus(src) {
  const lanes = src.lanes.map((l, i) => {
    const id = l.id ?? `${l.role}:${l.model ?? i}`;
    const cfg = { id, role: l.role, model: l.resolved ?? l.model };
    return {
      id,
      role: inferRole(id, l.role),
      model: cfg.model,
      ...describe(cfg),
      state: laneStateOf(l.state),
      text: l.state === "dead" ? l.error ?? "not answering" : l.entry?.text ?? (l.researching ? `Working on \u201C${l.researching}\u201D` : null),
      entryId: null,
      since: void 0,
      away: false
    };
  });
  return { epoch: Number(src.epoch ?? 0), entries: [], lanes, open: src.open !== false };
}

// src/rail.js
var BILL = { free: "FREE", subscription: "SUB", paid: "PAID" };
var TYPE_CPS = 46;
function typed(text, textAt, t, reduce) {
  if (!text) return "";
  if (reduce || textAt == null) return text;
  const k = Math.max(0, Math.floor((t - textAt) * TYPE_CPS));
  return text.slice(0, k);
}
function badges(lane) {
  const out = [];
  if (lane.provider === "local") out.push({ text: "LOCAL", kind: "local" });
  if (lane.billing && BILL[lane.billing]) out.push({ text: BILL[lane.billing], kind: lane.billing });
  if (lane.effort && EFFORT_PIPS[lane.effort]) out.push({ text: lane.effort.toUpperCase(), kind: "effort", pips: EFFORT_PIPS[lane.effort] });
  return out;
}
function badgeHtml(b) {
  const pips = b.pips ? `<span class="lk-pips" aria-hidden="true">${[0, 1, 2, 3].map((i) => `<i${i < b.pips ? ' class="on"' : ""}></i>`).join("")}</span>` : "";
  return `<span class="lk-badge" data-badge="${b.kind}">${pips}${esc(b.text)}</span>`;
}
function laneRow(lane, t, o = {}) {
  const th = theme(o.theme);
  const c = lane.hue ?? roleTint(th, lane.role);
  const tone = stateTone(th, lane.state);
  const rk = o.reduce ? 1 : eo(laneSplit(lane, t));
  if (rk <= 3e-3) return "";
  const words = typed(lane.text, lane.textAt, t, o.reduce);
  const typing = words.length < (lane.text ?? "").length;
  const line = words ? `<p class="lk-words">\u201C${esc(words)}${typing ? "" : "\u201D"}${typing ? '<span class="lk-caret"></span>' : ""}</p>` : lane.state === "thinking" ? '<p class="lk-words lk-wait"><i></i><i></i><i></i></p>' : "";
  const style = `--lk-c:${c};--lk-tone:${tone};opacity:${n2(rk)};transform:translateX(${n2((1 - rk) * 18)}px)`;
  return `<li class="lk-row" data-lane="${esc(lane.id)}" data-role="${lane.role}" data-state="${esc(lane.state)}" style="${style}"><div class="lk-row-head"><span class="lk-swatch" aria-hidden="true"><i></i></span><span class="lk-role">${lane.role.toUpperCase()}</span><span class="lk-model" title="${esc(lane.model ?? lane.label)}">${esc(lane.label ?? lane.id)}</span><span class="lk-pill" data-state="${esc(lane.state)}"><i></i>${esc(lane.state.toUpperCase())}</span></div>` + (badges(lane).length ? `<div class="lk-badges">${badges(lane).map(badgeHtml).join("")}</div>` : "") + line + "</li>";
}
function renderLaneRail(view, t, o = {}) {
  const lanes = view?.lanes ?? [];
  const rows = lanes.map((l) => laneRow(l, t, o)).join("");
  const live = lanes.filter((l) => l.state === "thinking").length;
  return `<section class="lk-rail" aria-label="Helper lanes"><header class="lk-head"><span class="lk-micro">HELPER LANES</span><span class="lk-count">${lanes.length ? `${lanes.length} lanes${live ? ` \xB7 ${live} thinking` : ""}` : "no lanes yet"}</span><span class="lk-epoch" title="Blackboard epoch: bumps on every barge-in">epoch ${Number(view?.epoch ?? 0)}</span></header><ol class="lk-rows">${rows || '<li class="lk-empty">Helper lanes appear here when the voice hands work off.</li>'}</ol></section>`;
}

// src/feed.js
var feedInit = () => ({ epoch: 0, items: [], bumps: [] });
var key = (e) => String(e.id);
function feedReduce(prev, read, at = 0) {
  const src = read ?? {};
  const epoch = Number(src.epoch ?? prev.epoch ?? 0);
  const entries = Array.isArray(src.entries) ? src.entries : [];
  const byId = new Map(prev.items.map((i) => [i.key, { ...i }]));
  const live = /* @__PURE__ */ new Set();
  for (const e of entries) {
    const k = key(e);
    live.add(k);
    const old = byId.get(k);
    const status = e.status ?? "draft";
    byId.set(k, {
      key: k,
      id: e.id,
      author: String(e.author ?? ""),
      text: String(e.text ?? ""),
      kind: e.kind ?? "answer",
      confidence: e.confidence ?? null,
      epoch: Number(e.epoch ?? epoch),
      status,
      supersedes: e.supersedes ?? null,
      supersededBy: e.superseded_by ?? null,
      verifiedBy: e.verified_by ?? null,
      at: old?.at ?? at,
      statusAt: old && old.status !== status ? at : old?.statusAt ?? at,
      view: "current",
      viewAt: old?.view === "current" ? old.viewAt : at
    });
  }
  for (const [k, item] of byId) {
    if (live.has(k) || item.view === "dropped") continue;
    const by = entries.find((e) => e.supersedes != null && String(e.supersedes) === k);
    if (item.view === "current") {
      if (by || item.supersededBy != null) {
        item.view = "superseded";
        item.supersededBy = by ? by.id : item.supersededBy;
      } else {
        item.view = item.epoch < epoch ? "stale" : "evicted";
      }
      item.viewAt = at;
    }
    if (item.epoch < epoch && !item.staleAt) item.staleAt = at;
  }
  for (const d of Array.isArray(src.dropped) ? src.dropped : []) {
    const k = `dropped:${d.author}:${d.epoch}:${d.text}`;
    if (!byId.has(k)) {
      byId.set(k, {
        key: k,
        id: null,
        author: String(d.author ?? ""),
        text: String(d.text ?? ""),
        kind: "answer",
        confidence: null,
        epoch: Number(d.epoch ?? 0),
        status: "draft",
        supersedes: null,
        supersededBy: null,
        verifiedBy: null,
        at,
        statusAt: at,
        view: "dropped",
        viewAt: at,
        refusedAt: epoch
      });
    }
  }
  const bumps = epoch > prev.epoch ? [...prev.bumps, { epoch, at, reason: src.reason ?? "barge-in" }] : prev.bumps;
  const items = [...byId.values()].sort((a, b) => a.at - b.at || (a.id ?? 1e9) - (b.id ?? 1e9) || (a.key < b.key ? -1 : 1));
  return { epoch, items, bumps };
}
var feedFrom = (reads, t = Infinity) => reads.filter((r) => r.at <= t).reduce((f, r) => feedReduce(f, r.read, r.at), feedInit());
function chainOf(feed, item) {
  const out = [];
  let cur = item;
  const seen = /* @__PURE__ */ new Set();
  while (cur && cur.supersedes != null && !seen.has(cur.key)) {
    seen.add(cur.key);
    cur = feed.items.find((i) => i.key === String(cur.supersedes));
    if (cur) out.unshift(cur);
  }
  return out;
}

// src/feedView.js
var STATUS_WORD = { draft: "DRAFT", verified: "VERIFIED", corrected: "CORRECTED" };
function who(author, lanes) {
  const lane = lanes.find((l) => l.id === author);
  return { name: lane?.label ?? author, role: lane?.role ?? inferRole(author, lane?.role) };
}
function entryHtml(item, feed, lanes, t, th, o) {
  const w = who(item.author, lanes);
  const c = roleTint(th, w.role);
  const fade = o.reduce ? 1 : clamp01((t - item.at) / 0.4);
  const view = item.view;
  let tag = "";
  if (view === "stale") tag = `<span class="lk-tag" data-tag="stale">CANCELLED \xB7 EPOCH ${item.epoch}</span>`;
  else if (view === "dropped") tag = `<span class="lk-tag" data-tag="dropped">LATE \xB7 DROPPED (EPOCH ${item.epoch} &lt; ${item.refusedAt})</span>`;
  else tag = `<span class="lk-status" data-status="${item.status}">${STATUS_WORD[item.status] ?? esc(item.status.toUpperCase())}${item.verifiedBy ? ` BY ${esc(who(item.verifiedBy, lanes).role.toUpperCase())}` : ""}</span>`;
  const conf = item.confidence != null && view === "current" ? `<span class="lk-conf" title="confidence">${Math.round(item.confidence * 100)}%</span>` : "";
  const flash = !o.reduce && item.statusAt > item.at && t - item.statusAt < 1.2 ? " lk-flash" : "";
  const was = chainOf(feed, item).map((old) => `<p class="lk-was"><span class="lk-was-tag">${esc(who(old.author, lanes).role.toUpperCase())} ${STATUS_WORD[old.status] ?? ""} \xB7 SUPERSEDED</span><s>${esc(old.text)}</s></p>`).join("");
  return `<li class="lk-entry${flash}" data-view="${view}" data-status="${item.status}" data-author="${esc(item.author)}" style="--lk-c:${c};opacity:${n2(fade * (view === "stale" || view === "dropped" ? 0.55 : 1))}"><div class="lk-entry-head"><i class="lk-dot"></i><span class="lk-role">${w.role.toUpperCase()}</span><span class="lk-author">${esc(w.name)}</span>${tag}${conf}</div><p class="lk-text">${esc(item.text)}</p>${was}</li>`;
}
function renderBlackboardFeed(feed, t, o = {}) {
  const th = theme(o.theme);
  const lanes = o.lanes ?? [];
  const shown = (feed?.items ?? []).filter((i) => i.view !== "superseded" && i.view !== "evicted");
  const rows = [];
  for (const item of shown) rows.push({ at: item.at, html: entryHtml(item, feed, lanes, t, th, o) });
  for (const b of feed?.bumps ?? []) {
    rows.push({ at: b.at, bump: true, html: `<li class="lk-bump" style="opacity:${n2(o.reduce ? 1 : clamp01((t - b.at) / 0.4))}"><span>${esc(b.reason ?? "barge-in").toUpperCase()} \xB7 EPOCH ${b.epoch}</span></li>` });
  }
  rows.sort((a, b) => a.at - b.at || (a.bump ? 1 : 0) - (b.bump ? 1 : 0));
  const max = o.max ?? 8;
  const tail = rows.slice(-max);
  return `<section class="lk-feed" aria-label="Blackboard"><header class="lk-head"><span class="lk-micro">BLACKBOARD</span><span class="lk-count">${shown.filter((i) => i.view === "current").length} current</span></header><ol class="lk-entries">${tail.map((r) => r.html).join("") || '<li class="lk-empty">Nothing on the board yet.</li>'}</ol></section>`;
}

// src/panel.js
var CALL_WORD = {
  idle: "Ready",
  listening: "Listening",
  speaking: "Speaking",
  thinking: "Thinking",
  working: "Working",
  searching: "Searching",
  answered: "Answering",
  verified: "Verified",
  corrected: "Corrected",
  "barge-in": "Interrupted",
  error: "Error"
};
function renderCallLine(view, t, o = {}) {
  const call = view?.call ?? {};
  const state = call.state ?? "idle";
  const said = call.said ? typed(call.said, call.saidAt, t, o.reduce) : "";
  const heard = call.heard ?? "";
  return `<div class="lk-call" data-state="${esc(state)}"><span class="lk-call-state"><i></i>${esc(CALL_WORD[state] ?? state)}</span>` + (heard ? `<p class="lk-heard"><span class="lk-micro">YOU</span>${esc(heard)}</p>` : "") + (said ? `<p class="lk-said"><span class="lk-micro">VOICE</span>${esc(said)}</p>` : "") + "</div>";
}
function panelParts(view, t, o = {}) {
  const th = theme(o.theme);
  const opts = { ...o, theme: th };
  return {
    orbit: renderLaneOrbit(view, t, opts),
    call: renderCallLine(view, t, opts),
    rail: renderLaneRail(view, t, opts),
    feed: view?.feed ? renderBlackboardFeed(view.feed, t, { ...opts, lanes: view.lanes }) : ""
  };
}
function renderLanesPanel(view, t, o = {}) {
  const p = panelParts(view, t, o);
  return `<div class="lk-root lk-panel" data-lk-theme="${theme(o.theme).name}"><div class="lk-stage"><div class="lk-orbit-host">${p.orbit}</div><div class="lk-call-host">${p.call}</div></div><div class="lk-rail-host">${p.rail}</div><div class="lk-feed-host">${p.feed}</div></div>`;
}

// src/mount.js
function createLanesStore({ config = [], clock = () => 0 } = {}) {
  let cfg = config;
  let feed = feedInit();
  let call = { state: "idle" };
  let explicit = false;
  const seen = /* @__PURE__ */ new Map();
  let view = { call, lanes: [], epoch: 0, feed };
  function derive(norm) {
    const now = clock();
    const lanes = norm.lanes.map((l) => {
      let s = seen.get(l.id);
      if (!s) {
        s = { since: l.since ?? now, text: null, textAt: null, pulseAt: null };
        seen.set(l.id, s);
      }
      if (l.text && l.text !== s.text) {
        s.text = l.text;
        s.textAt = now;
        s.pulseAt = now;
      }
      return { ...l, since: s.since, textAt: s.textAt, pulseAt: s.pulseAt };
    });
    const autoState = lanes.some((l) => l.state === "thinking") ? "thinking" : "idle";
    return { call: explicit ? call : { ...call, state: autoState }, lanes, epoch: norm.epoch, feed };
  }
  let last = { epoch: 0, entries: [], lanes: {} };
  return {
    /** Feed one Blackboard.read() JSON (or z0live lane status). `config` optionally replaces the lane list. */
    update(json, nextConfig) {
      if (nextConfig) cfg = nextConfig;
      last = json ?? last;
      if (!isLaneStatus(last)) feed = feedReduce(feed, last, clock());
      view = derive(normalize(last, cfg));
      return view;
    },
    /** Set the voice's state (idle / listening / thinking / answered / verified / corrected / barge-in). */
    setCall(state, extra = {}) {
      explicit = state != null;
      const now = clock();
      call = { ...call, ...extra, state: state ?? "idle" };
      if (extra.said !== void 0) call.saidAt = extra.saidAt ?? now;
      view = derive(normalize(last, cfg));
      return view;
    },
    get view() {
      return view;
    }
  };
}
var reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
function createLoop(draw, { fps = 30, reduce = "auto", now = () => performance.now() / 1e3 } = {}) {
  const t0 = now();
  let raf = 0;
  let lastDraw = -1;
  let seekT = null;
  let pauseAt = null;
  let pausedFor = 0;
  const isReduced = () => reduce === "auto" ? reducedMotion() : Boolean(reduce);
  const clock = () => seekT ?? now() - t0;
  const orbitClock = () => pauseAt != null ? pauseAt : clock() - pausedFor;
  const frame = () => draw(clock(), orbitClock(), isReduced());
  const tick = () => {
    raf = 0;
    if (typeof document !== "undefined" && document.hidden) return;
    const t = clock();
    if (t - lastDraw >= 1 / fps - 2e-3) {
      lastDraw = t;
      frame();
    }
    if (!isReduced() && seekT == null) raf = requestAnimationFrame(tick);
  };
  const start = () => {
    if (!raf) raf = requestAnimationFrame(tick);
  };
  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };
  const onVis = () => {
    if (!document.hidden) start();
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVis);
  const cleanups = [];
  return {
    start,
    stop,
    frame,
    clock,
    /** Freeze at t (frame-exact capture); seek(null) resumes the live clock. */
    seek(t) {
      seekT = t;
      pauseAt = null;
      pausedFor = 0;
      if (t == null) start();
      else {
        stop();
        frame();
      }
    },
    /** Pause the planets while the pointer is over `el` (the voice orb keeps moving). */
    hover(el) {
      const enter = () => {
        if (pauseAt == null) pauseAt = orbitClock();
      };
      const leave = () => {
        if (pauseAt != null) {
          pausedFor = clock() - pauseAt;
          pauseAt = null;
        }
      };
      el.addEventListener("pointerenter", enter);
      el.addEventListener("pointerleave", leave);
      cleanups.push(() => {
        el.removeEventListener("pointerenter", enter);
        el.removeEventListener("pointerleave", leave);
      });
    },
    paused: () => pauseAt != null,
    kick() {
      isReduced() || seekT != null ? frame() : start();
    },
    destroy() {
      stop();
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVis);
      cleanups.forEach((f) => f());
    }
  };
}
var setHtml = (el, html, cache2, k) => {
  if (cache2[k] === html) return;
  cache2[k] = html;
  el.innerHTML = html;
};
function mountLanesPanel(el, opts = {}) {
  const th = theme(opts.theme);
  el.classList.add("lk-root", "lk-panel");
  el.dataset.lkTheme = th.name;
  el.innerHTML = '<div class="lk-stage"><div class="lk-orbit-host"></div><div class="lk-call-host"></div></div><div class="lk-rail-host"></div><div class="lk-feed-host"></div>';
  const host = (k) => el.querySelector(`.lk-${k}-host`);
  const cache2 = {};
  let fixed = null;
  let loop;
  const store = createLanesStore({ config: opts.config, clock: () => loop.clock() });
  loop = createLoop((t, orbitT, reduce) => {
    const view = fixed ?? store.view;
    const parts = panelParts(view, t, { theme: th, size: opts.size, reduce, orbitT, paused: loop.paused(), max: opts.max });
    host("orbit").innerHTML = parts.orbit;
    setHtml(host("call"), parts.call, cache2, "call");
    setHtml(host("rail"), parts.rail, cache2, "rail");
    setHtml(host("feed"), parts.feed, cache2, "feed");
  }, { fps: opts.fps, reduce: opts.reduce });
  loop.hover(host("orbit"));
  loop.start();
  return {
    update(json, config) {
      fixed = null;
      store.update(json, config);
      loop.kick();
    },
    setCall(state, extra) {
      fixed = null;
      store.setCall(state, extra);
      loop.kick();
    },
    /** Draw an explicit view at t (scripted timelines, films). */
    render(view, t) {
      fixed = view;
      loop.seek(t);
    },
    seek: (t) => loop.seek(t),
    get view() {
      return fixed ?? store.view;
    },
    destroy() {
      loop.destroy();
      el.innerHTML = "";
    }
  };
}
function mountVoiceOrb(el, opts = {}) {
  let state = opts.state ?? "idle";
  el.classList.add("lk-root");
  el.dataset.lkTheme = theme(opts.theme).name;
  const loop = createLoop((t, _o, reduce) => {
    el.innerHTML = renderVoiceOrb(state, t, { theme: opts.theme, size: opts.size, reduce });
  }, opts);
  loop.start();
  return { setState(s) {
    state = s;
    loop.kick();
  }, seek: (t) => loop.seek(t), destroy() {
    loop.destroy();
    el.innerHTML = "";
  } };
}
function mountLaneOrbit(el, opts = {}) {
  let loop;
  const store = createLanesStore({ config: opts.config, clock: () => loop.clock() });
  el.classList.add("lk-root");
  el.dataset.lkTheme = theme(opts.theme).name;
  loop = createLoop((t, orbitT, reduce) => {
    el.innerHTML = renderLaneOrbit(store.view, t, { theme: opts.theme, size: opts.size, reduce, orbitT, paused: loop.paused() });
  }, opts);
  loop.hover(el);
  loop.start();
  return { update(json, config) {
    store.update(json, config);
    loop.kick();
  }, setCall(s, x) {
    store.setCall(s, x);
    loop.kick();
  }, seek: (t) => loop.seek(t), destroy() {
    loop.destroy();
    el.innerHTML = "";
  } };
}
function mountLaneRail(el, opts = {}) {
  let loop;
  const store = createLanesStore({ config: opts.config, clock: () => loop.clock() });
  const cache2 = {};
  el.classList.add("lk-root");
  el.dataset.lkTheme = theme(opts.theme).name;
  loop = createLoop((t, _o, reduce) => setHtml(el, renderLaneRail(store.view, t, { theme: opts.theme, reduce }), cache2, "r"), { ...opts, fps: opts.fps ?? 20 });
  loop.start();
  return { update(json, config) {
    store.update(json, config);
    loop.kick();
  }, seek: (t) => loop.seek(t), destroy() {
    loop.destroy();
    el.innerHTML = "";
  } };
}
function mountBlackboardFeed(el, opts = {}) {
  let loop;
  const store = createLanesStore({ config: opts.config, clock: () => loop.clock() });
  const cache2 = {};
  el.classList.add("lk-root");
  el.dataset.lkTheme = theme(opts.theme).name;
  loop = createLoop((t, _o, reduce) => setHtml(el, renderBlackboardFeed(store.view.feed, t, { theme: opts.theme, reduce, lanes: store.view.lanes, max: opts.max }), cache2, "f"), { ...opts, fps: opts.fps ?? 20 });
  loop.start();
  return { update(json, config) {
    store.update(json, config);
    loop.kick();
  }, seek: (t) => loop.seek(t), destroy() {
    loop.destroy();
    el.innerHTML = "";
  } };
}

// src/board.js
var StaleEpoch = class extends Error {
};
function createBlackboard({ now = () => 0, limit = 8 } = {}) {
  let epoch = 0;
  let reason = null;
  let seq = 0;
  const entries = /* @__PURE__ */ new Map();
  let lanes = {};
  const dropped = [];
  function write({ author, text, epoch: at, confidence = null, status = "draft", kind = "answer", supersedes = null }) {
    if (!["draft", "verified", "corrected"].includes(status)) throw new Error(`unknown status: ${status}`);
    const body = String(text ?? "").trim();
    if (!body) throw new Error("entry text must be non-empty");
    if (at < epoch) {
      dropped.push({ author, text: body, epoch: at });
      throw new StaleEpoch(`epoch ${at} was cancelled (now ${epoch})`);
    }
    if (supersedes != null) {
      const old = entries.get(supersedes);
      if (!old || old.superseded_by != null) throw new Error("no current entry to supersede");
    }
    const id = ++seq;
    const t = now();
    entries.set(id, { id, epoch: at, author, kind, text: body, confidence: confidence == null ? null : Math.max(0, Math.min(1, confidence)), status, supersedes, superseded_by: null, created: t, updated: t });
    if (supersedes != null) Object.assign(entries.get(supersedes), { superseded_by: id, updated: t });
    return id;
  }
  return {
    get epoch() {
      return epoch;
    },
    bump(why = "barge-in") {
      epoch += 1;
      reason = why;
      lanes = {};
      return epoch;
    },
    write,
    /** write() that records a refused late write instead of throwing (Talk's note_result does this). */
    tryWrite(args) {
      try {
        return write(args);
      } catch (e) {
        if (e instanceof StaleEpoch) return null;
        throw e;
      }
    },
    verify(id, { author }) {
      const e = entries.get(id);
      if (!e || e.status !== "draft" || e.superseded_by != null || e.epoch < epoch) return false;
      Object.assign(e, { status: "verified", verified_by: author, updated: now() });
      return true;
    },
    correct(id, { author, text, confidence = null }) {
      const old = entries.get(id);
      if (!old || old.superseded_by != null) throw new Error("no current entry to correct");
      return write({ author, text, epoch: old.epoch, confidence, status: "corrected", kind: old.kind, supersedes: id });
    },
    setLane(author, state, { epoch: at }) {
      if (at < epoch) return false;
      lanes = { ...lanes, [author]: state };
      return true;
    },
    /** Talk's read() shape, plus the optional `dropped` extension lanes-kit understands. */
    read() {
      const current = [...entries.values()].filter((e) => e.epoch === epoch && e.superseded_by == null).map((e) => ({ ...e }));
      return { epoch, entries: current.slice(-limit), lanes: { ...lanes }, ...reason ? { reason } : {}, dropped: dropped.map((d) => ({ ...d })) };
    },
    history(id) {
      const chain = [];
      let cur = id;
      while (cur != null && entries.has(cur)) {
        chain.push({ ...entries.get(cur) });
        cur = entries.get(cur).supersedes;
      }
      return chain.reverse();
    }
  };
}
export {
  CATALOG,
  EFFORT_PIPS,
  LANE_STATES,
  LOOP,
  ORBIT_R,
  ORB_MODE,
  ORB_STATES,
  PERIOD,
  ROLES,
  SPLIT_S,
  StaleEpoch,
  THEMES,
  TYPE_CPS,
  VIEW,
  angularSpeed,
  badges,
  chainOf,
  createBlackboard,
  createLanesStore,
  createLoop,
  eo,
  feedFrom,
  feedInit,
  feedReduce,
  inferRole,
  io,
  isLaneStatus,
  lanePeriod,
  laneRow,
  laneSplit,
  mountBlackboardFeed,
  mountLaneOrbit,
  mountLaneRail,
  mountLanesPanel,
  mountVoiceOrb,
  normalize,
  orbMode,
  orbitLayout,
  orbitRadius,
  panelParts,
  prog,
  renderBlackboardFeed,
  renderCallLine,
  renderLaneOrbit,
  renderLaneRail,
  renderLanesPanel,
  renderVoiceOrb,
  roleTint,
  spring,
  stateTone,
  theme,
  trailPoint,
  typed,
  voiceOrbMarks,
  win
};
