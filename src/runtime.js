/*
 * Glyphdrift runtime: turns an image into a grid of characters and animates them.
 *
 * Everything lives inside this one function, with no outside references, because
 * the exporter writes `GlyphdriftRuntime.toString()` into the standalone wallpaper page.
 */
function GlyphdriftRuntime() {
  'use strict';

  const DEFAULTS = {
    // picture
    fit: 'whole', zoom: 1.1, posX: 0, posY: 0.08,
    contrast: 1.1, brightness: -0.06, detail: 0, background: 0.04, invert: false,
    // characters
    charset: 'classic', custom: '', cell: 5, contours: true, dither: 0,
    // colour
    theme: 'black', accent: 'gold', accentColor: '#dfc681', accentReach: 0.5,
    // motion
    radius: 0.11, force: 1, rebuild: 1, glow: 0.8, stars: 0.4,
  };

  const THEMES = {
    charcoal: { bg: '#161719', fg: '#e6e4de', hi: '#ffffff', light: false },
    black: { bg: '#000000', fg: '#f2f2f2', hi: '#ffffff', light: false },
    blue: { bg: '#0000dc', fg: '#d3d3fb', hi: '#ffffff', light: false },
    paper: { bg: '#eeede8', fg: '#1b1c1e', hi: '#000000', light: true },
  };

  // Order does not matter: glyphs are sorted by how much ink they really use.
  const CHARSETS = {
    classic: '.,:;-~=+*!?7J5YP#&B@',
    letters: '.:ilcvxnzouaweXYUOQSKRNHWM',
    binary: '.01',
    code: '.,:;/|(){}[]<>=+*%$#',
    dots: null,
    pixels: null,
  };

  const STRIDE = 8; // home.xy, glyph, alpha, kind, edge, phase, seed
  const KIND = { body: 0, accent: 1, star: 2 };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  function makeRandom(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------------------------------------------------------------- glyphs */

  function buildAtlas(s, dpr) {
    const shape = s.charset === 'dots' || s.charset === 'pixels';
    const ch = Math.max(3, Math.round(s.cell * dpr * (shape ? 0.75 : 1)));
    const cw = shape ? ch : Math.max(2, Math.round(ch * 0.58));
    const tile = Math.max(cw, ch) + 2;
    const COLS = 16;

    let ramp;
    if (shape) {
      ramp = [1, 2, 3, 4, 5, 6, 7];
    } else {
      const text = s.charset === 'custom' ? s.custom || '.' : CHARSETS[s.charset] || CHARSETS.classic;
      ramp = [...new Set([...text])].filter((c) => c.trim()).slice(0, 200);
      if (!ramp.length) ramp = ['.'];
    }
    const strokes = shape ? [] : ['-', '\\', '|', '/'];
    const starSet = shape ? [] : ['.', '+', '*'];
    const all = [...ramp, ...strokes, ...starSet];

    const canvas = document.createElement('canvas');
    canvas.width = tile * COLS;
    canvas.height = tile * Math.ceil(all.length / COLS);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const face = '"Cascadia Mono", Consolas, Menlo, "DejaVu Sans Mono", monospace';
    ctx.font = `600 100px ${face}`;
    const fontPx = cw / (ctx.measureText('M').width / 100);
    ctx.font = `600 ${fontPx * 1.08}px ${face}`;

    all.forEach((g, i) => {
      const x = (i % COLS) * tile + tile / 2;
      const y = Math.floor(i / COLS) * tile + tile / 2;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - tile / 2, y - tile / 2, tile, tile);
      ctx.clip();
      if (shape) {
        const size = ch * 0.98 * Math.sqrt(g / 7);
        ctx.beginPath();
        if (s.charset === 'dots') ctx.arc(x, y, size / 2, 0, Math.PI * 2);
        else ctx.rect(Math.round(x - size / 2), Math.round(y - size / 2), Math.max(1, Math.round(size)), Math.max(1, Math.round(size)));
        ctx.fill();
      } else {
        ctx.fillText(g, x, y + ch * 0.04);
      }
      ctx.restore();
    });

    const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const pixels = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0; i < pixels.length; i++) pixels[i] = rgba[i * 4 + 3];

    const coverage = (index) => {
      const ox = (index % COLS) * tile;
      const oy = Math.floor(index / COLS) * tile;
      let sum = 0;
      for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) sum += pixels[(oy + y) * canvas.width + ox + x];
      return sum;
    };
    const levels = ramp.map((_, i) => ({ index: i, ink: coverage(i) })).sort((a, b) => a.ink - b.ink);
    const max = levels[levels.length - 1].ink || 1;
    levels.forEach((l) => { l.ink /= max; });

    return {
      cw, ch, tile, cols: COLS, pixels, width: canvas.width, height: canvas.height, levels,
      strokeBase: strokes.length ? ramp.length : -1,
      stars: starSet.length ? starSet.map((_, i) => ramp.length + strokes.length + i) : [levels[0].index, levels[1].index, levels[2].index],
    };
  }

  /* ------------------------------------------------------------ conversion */

  function blur(src, cols, rows, r) {
    const pass = (input, w, h, step, line) => {
      const out = new Float32Array(input.length);
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          let sum = 0;
          let n = 0;
          for (let k = Math.max(0, i - r); k <= Math.min(w - 1, i + r); k++) { sum += input[j * line + k * step]; n++; }
          out[j * line + i * step] = sum / n;
        }
      }
      return out;
    };
    return pass(pass(src, cols, rows, 1, cols), rows, cols, cols, 1);
  }

  // Clears the area connected to the picture's border that shares its main colour.
  function findBackground(rgb, inside, cols, rows, amount) {
    const n = cols * rows;
    const bg = new Uint8Array(n);
    if (amount <= 0) return bg;
    const tol = amount * 0.45;
    const isBorder = (i) => {
      const x = i % cols;
      const y = (i / cols) | 0;
      return x === 0 || y === 0 || x === cols - 1 || y === rows - 1 ||
        !inside[i - 1] || !inside[i + 1] || !inside[i - cols] || !inside[i + cols];
    };
    const bins = new Map();
    const border = [];
    for (let i = 0; i < n; i++) {
      if (!inside[i] || !isBorder(i)) continue;
      border.push(i);
      const key = ((rgb[i * 3] * 7.99) << 6) | ((rgb[i * 3 + 1] * 7.99) << 3) | (rgb[i * 3 + 2] * 7.99);
      const b = bins.get(key) || [0, 0, 0, 0];
      b[0]++; b[1] += rgb[i * 3]; b[2] += rgb[i * 3 + 1]; b[3] += rgb[i * 3 + 2];
      bins.set(key, b);
    }
    if (!border.length) return bg;
    const top = [...bins.values()].sort((a, b) => b[0] - a[0])[0];
    const main = [top[1] / top[0], top[2] / top[0], top[3] / top[0]];

    const ref = new Float32Array(n * 3);
    const dist = (i, r, g, b) => Math.hypot(rgb[i * 3] - r, rgb[i * 3 + 1] - g, rgb[i * 3 + 2] - b);
    const queue = [];
    for (const i of border) {
      if (dist(i, main[0], main[1], main[2]) < tol) {
        bg[i] = 1;
        ref.set(main, i * 3);
        queue.push(i);
      }
    }
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q];
      const x = i % cols;
      // Let the reference colour drift slightly so soft gradients are followed.
      const r = ref[i * 3] * 0.97 + rgb[i * 3] * 0.03;
      const g = ref[i * 3 + 1] * 0.97 + rgb[i * 3 + 1] * 0.03;
      const b = ref[i * 3 + 2] * 0.97 + rgb[i * 3 + 2] * 0.03;
      const visit = (j) => {
        if (j < 0 || j >= n || bg[j] || !inside[j] || dist(j, r, g, b) >= tol || dist(j, main[0], main[1], main[2]) >= tol * 2.5) return;
        bg[j] = 1;
        ref[j * 3] = r; ref[j * 3 + 1] = g; ref[j * 3 + 2] = b;
        queue.push(j);
      };
      if (x > 0) visit(i - 1);
      if (x < cols - 1) visit(i + 1);
      visit(i - cols);
      visit(i + cols);
    }
    return bg;
  }

  // Marks cells belonging to the one hue that keeps its colour.
  function findAccent(rgb, usable, count, s) {
    const out = new Uint8Array(count);
    if (s.accent === 'off') return out;
    const minSat = 0.72 - s.accentReach * 0.45;
    const reach = 10 + s.accentReach * 32;
    const hue = new Float32Array(count).fill(-1);
    const score = new Float32Array(24);
    const cells = new Uint32Array(24);
    let total = 0;
    for (let i = 0; i < count; i++) {
      if (!usable[i]) continue;
      total++;
      const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2];
      const max = Math.max(r, g, b);
      const c = max - Math.min(r, g, b);
      if (max < 0.16 || c / max < minSat) continue;
      let h = max === r ? ((g - b) / c) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4;
      h = (h * 60 + 360) % 360;
      hue[i] = h;
      const bin = Math.round(h / 15) % 24;
      score[bin] += c;
      cells[bin]++;
    }
    const named = { red: 0, gold: 42, green: 120, blue: 215, violet: 285 };
    let target = named[s.accent];
    if (target === undefined) {
      // An accent has to be selective, so a colour that fills the picture is ignored.
      let best = -1;
      for (let b = 0; b < 24; b++) {
        if (cells[b] > total * 0.3 || cells[b] < total * 0.004) continue;
        if (best < 0 || score[b] > score[best]) best = b;
      }
      if (best < 0) return out;
      target = best * 15;
    }
    for (let i = 0; i < count; i++) {
      if (hue[i] < 0) continue;
      const d = Math.abs(hue[i] - target);
      if (Math.min(d, 360 - d) <= reach) out[i] = 1;
    }
    return out;
  }

  function convert(image, W, H, s, dpr, atlas) {
    const { cw, ch, levels } = atlas;
    const cols = Math.ceil(W / cw);
    const rows = Math.ceil(H / ch);
    const n = cols * rows;
    const iw = image.naturalWidth || image.width;
    const ih = image.naturalHeight || image.height;
    const scale = (s.fit === 'fill' ? Math.max : Math.min)(W / iw, H / ih) * s.zoom;
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (W - dw) / 2 + (s.posX * W) / 2;
    const dy = (H - dh) / 2 + (s.posY * H) / 2;

    const canvas = document.createElement('canvas');
    canvas.width = cols;
    canvas.height = rows;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, dx / cw, dy / ch, dw / cw, dh / ch);
    const px = ctx.getImageData(0, 0, cols, rows).data;

    const rgb = new Float32Array(n * 3);
    const lum = new Float32Array(n);
    const inside = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const r = px[i * 4] / 255, g = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255;
      rgb[i * 3] = r; rgb[i * 3 + 1] = g; rgb[i * 3 + 2] = b;
      inside[i] = px[i * 4 + 3] > 110 ? 1 : 0;
      lum[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    const bg = findBackground(rgb, inside, cols, rows, s.background);
    const usable = new Uint8Array(n);
    for (let i = 0; i < n; i++) usable[i] = inside[i] && !bg[i] ? 1 : 0;
    const accent = findAccent(rgb, usable, n, s);
    const hist = new Uint32Array(256);
    let used = 0;
    for (let i = 0; i < n; i++) {
      // Pure reds and blues have little luminance; lift them so the accent keeps its shape.
      if (accent[i]) lum[i] = Math.max(lum[i], 0.8 * Math.max(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]));
      if (usable[i]) { hist[(lum[i] * 255) | 0]++; used++; }
    }

    // Stretch the subject's own tonal range, ignoring the outer 1%.
    let lo = 0, hi = 255, acc = 0;
    while (lo < 255 && (acc += hist[lo]) < used * 0.01) lo++;
    acc = 0;
    while (hi > 0 && (acc += hist[hi]) < used * 0.01) hi--;
    lo /= 255; hi /= 255;
    if (hi - lo < 0.08) { lo = Math.max(0, lo - 0.04); hi = lo + 0.12; }

    const norm = new Float32Array(n);
    for (let i = 0; i < n; i++) norm[i] = usable[i] ? clamp((lum[i] - lo) / (hi - lo), 0, 1) : 0;
    const soft = blur(norm, cols, rows, 2);
    const inverted = s.invert !== THEMES[s.theme].light;
    const tone = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (!usable[i]) continue;
      let v = norm[i] + s.detail * (norm[i] - soft[i]);
      if (inverted) v = 1 - v;
      tone[i] = clamp((v - 0.5) * s.contrast + 0.5 + s.brightness, 0, 1);
    }
    // Silhouette, used by the travelling outline glow.
    const mass = blur(tone, cols, rows, 1);
    const solid = (i) => usable[i] && mass[i] > 0.1;
    let mx = 0, my = 0, mn = 0;
    for (let i = 0; i < n; i++) if (solid(i)) { mx += (i % cols) * cw; my += ((i / cols) | 0) * ch; mn++; }
    mx /= mn || 1;
    my /= mn || 1;

    const random = makeRandom(1311);
    const data = [];
    const carry = new Float32Array(n + cols + 2);
    const half = atlas.tile / 2;
    const offX = Math.floor((W - cols * cw) / 2 + cw / 2 - half);
    const offY = Math.floor((H - rows * ch) / 2 + ch / 2 - half);

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const hx = offX + x * cw + half;
        const hy = offY + y * ch + half;
        const seed = random();
        let glyph = -1;
        let alpha = 0;
        let kind = KIND.body;
        let edge = 0;
        let phase = 0;

        if (tone[i] > 0.03) {
          const want = tone[i] + carry[i] * s.dither;
          let best = -1;
          let bestErr = Math.abs(want);
          for (let k = 0; k < levels.length; k++) {
            const e = Math.abs(levels[k].ink - want);
            if (e < bestErr) { bestErr = e; best = k; }
          }
          const err = clamp(want - (best < 0 ? 0 : levels[best].ink), -0.5, 0.5);
          if (x + 1 < cols) carry[i + 1] += (err * 7) / 16;
          carry[i + cols - 1] += (err * 3) / 16;
          carry[i + cols] += (err * 5) / 16;
          carry[i + cols + 1] += err / 16;
          if (best >= 0) glyph = levels[best].index;

          if (x > 0 && y > 0 && x < cols - 1 && y < rows - 1) {
            const gx = (tone[i + 1] - tone[i - 1]) / (2 * cw);
            const gy = (tone[i + cols] - tone[i - cols]) / (2 * ch);
            if (s.contours && atlas.strokeBase >= 0 && tone[i] < 0.62 && Math.hypot(gx, gy) * ch > 0.3) {
              const angle = (Math.atan2(gy, gx) + Math.PI * 1.5) % Math.PI; // along the edge
              glyph = atlas.strokeBase + (Math.round(angle / (Math.PI / 4)) % 4);
            }
            const framed = !inside[i - 1] || !inside[i + 1] || !inside[i - cols] || !inside[i + cols];
            const cut = framed && px[i * 4 + 3] === 255 && (Math.abs(hx - dx) < cw * 2 || Math.abs(hx - dx - dw) < cw * 2 || Math.abs(hy - dy) < ch * 2 || Math.abs(hy - dy - dh) < ch * 2);
            if (!cut && solid(i) && (!solid(i - 1) || !solid(i + 1) || !solid(i - cols) || !solid(i + cols))) edge = 1;
          }
          alpha = 0.3 + 0.7 * Math.pow(tone[i], 0.8);
          if (accent[i]) { kind = KIND.accent; alpha = Math.min(1, alpha + 0.18); }
          phase = Math.atan2(hy - my, hx - mx) / (Math.PI * 2);
        }

        if (glyph < 0) {
          const quiet = !usable[i] || mass[i] < 0.03;
          if (!quiet || random() > s.stars * 0.045) continue;
          const pick = random();
          glyph = atlas.stars[pick < 0.86 ? 0 : pick < 0.96 ? 1 : 2];
          alpha = 0.15 + 0.6 * Math.pow(random(), 2.5);
          kind = KIND.star;
          edge = 0;
        }
        data.push(hx, hy, glyph, alpha, kind, edge, phase, seed);
      }
    }
    return { data: new Float32Array(data), count: data.length / STRIDE, cols, rows };
  }

  /* --------------------------------------------------------------- shaders */

  const SIM_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec2 a_home;
  layout(location=5) in float a_seed;
  layout(location=6) in vec4 a_state;   // position, velocity
  layout(location=7) in float a_heat;   // 1 = just disturbed, 0 = settled
  uniform vec2 u_prev, u_ptr, u_ptrVel;
  uniform float u_dt, u_time, u_radius, u_active, u_force, u_rebuild;
  out vec4 v_state;
  out float v_heat;

  // Divergence-free drift: loose characters curl like smoke instead of jittering.
  vec2 curl(vec2 p, float t) {
    return vec2(cos(p.y * 1.7 + t) + 0.5 * cos(p.y * 3.9 - p.x * 1.3 - t * 1.4),
                sin(p.x * 1.5 - t * 0.8) + 0.17 * cos(p.y * 3.9 - p.x * 1.3 - t * 1.4));
  }

  void main() {
    vec2 p = a_state.xy, v = a_state.zw;
    float heat = a_heat;

    if (u_active > 0.01) {
      // Distance to the whole stroke since the last frame, so fast drags leave no gaps.
      vec2 seg = u_ptr - u_prev;
      float t = clamp(dot(p - u_prev, seg) / max(dot(seg, seg), 1e-4), 0.0, 1.0);
      vec2 d = p - (u_prev + seg * t);
      float dist = length(d);
      float R = u_radius * sqrt(u_active) * (0.86 + 0.28 * a_seed);
      float near = clamp(1.0 - dist / R, 0.0, 1.0);
      if (near > 0.0) {
        float a = a_seed * 6.2831;
        vec2 dir = dist > 0.5 ? d / dist : vec2(cos(a), sin(a));
        v += dir * near * R * 170.0 * u_force * u_dt;
        v += (u_ptrVel * 0.55 - v) * (1.0 - exp(-9.0 * near * u_force * u_dt));
        heat = max(heat, smoothstep(0.0, 0.22, near));
      }
    }

    float w = (4.2 + 2.6 * fract(a_seed * 7.13)) * u_rebuild;
    float k = w * w * mix(1.0, 0.04, heat);
    v += (a_home - p) * k * u_dt;
    v += curl(p / (u_radius * 1.1), u_time * 1.3) * heat * u_radius * 1.6 * u_dt;
    v *= exp(-2.0 * w * u_dt);
    p += v * u_dt;
    heat *= exp(-3.2 * u_rebuild * u_dt);

    vec2 off = p - a_home;
    if (heat < 0.02 && dot(off, off) < 0.16 && dot(v, v) < 16.0) { p = a_home; v = vec2(0.0); heat = 0.0; }
    v_state = vec4(p, v);
    v_heat = heat;
    gl_Position = vec4(0.0);
  }`;

  const SIM_FS = `#version 300 es
  precision lowp float; out vec4 o; void main() { o = vec4(0.0); }`;

  const DRAW_VS = `#version 300 es
  precision highp float;
  layout(location=0) in vec2 a_home;
  layout(location=1) in float a_glyph;
  layout(location=2) in float a_alpha;
  layout(location=3) in float a_kind;
  layout(location=4) in vec2 a_edge;    // is outline, angle around the subject
  layout(location=5) in float a_seed;
  layout(location=6) in vec4 a_state;
  uniform vec2 u_size;
  uniform float u_tile, u_time, u_glow, u_radius;
  uniform vec3 u_fg, u_hi, u_accent;
  out vec4 v_color;
  flat out float v_glyph;

  void main() {
    vec2 p = a_state.xy;
    float alpha = a_alpha;
    vec3 color = a_kind == 1.0 ? u_accent : u_fg;
    float shine = 0.0;

    if (a_kind == 2.0) {
      float tw = 0.5 + 0.5 * sin(u_time * (0.4 + 1.8 * a_seed) + a_seed * 90.0);
      alpha *= mix(1.0, 0.25 + 1.1 * tw * tw, step(0.001, u_glow));
    } else {
      float wave = 0.5 + 0.5 * cos(6.2831853 * a_edge.y - u_time * 0.8);
      shine = a_edge.x * pow(wave, 7.0) * 0.9;
      // A glint crosses the picture every nine seconds.
      float s = (a_home.x + (u_size.y - a_home.y) * 0.6) / (u_size.x + u_size.y * 0.6);
      float at = fract(u_time / 9.0) * 3.2 - 0.3;
      shine += exp(-pow((s - at) / 0.022, 2.0)) * a_alpha * 0.8;
      shine *= u_glow;
      alpha += min(length(p - a_home) / u_radius, 1.0) * 0.15;
    }

    v_color = vec4(mix(color, u_hi, clamp(shine, 0.0, 1.0) * 0.85), clamp(alpha + shine, 0.0, 1.0));
    v_glyph = a_glyph;
    gl_PointSize = u_tile;
    if (shine > 0.35) gl_PointSize = u_tile + 2.0 * floor(shine * u_tile * 0.12);
    gl_Position = vec4(p.x / u_size.x * 2.0 - 1.0, 1.0 - p.y / u_size.y * 2.0, 0.0, 1.0);
  }`;

  const DRAW_FS = `#version 300 es
  precision highp float;
  uniform sampler2D u_atlas;
  uniform vec2 u_grid;                  // atlas columns, rows
  in vec4 v_color;
  flat in float v_glyph;
  out vec4 o;
  void main() {
    vec2 cell = vec2(mod(v_glyph, u_grid.x), floor(v_glyph / u_grid.x));
    float ink = texture(u_atlas, (cell + gl_PointCoord) / u_grid).r;
    if (ink < 0.02) discard;
    o = vec4(v_color.rgb, v_color.a * ink);
  }`;

  /* ---------------------------------------------------------------- engine */

  function mount(canvas, image, settings, onBuild) {
    let s = { ...DEFAULTS, ...settings };
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('This browser does not support WebGL 2, which Glyphdrift needs to draw.');

    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    let sim, draw, atlasTex, staticBuf, stateBufs, vaos, feedback;
    let atlas = null;
    let art = null;
    let flip = 0;
    let dpr = 1;
    let raf = 0;
    let lastFrame = 0;
    let lastDrawn = 0;
    let clock = 0;
    let settle = 0; // seconds of simulation left to run; counted in frames so a paused page resumes
    let dirty = true;
    let rebuildTimer = 0;

    const ptr = { x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, seen: false, down: false, moved: -1e9, active: 0 };

    function program(vs, fs, varyings) {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
      }
      if (varyings) gl.transformFeedbackVaryings(p, varyings, gl.INTERLEAVED_ATTRIBS);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
      const u = {};
      const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < count; i++) {
        const { name } = gl.getActiveUniform(p, i);
        u[name] = gl.getUniformLocation(p, name);
      }
      return { p, u };
    }

    function initGL() {
      sim = program(SIM_VS, SIM_FS, ['v_state', 'v_heat']);
      draw = program(DRAW_VS, DRAW_FS);
      atlasTex = gl.createTexture();
      staticBuf = gl.createBuffer();
      stateBufs = [gl.createBuffer(), gl.createBuffer()];
      feedback = gl.createTransformFeedback();
      vaos = stateBufs.map((buf) => {
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, staticBuf);
        [[0, 2, 0], [1, 1, 2], [2, 1, 3], [3, 1, 4], [4, 2, 5], [5, 1, 7]].forEach(([loc, size, at]) => {
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE * 4, at * 4);
        });
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(6);
        gl.vertexAttribPointer(6, 4, gl.FLOAT, false, 20, 0);
        gl.enableVertexAttribArray(7);
        gl.vertexAttribPointer(7, 1, gl.FLOAT, false, 20, 16);
        gl.bindVertexArray(null);
        return vao;
      });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }

    function stir() { settle = 6 / Math.min(1, s.rebuild); }

    function build(scatter) {
      clearTimeout(rebuildTimer);
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2 || gl.isContextLost()) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const started = performance.now();
      atlas = buildAtlas(s, dpr);
      art = convert(image, canvas.width, canvas.height, s, dpr, atlas);

      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, atlas.width, atlas.height, 0, gl.RED, gl.UNSIGNED_BYTE, atlas.pixels);
      for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST);
      for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);

      const state = new Float32Array(art.count * 5);
      const spread = Math.min(canvas.width, canvas.height) * 0.35;
      for (let i = 0; i < art.count; i++) {
        let x = art.data[i * STRIDE];
        let y = art.data[i * STRIDE + 1];
        if (scatter) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * spread;
          x += Math.cos(a) * r;
          y += Math.sin(a) * r;
          state[i * 5 + 4] = 1;
        }
        state[i * 5] = x;
        state[i * 5 + 1] = y;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, staticBuf);
      gl.bufferData(gl.ARRAY_BUFFER, art.data, gl.STATIC_DRAW);
      for (const b of stateBufs) {
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, state, gl.DYNAMIC_COPY);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      stir();
      dirty = true;
      if (onBuild) onBuild({ count: art.count, cols: art.cols, rows: art.rows, ms: performance.now() - started });
    }

    function step(dt, now) {
      // Hovering opens the hole, but a cursor left parked lets the picture heal.
      const goal = !ptr.seen ? 0 : ptr.down ? 1 : now - ptr.moved < 700 ? 0.75 : 0;
      ptr.active += (goal - ptr.active) * (1 - Math.exp(-(goal > ptr.active ? 14 : 5) * dt));
      const ease = 1 - Math.exp(-18 * dt);
      ptr.vx += ((ptr.x - ptr.px) / dt - ptr.vx) * ease;
      ptr.vy += ((ptr.y - ptr.py) / dt - ptr.vy) * ease;
      const top = canvas.height * 2.5;
      const speed = Math.hypot(ptr.vx, ptr.vy);
      const limit = speed > top ? top / speed : 1;

      gl.useProgram(sim.p);
      const u = sim.u;
      gl.uniform2f(u.u_prev, ptr.px, ptr.py);
      gl.uniform2f(u.u_ptr, ptr.x, ptr.y);
      gl.uniform2f(u.u_ptrVel, ptr.vx * limit, ptr.vy * limit);
      gl.uniform1f(u.u_dt, dt);
      gl.uniform1f(u.u_time, clock);
      gl.uniform1f(u.u_radius, s.radius * Math.min(canvas.width, canvas.height));
      gl.uniform1f(u.u_active, ptr.active);
      gl.uniform1f(u.u_force, s.force);
      gl.uniform1f(u.u_rebuild, s.rebuild);
      gl.bindVertexArray(vaos[flip]);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, feedback);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, stateBufs[1 - flip]);
      gl.enable(gl.RASTERIZER_DISCARD);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, art.count);
      gl.endTransformFeedback();
      gl.disable(gl.RASTERIZER_DISCARD);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
      flip = 1 - flip;
      ptr.px = ptr.x;
      ptr.py = ptr.y;
    }

    function render() {
      const theme = THEMES[s.theme];
      const bg = hexToRgb(theme.bg);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(bg[0], bg[1], bg[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(draw.p);
      const u = draw.u;
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.uniform1i(u.u_atlas, 0);
      gl.uniform2f(u.u_grid, atlas.cols, atlas.height / atlas.tile);
      gl.uniform2f(u.u_size, canvas.width, canvas.height);
      gl.uniform1f(u.u_tile, atlas.tile);
      gl.uniform1f(u.u_time, clock);
      gl.uniform1f(u.u_glow, calm.matches ? 0 : s.glow);
      gl.uniform1f(u.u_radius, s.radius * Math.min(canvas.width, canvas.height));
      gl.uniform3fv(u.u_fg, hexToRgb(theme.fg));
      gl.uniform3fv(u.u_hi, hexToRgb(theme.hi));
      gl.uniform3fv(u.u_accent, hexToRgb(s.accentColor));
      gl.bindVertexArray(vaos[flip]);
      gl.drawArrays(gl.POINTS, 0, art.count);
      gl.bindVertexArray(null);
    }

    function frame(now) {
      raf = requestAnimationFrame(frame);
      if (!art || !art.count && !dirty || gl.isContextLost()) return;
      const awake = ptr.down || settle > 0;
      const animated = s.glow > 0 && !calm.matches;
      // Once everything has settled, idle at 30 fps, or not at all if nothing moves.
      if (!awake && !dirty && (!animated || now - lastDrawn < 31)) return;
      const gap = now - lastFrame;
      if (gap > 250) { ptr.px = ptr.x; ptr.py = ptr.y; } // no stroke across a pause
      const dt = clamp(gap / 1000, 0.001, 1 / 30);
      lastFrame = now;
      lastDrawn = now;
      clock += dt;
      if (awake) { step(dt, now); settle -= dt; }
      render();
      dirty = false;
    }

    function onMove(e) {
      const rect = canvas.getBoundingClientRect();
      ptr.x = (e.clientX - rect.left) * dpr;
      ptr.y = (e.clientY - rect.top) * dpr;
      if (!ptr.seen) { ptr.px = ptr.x; ptr.py = ptr.y; ptr.vx = ptr.vy = 0; }
      ptr.seen = true;
      ptr.moved = performance.now();
      stir();
    }
    function onDown(e) {
      if (e.button) return;
      onMove(e);
      ptr.down = true;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointer */ }
    }
    function onUp(e) {
      ptr.down = false;
      stir();
      if (e.pointerType === 'touch') ptr.seen = false;
    }
    function onLeave() { if (!ptr.down) ptr.seen = false; }
    function onLost(e) { e.preventDefault(); }
    function onRestored() { initGL(); build(false); }

    const events = { pointermove: onMove, pointerdown: onDown, pointerup: onUp, pointercancel: onUp, pointerleave: onLeave, webglcontextlost: onLost, webglcontextrestored: onRestored };
    for (const [name, fn] of Object.entries(events)) canvas.addEventListener(name, fn);
    canvas.style.touchAction = 'none';

    const observer = new ResizeObserver(() => {
      const rect = canvas.getBoundingClientRect();
      if (Math.round(rect.width * dpr) === canvas.width && Math.round(rect.height * dpr) === canvas.height) return;
      clearTimeout(rebuildTimer);
      rebuildTimer = setTimeout(() => build(false), 120);
    });

    initGL();
    build(true);
    observer.observe(canvas);
    raf = requestAnimationFrame(frame);

    const LIVE = new Set(['accentColor', 'radius', 'force', 'rebuild', 'glow']);
    return {
      update(next) {
        const changed = Object.keys(next).filter((k) => next[k] !== s[k]);
        s = { ...s, ...next };
        dirty = true;
        if (changed.some((k) => !LIVE.has(k))) build(false);
      },
      setImage(next) { image = next; build(true); },
      destroy() {
        cancelAnimationFrame(raf);
        clearTimeout(rebuildTimer);
        observer.disconnect();
        for (const [name, fn] of Object.entries(events)) canvas.removeEventListener(name, fn);
      },
    };
  }

  return { DEFAULTS, THEMES, CHARSETS, mount };
}
