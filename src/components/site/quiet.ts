// one small white line object on the book-colour field: real 3d hairlines, projected and turned in canvas 2d.
// the hero draws a filing cabinet: a drawer slides open, one page lifts out with an amber tab, 42, and the
// drawer closes. the floor (Footer.tsx) draws the same cabinet shut. t = 0 is the pose for the still.

export type Variant = "hero" | "floor";

const TAU = Math.PI * 2;
const cs = Math.cos;
const sn = Math.sin;
const HOT = "#f0b453";
const WHITE = "#fff";

type V3 = [number, number, number];
type P = [number, number, number]; // screen x, y, depth

export function createQuiet(canvas: HTMLCanvasElement, variant: Variant) {
  const ctx = canvas.getContext("2d")!;
  let W = 0;
  let H = 0;
  let DPR = 1;
  let yaw = 0;
  let pitch = 0.34;
  let S = 60;
  let CX = 0;
  let CY = 0;
  let mono = "monospace";
  let thin = 1; // strokes get a touch heavier on small screens

  function proj(p: V3): P {
    const ca = cs(yaw), sa = sn(yaw), cb = cs(pitch), sb = sn(pitch);
    const x1 = p[0] * ca + p[2] * sa, z1 = -p[0] * sa + p[2] * ca;
    const y2 = p[1] * cb - z1 * sb, z2 = p[1] * sb + z1 * cb;
    return [CX + x1 * S, CY - y2 * S, z2];
  }
  function seg(a: P, b: P, alpha: number, w = 1.25) {
    if (alpha <= 0) return;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = w * thin;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }
  // the one tiny label each object gets, on an amber leader
  function leader(x: number, y: number, lx: number, ly: number, txt: string, a: number) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = HOT;
    ctx.fillStyle = WHITE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(lx + 22, ly);
    ctx.lineTo(lx, ly);
    ctx.stroke();
    ctx.font = `500 10.5px ${mono}`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(txt, lx - 5, ly + 0.5);
    ctx.restore();
  }
  const field = () => getComputedStyle(canvas).getPropertyValue("--field").trim() || "#0b736f";
  // does the face with local normal n at p face us
  function faces(p: V3, n: V3) {
    const a = proj(p), b = proj([p[0] + n[0] * 0.01, p[1] + n[1] * 0.01, p[2] + n[2] * 0.01]);
    return b[2] - a[2] > 0;
  }
  function poly(pts: V3[], fill: string | null, alpha = 1, w = 1.25) {
    const Q = pts.map(proj);
    ctx.globalAlpha = 1;
    ctx.beginPath();
    Q.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.globalAlpha = alpha;
    ctx.lineWidth = w * thin;
    ctx.stroke();
  }
  const depth = (pts: V3[]) => pts.reduce((s, p) => s + proj(p)[2], 0) / pts.length;
  const ss = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const rectZ = (x0: number, x1: number, y0: number, y1: number, z: number): V3[] => [
    [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z],
  ];
  function mix(a: string, b: string, k: number) {
    const h = (s: string) => (s.match(/\w\w/g) ?? ["00", "00", "00"]).map((x) => parseInt(x, 16));
    const A = h(a), B = h(b);
    return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, "0")).join("");
  }

  // smootherstep: no jolt in the acceleration at either end, so the folders' swing (below) starts and ends clean
  const s5 = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  // the folders hang from rails, so they swing against the drawer: back as it starts, forward as it stops, then
  // settle. a damped pendulum driven by the drawer's acceleration, integrated over the last three seconds on
  // every frame, so any t always gives the same pose (the still, reduced motion and the share card agree).
  function swing(t: number, at: (t: number) => number) {
    const dt = 1 / 240, n = 720, w = TAU / 0.7, zeta = 0.3, G = 2.6;
    let x = 0, v = 0, p0 = at(t - (n + 1) * dt), p1 = at(t - n * dt);
    for (let i = n - 1; i >= 0; i--) {
      const p2 = at(t - i * dt), acc = (p2 - 2 * p1 + p0) / (dt * dt);
      v += (-w * w * x - 2 * zeta * w * v - G * acc) * dt;
      x += v * dt;
      p0 = p1;
      p1 = p2;
    }
    return x;
  }

  // the cabinet. on the hero the second drawer runs open, row 42 lifts, holds, drops, the drawer closes, rests.
  // u = 0 is the held pose. on the floor the drawer stays shut and the cabinet only sways.
  function cabinet(t: number, shut: boolean) {
    const T = shut ? 24 : 16;
    const phase = (t: number) => (((t / T) % 1) + 1) % 1;
    const u = phase(t);
    yaw = (shut ? 0.55 : -0.55) + (shut ? 0.2 : 0.32) * sn(TAU * u);
    pitch = 0.4 + 0.03 * cs(TAU * u);
    const fld = field(), dark = mix(fld, "#000000", 0.3);
    const X = 0.5, Y0 = 0.07, Y1 = 2, Z = 0.56;
    const openAt = (t: number) => {
      const u = phase(t);
      return 0.6 * (u < 0.75 ? 1 - s5(0.5, 0.62, u) : s5(0.8, 0.92, u));
    };
    const open = shut ? 0 : openAt(t);
    const lean = shut ? 0 : swing(t, openAt); // how far the folder tops trail the drawer, in world units
    const lift = shut ? 0 : u < 0.75 ? 1 - ss(0.38, 0.47, u) : ss(0.92, 1, u);
    const DR = 1; // the second drawer from the top
    const drawer = (i: number) => {
      const yt = Y1 - 0.07 - i * 0.475;
      return [yt - 0.44, yt];
    };
    let tag: { p: P; a: number } | null = null;

    function frontPlate(yb: number, yt: number, z: number) {
      poly(rectZ(-0.44, 0.44, yb, yt, z), fld, 1, 1.25);
      poly(rectZ(-0.11, 0.11, yt - 0.13, yt - 0.05, z), null, 0.85, 1); // the label holder
      poly(rectZ(-0.15, 0.15, yb + 0.14, yb + 0.19, z), null, 0.95, 1.25); // the pull
      seg(proj([-0.15, yb + 0.165, z]), proj([0.15, yb + 0.165, z]), 0.4, 0.9);
    }
    const body = () => {
      const pl: [V3, V3, V3, V3, V3][] = [
        [[-X + 0.05, 0, Z - 0.05], [X - 0.05, 0, Z - 0.05], [X - 0.05, Y0, Z - 0.05], [-X + 0.05, Y0, Z - 0.05], [0, 0, 1]],
        [[X - 0.05, 0, Z - 0.05], [X - 0.05, 0, -Z + 0.05], [X - 0.05, Y0, -Z + 0.05], [X - 0.05, Y0, Z - 0.05], [1, 0, 0]],
        [[-X + 0.05, 0, -Z + 0.05], [-X + 0.05, 0, Z - 0.05], [-X + 0.05, Y0, Z - 0.05], [-X + 0.05, Y0, -Z + 0.05], [-1, 0, 0]],
        [[X - 0.05, 0, -Z + 0.05], [-X + 0.05, 0, -Z + 0.05], [-X + 0.05, Y0, -Z + 0.05], [X - 0.05, Y0, -Z + 0.05], [0, 0, -1]],
      ];
      for (const q of pl) if (faces(q[0], q[4])) poly(q.slice(0, 4), dark, 0.9, 1.1);
      const B: { n: V3; p: V3[] }[] = [
        { n: [0, 0, 1], p: rectZ(-X, X, Y0, Y1, Z) },
        { n: [0, 0, -1], p: rectZ(X, -X, Y0, Y1, -Z) },
        { n: [1, 0, 0], p: [[X, Y0, Z], [X, Y0, -Z], [X, Y1, -Z], [X, Y1, Z]] },
        { n: [-1, 0, 0], p: [[-X, Y0, -Z], [-X, Y0, Z], [-X, Y1, Z], [-X, Y1, -Z]] },
        { n: [0, 1, 0], p: [[-X, Y1, Z], [X, Y1, Z], [X, Y1, -Z], [-X, Y1, -Z]] },
      ];
      for (const b of B) {
        if (!faces(b.p[0], b.n)) continue;
        poly(b.p, fld, 1, 1.35);
        if (b.n[1] === 1)
          poly([[-X + 0.06, Y1, Z - 0.06], [X - 0.06, Y1, Z - 0.06], [X - 0.06, Y1, -Z + 0.06], [-X + 0.06, Y1, -Z + 0.06]], null, 0.35, 1);
        if (b.n[2] === 1) {
          for (let i = 0; i < 4; i++) {
            const [yb, yt] = drawer(i);
            if (i === DR && open > 0.004) poly(rectZ(-0.44, 0.44, yb, yt, Z), dark, 1, 1.25);
            else frontPlate(yb, yt, Z);
          }
        }
        if (b.n[0] !== 0) {
          const x = b.n[0] * X;
          seg(proj([x, Y1 - 0.1, Z - 0.06]), proj([x, Y1 - 0.1, -Z + 0.06]), 0.3, 1);
        }
      }
    };
    // the drawer is a box nearly the cabinet's depth, its folders fixed in it, k = 0 at the front. opening it
    // carries them out through the mouth; closing carries them back in, out of the light.
    const DEEP = 0.98, PICK = 1; // row 42 is the second folder from the front
    const drawerOut = () => {
      if (open <= 0.004) return;
      const [yb, yt] = drawer(DR), zf = Z + open, zb = zf - DEEP, wl = yb + 0.24, x0 = -0.42, x1 = 0.42;
      const fb = yb + 0.04, ft = yt - 0.1;
      const files: number[] = [];
      for (let z = zf - 0.075; z > zb + 0.05; z -= 0.062) files.push(z);
      // light falls off past the mouth: a folder goes into shadow as it slides in, and comes out of it
      const shade = (z: number) => ss(Z + 0.08, Z - 0.3, z);
      const folder = (k: number, z: number) => {
        const sh = shade(z);
        if (sh >= 1) return;
        const tx = [-0.3, -0.04, 0.2][k % 3], zt = z + lean;
        poly(
          [[x0 + 0.04, fb, z], [x1 - 0.04, fb, z], [x1 - 0.04, ft, zt], [tx + 0.14, ft, zt], [tx + 0.12, ft + 0.05, zt], [tx, ft + 0.05, zt], [tx - 0.02, ft, zt], [x0 + 0.04, ft, zt]],
          sh > 0 ? mix(fld, dark, sh) : fld, 0.82 * (1 - sh), 1.05,
        );
      };
      // the row that came up: a page drawn up out of its folder, three lines of data on it. it sits just behind
      // the folder's front leaf, so it rises out of the folder rather than appearing over it
      const page = (z: number) => {
        const up = lift * 0.47, xa = -0.3, xb = 0.24, t2 = ft - 0.07 + up, b2 = fb + 0.02 + up;
        poly([[xa, b2, z], [xb, b2, z], [xb, t2, z], [xa, t2, z]], fld, 1, 1.25);
        for (let r = 0; r < 3; r++) {
          const y = t2 - 0.06 - r * 0.05;
          seg(proj([xa + 0.05, y, z]), proj([xb - 0.05 - (r === 2 ? 0.16 : 0), y, z]), 0.75, 1);
        }
        poly([[xa + 0.02, t2, z], [xa + 0.16, t2, z], [xa + 0.14, t2 + 0.05, z], [xa + 0.04, t2 + 0.05, z]], HOT, 1, 1.25);
        tag = { p: proj([xa + 0.09, t2 + 0.05, z]), a: lift };
      };
      const walls = (za: number, zz: number) =>
        [x0, x1]
          .map((x): V3[] => [[x, yb + 0.03, za], [x, yb + 0.03, zz], [x, wl, zz], [x, wl, za]])
          .sort((a, b) => depth(a) - depth(b));

      // inside the cabinet: what shows of the drawer through the opening, clipped to it
      const hole = rectZ(-0.44, 0.44, yb, yt, Z);
      ctx.save();
      ctx.beginPath();
      hole.map(proj).forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
      ctx.clip();
      poly(walls(Math.max(zb, -Z + 0.04), Z)[0], dark, 0.3, 1);
      for (let k = files.length - 1; k >= 0; k--) if (files[k] <= Z) folder(k, files[k]);
      ctx.restore();
      poly(hole, null, 1, 1.25); // the opening's edge, clean over whatever showed through it

      // outside: the part of the drawer that has come out
      const sides = walls(Z, zf);
      poly([[x0, yb + 0.03, Z], [x1, yb + 0.03, Z], [x1, yb + 0.03, zf], [x0, yb + 0.03, zf]], dark, 0.6, 1);
      poly(sides[0], dark, 0.8, 1.1);
      for (let k = files.length - 1; k >= 0; k--) {
        if (files[k] <= Z) continue;
        if (k === PICK && lift > 0) page(files[k] - 0.016);
        folder(k, files[k]);
      }
      poly(sides[1], fld, 1, 1.25);
      frontPlate(yb, yt, zf);
      poly([[-0.44, yt, Z + open - 0.04], [0.44, yt, Z + open - 0.04], [0.44, yt, zf], [-0.44, yt, zf]], fld, 0.9, 1.1);
    };
    if (cs(yaw) > 0) {
      body();
      drawerOut();
    } else {
      drawerOut();
      body();
    }
    const tg = tag as { p: P; a: number } | null;
    if (tg && tg.a > 0.01) leader(tg.p[0] - 2, tg.p[1] - 3, CX - S * 1.12, CY - S * 1.7, "42", tg.a);
  }

  return {
    size() {
      const r = canvas.getBoundingClientRect();
      DPR = Math.min(2, window.devicePixelRatio || 1);
      W = r.width;
      H = r.height;
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      mono = getComputedStyle(canvas).fontFamily || "monospace";
      thin = W < 360 ? 1.2 : 1;
    },
    render(t: number) {
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = WHITE;
      ctx.lineJoin = ctx.lineCap = "round";
      S = H / 3.3;
      CX = W / 2;
      CY = H / 2 + S * 0.93 - S * 0.05;
      cabinet(t, variant === "floor");
      ctx.globalAlpha = 1;
    },
  };
}
