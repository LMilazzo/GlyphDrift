(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const runtime = GlyphdriftRuntime();
  const form = $('controls');
  const settings = { ...runtime.DEFAULTS };
  let image = null;
  let name = 'artwork';
  let art = null;
  let messageTimer = 0;

  function say(text, keep) {
    clearTimeout(messageTimer);
    $('message').textContent = text;
    $('message').hidden = false;
    if (!keep) messageTimer = setTimeout(() => { $('message').hidden = true; }, 6000);
  }

  /* Controls */
  function fillForm() {
    for (const el of form.elements) {
      if (!el.name) continue;
      if (el.type === 'checkbox') el.checked = settings[el.name];
      else el.value = settings[el.name];
      showValue(el);
    }
    $('custom-row').hidden = settings.charset !== 'custom';
  }
  function showValue(el) {
    const out = el.type === 'range' && el.closest('label').querySelector('output');
    if (!out) return;
    const step = el.step.split('.')[1];
    out.textContent = Number(el.value).toFixed(step ? step.length : 0);
  }
  let pending = null;
  form.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.name) return;
    settings[el.name] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value;
    showValue(el);
    $('custom-row').hidden = settings.charset !== 'custom';
    // Dragging a slider can fire many times per frame; rebuild once.
    if (!pending) pending = requestAnimationFrame(() => { pending = null; if (art) art.update(settings); });
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  $('reset').addEventListener('click', () => {
    Object.assign(settings, runtime.DEFAULTS);
    fillForm();
    if (art) art.update(settings);
  });

  /* Opening images */
  async function openFile(file) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      image = shrink(img, 2400);
      name = (file.name || 'artwork').replace(/\.[^.]+$/, '');
      $('message').hidden = true;
      if (art) art.setImage(image);
    } catch (_) {
      say(`Could not open ${file.name || 'that file'}. Try a PNG, JPEG or WebP image.`);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function shrink(img, limit) {
    const w = img.naturalWidth || img.width || 1000;
    const h = img.naturalHeight || img.height || 1000;
    const k = Math.min(1, limit / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  $('open').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', (e) => { openFile(e.target.files[0]); e.target.value = ''; });
  addEventListener('dragover', (e) => { e.preventDefault(); $('stage').classList.add('dropping'); });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('stage').classList.remove('dropping'); });
  addEventListener('drop', (e) => {
    e.preventDefault();
    $('stage').classList.remove('dropping');
    const file = e.dataTransfer.files[0];
    if (file) openFile(file);
    else say('Drop an image file from your computer.');
  });
  addEventListener('paste', (e) => {
    const item = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'));
    if (item) openFile(item.getAsFile());
  });

  /* Panel */
  function setPanel(open) {
    $('panel').hidden = !open;
    $('show-panel').hidden = open;
  }
  $('hide-panel').addEventListener('click', () => setPanel(false));
  $('show-panel').addEventListener('click', () => setPanel(true));
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'h' || e.ctrlKey || e.metaKey || e.altKey || /^(text)$/.test(e.target.type) || e.target.tagName === 'SELECT') return;
    setPanel($('panel').hidden);
  });

  /* Export: one HTML file holding the picture, the settings and the runtime. */
  function buildPage() {
    const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
    const picture = shrink(image, 1920).toDataURL('image/webp', 0.9);
    const bg = runtime.THEMES[settings.theme].bg;
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Glyphdrift</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:${bg}}canvas{display:block;width:100vw;height:100vh}</style>
</head>
<body>
<canvas id="art"></canvas>
<script>
${GlyphdriftRuntime.toString()}
const picture = new Image();
picture.onload = () => GlyphdriftRuntime().mount(document.getElementById('art'), picture, ${json(settings)});
picture.src = ${json(picture)};
</script>
</body>
</html>
`;
  }
  $('export').addEventListener('click', () => {
    if (!image) return;
    const file = `${name}-glyphdrift.html`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([buildPage()], { type: 'text/html' }));
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    say(`Exported ${file}.`);
  });

  fillForm();
  async function start() {
    const first = new Image();
    first.src = STARTING_IMAGE;
    await first.decode();
    if (!image) image = shrink(first, 2400); // unless one was opened while this loaded
    art = runtime.mount($('art'), image, settings, (r) => {
      $('info').textContent = `${r.cols} × ${r.rows} grid, ${r.count.toLocaleString()} characters. Drop or paste an image anywhere.`;
    });
  }
  start().catch((err) => say(err.message, true));
  window.glyphdrift = { openFile, buildPage, settings }; // handy from the console and in tests
})();
