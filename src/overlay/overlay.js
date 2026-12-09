// Plays the reminder animation: walk in N steps -> stop -> turn -> greet + bubble -> idle -> walk away.
// Water reminders greet with a wave; break reminders with a big stretch, then a relaxed idle.
(() => {
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');
  const BASE = '../assets/generated/';
  let manifest = null;
  const sheetCache = new Map();

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingQuality = 'high';
  }
  addEventListener('resize', resize);
  resize();

  // what each kind of reminder plays between walking in and walking off
  const KINDS = {
    water: { greet: 'wave', rest: 'idle', bubbleAt: 8 },
    brk: { greet: 'stretch', rest: 'breakIdle', bubbleAt: 22 },
  };
  const WALK = ['walkLeft', 'stopLeftA', 'stopLeftB', 'turnFront', 'turnRight', 'startRight', 'walkRight'];
  async function loadSheets(avatar, k) {
    const key = `${avatar}|${k.greet}`;
    if (sheetCache.has(key)) return sheetCache.get(key);
    const out = {};
    await Promise.all([...WALK, k.greet, k.rest].map(async (name) => {
      const sq = manifest.sequences[name];
      // unpacked once into a decoded sprite sheet (see ../sprites.js)
      out[name] = await window.loadSpriteSheet(`${BASE}${avatar}/${sq.file}`, sq.frames, manifest);
      window.hydra.alive();
    }));
    for (const old of sheetCache.values()) Object.values(old).forEach((b) => b.close && b.close());
    sheetCache.clear(); // keep memory low: only one set cached
    sheetCache.set(key, out);
    return out;
  }

  // ---------------------------------------------------------------- sound: soft synthesized water "bloop"
  function bloop() {
    try {
      const ac = new AudioContext();
      const t = ac.currentTime;
      [0, 0.16].forEach((d, i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(i ? 520 : 380, t + d);
        o.frequency.exponentialRampToValueAtTime(i ? 1100 : 900, t + d + 0.12);
        g.gain.setValueAtTime(0.0001, t + d);
        g.gain.exponentialRampToValueAtTime(0.18, t + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.22);
        o.connect(g).connect(ac.destination);
        o.start(t + d); o.stop(t + d + 0.25);
      });
      setTimeout(() => ac.close(), 800);
    } catch { /* audio unavailable */ }
  }

  // ---------------------------------------------------------------- player
  let job = null, kind = KINDS.water, sheets = null, phase = null, seqName = null, frame = 0, played = 0;
  let baseX = 0, hipX = 0, lastT = 0, acc = 0, raf = 0, dismissTimer = 0, leaving = false;

  function setSeq(name) {
    // carry over the hip position so the next sequence starts where the last one ended
    seqName = name; frame = 0; played = 0; baseX = hipX;
  }
  function seq() { return manifest.sequences[seqName]; }

  function step() {
    const sq = seq();
    frame++; played++;
    if (frame >= sq.frames) {
      if (sq.loop) { frame = 0; baseX += sq.cycleDx * job.scale; }
      else { frame = sq.frames - 1; return onSeqEnd(); }
    }
    hipX = baseX + sq.x[frame] * job.scale;
    afterStep();
  }
  function afterStep() {
    const sq = seq();
    if (phase === 'walkIn' && played >= job.steps * sq.stepFrames) {
      // after an even number of steps the left foot leads, after odd the right foot leads
      phase = 'stop';
      setSeq(job.steps % 2 === 0 ? 'stopLeftA' : 'stopLeftB');
    } else if (phase === 'wave' && frame === kind.bubbleAt) {
      showBubble();
    } else if (phase === 'walkOut') {
      const left = hipX - manifest.anchorX * job.scale;
      if (left > innerWidth + 10) finish();
    }
  }
  function onSeqEnd() {
    if (phase === 'stop') { phase = 'turn'; setSeq('turnFront'); }
    else if (phase === 'turn') { phase = 'wave'; setSeq(kind.greet); if (job.sound) bloop(); }
    else if (phase === 'wave') { phase = 'idle'; setSeq(kind.rest); armDismiss(); }
    else if (phase === 'turnAway') { phase = 'start'; setSeq('startRight'); }
    else if (phase === 'start') { phase = 'walkOut'; setSeq('walkRight'); }
    hipX = baseX + seq().x[frame] * job.scale;
  }

  function draw() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (!sheets || !seqName) return;
    const sq = seq(), img = sheets[seqName];
    const m = manifest, s = job.scale;
    const sx = (frame % m.cols) * m.frameW, sy = Math.floor(frame / m.cols) * m.frameH;
    const dw = m.frameW * s, dh = m.frameH * s;
    const dx = hipX - m.anchorX * s;
    const dy = innerHeight - m.groundY * s - 4;
    // soft contact shadow
    ctx.save();
    ctx.fillStyle = 'rgba(20, 40, 60, 0.18)';
    ctx.beginPath();
    ctx.ellipse(hipX, innerHeight - 4 - 1, 34 * s, 6 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.drawImage(img, sx, sy, m.frameW, m.frameH, dx, dy, dw, dh);
  }
  function loop(t) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(100, t - lastT); lastT = t;
    acc += dt;
    const fd = 1000 / manifest.fps;
    let n = 0;
    while (acc >= fd && n < 4) { acc -= fd; step(); n++; if (!job) return; }
    try { draw(); } catch (err) {
      // the avatar cannot be drawn: end the reminder rather than leave the message on its own
      console.error('could not draw the avatar', err);
      hideBubble();
      finish();
    }
  }

  // ---------------------------------------------------------------- bubble (separate window)
  let bubbleOpen = false;
  function showBubble() {
    if (leaving) return;
    const s = job.scale;
    bubbleOpen = true;
    // tip of the bubble's tail: just left of her cheek
    const reach = ['lavender', 'ruby'].includes(job.avatar) ? 86 : 70; // half width of her hair
    window.hydra.showBubble({ x: hipX - reach * s, y: innerHeight - 4 - 196 * s });
  }
  function hideBubble() { if (bubbleOpen) { bubbleOpen = false; window.hydra.hideBubble(); } }
  function armDismiss() {
    clearTimeout(dismissTimer);
    if (!leaving && !hovering && job.autoDismissSeconds > 0) dismissTimer = setTimeout(() => leave(null), job.autoDismissSeconds * 1000);
  }
  // do not walk away while the user is pointing at the message
  let hovering = false;
  window.hydra.onHover((on) => {
    hovering = on;
    if (!job) return;
    if (on) clearTimeout(dismissTimer); else if (phase === 'idle') armDismiss();
  });
  let leaveTimer = 0;
  function leave(action) {
    if (leaving || !job) return;
    leaving = true;
    clearTimeout(dismissTimer);
    leaveTimer = setTimeout(() => { hideBubble(); phase = 'turnAway'; setSeq('turnRight'); }, action === 'drank' || action === 'took' ? 1100 : 0);
  }
  window.hydra.onLeave(leave);
  function finish() {
    cancelAnimationFrame(raf);
    job = null; seqName = null; leaving = false;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    window.hydra.finished();
  }

  window.hydra.onPlay(async (j) => {
    cancelAnimationFrame(raf);
    clearTimeout(dismissTimer);
    clearTimeout(leaveTimer);
    bubbleOpen = false; hovering = false;
    leaving = false;
    kind = j.kind === 'break' ? KINDS.brk : KINDS.water;
    window.hydra.alive();
    try {
      if (!manifest) manifest = await (await fetch(BASE + 'manifest.json')).json();
      resize();
      sheets = await loadSheets(j.avatar, kind);
    } catch (err) {
      // never open the message without the avatar: give up on this reminder instead
      console.error('could not load the avatar', err);
      job = null;
      window.hydra.finished();
      return;
    }
    job = j;
    // start fully off-screen on the right edge
    hipX = innerWidth + manifest.anchorX * j.scale * 0.75;
    phase = 'walkIn';
    setSeq('walkLeft');
    hipX = baseX + seq().x[0] * j.scale;
    lastT = performance.now(); acc = 0;
    raf = requestAnimationFrame(loop);
  });
  // tell the app this window is alive while the avatar is on its way (see overlay:alive in main.js)
  setInterval(() => { if (job && !bubbleOpen && !leaving) window.hydra.alive(); }, 2000);
})();
