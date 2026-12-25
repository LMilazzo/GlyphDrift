/* An original picture to start with, painted in code so the repo ships no artwork files. */
function paintSample() {
  const c = document.createElement('canvas');
  c.width = 1600;
  c.height = 1000;
  const g = c.getContext('2d');
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#000';
  g.fillRect(0, 0, 1600, 1000);

  // Moon
  const mx = 800, my = 430, mr = 350;
  g.save();
  g.beginPath();
  g.arc(mx, my, mr, 0, 7);
  g.clip();
  let f = g.createRadialGradient(mx - 130, my - 140, 40, mx - 30, my - 30, mr * 1.12);
  f.addColorStop(0, '#d2d2d2');
  f.addColorStop(0.55, '#8a8a8a');
  f.addColorStop(1, '#1c1c1c');
  g.fillStyle = f;
  g.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
  for (let i = 0; i < 26; i++) { // dark seas
    const x = mx + (rnd() - 0.6) * 460, y = my + (rnd() - 0.55) * 460, r = 30 + rnd() * 85;
    f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, 'rgba(20,20,20,.5)');
    f.addColorStop(1, 'rgba(20,20,20,0)');
    g.fillStyle = f;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 70; i++) { // craters
    const x = mx + (rnd() - 0.5) * 680, y = my + (rnd() - 0.5) * 680, r = 4 + rnd() * rnd() * 34;
    g.lineWidth = 2 + r * 0.16;
    g.strokeStyle = 'rgba(240,240,240,.45)';
    g.beginPath(); g.arc(x, y, r, 0.3, 2.6); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,.5)';
    g.beginPath(); g.arc(x, y, r, 3.4, 5.8); g.stroke();
  }
  g.restore();

  // Hill the sword stands in
  f = g.createLinearGradient(0, 800, 0, 1000);
  f.addColorStop(0, '#8d8d8d');
  f.addColorStop(1, '#0a0a0a');
  g.fillStyle = f;
  g.beginPath();
  g.moveTo(330, 1000);
  for (let x = 330; x <= 1270; x += 18) {
    const t = (x - 800) / 470;
    g.lineTo(x, 815 + t * t * 185 + (rnd() - 0.5) * 22);
  }
  g.lineTo(1270, 1000);
  g.fill();

  // Black gap around the sword so it reads against the moon
  const blade = (grow) => {
    g.beginPath();
    g.moveTo(772 - grow, 300); g.lineTo(828 + grow, 300);
    g.lineTo(820 + grow, 850); g.lineTo(780 - grow, 850);
    g.closePath();
  };
  g.fillStyle = '#000';
  blade(20); g.fill();
  g.fillRect(640, 236, 320, 84);
  g.fillRect(764, 40, 72, 230);

  // Cloth: a wide ribbon tied at the guard, blowing right
  const cloth = (x0, y0, len, width, bend, sway, shade) => {
    for (let k = 0; k < 90; k++) {
      const v = k / 89 - 0.5;
      const fold = 0.5 + 0.5 * Math.sin(k * 0.42 + bend * 3);
      const l = (22 + 34 * fold) * shade;
      g.strokeStyle = `hsl(2 88% ${l}%)`;
      g.lineWidth = 4.5;
      g.beginPath();
      for (let i = 0; i <= 60; i++) {
        const t = i / 60;
        const spread = 14 + width * Math.pow(t, 0.75);
        const x = x0 + t * len + Math.sin(t * 5 + v * 2) * 20;
        const y = y0 + bend * t * t * 210 + Math.sin(t * 6.2 + sway) * 46 * t + v * spread * (1 - 0.35 * t * t);
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
    }
  };
  cloth(815, 285, 610, 230, 0.75, 1.2, 0.75);
  cloth(815, 280, 520, 170, -0.35, 0.2, 1);

  // Sword
  f = g.createLinearGradient(772, 0, 828, 0);
  f.addColorStop(0, '#ffffff'); f.addColorStop(0.46, '#d8d8d8');
  f.addColorStop(0.5, '#3a3a3a'); f.addColorStop(0.56, '#8c8c8c'); f.addColorStop(1, '#c4c4c4');
  g.fillStyle = f;
  blade(0); g.fill();
  f = g.createLinearGradient(0, 250, 0, 306);
  f.addColorStop(0, '#fff'); f.addColorStop(1, '#6a6a6a');
  g.fillStyle = f;
  g.beginPath();
  g.moveTo(652, 262); g.quadraticCurveTo(800, 240, 948, 262);
  g.lineTo(948, 290); g.quadraticCurveTo(800, 318, 652, 290); g.fill();
  for (const x of [652, 948]) { g.beginPath(); g.arc(x, 276, 21, 0, 7); g.fill(); }
  for (let y = 112; y < 250; y += 16) { // grip wrap
    f = g.createLinearGradient(780, 0, 820, 0);
    f.addColorStop(0, '#555'); f.addColorStop(0.4, '#e8e8e8'); f.addColorStop(1, '#333');
    g.fillStyle = f;
    g.beginPath(); g.moveTo(781, y); g.lineTo(819, y - 7); g.lineTo(819, y + 4); g.lineTo(781, y + 11); g.fill();
  }
  f = g.createRadialGradient(792, 74, 3, 800, 82, 34);
  f.addColorStop(0, '#fff'); f.addColorStop(1, '#555');
  g.fillStyle = f;
  g.beginPath(); g.arc(800, 82, 31, 0, 7); g.fill();
  return c;
}
