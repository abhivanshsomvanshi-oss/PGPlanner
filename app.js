// ============================================================
//  MyPlanner – app.js
// ============================================================

const STORE = 'myplanner_v4';
let S = {
  plans:    {},   // "YYYY-MM-DD": [{id,text,time,done}]
  hourly:   {},   // "YYYY-MM-DD": [{id,hour,text,done}]
  checkins: {},   // "YYYY-MM-DD-HH": {planned,actual,label,ts}
  dayDone:  {},
  reviews:  [],
  wakeTime: null, // "YYYY-MM-DD" when user marked awake today
  sleepTime:null, // "YYYY-MM-DD" when user marked sleep today
  notif:    { morning: true, hourly: true, night: true },
  pen:      '#ffffff',
  theme:    'dark',
};

const MONTHS  = ['January','February','March','April','May','June',
                 'July','August','September','October','November','December'];
const DAYS_SH = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const HOURS   = ['5:00','6:00','7:00','8:00','9:00','10:00','11:00',
                 '12:00','13:00','14:00','15:00','16:00','17:00',
                 '18:00','19:00','20:00','21:00','22:00','23:00'];

let curMonth = {}, curDay = new Date(), selectedDate = null;
let deferredInstall = null, hourlyTimer = null;
let currentHourlyKey = null;

// ============================================================
//  BOOT
// ============================================================
window.addEventListener('DOMContentLoaded', () => {
  load();
  const now = new Date();
  curMonth  = { y: now.getFullYear(), m: now.getMonth() };
  curDay    = new Date(now);

  applyTheme(S.theme);
  applyPen(S.pen);
  syncSwatches(S.pen);
  syncThemeChips(S.theme);
  setHeaderDate(now);
  updateStatusPill();
  updateNotifPermBtn();

  el('tog-morning').checked = S.notif.morning;
  el('tog-hourly').checked  = S.notif.hourly;
  el('tog-night').checked   = S.notif.night;

  setTimeout(hideSplash, 1400);

  // Show morning overlay if not yet woken today
  if (S.notif.morning && S.wakeTime !== today()) {
    setTimeout(showMorningOverlay, 1800);
  }

  // Sunday review banner
  if (now.getDay() === 0) {
    setTimeout(() => el('sunday-banner').classList.remove('hidden'), 3000);
  }

  // Start hourly checker
  scheduleHourlyCheck();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
});

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstall = e;
  el('install-fab').style.display = 'flex';
});

function hideSplash() {
  const s = el('splash');
  s.classList.add('out');
  setTimeout(() => s.style.display = 'none', 500);
}

// ============================================================
//  PERSIST
// ============================================================
function load() {
  try {
    const d = localStorage.getItem(STORE);
    if (d) S = { ...S, ...JSON.parse(d) };
  } catch(e) {}
}
function save() {
  localStorage.setItem(STORE, JSON.stringify(S));
}

// ============================================================
//  UTILS
// ============================================================
function el(id) { return document.getElementById(id); }
function p2(n)  { return String(n).padStart(2, '0'); }
function today() {
  const n = new Date();
  return `${n.getFullYear()}-${p2(n.getMonth()+1)}-${p2(n.getDate())}`;
}
function key(d) {
  return `${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())}`;
}
function dkey(y, m, d) { return `${y}-${p2(m+1)}-${p2(d)}`; }

function snack(msg) {
  document.querySelectorAll('.snack').forEach(s => s.remove());
  const s = document.createElement('div');
  s.className = 'snack';
  s.textContent = msg;
  document.body.appendChild(s);
  setTimeout(() => s.remove(), 2800);
}

// ============================================================
//  HEADER
// ============================================================
function setHeaderDate(now) {
  const hr = now.getHours();
  el('header-greeting').textContent =
    hr < 12 ? 'Good morning!' : hr < 17 ? 'Good afternoon!' : 'Good evening!';
  el('header-date-label').textContent =
    `${DAYS_SH[now.getDay()]}, ${now.getDate()} ${MONTHS[now.getMonth()]}`;
}

function updateStatusPill() {
  const pill = el('status-pill');
  const dk   = today();
  if (S.sleepTime === dk) {
    pill.textContent = '😴 Sleeping';
    pill.className   = 'status-pill asleep';
  } else if (S.wakeTime === dk) {
    pill.textContent = '☀️ Awake';
    pill.className   = 'status-pill awake';
  } else {
    pill.textContent = '💤 Not started';
    pill.className   = 'status-pill';
  }
}

// ============================================================
//  VIEWS
// ============================================================
const VIEWS = ['today', 'monthly', 'daily', 'review'];

function showView(v) {
  VIEWS.forEach(id => {
    const e = el('view-' + id);
    if (e) { e.classList.remove('active'); e.classList.add('hidden'); }
    const b = el('bnav-' + id);
    if (b) b.classList.remove('active');
  });
  const t = el('view-' + v);
  if (t) { t.classList.remove('hidden'); t.classList.add('active'); }
  const b = el('bnav-' + v);
  if (b) b.classList.add('active');

  closeAllDrawers();
  if (v === 'today')   renderToday();
  if (v === 'monthly') renderMonthly();
  if (v === 'daily')   renderDaily();
  if (v === 'review')  renderReview();
}

function closeAllDrawers() {
  ['settings-drawer', 'notif-drawer', 'color-panel'].forEach(id => {
    el(id).classList.add('hidden');
  });
}

// ============================================================
//  MORNING OVERLAY
// ============================================================
function showMorningOverlay() {
  const dk    = today();
  const plans = S.plans[dk] || [];
  const list  = el('morning-plans');
  list.innerHTML = '';

  if (plans.length === 0) {
    list.innerHTML = `<div style="color:var(--text3);font-size:13px;padding:8px 0">
      No plans set for today.<br>Add some from Monthly calendar!
    </div>`;
  } else {
    plans.slice(0, 5).forEach(p => {
      const div = document.createElement('div');
      div.className = 'cc-plan-item';
      div.innerHTML = `<span>📌</span> ${p.text}`;
      list.appendChild(div);
    });
    if (plans.length > 5) {
      const more = document.createElement('div');
      more.style.cssText = 'font-size:12px;color:var(--text2);text-align:center;padding:4px';
      more.textContent = `+${plans.length - 5} more plans`;
      list.appendChild(more);
    }
  }
  el('morning-overlay').classList.remove('hidden');
}

function markAwake() {
  S.wakeTime = today();
  save();
  el('morning-overlay').classList.add('hidden');
  updateStatusPill();
  snack('☀️ Good morning! Have a great day!');
  renderToday();

  // Send browser notification if allowed
  pushNotif('☀️ Good Morning!', `You have ${(S.plans[today()]||[]).filter(p=>!p.done).length} plans for today. Let's crush it!`, 'bar-morning');
}

function closeMorningOverlay() {
  el('morning-overlay').classList.add('hidden');
}

// ============================================================
//  NIGHT OVERLAY
// ============================================================
function triggerNightOverlay() {
  const dk    = today();
  const plans = S.plans[dk] || [];
  const done  = plans.filter(p => p.done).length;
  const total = plans.length;
  const pct   = total ? Math.round(done / total * 100) : 0;

  const checkinCount = Object.keys(S.checkins).filter(k => k.startsWith(dk)).length;

  const statsEl = el('night-stats');
  statsEl.innerHTML = `
    <div class="cc-stat-box"><div class="cc-stat-num">${done}/${total}</div><div class="cc-stat-lbl">Plans Done</div></div>
    <div class="cc-stat-box"><div class="cc-stat-num">${pct}%</div><div class="cc-stat-lbl">Completion</div></div>
    <div class="cc-stat-box"><div class="cc-stat-num">${checkinCount}</div><div class="cc-stat-lbl">Hourly Logs</div></div>
    <div class="cc-stat-box"><div class="cc-stat-num">${S.dayDone[dk] ? '✅' : '—'}</div><div class="cc-stat-lbl">Day Complete</div></div>
  `;
  el('night-note').value = '';
  el('night-overlay').classList.remove('hidden');
}

function markSleep() {
  const note = el('night-note').value.trim();
  const dk   = today();
  S.sleepTime = dk;
  if (note) {
    if (!S.reviews) S.reviews = [];
    const now = new Date();
    S.reviews.push({
      date: `${now.getDate()}/${now.getMonth()+1}/${now.getFullYear()} (night note)`,
      good: note, improve: '', focus: ''
    });
  }
  save();
  el('night-overlay').classList.add('hidden');
  updateStatusPill();
  snack('🌙 Good night! Sleep well!');

  // Stop hourly timer when sleeping
  if (hourlyTimer) clearInterval(hourlyTimer);

  pushNotif('🌙 Good Night!', 'Rest well. Your hourly check-ins are paused until you wake up tomorrow.', 'bar-night');
}

function closeNightOverlay() {
  el('night-overlay').classList.add('hidden');
}

// ============================================================
//  TODAY VIEW
// ============================================================
function renderToday() {
  const dk    = today();
  const plans = S.plans[dk] || [];
  const done  = plans.filter(p => p.done).length;
  const total = plans.length;
  const pct   = total ? Math.round(done / total * 100) : 0;

  // Ring
  const circ = 314;
  el('ring-fill').style.strokeDashoffset = circ - (circ * pct / 100);
  el('ring-pct').textContent  = pct + '%';
  el('done-count').textContent = done;
  el('left-count').textContent = total - done;

  // Day complete button
  const dcb = el('day-complete-btn');
  if (S.dayDone[dk]) {
    dcb.textContent = '✅ Day Complete!';
    dcb.classList.add('done');
  } else {
    dcb.textContent = 'Mark Day Complete ✓';
    dcb.classList.remove('done');
  }

  // Wake/Sleep buttons state
  const btnAwake = el('btn-awake');
  const btnSleep = el('btn-sleep');
  if (S.wakeTime === dk) btnAwake.classList.add('active-ws');
  else                   btnAwake.classList.remove('active-ws');
  if (S.sleepTime === dk) btnSleep.classList.add('active-ws');
  else                    btnSleep.classList.remove('active-ws');

  // Tasks list
  const list = el('today-tasks-list');
  list.innerHTML = '';
  if (!plans.length) {
    list.innerHTML = `<div class="empty-state">
      <div class="es-icon">📝</div>No tasks for today<br>
      <small>Tap + to add or plan from Monthly tab</small>
    </div>`;
  } else {
    plans.forEach((p, i) => {
      list.appendChild(mkTaskCard(p,
        () => { S.plans[dk][i].done = !S.plans[dk][i].done; save(); renderToday(); },
        () => { S.plans[dk].splice(i, 1); save(); renderToday(); }
      ));
    });
  }

  renderUpcoming();
}

function mkTaskCard(p, onCheck, onDel) {
  const div  = document.createElement('div');
  div.className = 'task-card' + (p.done ? ' done' : '');
  const chk  = document.createElement('button');
  chk.className = 'task-check';
  chk.innerHTML = p.done ? '✓' : '';
  chk.onclick = onCheck;
  const body = document.createElement('div'); body.className = 'task-body';
  const txt  = document.createElement('div'); txt.className = 'task-text'; txt.style.color = S.pen; txt.textContent = p.text;
  const meta = document.createElement('div'); meta.className = 'task-meta';
  if (p.time) meta.textContent = '⏰ ' + p.time;
  body.appendChild(txt); body.appendChild(meta);
  const del  = document.createElement('button');
  del.className = 'task-del'; del.textContent = '🗑'; del.onclick = onDel;
  div.appendChild(chk); div.appendChild(body); div.appendChild(del);
  return div;
}

function renderUpcoming() {
  const strip = el('upcoming-strip');
  strip.innerHTML = '';
  const now = new Date(); let found = false;
  for (let i = 1; i <= 7; i++) {
    const d  = new Date(now); d.setDate(d.getDate() + i);
    const dk = key(d);
    const plans = S.plans[dk] || [];
    if (!plans.length) continue;
    found = true;
    const chip = document.createElement('div');
    chip.className = 'up-chip has-items';
    chip.innerHTML = `
      <div class="up-chip-date">${DAYS_SH[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()].slice(0,3)}</div>
      <div class="up-chip-count">${plans.filter(p=>!p.done).length} tasks</div>
      <div class="up-chip-sub">${plans.length} total</div>`;
    chip.onclick = () => { selectedDate = dk; showView('monthly'); selectDate(dk); };
    strip.appendChild(chip);
  }
  if (!found) {
    strip.innerHTML = '<div class="up-empty">No upcoming plans in the next 7 days 🎉</div>';
  }
}

function toggleDayComplete() {
  const dk = today();
  S.dayDone[dk] = !S.dayDone[dk];
  save();
  snack(S.dayDone[dk] ? '🎉 Day marked complete!' : 'Day completion removed');
  renderToday();
  const dcb2 = el('day-complete-btn2');
  if (dcb2) {
    dcb2.textContent = S.dayDone[dk] ? '✅ Day Complete!' : 'Mark Day Complete ✓';
    dcb2.classList.toggle('done', !!S.dayDone[dk]);
  }
}

// ============================================================
//  QUICK ADD
// ============================================================
function quickAddTask() {
  el('quick-modal').classList.remove('hidden');
  el('qm-date').value = today();
  el('qm-time').value = '';
  el('qm-input').value = '';
  setTimeout(() => el('qm-input').focus(), 150);
}
function closeQuickModal() { el('quick-modal').classList.add('hidden'); }
function saveQuickTask() {
  const text = el('qm-input').value.trim(); if (!text) return;
  const date = el('qm-date').value || today();
  const time = el('qm-time').value || '';
  if (!S.plans[date]) S.plans[date] = [];
  S.plans[date].push({ id: Date.now(), text, time, done: false });
  if (time) {
    if (!S.hourly[date]) S.hourly[date] = [];
    S.hourly[date].push({ id: Date.now()+1, hour: time.slice(0,5), text, done: false });
  }
  save(); closeQuickModal();
  snack('✅ Task added!');
  renderToday(); renderMonthly();
}

document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !el('quick-modal').classList.contains('hidden')) saveQuickTask();
  if (e.key === 'Enter' && el('dp-input') === document.activeElement)      addPlanFromPanel();
  if (e.key === 'Escape') {
    closeQuickModal(); closeSundayModal();
    closeAllDrawers(); closeNightOverlay(); closeMorningOverlay();
  }
});
document.addEventListener('click', e => {
  if (e.target.id === 'quick-modal')  closeQuickModal();
  if (e.target.id === 'sunday-modal') closeSundayModal();
  if (e.target.id === 'hourly-modal') closeHourlyModal();
});

// ============================================================
//  MONTHLY
// ============================================================
function renderMonthly() {
  el('cal-nav-title').textContent = `${MONTHS[curMonth.m]} ${curMonth.y}`;
  const grid  = el('month-grid'); grid.innerHTML = '';
  const first = new Date(curMonth.y, curMonth.m, 1).getDay();
  const total = new Date(curMonth.y, curMonth.m + 1, 0).getDate();
  const now   = new Date();

  for (let i = 0; i < first; i++) {
    const e = document.createElement('div'); e.className = 'mc empty'; grid.appendChild(e);
  }
  for (let d = 1; d <= total; d++) {
    const dk     = dkey(curMonth.y, curMonth.m, d);
    const plans  = S.plans[dk] || [];
    const isDone = !!S.dayDone[dk];
    const isTod  = now.getFullYear()===curMonth.y && now.getMonth()===curMonth.m && now.getDate()===d;
    const isSel  = selectedDate === dk;

    const cell = document.createElement('div');
    cell.className = 'mc' +
      (isTod  ? ' today'     : '') +
      (plans.length ? ' has-plans' : '') +
      (isDone ? ' completed' : '') +
      (isSel  ? ' selected'  : '');
    cell.onclick = () => selectDate(dk);

    const num = document.createElement('div'); num.className = 'mc-num'; num.textContent = d;
    cell.appendChild(num);
    if (plans.length) {
      const dots = document.createElement('div'); dots.className = 'mc-dots';
      plans.slice(0, 3).forEach(p => {
        const dot = document.createElement('div');
        dot.className = 'mc-dot' + (p.done ? ' done' : '');
        dots.appendChild(dot);
      });
      cell.appendChild(dots);
    }
    if (isDone) {
      const b = document.createElement('div'); b.className = 'mc-done-badge'; b.textContent = '✓';
      cell.appendChild(b);
    }
    grid.appendChild(cell);
  }
  if (selectedDate) renderDatePanel(selectedDate);
}

function selectDate(dk) { selectedDate = dk; renderMonthly(); renderDatePanel(dk); }

function renderDatePanel(dk) {
  const [y, m, d] = dk.split('-');
  const date = new Date(+y, +m - 1, +d);
  el('dp-title').textContent =
    `${DAYS_SH[date.getDay()]}, ${+d} ${MONTHS[date.getMonth()].slice(0,3)} ${y}`;
  el('dp-input').value = '';
  const list  = el('dp-tasks'); list.innerHTML = '';
  const plans = S.plans[dk] || [];
  if (!plans.length) {
    list.innerHTML = `<div style="color:var(--text3);font-size:12px;padding:8px 0;text-align:center">
      No plans yet — add one below</div>`;
  } else {
    plans.forEach((p, i) => {
      const row = document.createElement('div');
      row.className = 'dp-task-row' + (p.done ? ' done' : '');
      const chk = document.createElement('button'); chk.className = 'dp-task-check'; chk.innerHTML = p.done ? '✓' : '';
      chk.onclick = () => { S.plans[dk][i].done = !S.plans[dk][i].done; save(); renderDatePanel(dk); renderToday(); };
      const txt = document.createElement('div'); txt.className = 'dp-task-text'; txt.style.color = S.pen; txt.textContent = p.text;
      const del = document.createElement('button'); del.className = 'dp-task-del'; del.textContent = '✕';
      del.onclick = () => { S.plans[dk].splice(i, 1); save(); renderDatePanel(dk); renderToday(); renderMonthly(); };
      row.appendChild(chk); row.appendChild(txt); row.appendChild(del);
      list.appendChild(row);
    });
  }
}

function addPlanFromPanel() {
  const text = el('dp-input').value.trim(); if (!text || !selectedDate) return;
  if (!S.plans[selectedDate]) S.plans[selectedDate] = [];
  S.plans[selectedDate].push({ id: Date.now(), text, time: '', done: false });
  if (!S.hourly[selectedDate]) S.hourly[selectedDate] = [];
  if (!S.hourly[selectedDate].find(h => h.text === text && h.hour === 'Plan'))
    S.hourly[selectedDate].push({ id: Date.now()+2, hour: 'Plan', text, done: false });
  save(); el('dp-input').value = '';
  renderDatePanel(selectedDate); renderMonthly(); renderToday();
  snack('📅 Plan added!');
}

function goToDayView() {
  if (!selectedDate) return;
  const [y, m, d] = selectedDate.split('-');
  curDay = new Date(+y, +m - 1, +d);
  showView('daily');
}
function changeMonth(dir) {
  curMonth.m += dir;
  if (curMonth.m > 11) { curMonth.m = 0; curMonth.y++; }
  if (curMonth.m <  0) { curMonth.m = 11; curMonth.y--; }
  renderMonthly();
}

// ============================================================
//  DAILY / HOURLY TIMELINE
// ============================================================
function renderDaily() {
  const dk = key(curDay);
  el('day-nav-title').textContent =
    `${DAYS_SH[curDay.getDay()]}, ${curDay.getDate()} ${MONTHS[curDay.getMonth()]}`;
  el('day-nav-sub').textContent = curDay.getFullYear();

  // Sync monthly plans → daily
  (S.plans[dk] || []).forEach(p => {
    if (!S.hourly[dk]) S.hourly[dk] = [];
    if (!S.hourly[dk].find(h => h.text === p.text && h.hour === 'Plan'))
      S.hourly[dk].push({ id: Date.now()+Math.random(), hour: 'Plan', text: p.text, done: p.done });
  });
  if (!S.hourly[dk]) S.hourly[dk] = [];
  HOURS.forEach(h => {
    if (!S.hourly[dk].find(s => s.hour === h))
      S.hourly[dk].push({ id: Date.now()+Math.random(), hour: h, text: '', done: false });
  });
  save();

  S.hourly[dk].sort((a, b) => {
    if (a.hour === 'Plan') return -1; if (b.hour === 'Plan') return 1;
    return parseInt(a.hour) - parseInt(b.hour);
  });

  const dcb2 = el('day-complete-btn2');
  dcb2.textContent = S.dayDone[dk] ? '✅ Day Complete!' : 'Mark Day Complete ✓';
  dcb2.classList.toggle('done', !!S.dayDone[dk]);

  const tl = el('timeline'); tl.innerHTML = '';
  S.hourly[dk].forEach((slot, i) => {
    const row = document.createElement('div');
    row.className = 'tl-row' + (slot.text ? ' filled' : '') + (slot.done ? ' done-row' : '');
    const timeDiv = document.createElement('div'); timeDiv.className = 'tl-time';
    timeDiv.textContent = slot.hour === 'Plan' ? '📌' : slot.hour;
    const lineWrap = document.createElement('div'); lineWrap.className = 'tl-line-wrap';
    const dot  = document.createElement('div'); dot.className  = 'tl-dot';
    const line = document.createElement('div'); line.className = 'tl-line';
    lineWrap.appendChild(dot); lineWrap.appendChild(line);
    const card = document.createElement('div'); card.className = 'tl-card';
    const inp  = document.createElement('input'); inp.type = 'text'; inp.className = 'tl-input';
    inp.value = slot.text;
    inp.placeholder = slot.hour === 'Plan' ? 'Monthly plan task...' : `Task for ${slot.hour}...`;
    inp.style.color = S.pen;
    inp.addEventListener('input', () => {
      S.hourly[dk][i].text = inp.value;
      row.classList.toggle('filled', !!inp.value);
      save();
    });
    const actions = document.createElement('div'); actions.className = 'tl-actions';
    const chkBtn  = document.createElement('button'); chkBtn.className = 'tl-check-btn';
    chkBtn.textContent = slot.done ? '✅ Done' : 'Mark Done';
    chkBtn.onclick = () => { S.hourly[dk][i].done = !S.hourly[dk][i].done; save(); renderDaily(); };
    const delBtn = document.createElement('button'); delBtn.className = 'tl-del'; delBtn.textContent = '✕';
    delBtn.onclick = () => { S.hourly[dk].splice(i, 1); save(); renderDaily(); };
    actions.appendChild(chkBtn); actions.appendChild(delBtn);
    card.appendChild(inp); card.appendChild(actions);
    row.appendChild(timeDiv); row.appendChild(lineWrap); row.appendChild(card);
    tl.appendChild(row);
  });
}

function changeDay(dir) { curDay.setDate(curDay.getDate() + dir); renderDaily(); }
function addCustomSlot() {
  const hr = prompt('Enter time slot label (e.g. 23:00 or "Lunch")');
  if (!hr) return;
  const dk = key(curDay);
  if (!S.hourly[dk]) S.hourly[dk] = [];
  S.hourly[dk].push({ id: Date.now(), hour: hr.trim(), text: '', done: false });
  save(); renderDaily();
}

// ============================================================
//  HOURLY CHECK-IN SYSTEM
// ============================================================
function scheduleHourlyCheck() {
  if (hourlyTimer) clearInterval(hourlyTimer);
  hourlyTimer = setInterval(checkHourlyTrigger, 60 * 1000); // check every minute
  checkHourlyTrigger();
}

function checkHourlyTrigger() {
  if (!S.notif.hourly) return;

  // Only fire if user is awake today and not sleeping
  const dk = today();
  if (S.wakeTime !== dk) return;
  if (S.sleepTime === dk) return;

  const now = new Date();
  const min = now.getMinutes();
  const hr  = now.getHours();

  // Trigger at :00 of every hour (within first 3 minutes)
  if (min > 3) return;
  if (hr < 6 || hr > 23) return;

  const prevHr  = hr === 0 ? 23 : hr - 1;
  const ckKey   = `${dk}-${p2(prevHr)}`;
  if (S.checkins[ckKey]) return; // already logged

  triggerHourlyPopup(prevHr, hr, ckKey);
}

function triggerHourlyPopup(prevHr, currentHr, ckKey) {
  const label = `${p2(prevHr)}:00 – ${p2(currentHr)}:00`;
  currentHourlyKey = ckKey;

  // Find what was planned for that hour
  const dk      = today();
  const planned = (S.hourly[dk] || []).find(s => s.hour === `${prevHr}:00` || s.hour === p2(prevHr)+':00');
  const planTxt = planned?.text || (S.plans[dk]||[]).filter(p=>!p.done).slice(0,1).map(p=>p.text).join('') || '';

  // Show slide-in notification card (phone-style)
  pushHourlyNotifCard(label, planTxt, ckKey, prevHr);

  // Also fire browser notification
  if (Notification.permission === 'granted') {
    const n = new Notification(`⏰ Hourly Check-in — ${label}`, {
      body: planTxt ? `Planned: ${planTxt}\nWhat did you actually do?` : 'What did you do in the last hour?',
      icon: './icons/icon-192.png',
      badge: './icons/icon-72.png',
      tag: 'hourly-checkin',
      requireInteraction: true,
    });
    n.onclick = () => { window.focus(); openHourlyModal(label, planTxt, ckKey); n.close(); };
  }
}

// Phone-style notification card sliding in from top
function pushHourlyNotifCard(label, planned, ckKey, prevHr) {
  const stack = el('notif-stack');

  const card = document.createElement('div');
  card.className = 'notif-card';
  card.dataset.ckkey = ckKey;

  card.innerHTML = `
    <div class="notif-accent-bar bar-hourly"></div>
    <div class="notif-inner">
      <div class="notif-app-icon">⏰</div>
      <div class="notif-content">
        <div class="notif-app-name">MyPlanner · Hourly Check-in</div>
        <div class="notif-title">${label}</div>
        <div class="notif-body">${planned ? `📌 Planned: <strong>${planned}</strong><br>` : ''}What did you do this hour?</div>
      </div>
      <button class="notif-close-btn" onclick="dismissNotifCard(this)">✕</button>
    </div>
    <div class="notif-actions">
      <button class="notif-action-btn primary" onclick="openHourlyModalFromCard(this,'${label}','${(planned||'').replace(/'/g,"\\'")}','${ckKey}')">Log it ✍️</button>
      <button class="notif-action-btn secondary" onclick="skipCheckin('${ckKey}',this)">Skip</button>
    </div>`;

  stack.appendChild(card);

  // Auto dismiss after 30 seconds
  setTimeout(() => dismissNotifCard(card.querySelector('.notif-close-btn')), 30000);
}

function dismissNotifCard(btn) {
  const card = btn.closest('.notif-card');
  if (!card) return;
  card.classList.add('out');
  setTimeout(() => card.remove(), 350);
}

function openHourlyModalFromCard(btn, label, planned, ckKey) {
  dismissNotifCard(btn);
  openHourlyModal(label, planned, ckKey);
}

function skipCheckin(ckKey, btn) {
  S.checkins[ckKey] = { actual: '(skipped)', planned: '', label: ckKey, ts: Date.now() };
  save();
  dismissNotifCard(btn);
  snack('Check-in skipped');
}

// Bottom-sheet modal for logging
function openHourlyModal(label, planned, ckKey) {
  currentHourlyKey = ckKey;
  el('hm-title').textContent = `Check-in: ${label}`;
  el('hm-sub').textContent   = 'What did you do in this hour?';
  el('hm-input').value       = '';
  const planDiv = el('hm-planned');
  if (planned) {
    planDiv.innerHTML = `📌 <strong>Planned:</strong> ${planned}`;
    planDiv.classList.add('show');
  } else {
    planDiv.classList.remove('show');
  }
  el('hourly-modal').classList.remove('hidden');
  setTimeout(() => el('hm-input').focus(), 200);
}

function closeHourlyModal() {
  el('hourly-modal').classList.add('hidden');
  currentHourlyKey = null;
}

function saveHourlyCheckin() {
  const actual = el('hm-input').value.trim();
  const ckKey  = currentHourlyKey;
  if (!ckKey) { closeHourlyModal(); return; }
  S.checkins[ckKey] = {
    actual: actual || '(no note)',
    planned: el('hm-planned').textContent.replace('📌 Planned: ', '').trim(),
    label: el('hm-title').textContent.replace('Check-in: ', ''),
    ts: Date.now()
  };
  save();
  closeHourlyModal();
  snack('✅ Check-in logged!');
}

// Manual test trigger
function testHourlyNow() {
  const now     = new Date();
  const prevHr  = now.getHours() === 0 ? 23 : now.getHours() - 1;
  const ckKey   = `test-${Date.now()}`;
  const dk      = today();
  const planned = (S.plans[dk]||[]).filter(p=>!p.done)[0]?.text || '';
  triggerHourlyPopup(prevHr, now.getHours(), ckKey);
  closeAllDrawers();
}

// ============================================================
//  REVIEW
// ============================================================
function renderReview() {
  const allPlans  = Object.values(S.plans).flat();
  const donePlans = allPlans.filter(p => p.done);
  const allDays   = Object.keys(S.dayDone).filter(k => S.dayDone[k]);
  const allSlots  = Object.values(S.hourly).flat();
  const doneSlots = allSlots.filter(s => s.done && s.text.trim());
  const pct = allPlans.length ? Math.round(donePlans.length / allPlans.length * 100) : 0;

  let streak = 0;
  const dd = new Date();
  while (streak < 366) {
    if (S.dayDone[key(dd)]) { streak++; dd.setDate(dd.getDate()-1); } else break;
  }

  const sr = el('stats-row'); sr.innerHTML = '';
  [
    [allDays.length,  'Days Complete'],
    [allPlans.length, 'Total Plans'],
    [donePlans.length,'Plans Done'],
    [pct + '%',       'Completion Rate'],
    [doneSlots.length,'Hourly Done'],
    [Object.keys(S.checkins).length, 'Check-ins Logged'],
  ].forEach(([n, l]) => {
    const c = document.createElement('div'); c.className = 'stat-card';
    c.innerHTML = `<div class="stat-num">${n}</div><div class="stat-lbl">${l}</div>`;
    sr.appendChild(c);
  });

  el('streak-card').innerHTML = `
    <div class="streak-flame">🔥</div>
    <div class="streak-info">
      <div class="streak-count">${streak}</div>
      <div class="streak-lbl">Day streak</div>
    </div>`;

  // Hourly log for today
  const dk  = today();
  const log = el('hourly-log'); log.innerHTML = '';
  const todayCheckins = Object.entries(S.checkins)
    .filter(([k]) => k.startsWith(dk) || k.startsWith('test-'))
    .sort((a, b) => (b[1].ts||0) - (a[1].ts||0));

  if (!todayCheckins.length) {
    log.innerHTML = `<div style="color:var(--text3);font-size:12px;padding:8px 0">
      No check-ins yet today. Mark yourself awake and hourly pop-ups will appear!</div>`;
  } else {
    todayCheckins.forEach(([k, entry]) => {
      const e = document.createElement('div'); e.className = 'hl-entry';
      e.innerHTML = `
        <div class="hl-time">⏰ ${entry.label || k}</div>
        ${entry.planned ? `<div class="hl-planned">📌 Planned: ${entry.planned}</div>` : ''}
        <div class="hl-actual">${entry.actual}</div>`;
      log.appendChild(e);
    });
  }

  // Past reviews / night notes
  const rv = el('reviews-section'); rv.innerHTML = '';
  if (S.reviews.length) {
    const h = document.createElement('div');
    h.style.cssText = 'font-size:14px;font-weight:700;color:var(--text2);margin-bottom:10px;margin-top:4px';
    h.textContent = '📝 Reviews & Night Notes';
    rv.appendChild(h);
    [...S.reviews].reverse().slice(0, 10).forEach(r => {
      const c = document.createElement('div'); c.className = 'rv-card';
      c.innerHTML = `<div class="rv-card-date">📅 ${r.date}</div>
        ${r.good    ? `<div class="rv-row"><strong>✅ Went well:</strong> ${r.good}</div>`    : ''}
        ${r.improve ? `<div class="rv-row"><strong>🔧 Improve:</strong> ${r.improve}</div>`   : ''}
        ${r.focus   ? `<div class="rv-row"><strong>🎯 Next week:</strong> ${r.focus}</div>`   : ''}`;
      rv.appendChild(c);
    });
  }
}

// ============================================================
//  SUNDAY REVIEW
// ============================================================
function openSundayModal()  { el('sunday-modal').classList.remove('hidden'); }
function closeSundayModal() { el('sunday-modal').classList.add('hidden'); }
function saveSundayReview() {
  const good    = el('rv-good').value.trim();
  const improve = el('rv-improve').value.trim();
  const focus   = el('rv-focus').value.trim();
  if (!good && !improve && !focus) return;
  const now = new Date();
  S.reviews.push({
    date: `${now.getDate()}/${now.getMonth()+1}/${now.getFullYear()}`,
    good, improve, focus
  });
  save();
  ['rv-good','rv-improve','rv-focus'].forEach(id => el(id).value = '');
  closeSundayModal();
  el('sunday-banner').classList.add('hidden');
  snack('✅ Review saved!');
}

// ============================================================
//  BROWSER NOTIFICATIONS
// ============================================================
function pushNotif(title, body, barClass) {
  const stack = el('notif-stack');
  const card  = document.createElement('div');
  card.className = 'notif-card';
  card.innerHTML = `
    <div class="notif-accent-bar ${barClass || 'bar-hourly'}"></div>
    <div class="notif-inner">
      <div class="notif-app-icon">📅</div>
      <div class="notif-content">
        <div class="notif-app-name">MyPlanner</div>
        <div class="notif-title">${title}</div>
        <div class="notif-body">${body}</div>
      </div>
      <button class="notif-close-btn" onclick="dismissNotifCard(this)">✕</button>
    </div>`;
  stack.appendChild(card);
  setTimeout(() => { card.classList.add('out'); setTimeout(() => card.remove(), 350); }, 6000);
}

function requestNotifPermission() {
  if (!('Notification' in window)) {
    el('notif-status').textContent = '⚠ Your browser does not support notifications.';
    return;
  }
  Notification.requestPermission().then(p => {
    updateNotifPermBtn();
    if (p === 'granted') {
      el('notif-status').textContent = '✅ Browser notifications enabled!';
      new Notification('🎉 MyPlanner Notifications Active', {
        body: 'You will now receive hourly check-ins and reminders.',
        icon: './icons/icon-192.png',
      });
    } else if (p === 'denied') {
      el('notif-status').textContent = '❌ Blocked. Go to browser site settings (🔒) to allow.';
    }
  });
}

function updateNotifPermBtn() {
  if (!('Notification' in window)) return;
  const btn    = el('notif-perm-btn');
  const status = el('notif-status');
  const p      = Notification.permission;
  if (p === 'granted') {
    btn.textContent = '✅ Enabled'; btn.style.background = 'rgba(74,222,128,.2)'; btn.style.color = 'var(--success)'; btn.disabled = true;
    if (status) status.textContent = '✅ Browser notifications are active.';
  } else if (p === 'denied') {
    btn.textContent = '❌ Blocked'; btn.style.background = 'rgba(248,113,113,.2)'; btn.style.color = 'var(--danger)';
    if (status) status.textContent = '❌ Blocked. Tap the 🔒 icon in address bar → Site settings → Allow notifications.';
  }
}

function saveNotifSettings() {
  S.notif.morning = el('tog-morning').checked;
  S.notif.hourly  = el('tog-hourly').checked;
  S.notif.night   = el('tog-night').checked;
  save(); snack('Settings saved');
  if (S.notif.hourly) scheduleHourlyCheck();
}

function openNotifSettings() {
  el('notif-drawer').classList.toggle('hidden');
  el('settings-drawer').classList.add('hidden');
  el('color-panel').classList.add('hidden');
}

// ============================================================
//  SETTINGS / THEME / PEN / INSTALL
// ============================================================
function toggleSettings() {
  el('settings-drawer').classList.toggle('hidden');
  el('notif-drawer').classList.add('hidden');
  el('color-panel').classList.add('hidden');
}
function openColorPanel() {
  el('color-panel').classList.toggle('hidden');
  el('settings-drawer').classList.add('hidden');
  el('notif-drawer').classList.add('hidden');
}
function closeColorPanel() { el('color-panel').classList.add('hidden'); }

function setTheme(t) { S.theme = t; save(); applyTheme(t); syncThemeChips(t); }
function applyTheme(t) { document.body.className = t === 'dark' ? '' : t; }
function syncThemeChips(t) {
  document.querySelectorAll('.theme-chip').forEach(b => b.classList.toggle('active', b.dataset.t === t));
}

function setPen(sw) {
  const c = sw.dataset.c; S.pen = c; save(); applyPen(c); syncSwatches(c);
  document.querySelectorAll('.tl-input, .task-text, .dp-task-text').forEach(e => e.style.color = c);
}
function applyPen(c) { document.documentElement.style.setProperty('--pen', c); }
function syncSwatches(c) {
  document.querySelectorAll('.cp-swatch').forEach(s => s.classList.toggle('active', s.dataset.c === c));
}

function showInstallTip() {
  if (deferredInstall) {
    deferredInstall.prompt();
    deferredInstall.userChoice.then(() => { deferredInstall = null; el('install-fab').style.display = 'none'; });
  } else {
    snack('Open browser menu → Add to Home Screen');
  }
}

// ============================================================
//  START
// ============================================================
showView('today');
