(async () => {
  const $ = (id) => document.getElementById(id);
  const BASE = '../assets/generated/';
  const init = await window.hydra.getSettings();
  let S = init.settings;
  const avatars = init.manifest.avatars;
  const defaults = init.defaultMessages;
  const manifest = await (await fetch(BASE + 'manifest.json')).json();

  let toastT;
  let lastStatus = init.status, breaksReady = false;
  async function save(patch) {
    S = await window.hydra.saveSettings(patch);
    const t = $('toast'); t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1100);
    render();
  }

  // ---------------- status
  function showStatus(st) {
    $('today').textContent = st.today;
    const fmt = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    $('status').textContent = !st.enabled ? 'Reminders are turned off'
      : st.pausedUntil && st.pausedUntil > Date.now() ? `Paused until ${fmt(st.pausedUntil)}`
        : st.nextAt ? `Next reminder at ${fmt(st.nextAt)} · every ${S.intervalMinutes} min` : 'Ready';
    $('devHint').hidden = st.isPackaged;
    $('dashStatus').textContent = $('status').textContent;
    showDashboard(st);
    lastStatus = st;
    if (breaksReady) renderBreaks();
  }

  // ---------------- dashboard: today's total + one bar per day for the last week
  function showDashboard(st) {
    const days = st.history || [];
    $('dashToday').textContent = st.today;
    $('dashTodayLabel').textContent = st.today === 1 ? 'glass today' : 'glasses today';
    $('resetToday').disabled = !st.today;
    const total = days.reduce((n, d) => n + d.count, 0);
    $('dashSummary').textContent = `${total} this week · ${(total / (days.length || 1)).toFixed(1)} a day`;
    const top = Math.max(4, ...days.map((d) => d.count)); // short bars for a slow week instead of full-height ones
    const bars = $('bars');
    bars.innerHTML = '';
    days.forEach((d, i) => {
      const [y, mo, da] = d.date.split('-').map(Number), date = new Date(y, mo - 1, da);
      const isToday = i === days.length - 1;
      const col = document.createElement('div');
      col.className = 'bar' + (isToday ? ' now' : '') + (d.count ? '' : ' zero');
      col.title = `${date.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' })}: ${d.count} glass${d.count === 1 ? '' : 'es'}`;
      const val = document.createElement('span'); val.className = 'val'; val.textContent = d.count;
      const track = document.createElement('div'); track.className = 'track';
      const fill = document.createElement('i'); fill.style.height = `${d.count ? Math.max(6, (d.count / top) * 100) : 0}%`;
      track.appendChild(fill);
      const day = document.createElement('span'); day.className = 'day';
      day.textContent = isToday ? 'Today' : date.toLocaleDateString([], { weekday: 'short' });
      col.append(val, track, day);
      bars.appendChild(col);
    });
  }
  $('resetToday').onclick = async () => {
    if (!confirm("Reset today's glass count to 0?")) return;
    showStatus(await window.hydra.resetToday());
  };
  $('enabledTop').onchange = (e) => save({ enabled: e.target.checked });
  showStatus(init.status);
  window.hydra.onStatus(showStatus);
  // keep the chart right when the day changes while the window stays open
  setInterval(async () => showStatus(await window.hydra.getStatus()), 60 * 1000);

  // ---------------- general
  $('enabled').onchange = (e) => save({ enabled: e.target.checked });
  $('interval').onchange = (e) => { const v = Math.max(1, Math.min(480, Math.round(+e.target.value || 30))); save({ intervalMinutes: v }); };
  $('intervalChips').onclick = (e) => { const v = e.target.dataset.v; if (v) save({ intervalMinutes: +v }); };
  $('quiet').onchange = (e) => save({ quietHours: { ...S.quietHours, enabled: e.target.checked } });
  $('quietStart').onchange = (e) => save({ quietHours: { ...S.quietHours, start: e.target.value } });
  $('quietEnd').onchange = (e) => save({ quietHours: { ...S.quietHours, end: e.target.value } });
  $('autoStart').onchange = (e) => save({ autoStart: e.target.checked });
  $('autoLaunch').onchange = (e) => save({ autoLaunch: e.target.checked });
  const saveName = () => save({ userName: $('userName').value.trim().slice(0, 40) });
  $('saveName').onclick = saveName;
  $('userName').onkeydown = (e) => { if (e.key === 'Enter') saveName(); };
  $('userName').onblur = () => { if ($('userName').value.trim() !== (S.userName || '')) saveName(); };
  $('userName').oninput = () => { $('namePreview').textContent = $('userName').value.trim() || 'there'; };
  $('preview').onclick = () => window.hydra.previewNow();

  // ---------------- avatars (animated idle previews)
  const cards = avatars.map((a) => {
    const el = document.createElement('div');
    el.className = 'av';
    el.innerHTML = `<span class="tick">✓</span><span class="badge">Chosen</span><canvas width="264" height="360"></canvas><b>Laddoo · ${a.name}</b><small>${a.tagline}</small>`;
    const still = new Image(); still.src = `${BASE}${a.id}/preview.png`;
    el.onclick = () => {
      if (S.avatarMode === 'fixed') return save({ fixedAvatar: a.id });
      const set = new Set(S.enabledAvatars);
      if (set.has(a.id)) { if (set.size > 1) set.delete(a.id); } else set.add(a.id);
      save({ enabledAvatars: avatars.map((x) => x.id).filter((id) => set.has(id)) });
    };
    $('avatars').appendChild(el);
    const card = { a, el, ctx: el.querySelector('canvas').getContext('2d'), img: null, still };
    const idle = manifest.sequences.idle;
    window.loadSpriteSheet(`${BASE}${a.id}/${idle.file}`, idle.frames, manifest).then((sheet) => { card.img = sheet; }).catch(() => {});
    return card;
  });
  let f = 0;
  setInterval(() => {
    const sq = manifest.sequences.idle;
    f = (f + 1) % sq.frames;
    cards.forEach((c) => {
      c.ctx.clearRect(0, 0, 264, 360);
      if (c.img) {
        c.ctx.drawImage(c.img, (f % manifest.cols) * manifest.frameW, Math.floor(f / manifest.cols) * manifest.frameH, manifest.frameW, manifest.frameH, 0, 0, 264, 360);
      } else if (c.still.complete) c.ctx.drawImage(c.still, 0, 0);
    });
  }, 1000 / manifest.fps);

  $('avatarMode').onchange = (e) => save({ avatarMode: e.target.value });
  $('size').onclick = (e) => { const v = e.target.dataset.v; if (v) save({ size: v }); };
  $('steps').oninput = (e) => { $('stepsVal').textContent = e.target.value; };
  $('steps').onchange = (e) => save({ steps: +e.target.value });

  // ---------------- messages
  $('messageMode').onchange = (e) => save({ messageMode: e.target.value });
  $('fixedMessage').onchange = (e) => save({ fixedMessage: +e.target.value });
  $('useDefaults').onchange = (e) => save({ useDefaultMessages: e.target.checked });
  function addMsg() {
    const v = $('newMsg').value.trim();
    if (!v) return;
    $('newMsg').value = '';
    save({ customMessages: [...S.customMessages, v] });
  }
  $('addMsg').onclick = addMsg;
  $('newMsg').onkeydown = (e) => { if (e.key === 'Enter') addMsg(); };
  $('defCount').textContent = defaults.length;
  $('defaultList').innerHTML = defaults.map((m) => `<li><span></span></li>`).join('');
  [...$('defaultList').children].forEach((li, i) => { li.firstChild.textContent = defaults[i]; });

  // ---------------- behaviour
  $('autoDismiss').onchange = (e) => save({ autoDismissSeconds: +e.target.value });
  $('snooze').onchange = (e) => save({ snoozeMinutes: +e.target.value });
  $('sound').onchange = (e) => save({ sound: e.target.checked });

  // ---------------- break reminders
  const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const WEEKDAYS = [1, 2, 3, 4, 5], ALL = [0, 1, 2, 3, 4, 5, 6];
  const PRESETS = [
    { icon: '☕', text: 'Hourly break, 9–6 on weekdays', item: { label: 'Hourly break', mode: 'interval', everyMinutes: 60, from: '09:00', to: '18:00', days: WEEKDAYS } },
    { icon: '🧘', text: 'Stretch every 45 min', item: { label: 'Stretch', mode: 'interval', everyMinutes: 45, from: '09:00', to: '18:00', days: ALL } },
    { icon: '👀', text: 'Eye break every 20 min', item: { label: 'Eye break', mode: 'interval', everyMinutes: 20, from: '09:00', to: '18:00', days: WEEKDAYS, message: 'Look at something 20 feet away for 20 seconds 👀' } },
    { icon: '🍱', text: 'Lunch at 1:00 PM', item: { label: 'Lunch break', mode: 'alarm', time: '13:00', repeat: 'daily', days: ALL } },
    { icon: '🚶', text: 'Evening walk 6:30 PM, Mon–Fri', item: { label: 'Evening walk', mode: 'alarm', time: '18:30', repeat: 'days', days: WEEKDAYS } },
  ];
  const newId = () => 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const breaks = () => S.breaks || { enabled: true, items: [] };
  // update the local copy first, so quick clicks in a row each build on the previous change
  const saveBreaks = (patch) => { S = { ...S, breaks: { ...breaks(), ...patch } }; return save({ breaks: S.breaks }); };
  const iconFor = (it) => (it.mode === 'interval' ? '🔁' : it.repeat === 'once' ? '📌' : '⏰');
  function whenText(t) {
    if (!t) return '';
    const d = new Date(t), now = new Date();
    const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
    return days === 0 ? `today ${time}` : days === 1 ? `tomorrow ${time}` : `${d.toLocaleDateString([], { weekday: 'long' })} ${time}`;
  }

  $('breakPresets').innerHTML = '';
  PRESETS.forEach((p) => {
    const b = document.createElement('button');
    b.textContent = `${p.icon} ${p.text}`;
    b.onclick = () => saveBreaks({ enabled: true, items: [...breaks().items, { id: newId(), enabled: true, message: '', ...p.item }] });
    $('breakPresets').appendChild(b);
  });
  $('breaksEnabled').onchange = (e) => saveBreaks({ enabled: e.target.checked });
  $('previewBreak').onclick = () => window.hydra.previewBreak();

  function renderBreaks() {
    const B = breaks(), info = (lastStatus && lastStatus.breakInfo) || {};
    $('breaksEnabled').checked = B.enabled !== false;
    const n = (lastStatus && lastStatus.breaksToday) || 0;
    $('breaksToday').textContent = `${n} break${n === 1 ? '' : 's'} today`;
    const fmt = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    $('breakStatus').textContent = B.enabled === false ? 'Break reminders are turned off'
      : !B.items.some((it) => it.enabled) ? 'No break reminders yet – use a quick add or create your own'
        : lastStatus && lastStatus.nextBreakAt ? `Next break: ${lastStatus.nextBreakLabel} at ${fmt(lastStatus.nextBreakAt)}` : 'No upcoming breaks';
    const ul = $('breakList');
    ul.innerHTML = '';
    if (!B.items.length) { ul.innerHTML = '<li class="empty">No break reminders yet.</li>'; return; }
    B.items.forEach((it) => {
      const li = document.createElement('li');
      li.className = 'bk' + (it.enabled ? '' : ' off');
      const sw = document.createElement('label'); sw.className = 'switch'; sw.title = it.enabled ? 'Turn off' : 'Turn on';
      sw.innerHTML = '<input type="checkbox"><i></i>';
      const box = sw.querySelector('input'); box.checked = !!it.enabled;
      box.onchange = () => {
        let upd = { ...it, enabled: box.checked };
        // turning a finished one-time alarm back on moves it to today, or tomorrow if that time has passed
        if (box.checked && it.mode !== 'interval' && it.repeat === 'once' && !(info[it.id] && info[it.id].next)) {
          const [h, m] = String(it.time || '13:00').split(':').map(Number), d = new Date();
          if (d.getHours() * 60 + d.getMinutes() >= h * 60 + m) d.setDate(d.getDate() + 1);
          upd = { ...upd, date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` };
        }
        saveBreaks({ items: breaks().items.map((x) => (x.id === it.id ? upd : x)) });
      };
      const icon = document.createElement('span'); icon.className = 'bk-icon'; icon.textContent = iconFor(it);
      const main = document.createElement('div'); main.className = 'bk-main';
      const b = document.createElement('b'); b.textContent = it.label || 'Break';
      const sp = document.createElement('span'); sp.textContent = (info[it.id] && info[it.id].summary) || '';
      const sm = document.createElement('small');
      const next = info[it.id] && info[it.id].next;
      if (!it.enabled) sm.textContent = it.repeat === 'once' && it.mode !== 'interval' ? 'Done – switch on to use again' : 'Off';
      else if (next) { sm.textContent = `Next: ${whenText(next)}`; if (next - Date.now() < 3600e3) sm.className = 'soon'; }
      else sm.textContent = 'No upcoming time';
      main.append(b, sp, sm);
      if (it.message) { const msg = document.createElement('small'); msg.textContent = `“${it.message}”`; main.appendChild(msg); }
      const ed = document.createElement('button'); ed.className = 'icon'; ed.textContent = '✎'; ed.title = 'Edit'; ed.onclick = () => openForm(it);
      const del = document.createElement('button'); del.className = 'icon del'; del.textContent = '✕'; del.title = 'Delete';
      del.onclick = () => { if (confirm(`Delete “${it.label || 'Break'}”?`)) saveBreaks({ items: breaks().items.filter((x) => x.id !== it.id) }); };
      li.append(sw, icon, main, ed, del);
      ul.appendChild(li);
    });
  }

  // ---- the add / edit form
  let draft = null;
  $('bfDays').innerHTML = DAY.map((d, i) => `<button data-v="${i}">${d}</button>`).join('');
  function openForm(it) {
    const now = new Date(), soon = new Date(now.getTime() + 30 * 60e3);
    draft = it ? { ...it, days: [...(it.days || ALL)] } : {
      id: null, enabled: true, label: '', message: '', mode: 'alarm', repeat: 'daily',
      time: `${String(soon.getHours()).padStart(2, '0')}:${String(soon.getMinutes() < 30 ? 30 : 0).padStart(2, '0')}`,
      date: todayKey(), days: ALL, everyMinutes: 60, from: '09:00', to: '18:00',
    };
    if (!draft.date) draft.date = todayKey();
    $('bfTitle').textContent = it ? 'Edit break reminder' : 'New break reminder';
    $('bfLabel').value = draft.label || '';
    $('bfMessage').value = draft.message || '';
    $('breakForm').hidden = false;
    $('addBreak').hidden = true;
    renderForm();
    $('breakForm').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    $('bfLabel').focus();
  }
  function closeForm() { draft = null; $('breakForm').hidden = true; $('addBreak').hidden = false; }
  const repeatUI = () => (draft.repeat === 'days' && draft.days.join() === WEEKDAYS.join() ? 'weekdays' : draft.repeat || 'daily');
  function renderForm() {
    const alarm = draft.mode !== 'interval';
    [...$('bfMode').children].forEach((b) => b.classList.toggle('on', b.dataset.v === (alarm ? 'alarm' : 'interval')));
    $('bfAlarm').hidden = !alarm; $('bfInterval').hidden = alarm;
    $('bfTime').value = draft.time || '13:00';
    const rep = repeatUI();
    [...$('bfRepeat').children].forEach((b) => b.classList.toggle('on', b.dataset.v === rep));
    $('bfDateRow').style.display = alarm && rep === 'once' ? '' : 'none';
    $('bfDate').value = draft.date || todayKey();
    $('bfEvery').value = draft.everyMinutes || 60;
    [...$('bfEveryChips').children].forEach((b) => b.classList.toggle('on', +b.dataset.v === +draft.everyMinutes));
    $('bfFrom').value = draft.from || '09:00'; $('bfTo').value = draft.to || '18:00';
    // days: chosen days for "Choose days", and for intervals
    $('bfDaysRow').style.display = (alarm && (rep === 'days' || rep === 'weekdays')) || !alarm ? '' : 'none';
    [...$('bfDays').children].forEach((b) => b.classList.toggle('on', draft.days.includes(+b.dataset.v)));
    const err = validate();
    $('bfPreview').textContent = err || '';
    $('bfSave').disabled = !!err;
  }
  function validate() {
    if (draft.mode === 'interval') {
      if (!(draft.everyMinutes >= 5 && draft.everyMinutes <= 480)) return 'Choose an interval between 5 and 480 minutes.';
      if (!draft.days.length) return 'Pick at least one day.';
      return '';
    }
    if (!draft.time) return 'Choose a time.';
    if (draft.repeat === 'days' && !draft.days.length) return 'Pick at least one day.';
    if (draft.repeat === 'once') {
      const [y, mo, d] = String(draft.date || '').split('-').map(Number), [h, m] = draft.time.split(':').map(Number);
      if (!y || new Date(y, mo - 1, d, h, m) <= new Date()) return 'That time has already passed – pick a later time or date.';
    }
    return '';
  }
  $('bfMode').onclick = (e) => { const v = e.target.dataset.v; if (!v) return; draft.mode = v; if (v === 'interval' && draft.repeat !== 'days') draft.days = draft.days.length ? draft.days : ALL; renderForm(); };
  $('bfRepeat').onclick = (e) => {
    const v = e.target.dataset.v; if (!v) return;
    if (v === 'weekdays') { draft.repeat = 'days'; draft.days = [...WEEKDAYS]; }
    else if (v === 'days') { draft.repeat = 'days'; if (draft.days.join() === WEEKDAYS.join() || draft.days.length === 7) draft.days = []; }
    else draft.repeat = v;
    renderForm();
  };
  $('bfDays').onclick = (e) => {
    const v = e.target.dataset.v; if (v === undefined) return;
    const d = +v, set = new Set(draft.days);
    if (set.has(d)) set.delete(d); else set.add(d);
    draft.days = [...set].sort();
    renderForm();
  };
  $('bfTime').oninput = (e) => { draft.time = e.target.value; renderForm(); };
  $('bfDate').oninput = (e) => { draft.date = e.target.value; renderForm(); };
  $('bfEvery').oninput = (e) => { draft.everyMinutes = Math.round(+e.target.value || 0); const err = validate(); $('bfPreview').textContent = err; $('bfSave').disabled = !!err; };
  $('bfEvery').onchange = () => renderForm();
  $('bfEveryChips').onclick = (e) => { const v = e.target.dataset.v; if (v) { draft.everyMinutes = +v; renderForm(); } };
  $('bfFrom').oninput = (e) => { draft.from = e.target.value; };
  $('bfTo').oninput = (e) => { draft.to = e.target.value; };
  $('bfCancel').onclick = closeForm;
  $('addBreak').onclick = () => openForm(null);
  $('bfSave').onclick = () => {
    if (validate()) return renderForm();
    const it = {
      ...draft,
      id: draft.id || newId(),
      enabled: true,
      label: $('bfLabel').value.trim().slice(0, 40) || (draft.mode === 'interval' ? 'Regular break' : 'Break'),
      message: $('bfMessage').value.trim().slice(0, 160),
    };
    if (it.mode === 'interval') { it.repeat = 'days'; }
    if (it.repeat === 'daily') it.days = [...ALL];
    const items = breaks().items;
    saveBreaks({ enabled: true, items: items.some((x) => x.id === it.id) ? items.map((x) => (x.id === it.id ? it : x)) : [...items, it] });
    closeForm();
  };
  breaksReady = true;

  function pool() {
    const custom = S.customMessages.filter(Boolean);
    return [...(S.useDefaultMessages || !custom.length ? defaults : []), ...custom];
  }

  function render() {
    $('enabled').checked = S.enabled;
    $('enabledTop').checked = S.enabled;
    $('interval').value = S.intervalMinutes;
    [...$('intervalChips').children].forEach((b) => b.classList.toggle('on', +b.dataset.v === +S.intervalMinutes));
    $('quiet').checked = S.quietHours.enabled;
    $('quietStart').value = S.quietHours.start; $('quietEnd').value = S.quietHours.end;
    $('quietRow').style.display = S.quietHours.enabled ? '' : 'none';
    $('autoStart').checked = S.autoStart;
    $('autoLaunch').checked = S.autoLaunch !== false;
    if (document.activeElement !== $('userName')) $('userName').value = S.userName || '';
    $('namePreview').textContent = (S.userName || '').trim() || 'there';
    $('avatarMode').value = S.avatarMode;
    $('avatarHint').textContent = S.avatarMode === 'fixed' ? 'Click a look to choose how Laddoo always visits.'
      : 'Click looks to include or exclude them. ' + (S.avatarMode === 'random' ? 'Laddoo will pop in with a different look each time.' : 'Laddoo will take turns through them.');
    cards.forEach(({ a, el }) => {
      const fixed = S.avatarMode === 'fixed';
      el.classList.toggle('off', !fixed && !S.enabledAvatars.includes(a.id));
      el.classList.toggle('chosen', fixed && S.fixedAvatar === a.id);
      el.querySelector('.tick').style.display = fixed ? 'none' : '';
    });
    [...$('size').children].forEach((b) => b.classList.toggle('on', b.dataset.v === S.size));
    $('steps').value = S.steps; $('stepsVal').textContent = S.steps;
    $('messageMode').value = S.messageMode;
    $('useDefaults').checked = S.useDefaultMessages;
    const p = pool();
    $('fixedMsgRow').style.display = S.messageMode === 'fixed' ? '' : 'none';
    $('fixedMessage').innerHTML = '';
    p.forEach((m, i) => { const o = document.createElement('option'); o.value = i; o.textContent = m; $('fixedMessage').appendChild(o); });
    $('fixedMessage').value = Math.min(S.fixedMessage, p.length - 1);
    const ul = $('customList'); ul.innerHTML = '';
    if (!S.customMessages.length) ul.innerHTML = '<li class="empty">No custom messages yet — add your own above.</li>';
    S.customMessages.forEach((m, i) => {
      const li = document.createElement('li');
      const sp = document.createElement('span'); sp.textContent = m;
      const del = document.createElement('button'); del.textContent = '✕'; del.title = 'Remove';
      del.onclick = () => save({ customMessages: S.customMessages.filter((_, j) => j !== i) });
      li.append(sp, del); ul.appendChild(li);
    });
    $('autoDismiss').value = String(S.autoDismissSeconds);
    $('snooze').value = String(S.snoozeMinutes);
    $('sound').checked = S.sound;
    renderBreaks();
  }
  render();
})();
