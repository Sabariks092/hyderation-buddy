// Sipsitter - main process
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const { Store, DEFAULTS } = require('./store');
const DEFAULT_MESSAGES = require('./messages');
const BREAK_MESSAGES = require('./break-messages');
const { nextFire, describe } = require('./break-schedule');
const manifest = require('./assets/generated/manifest.json');

// The app ID is kept from when the app was called Hydration Buddy, so the installer upgrades
// that install in place instead of adding a second app.
const APP_ID = 'com.hydrationbuddy.app';
const LOGIN_NAME = 'Sipsitter';
const OLD_LOGIN_NAME = 'HydrationBuddy';
const OLD_DATA_DIR = 'Hydration Buddy';
const SIZE_SCALE = { small: 0.6, medium: 0.8, large: 1.0 };
const ASSETS = path.join(__dirname, 'assets', 'generated');

let store, tray, settingsWin = null, overlayWin = null;
let timer = null, nextAt = null, pausedUntil = null, activeReminder = false, locked = false;
let bubbleWin = null, bubbleSize = null, bubbleAnchor = null, bubbleAnswered = false;
// The main process owns each reminder's lifetime. Backstop timers end it even if a window stops
// responding (after sleep, a locked screen or a GPU reset), so a reminder can never stay frozen.
let reminderStartedAt = 0, reminderJob = null, watchdog = null, bubbleHovering = false, closeTimer = null;
const INTRO_MS = 20000;   // load + walk in + turn + wave, with plenty of margin
const OUTRO_MS = 9000;    // turn away + walk off screen, with margin
const INTRO_MAX_MS = 90000; // a slow but alive avatar (busy PC) may take longer, never more than this
// Break reminders run on their own schedule next to the water reminders.
let breakTimer = null, breakCursor = Date.now(), nextBreak = null, pendingBreak = null, breakSnoozeTimer = null;
const BREAK_GRACE_MS = 10 * 60 * 1000; // a break missed while the PC slept is still shown if this recent
let keepTopTimer = null;

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.on('second-instance', () => openSettings());
app.setAppUserModelId(APP_ID);

// ------------------------------------------------------------------ auto start
// Settings and drinking history live in a folder named after the app. On the first start after
// the rename, bring them over from the old "Hydration Buddy" folder.
function migrateOldData() {
  const dir = app.getPath('userData');
  if (dir !== path.join(app.getPath('appData'), app.getName())) return; // a custom folder (tests)
  const old = path.join(app.getPath('appData'), OLD_DATA_DIR);
  if (old === dir) return;
  for (const f of ['settings.json', 'state.json']) {
    const src = path.join(old, f), dst = path.join(dir, f);
    try {
      if (fs.existsSync(src) && !fs.existsSync(dst)) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(src, dst); }
    } catch (err) { console.error('could not copy', f, err); }
  }
}
function applyAutoStart() {
  if (!app.isPackaged) return; // register electron.exe while developing
  // remove the start-with-Windows entry from before the rename, so the app does not start twice
  app.setLoginItemSettings({ openAtLogin: false, path: process.execPath, args: ['--hidden'], name: OLD_LOGIN_NAME });
  app.setLoginItemSettings({
    openAtLogin: !!store.get().autoStart,
    path: process.execPath,
    args: ['--hidden'],
    name: LOGIN_NAME,
  });
}

// ------------------------------------------------------------------ scheduling
function schedule(ms) {
  clearTimeout(timer);
  const s = store.get();
  if (!s.enabled) { nextAt = null; updateTray(); return; }
  const delay = ms ?? Math.max(1, Number(s.intervalMinutes) || 30) * 60 * 1000;
  nextAt = Date.now() + delay;
  timer = setTimeout(onTimer, delay);
  updateTray();
}
function inQuietHours() {
  const q = store.get().quietHours;
  if (!q || !q.enabled) return false;
  const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  const now = new Date(), cur = now.getHours() * 60 + now.getMinutes();
  const a = toMin(q.start), b = toMin(q.end);
  return a <= b ? cur >= a && cur < b : cur >= a || cur < b;
}
function onTimer() {
  if (pausedUntil && Date.now() < pausedUntil) return schedule(pausedUntil - Date.now());
  pausedUntil = null;
  if (locked || inQuietHours()) return schedule();
  showReminder(false);
  schedule();
}

// ------------------------------------------------------------------ choosing avatar & message
function messagePool() {
  const s = store.get();
  const custom = (s.customMessages || []).map((m) => String(m).trim()).filter(Boolean);
  const pool = [...(s.useDefaultMessages || !custom.length ? DEFAULT_MESSAGES : []), ...custom];
  return pool.length ? pool : DEFAULT_MESSAGES;
}
function pickNoRepeat(list, last) {
  if (list.length <= 1) return list[0];
  const opts = list.filter((x) => x !== last);
  return opts[Math.floor(Math.random() * opts.length)];
}
function chooseAvatar() {
  const s = store.get(), st = store.state;
  const all = manifest.avatars.map((a) => a.id);
  let enabled = (s.enabledAvatars || []).filter((id) => all.includes(id));
  if (!enabled.length) enabled = all;
  let id;
  if (s.avatarMode === 'fixed' && all.includes(s.fixedAvatar)) id = s.fixedAvatar;
  else if (s.avatarMode === 'sequence') id = enabled[(st.avatarSeq++) % enabled.length];
  else id = pickNoRepeat(enabled, st.lastAvatar);
  st.lastAvatar = id;
  return id;
}
function chooseBreakMessage() {
  const st = store.state;
  const msg = pickNoRepeat(BREAK_MESSAGES, st.lastBreakMessage);
  st.lastBreakMessage = msg;
  return msg;
}
function chooseMessage() {
  const s = store.get(), st = store.state;
  const pool = messagePool();
  let msg;
  if (s.messageMode === 'fixed') msg = pool[Math.min(pool.length - 1, Math.max(0, s.fixedMessage | 0))];
  else if (s.messageMode === 'sequence') msg = pool[(st.messageSeq++) % pool.length];
  else msg = pickNoRepeat(pool, st.lastMessage);
  st.lastMessage = msg;
  return msg;
}

// ------------------------------------------------------------------ overlay
function overlayBounds(scale) {
  const point = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(point);
  const wa = display.workArea;
  const width = Math.min(wa.width, Math.round(980 * Math.max(scale, 0.7)));
  const height = Math.min(wa.height, Math.round(manifest.frameH * scale + 190));
  return { x: wa.x + wa.width - width, y: wa.y + wa.height - height, width, height };
}
// The avatar window is made fresh for every reminder and destroyed afterwards. A transparent
// window that is hidden and shown again can come back blank on Windows while its animation keeps
// running, which left the message bubble on screen with no avatar next to it.
function createOverlay(bounds) {
  destroyOverlay();
  const win = new BrowserWindow({
    ...bounds, show: false, frame: false, transparent: true, resizable: false,
    movable: false, minimizable: false, maximizable: false, skipTaskbar: true, focusable: false,
    alwaysOnTop: true, hasShadow: false, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  overlayWin = win;
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true); // the avatar never takes clicks; the bubble has its own window
  win.on('closed', () => { if (overlayWin === win) { overlayWin = null; endReminder(); } });
  win.webContents.on('render-process-gone', () => { if (overlayWin === win) endReminder(); });
  win.on('unresponsive', () => { if (overlayWin === win) endReminder(); });
  win.loadFile(path.join(__dirname, 'overlay', 'overlay.html'));
  return win;
}
function destroyOverlay() {
  const win = overlayWin;
  overlayWin = null;
  if (win && !win.isDestroyed()) win.destroy();
}
function armWatchdog(ms) {
  clearTimeout(watchdog);
  watchdog = ms > 0 ? setTimeout(endReminder, ms) : null;
}
// kind: 'water' (default) or 'break'; item: the break schedule that fired (null for a preview)
function showReminder(isPreview, { kind = 'water', item = null } = {}) {
  if (activeReminder) {
    // A preview while one is on screen is ignored, and a break waits for the current reminder to
    // finish. A reminder that has been up for a while is replaced, so a stuck one never blocks the next.
    if (isPreview) return;
    if (Date.now() - reminderStartedAt < 60 * 1000) { if (kind === 'break') pendingBreak = item || {}; return; }
    endReminder();
  }
  if (kind === 'break') pendingBreak = null;
  activeReminder = true;
  reminderStartedAt = Date.now();
  const s = store.get();
  const scale = SIZE_SCALE[s.size] || 0.8;
  const isBreak = kind === 'break';
  const job = {
    kind,
    breakId: isBreak && item ? item.id || null : null,
    title: isBreak ? String((item && item.label) || 'Break time').slice(0, 40) : 'Hydration time',
    avatar: chooseAvatar(),
    message: isBreak ? (item && String(item.message || '').trim()) || chooseBreakMessage() : chooseMessage(),
    steps: Math.max(1, Math.min(12, s.steps | 0 || 5)),
    scale,
    autoDismissSeconds: Math.max(0, Number(s.autoDismissSeconds) || 0),
    snoozeMinutes: s.snoozeMinutes,
    sound: !!s.sound,
    preview: !!isPreview,
    today: isBreak ? store.breaksToday() : store.todayCount(),
    name: String(s.userName || '').trim().slice(0, 40),
  };
  job.message = personalize(job.message, job.name);
  store.saveState();
  reminderJob = job;
  bubbleHovering = false;
  const win = createOverlay(overlayBounds(scale));
  createBubble(job);
  win.webContents.once('did-finish-load', () => {
    if (overlayWin !== win) return;
    win.showInactive();
    win.webContents.send('overlay:play', job);
  });
  armWatchdog(INTRO_MS); // the avatar must reach the wave (and open the bubble) by then, or report it is alive
  startKeepOnTop();
  updateTray();
}
// Keep the avatar and the bubble above every other window (the active app, browsers with many
// tabs, other always-on-top windows) for as long as the reminder is on screen.
function startKeepOnTop() {
  clearInterval(keepTopTimer);
  keepTopTimer = setInterval(() => {
    for (const [w, level] of [[overlayWin, 0], [bubbleWin, 1]]) { // bubble last, so it ends up on top
      if (!w || w.isDestroyed() || !w.isVisible()) continue;
      w.setAlwaysOnTop(true, 'screen-saver', level);
      w.moveTop();
    }
  }, 1000);
}
function personalize(msg, name) {
  return String(msg).replace(/{name}/gi, name || 'friend');
}
function endReminder() {
  clearTimeout(watchdog); watchdog = null;
  clearInterval(keepTopTimer); keepTopTimer = null;
  activeReminder = false; reminderJob = null; bubbleHovering = false;
  destroyBubble();
  destroyOverlay();
  updateTray();
  // a break that came due while this reminder was on screen comes next
  if (pendingBreak) {
    const item = pendingBreak;
    pendingBreak = null;
    setTimeout(() => showReminder(false, { kind: 'break', item: item.id ? item : null }), 1500);
  }
}
// while the message is open: end after the auto-dismiss time plus the walk off, never while hovered
function armDismissBackstop() {
  if (!activeReminder || bubbleAnswered || !reminderJob) return;
  const secs = reminderJob.autoDismissSeconds;
  if (bubbleHovering || !secs) return armWatchdog(0);
  armWatchdog(secs * 1000 + OUTRO_MS + 4000);
}

// ------------------------------------------------------------------ speech bubble
// The bubble is a separate window, made fresh for each reminder. A window that switches between
// click-through and clickable stops receiving clicks after its first hide/show on Windows, so the
// avatar window is always click-through and this one is always clickable.
function createBubble(job) {
  destroyBubble();
  const win = new BrowserWindow({
    width: 400, height: 320, show: false, frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, skipTaskbar: true, focusable: false, alwaysOnTop: true, hasShadow: false,
    backgroundColor: '#00000000', title: 'Sipsitter Message',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  bubbleWin = win;
  win.setAlwaysOnTop(true, 'screen-saver', 1);
  win.webContents.once('did-finish-load', () => { if (!win.isDestroyed()) win.webContents.send('bubble:job', job); });
  win.on('closed', () => { if (bubbleWin === win) bubbleWin = null; });
  win.webContents.on('render-process-gone', () => { if (bubbleWin === win) endReminder(); });
  win.on('unresponsive', () => { if (bubbleWin === win) endReminder(); });
  win.loadFile(path.join(__dirname, 'bubble', 'bubble.html'));
}
function destroyBubble() {
  const win = bubbleWin;
  clearTimeout(closeTimer); closeTimer = null;
  bubbleWin = null; bubbleSize = null; bubbleAnchor = null; bubbleAnswered = false;
  if (win && !win.isDestroyed()) win.destroy();
}
function tryShowBubble() {
  if (!bubbleWin || bubbleWin.isDestroyed() || !bubbleSize || !bubbleAnchor || bubbleWin.isVisible()) return;
  if (!overlayWin || overlayWin.isDestroyed()) return;
  const o = overlayWin.getBounds(), wa = screen.getDisplayMatching(o).workArea;
  const x = Math.round(o.x + bubbleAnchor.x - bubbleSize.tipX), y = Math.round(o.y + bubbleAnchor.y - bubbleSize.tipY);
  bubbleWin.setBounds({
    x: Math.max(wa.x, x), y: Math.max(wa.y, Math.min(y, wa.y + wa.height - bubbleSize.h)),
    width: Math.ceil(bubbleSize.w), height: Math.ceil(bubbleSize.h),
  });
  bubbleWin.showInactive();
  bubbleWin.webContents.send('bubble:show');
  armDismissBackstop();
}
// fade out, then remove the window so it cannot block anything
function closeBubble() {
  const win = bubbleWin;
  bubbleAnchor = null;
  if (!win || win.isDestroyed()) return;
  win.setIgnoreMouseEvents(true);
  win.webContents.send('bubble:hide');
  setTimeout(() => { if (bubbleWin === win) destroyBubble(); }, 320);
}
// Windows can stop repainting or hit-testing transparent always-on-top windows after the screen
// was locked or the PC slept; re-assert them so the reminder stays visible and clickable.
function refreshReminderWindows() {
  for (const [w, level] of [[overlayWin, 0], [bubbleWin, 1]]) {
    if (!w || w.isDestroyed()) continue;
    w.setAlwaysOnTop(true, 'screen-saver', level);
    if (w === bubbleWin && !bubbleAnswered) w.setIgnoreMouseEvents(false);
    w.webContents.invalidate();
  }
}
const fromBubble = (e) => bubbleWin && !bubbleWin.isDestroyed() && e.sender === bubbleWin.webContents;
ipcMain.on('bubble:ready', (e, size) => { if (fromBubble(e)) { bubbleSize = size; tryShowBubble(); } });
ipcMain.on('bubble:hover', (e, on) => {
  if (!fromBubble(e)) return;
  bubbleHovering = !!on;
  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.webContents.send('overlay:hover', !!on);
  if (bubbleWin.isVisible()) armDismissBackstop();
});
const fromOverlay = (e) => overlayWin && !overlayWin.isDestroyed() && e.sender === overlayWin.webContents;
ipcMain.on('overlay:showBubble', (e, anchor) => { if (fromOverlay(e)) { bubbleAnchor = anchor; tryShowBubble(); } });
ipcMain.on('overlay:hideBubble', (e) => { if (fromOverlay(e)) closeBubble(); });
ipcMain.on('overlay:respond', (e, action) => {
  if (!fromBubble(e) || bubbleAnswered) return;
  bubbleAnswered = true;
  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.webContents.send('overlay:leave', action);
  // Close the bubble from here (after the "Yay" for a drink or a break) instead of waiting for the
  // avatar, and end the whole reminder even if the avatar never reports that it walked off.
  const linger = action === 'drank' || action === 'took' ? 1100 : 0;
  clearTimeout(closeTimer);
  closeTimer = setTimeout(closeBubble, linger + 150);
  armWatchdog(linger + OUTRO_MS);
  const job = reminderJob || {};
  const snoozeMs = Math.max(1, Number(store.get().snoozeMinutes) || 10) * 60 * 1000;
  if (job.kind === 'break') {
    if (action === 'took') store.addBreak();
    else if (action === 'snooze') {
      const item = (breakItems().find((it) => it.id === job.breakId)) || null;
      clearTimeout(breakSnoozeTimer);
      breakSnoozeTimer = setTimeout(() => showReminder(false, { kind: 'break', item }), snoozeMs);
    }
  } else if (action === 'drank') { store.addDrink(); schedule(); }
  else if (action === 'snooze') schedule(snoozeMs);
  sendStatus();
});
ipcMain.on('overlay:finished', (e) => { if (fromOverlay(e)) endReminder(); });
// the avatar is still loading or walking in: a busy PC can make that slow, so keep waiting while it
// reports in, up to INTRO_MAX_MS
ipcMain.on('overlay:alive', (e) => {
  if (!fromOverlay(e) || bubbleAnchor || bubbleAnswered) return;
  if (Date.now() - reminderStartedAt < INTRO_MAX_MS) armWatchdog(INTRO_MS);
});

// ------------------------------------------------------------------ break reminders
function breakItems() {
  const b = store.get().breaks || {};
  return b.enabled === false ? [] : (Array.isArray(b.items) ? b.items : []);
}
function scheduleBreaks() {
  clearTimeout(breakTimer);
  const now = Date.now();
  let soonest = null;
  for (const it of breakItems()) {
    const t = nextFire(it, now);
    if (t && (!soonest || t < soonest.t)) soonest = { t, it };
  }
  nextBreak = soonest;
  // wake for the next break, and at least once a minute so sleep, clock changes and edits are noticed
  breakTimer = setTimeout(checkBreaks, soonest ? Math.max(200, Math.min(soonest.t - now + 50, 60 * 1000)) : 60 * 1000);
}
function checkBreaks() {
  const now = Date.now();
  const due = [];
  for (const it of breakItems()) {
    const t = nextFire(it, breakCursor);
    if (t && t <= now) due.push({ t, it });
  }
  breakCursor = now;
  // a one-time alarm switches itself off once its time has come
  const done = due.filter((d) => d.it.mode !== 'interval' && d.it.repeat === 'once').map((d) => d.it.id);
  if (done.length) {
    const b = store.get().breaks;
    store.set({ breaks: { ...b, items: b.items.map((it) => (done.includes(it.id) ? { ...it, enabled: false } : it)) } });
  }
  // show the most recent one; breaks missed long ago (PC asleep) are skipped
  const fresh = due.filter((d) => now - d.t <= BREAK_GRACE_MS).sort((a, b) => b.t - a.t)[0];
  const paused = pausedUntil && now < pausedUntil;
  if (fresh && !paused && !locked) showReminder(false, { kind: 'break', item: fresh.it });
  scheduleBreaks();
  if (due.length) sendStatus();
}

// ------------------------------------------------------------------ settings window
function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) { settingsWin.show(); settingsWin.focus(); return; }
  settingsWin = new BrowserWindow({
    width: 900, height: 760, minWidth: 720, minHeight: 600, show: false, autoHideMenuBar: true,
    title: 'Sipsitter – Settings', icon: path.join(ASSETS, 'icon.png'), backgroundColor: '#f3f8fc',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  settingsWin.loadFile(path.join(__dirname, 'settings', 'settings.html'));
  settingsWin.once('ready-to-show', () => settingsWin.show());
  settingsWin.on('closed', () => { settingsWin = null; });
}
function status() {
  const now = Date.now(), b = store.get().breaks || {};
  return {
    nextAt, pausedUntil, today: store.todayCount(), history: store.history(7), enabled: store.get().enabled, isPackaged: app.isPackaged,
    breaksToday: store.breaksToday(),
    breaksEnabled: b.enabled !== false,
    nextBreakAt: nextBreak ? nextBreak.t : null,
    nextBreakLabel: nextBreak ? nextBreak.it.label || 'Break' : null,
    breakInfo: Object.fromEntries((b.items || []).map((it) => [it.id, { summary: describe(it), next: nextFire(it, now) }])),
  };
}
ipcMain.handle('status:get', () => status());
ipcMain.handle('stats:resetToday', () => { store.resetToday(); sendStatus(); return status(); });
function sendStatus() {
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('status', status());
  updateTray();
}
ipcMain.handle('settings:get', () => ({ settings: store.get(), manifest: { avatars: manifest.avatars }, defaultMessages: DEFAULT_MESSAGES, status: status() }));
ipcMain.handle('settings:defaults', () => DEFAULTS);
ipcMain.handle('settings:save', (_e, patch) => {
  const before = store.get();
  const after = store.set(patch || {});
  if (before.autoStart !== after.autoStart || before.autoLaunch !== after.autoLaunch) applyAutoStart();
  if (before.intervalMinutes !== after.intervalMinutes || before.enabled !== after.enabled) schedule();
  if (JSON.stringify(before.breaks) !== JSON.stringify(after.breaks)) scheduleBreaks();
  sendStatus();
  return after;
});
ipcMain.handle('reminder:preview', () => { showReminder(true); return true; });
ipcMain.handle('reminder:previewBreak', () => { showReminder(true, { kind: 'break' }); return true; });

// ------------------------------------------------------------------ tray
function fmtTime(t) { return new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
function updateTray() {
  if (!tray) return;
  const s = store.get();
  const paused = pausedUntil && Date.now() < pausedUntil;
  const tip = !s.enabled ? 'Sipsitter – reminders off'
    : paused ? `Sipsitter – paused until ${fmtTime(pausedUntil)}`
      : nextAt ? `Sipsitter – next reminder at ${fmtTime(nextAt)}` : 'Sipsitter';
  const breakLine = nextBreak ? `Next break: ${fmtTime(nextBreak.t)}${nextBreak.it.label ? ` (${nextBreak.it.label})` : ''}` : 'No breaks scheduled';
  tray.setToolTip(`${tip}\nGlasses today: ${store.todayCount()} · breaks: ${store.breaksToday()}${nextBreak ? `\n${breakLine}` : ''}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: nextAt && s.enabled ? `Next reminder: ${fmtTime(paused ? pausedUntil : nextAt)}` : 'Reminders are off', enabled: false },
    { label: breakLine, enabled: false },
    { label: `Glasses today: ${store.todayCount()} · breaks: ${store.breaksToday()}`, enabled: false },
    { type: 'separator' },
    { label: 'Remind me now', click: () => showReminder(true) },
    { label: 'Take a break now', click: () => showReminder(true, { kind: 'break' }) },
    { label: 'Hide the reminder', visible: activeReminder, click: endReminder },
    { label: 'I just drank water 💧', click: () => { store.addDrink(); schedule(); sendStatus(); } },
    paused
      ? { label: 'Resume reminders', click: () => { pausedUntil = null; schedule(); } }
      : { label: 'Pause for 1 hour', enabled: s.enabled, click: () => { pausedUntil = Date.now() + 3600e3; schedule(3600e3); } },
    { label: s.enabled ? 'Turn reminders off' : 'Turn reminders on', click: () => { store.set({ enabled: !s.enabled }); schedule(); sendStatus(); } },
    { type: 'separator' },
    { label: 'Settings…', click: openSettings },
    { label: 'Quit', click: () => { app.isQuitting = true; app.quit(); } },
  ]));
}
function createTray() {
  const img = nativeImage.createFromPath(path.join(ASSETS, 'tray.png'));
  img.addRepresentation({ scaleFactor: 2, buffer: require('fs').readFileSync(path.join(ASSETS, 'tray@2x.png')) });
  tray = new Tray(img);
  tray.on('click', openSettings);
  updateTray();
}

// ------------------------------------------------------------------ lifecycle
app.whenReady().then(() => {
  migrateOldData();
  store = new Store();
  const s = store.get();
  const first = !s.firstRunDone;
  if (first) store.set({ firstRunDone: true, autoStart: true });
  applyAutoStart();
  createTray();
  schedule();
  scheduleBreaks();
  powerMonitor.on('lock-screen', () => { locked = true; });
  powerMonitor.on('unlock-screen', () => { locked = false; refreshReminderWindows(); });
  powerMonitor.on('resume', () => { refreshReminderWindows(); schedule(); checkBreaks(); });
  screen.on('display-metrics-changed', refreshReminderWindows);
  // Auto launch: start silently in the tray and begin reminding. The first launch after
  // installing greets the user once so they can see it is running.
  const fromLogin = process.argv.includes('--hidden');
  if (first) setTimeout(() => showReminder(true), 6000);
  else if (!fromLogin && !store.get().autoLaunch) openSettings();
  setInterval(updateTray, 60 * 1000);
});
app.on('window-all-closed', (e) => { /* keep running in the tray */ });
