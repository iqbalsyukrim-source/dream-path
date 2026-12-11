/* Dream Path — PWA untuk memecah cita-cita besar menjadi target kecil yang dinamis.
 * Semua data disimpan di perangkat (localStorage). Tidak ada server.
 */
'use strict';

/* ================= Utilitas ================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const MS = 864e5;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** 'YYYY-MM-DD' -> nomor hari (UTC) */
function dn(s) { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / MS); }
const dnYMD = (y, m, d) => Math.round(Date.UTC(y, m, d) / MS); // m 0-based, boleh overflow
const ds = (n) => new Date(n * MS).toISOString().slice(0, 10);
const ud = (n) => new Date(n * MS);
const today = () => dn(todayStr());
function fmtDate(n, withYear = true) {
  const d = ud(n);
  return `${d.getUTCDate()} ${BLN[d.getUTCMonth()]}${withYear ? ' ' + d.getUTCFullYear() : ''}`;
}
function addMonths(dayNum, k) {
  const d = ud(dayNum);
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + k, day = d.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return dnYMD(y, m, Math.min(day, last));
}
function humanDuration(days) {
  if (days < 0) return `${-days} hari lalu`;
  if (days < 14) return `${days} hari`;
  if (days < 70) return `${Math.round(days / 7)} minggu`;
  if (days < 548) return `${Math.round(days / 30.44)} bulan`;
  const y = days / 365.25;
  return `${y.toFixed(y < 10 ? 1 : 0).replace('.', ',').replace(',0', '')} tahun`;
}

/** Angka format Indonesia. */
function fmt(n, g) {
  if (!isFinite(n)) return '–';
  if (g && g.integer) n = Math.round(n);
  const a = Math.abs(n);
  const dec = a >= 100 ? 0 : a >= 10 ? 1 : 2;
  return n.toLocaleString('id-ID', { maximumFractionDigits: dec });
}
function fmtShort(n) {
  const a = Math.abs(n);
  const f = (x) => x.toLocaleString('id-ID', { maximumFractionDigits: 1 });
  if (a >= 1e12) return f(n / 1e12) + ' T';
  if (a >= 1e9) return f(n / 1e9) + ' M';
  if (a >= 1e6) return f(n / 1e6) + ' jt';
  if (a >= 1e4) return f(n / 1e3) + ' rb';
  return fmt(n);
}
const isPrefixUnit = (u) => /^(rp|\$|usd|idr|€|£|¥)$/i.test((u || '').trim());
function withUnit(v, g, short = false) {
  const s = short ? fmtShort(v) : fmt(v, g);
  const u = (g.unit || '').trim();
  if (!u) return s;
  return isPrefixUnit(u) ? `${u} ${s}` : `${s} ${u}`;
}
/** Parse angka gaya Indonesia: "5.000.000", "2,5", "70.5", "10jt", "500rb". */
function parseNum(str) {
  if (typeof str === 'number') return str;
  let s = String(str || '').trim().toLowerCase().replace(/\s|rp/g, '');
  if (!s) return NaN;
  let mult = 1;
  const m = s.match(/(jt|juta|rb|ribu|k|m|miliar)$/);
  if (m) {
    mult = { jt: 1e6, juta: 1e6, rb: 1e3, ribu: 1e3, k: 1e3, m: 1e9, miliar: 1e9 }[m[1]];
    s = s.slice(0, -m[1].length);
  }
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const v = Number(s);
  return isNaN(v) ? NaN : v * mult;
}

/* ================= Penyimpanan ================= */
const STORE = 'dreampath.v1';
let state = loadState();
function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && Array.isArray(s.goals)) return s;
  } catch (e) { /* abaikan */ }
  return { goals: [], version: 1 };
}
function save() { localStorage.setItem(STORE, JSON.stringify(state)); }
const getGoal = (id) => state.goals.find((g) => g.id === id);

/* ================= Mesin perencanaan ================= */
const CURVES = {
  linear: { f: (t) => t, name: 'Rata (linear)', desc: 'Kemajuan sama besar setiap periode.' },
  ramp: { f: (t) => Math.pow(t, 1.7), name: 'Pelan di awal, makin cepat', desc: 'Cocok untuk skill, bisnis, atau kebiasaan yang perlu pemanasan.' },
  front: { f: (t) => 1 - Math.pow(1 - t, 1.7), name: 'Cepat di awal, melambat', desc: 'Cocok untuk turun berat badan atau target yang makin sulit di akhir.' },
};
const LEVELS = {
  year: 'Tahun ini', quarter: 'Kuartal ini', month: 'Bulan ini', week: 'Minggu ini', day: 'Hari ini',
};
const GRAN = { week: 'Mingguan', month: 'Bulanan', quarter: 'Per kuartal', year: 'Tahunan' };

/** Periode (inklusif) yang memuat hari d. */
function periodOf(level, d) {
  const x = ud(d), y = x.getUTCFullYear(), m = x.getUTCMonth();
  let ps, pe, label;
  switch (level) {
    case 'day': ps = pe = d; label = fmtDate(d); break;
    case 'week': {
      const dow = (x.getUTCDay() + 6) % 7; // Senin = 0
      ps = d - dow; pe = ps + 6;
      const a = ud(ps), b = ud(pe);
      label = a.getUTCMonth() === b.getUTCMonth()
        ? `${a.getUTCDate()}–${b.getUTCDate()} ${BLN[b.getUTCMonth()]}`
        : `${a.getUTCDate()} ${BLN[a.getUTCMonth()]} – ${b.getUTCDate()} ${BLN[b.getUTCMonth()]}`;
      if (b.getUTCFullYear() !== new Date().getFullYear()) label += ' ' + b.getUTCFullYear();
      break;
    }
    case 'month': ps = dnYMD(y, m, 1); pe = dnYMD(y, m + 1, 1) - 1; label = `${BULAN[m]} ${y}`; break;
    case 'quarter': {
      const q = Math.floor(m / 3);
      ps = dnYMD(y, q * 3, 1); pe = dnYMD(y, q * 3 + 3, 1) - 1; label = `Q${q + 1} ${y}`; break;
    }
    case 'year': ps = dnYMD(y, 0, 1); pe = dnYMD(y + 1, 0, 1) - 1; label = String(y); break;
  }
  return { ps, pe, label };
}

function sortedLogs(g) {
  return (g.logs || []).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.ts - b.ts));
}

/**
 * Menghitung semua angka untuk satu goal.
 * Ide inti: target kecil SELALU dihitung dari posisi nyata Anda di awal periode
 * dan sisa waktu, mengikuti bentuk kurva yang dipilih. Jadi kalau tertinggal,
 * target berikutnya otomatis naik; kalau lebih cepat, target berikutnya turun.
 */
function analyze(g) {
  const s = dn(g.startDate), e = dn(g.endDate) + 1; // e = akhir hari tenggat
  const now = today();
  const total = Math.max(1, e - s);
  const f = (CURVES[g.curve] || CURVES.linear).f;
  const T = (t) => clamp((t - s) / total, 0, 1);
  const F = (t) => f(T(t));
  const timeFrac = T(now);
  const daysLeft = e - now;
  const notStarted = now < s;
  const base = { s, e, now, total, T, F, timeFrac, daysLeft, notStarted };

  if (g.type === 'milestone') return analyzeMilestones(g, base);

  const logs = sortedLogs(g);
  const start = g.startValue, target = g.target;
  const gap = target - start;
  const dir = gap >= 0 ? 1 : -1;
  const current = logs.length ? logs[logs.length - 1].value : start;
  const valueAt = (t) => { let v = start; for (const l of logs) { if (dn(l.date) < t) v = l.value; else break; } return v; };
  const ideal = (t) => start + gap * F(t);
  /** Rencana ulang dari titik (a, A) ke target, mempertahankan bentuk kurva. */
  const planFrom = (a, A) => {
    const fa = F(a);
    return (t) => {
      if (fa >= 1 || t >= e) return target;
      if (t <= a) return A;
      return A + (target - A) * (F(t) - fa) / (1 - fa);
    };
  };
  const reached = dir > 0 ? current >= target : current <= target;
  const progress = gap === 0 ? 1 : clamp((current - start) / gap, 0, 1);
  const overdue = !reached && now >= e;

  // Status dibanding rencana awal
  let status = 'on';
  const dev = gap === 0 ? 0 : ((current - ideal(now)) / gap);
  if (reached) status = 'done';
  else if (notStarted) status = 'wait';
  else if (overdue) status = 'over';
  else if (dev > 0.03) status = 'ahead';
  else if (dev < -0.03) status = 'behind';

  // Satu rencana ulang yang dipakai semua level: dari posisi Anda di awal hari ini
  // (catatan sampai kemarin) ke target. Catatan hari ini dihitung sebagai "sudah dikerjakan",
  // dan besok rencananya dihitung ulang lagi.
  const anchorT = Math.max(now, s);
  const anchorV = notStarted ? start : valueAt(anchorT);
  const plan = planFrom(anchorT, anchorV);

  // Target bertingkat untuk periode yang sedang berjalan
  const levels = [];
  if (!reached && !overdue && !notStarted) {
    for (const lv of levelsFor(total)) {
      const p = periodOf(lv, now);
      const A = valueAt(Math.max(p.ps, s)); // posisi di awal periode
      const end = Math.min(p.pe + 1, e);
      const tgt = roundTarget(plan(end), g, dir);
      const need = tgt - A;
      const done = current - A;
      const frac = need === 0 ? 1 : clamp(done / need, 0, 1);
      // Kalau target periode yang lebih besar sudah terpenuhi, periode kecil di dalamnya juga aman.
      const parentMet = levels.some((x) => x.met);
      levels.push({ level: lv, label: p.label, isLast: end === e, A, tgt, need, done, remaining: tgt - current,
        frac: parentMet ? 1 : frac, met: parentMet || frac >= 1, byParent: parentMet && frac < 1 });
    }
  }

  // Laju & realisme
  const elapsed = now - s;
  const histRate = elapsed > 0 ? (current - start) / elapsed : 0; // per hari
  const reqRate = daysLeft > 0 ? (target - current) / daysLeft : Infinity;
  let pace = null;
  const gr = { ...g, integer: false }; // laju boleh pecahan
  if (!reached && !notStarted && !overdue && elapsed >= 7) {
    if (histRate * dir <= 0) pace = { kind: 'warn', text: `Belum ada kemajuan ke arah target sejak mulai. Perlu sekitar ${withUnit(Math.abs(reqRate * 7), gr)} per minggu mulai sekarang.` };
    else {
      const ratio = reqRate / histRate;
      const eta = now + Math.ceil((target - current) / histRate);
      if (ratio > 1.5) pace = { kind: 'warn', text: `Laju yang dibutuhkan sekarang ${fmt(ratio)}× lebih cepat dari laju Anda selama ini (${withUnit(Math.abs(histRate * 7), gr)}/minggu → perlu ${withUnit(Math.abs(reqRate * 7), gr)}/minggu). Dengan laju sekarang, perkiraan tercapai ${fmtDate(eta)}. Pertimbangkan menambah usaha atau memperpanjang tenggat.` };
      else if (ratio < 0.8) pace = { kind: 'good', text: `Mantap! Dengan laju Anda sekarang (${withUnit(Math.abs(histRate * 7), gr)}/minggu), goal ini bisa tercapai sekitar ${fmtDate(eta)} — lebih cepat dari tenggat.` };
    }
  }
  if (overdue) pace = { kind: 'warn', text: `Tenggat sudah lewat dan masih kurang ${withUnit(Math.abs(target - current), g)}. Ubah tenggat di menu Edit agar target kecil dihitung ulang.` };

  return {
    ...base, type: 'numeric', logs, start, target, gap, dir, current, reached, progress, overdue, status, dev,
    levels, ideal, planFrom, plan, anchorT, anchorV, valueAt, histRate, reqRate, pace,
  };
}

function roundTarget(v, g, dir) {
  // Satuan bulat: bulatkan ke angka terdekat (bukan selalu ke atas), supaya target harian
  // tidak memaksa "1 buku hari ini" padahal kebutuhannya baru 0,1 buku.
  return g.integer ? Math.round(v) : v;
}

function levelsFor(totalDays) {
  const out = [];
  if (totalDays > 500) out.push('year');
  if (totalDays > 150) out.push('quarter');
  if (totalDays > 45) out.push('month');
  if (totalDays > 10) out.push('week');
  out.push('day');
  return out;
}

function analyzeMilestones(g, base) {
  const { s, e, now, total, timeFrac, daysLeft, notStarted } = base;
  const ms = g.milestones || [];
  const w = (m) => (m.weight > 0 ? m.weight : 1);
  const totalW = ms.reduce((a, m) => a + w(m), 0) || 1;
  const doneW = ms.filter((m) => m.done).reduce((a, m) => a + w(m), 0);
  const progress = ms.length ? doneW / totalW : 0;
  const reached = ms.length > 0 && ms.every((m) => m.done);
  const overdue = !reached && now >= e;

  // Jadwal awal: waktu dibagi sesuai bobot
  let cum = 0;
  const plannedDue = {}, plannedStart = {};
  for (const m of ms) { plannedStart[m.id] = Math.ceil(s + total * cum / totalW); cum += w(m); plannedDue[m.id] = Math.ceil(s + total * cum / totalW) - 1; }

  // Jadwal dinamis: tahapan yang belum selesai dibagi ke sisa waktu.
  // Kalau lebih cepat dari rencana, jadwal awal dipertahankan (tidak perlu terburu-buru);
  // kalau tertinggal, sisa tahapan dipadatkan mulai hari ini.
  const undone = ms.filter((m) => !m.done);
  const remW = undone.reduce((a, m) => a + w(m), 0) || 1;
  const a = Math.max(now, s, undone.length ? plannedStart[undone[0].id] : s);
  const span = Math.max(1, e - a);
  const due = {};
  cum = 0;
  for (const m of undone) { cum += w(m); due[m.id] = Math.max(a, Math.ceil(a + span * cum / remW) - 1); }

  const dev = progress - timeFrac;
  let status = 'on';
  if (reached) status = 'done';
  else if (notStarted) status = 'wait';
  else if (overdue) status = 'over';
  else if (dev > 0.05) status = 'ahead';
  else if (dev < -0.05) status = 'behind';

  const next = undone[0] || null;
  let pace = null;
  const elapsed = now - s;
  if (!reached && !notStarted && !overdue && elapsed >= 7) {
    const rate = doneW / elapsed;
    if (rate <= 0) pace = { kind: 'warn', text: `Belum ada tahapan yang selesai. Setiap tahapan sekarang punya waktu rata-rata ${humanDuration(Math.round(span / undone.length))}.` };
    else {
      const eta = now + Math.ceil((totalW - doneW) / rate);
      if (eta > e + 7) pace = { kind: 'warn', text: `Dengan kecepatan sekarang, semua tahapan baru selesai sekitar ${fmtDate(eta)} (tenggat ${fmtDate(e - 1)}). Jadwal tahapan sudah dipadatkan otomatis.` };
      else if (eta < e - 14) pace = { kind: 'good', text: `Lebih cepat dari rencana! Dengan kecepatan ini, perkiraan selesai ${fmtDate(eta)}.` };
    }
  }
  if (overdue) pace = { kind: 'warn', text: `Tenggat sudah lewat dan masih ada ${undone.length} tahapan. Ubah tenggat di menu Edit agar jadwal dihitung ulang.` };

  return { ...base, type: 'milestone', ms, totalW, doneW, progress, reached, overdue, status, dev, plannedDue, due, next, undone, pace };
}

const STATUS_TXT = { done: 'Tercapai 🎉', wait: 'Belum mulai', over: 'Lewat tenggat', ahead: 'Lebih cepat', behind: 'Tertinggal', on: 'Sesuai jalur' };
const statusBadge = (st) => `<span class="status st-${st}">${STATUS_TXT[st]}</span>`;

/* ================= Router & render ================= */
let route = { name: 'today' };
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, id] = h.split('/');
  return { name: name || 'today', id };
}
function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
window.addEventListener('hashchange', render);

function render() {
  route = parseHash();
  const app = $('#app');
  const titles = { today: 'Hari Ini', goals: 'Goals Saya', new: 'Goal Baru', edit: 'Edit Goal', settings: 'Lainnya' };
  let title = titles[route.name] || 'Dream Path';
  $('#backBtn').hidden = !['goal', 'new', 'edit'].includes(route.name);
  $$('.bottomnav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === route.name || (route.name === 'goal' && a.dataset.nav === 'goals')));

  if (route.name === 'goal') {
    const g = getGoal(route.id);
    if (!g) return go('#/goals');
    title = g.title;
    app.innerHTML = viewGoal(g);
    bindGoal(g);
  } else if (route.name === 'new' || route.name === 'edit') {
    const g = route.name === 'edit' ? getGoal(route.id) : null;
    if (route.name === 'edit' && !g) return go('#/goals');
    app.innerHTML = viewForm(g);
    bindForm(g);
  } else if (route.name === 'goals') {
    app.innerHTML = viewGoals();
  } else if (route.name === 'settings') {
    app.innerHTML = viewSettings();
    bindSettings();
  } else {
    app.innerHTML = viewToday();
  }
  $('#pageTitle').textContent = title;
  document.title = route.name === 'today' ? 'Dream Path' : `${title} · Dream Path`;
  bindCommon();
  window.scrollTo(0, 0);
}

$('#backBtn').addEventListener('click', () => {
  if (route.name === 'edit') go('#/goal/' + route.id);
  else if (route.name === 'goal') go('#/goals');
  else history.length > 1 ? history.back() : go('#/today');
});

function bindCommon() {
  $$('[data-go]').forEach((el) => el.addEventListener('click', () => go(el.dataset.go)));
  $$('[data-log]').forEach((el) => el.addEventListener('click', (ev) => { ev.stopPropagation(); openLogModal(getGoal(el.dataset.log)); }));
  $$('[data-ms]').forEach((el) => el.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const [gid, mid] = el.dataset.ms.split(':');
    toggleMilestone(getGoal(gid), mid);
  }));
  $$('[data-demo]').forEach((el) => el.addEventListener('click', loadDemo));
}

/* ---------- Halaman: Hari Ini ---------- */
function viewToday() {
  const active = state.goals.filter((g) => !g.archived);
  if (!active.length) return emptyState();
  const items = active.map((g) => ({ g, m: analyze(g) }));
  const running = items.filter(({ m }) => !m.reached);
  const doneGoals = items.filter(({ m }) => m.reached);

  const now = today();
  const d = ud(now);
  const hari = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'][d.getUTCDay()];
  let html = `<div class="card hero">
    <div class="small muted">${hari}, ${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}</div>
    <div class="big">Fokus kecil hari ini, mimpi besar nanti.</div>
    <div class="small muted mt">${running.length} goal berjalan · ${doneGoals.length} tercapai</div>
  </div>`;
  html += installBanner();

  if (running.length) html += `<div class="section-title">Target kecil Anda</div>`;
  for (const { g, m } of running) html += todayCard(g, m);
  if (doneGoals.length) {
    html += `<div class="section-title">Sudah tercapai</div>`;
    for (const { g } of doneGoals) html += `<div class="card tap" data-go="#/goal/${g.id}"><div class="row between"><b>${esc(g.title)}</b>${statusBadge('done')}</div></div>`;
  }
  return html;
}

function todayCard(g, m) {
  let body = '';
  if (m.notStarted) {
    body = `<div class="small muted mt">Dimulai ${fmtDate(m.s)} (${humanDuration(m.s - m.now)} lagi).</div>`;
  } else if (m.type === 'numeric') {
    if (m.overdue) body = `<div class="alert warn">${esc(m.pace.text)}</div>`;
    const show = m.levels.filter((l) => l.level === 'week' || l.level === 'day');
    const lv = show.length ? show : m.levels.slice(-1);
    for (const l of lv) body += levelRow(g, m, l);
  } else {
    if (m.overdue) body = `<div class="alert warn">${esc(m.pace.text)}</div>`;
    const soon = m.undone.slice(0, 2);
    body += soon.map((x, i) => {
      const left = m.due[x.id] - m.now;
      const when = left <= 0 ? '<b style="color:var(--warn)">hari ini</b>' : left <= 7 ? `${left} hari lagi` : `target ${fmtDate(m.due[x.id])}`;
      return `<div class="task"><button class="chk" data-ms="${g.id}:${x.id}" aria-label="Tandai selesai"></button>
        <div class="grow"><div class="t">${i === 0 ? '<b>Berikutnya:</b> ' : ''}${esc(x.title)}</div><div class="small muted">${when}</div></div></div>`;
    }).join('');
  }
  return `<div class="card tap" data-go="#/goal/${g.id}">
    <div class="row between"><div class="grow"><span class="badge">${esc(g.category)}</span><h3 style="margin-top:6px">${esc(g.title)}</h3></div>${statusBadge(m.status)}</div>
    <div class="bar"><i style="width:${(m.progress * 100).toFixed(1)}%"></i></div>
    <div class="row between small muted" style="margin-top:4px"><span>${(m.progress * 100).toFixed(0)}% menuju mimpi</span><span>${m.daysLeft > 0 ? humanDuration(m.daysLeft) + ' lagi' : ''}</span></div>
    <div class="mt">${body}</div>
    ${m.type === 'numeric' && !m.notStarted ? `<button class="btn primary block mt" data-log="${g.id}">+ Catat progres</button>` : ''}
  </div>`;
}

function levelRow(g, m, l) {
  const verb = (x) => (x * m.dir >= 0 ? (m.dir > 0 ? 'tambah' : 'kurangi') : (m.dir > 0 ? 'kurangi' : 'tambah'));
  let main;
  if (l.byParent) main = `<span style="color:var(--good)">✓ Aman</span> <span class="small muted">— target periode di atasnya sudah tercapai. Bonus: ${verb(l.remaining)} ${withUnit(Math.abs(l.remaining), g)}</span>`;
  else if (l.met) main = `<span style="color:var(--good)">✓ Terpenuhi</span> <span class="small muted">(target ${withUnit(l.tgt, g)})</span>`;
  else main = `<span class="val">${verb(l.remaining)} ${withUnit(Math.abs(l.remaining), g)}</span> <span class="small muted">→ capai ${withUnit(l.tgt, g)}</span>`;
  return `<div class="level">
    <div class="row between"><span class="lbl">${LEVELS[l.level]} · ${esc(l.label)}</span><span class="small muted">${(l.frac * 100).toFixed(0)}%</span></div>
    <div>${main}</div>
    <div class="bar ${l.met ? 'good' : ''}"><i style="width:${(l.frac * 100).toFixed(1)}%"></i></div>
  </div>`;
}

function emptyState() {
  return `<div class="empty">
    <div class="art">🏔️</div>
    <h2>Apa mimpi besar Anda?</h2>
    <p class="muted">Tulis cita-cita, WIG, atau grand goal Anda beserta posisi sekarang dan tenggatnya.
    Dream Path akan memecahnya menjadi target tahunan, bulanan, mingguan, sampai harian —
    dan <b>menyesuaikannya otomatis</b> setiap kali Anda mencatat progres.</p>
    <div class="btn-row" style="justify-content:center">
      <a class="btn primary" href="#/new">Buat goal pertama</a>
      <button class="btn" data-demo>Lihat contoh</button>
    </div>
  </div>${installBanner()}`;
}

/* ---------- Halaman: daftar Goals ---------- */
function viewGoals() {
  if (!state.goals.length) return emptyState();
  const items = state.goals.map((g) => ({ g, m: analyze(g) }));
  const order = { over: 0, behind: 1, on: 2, ahead: 3, wait: 4, done: 5 };
  items.sort((a, b) => order[a.m.status] - order[b.m.status] || a.m.daysLeft - b.m.daysLeft);
  return items.map(({ g, m }) => `
    <div class="card tap" data-go="#/goal/${g.id}">
      <div class="row between"><span class="badge">${esc(g.category)}</span>${statusBadge(m.status)}</div>
      <h3 style="margin-top:8px">${esc(g.title)}</h3>
      <div class="small muted">${m.type === 'numeric'
        ? `${withUnit(m.current, g)} dari ${withUnit(m.target, g)}`
        : `${m.ms.filter((x) => x.done).length} dari ${m.ms.length} tahapan`} · tenggat ${fmtDate(m.e - 1)}</div>
      <div class="bar ${m.reached ? 'good' : ''}"><i style="width:${(m.progress * 100).toFixed(1)}%"></i></div>
    </div>`).join('') + `<a class="btn block" href="#/new">+ Tambah goal</a>`;
}

/* ---------- Halaman: detail Goal ---------- */
let planGran = {};
function viewGoal(g) {
  const m = analyze(g);
  let h = `<div class="card">
    <div class="row between"><span class="badge">${esc(g.category)}</span>${statusBadge(m.status)}</div>
    <h3 style="margin-top:8px;font-size:19px">${esc(g.title)}</h3>
    ${g.why ? `<p class="why">“${esc(g.why)}”</p>` : ''}
    <div class="bar ${m.reached ? 'good' : ''}"><i style="width:${(m.progress * 100).toFixed(1)}%"></i></div>
    <div class="stats">
      ${m.type === 'numeric' ? `
        <div class="stat"><div class="k">Sekarang</div><div class="v">${withUnit(m.current, g)}</div></div>
        <div class="stat"><div class="k">Target</div><div class="v">${withUnit(m.target, g)}</div></div>
        <div class="stat"><div class="k">Progres</div><div class="v">${(m.progress * 100).toFixed(0)}%</div></div>` : `
        <div class="stat"><div class="k">Selesai</div><div class="v">${m.ms.filter((x) => x.done).length}/${m.ms.length}</div></div>
        <div class="stat"><div class="k">Progres</div><div class="v">${(m.progress * 100).toFixed(0)}%</div></div>
        <div class="stat"><div class="k">Waktu terpakai</div><div class="v">${(m.timeFrac * 100).toFixed(0)}%</div></div>`}
      <div class="stat"><div class="k">Mulai</div><div class="v">${fmtDate(m.s)}</div></div>
      <div class="stat"><div class="k">Tenggat</div><div class="v">${fmtDate(m.e - 1)}</div></div>
      <div class="stat"><div class="k">Sisa waktu</div><div class="v">${m.daysLeft > 0 ? humanDuration(m.daysLeft) : '—'}</div></div>
    </div>
    ${m.pace ? `<div class="alert ${m.pace.kind}">${esc(m.pace.text)}</div>` : ''}
    ${m.reached ? `<div class="alert good">🎉 Selamat! Goal ini sudah tercapai. Saatnya merayakan — lalu tentukan mimpi berikutnya.</div>` : ''}
    <div class="btn-row mt">
      ${m.type === 'numeric' ? `<button class="btn primary" data-log="${g.id}">+ Catat progres</button>` : ''}
      <a class="btn" href="#/edit/${g.id}">Edit</a>
    </div>
  </div>`;

  if (m.type === 'numeric') {
    if (m.levels.length) {
      h += `<div class="section-title">Target kecil periode ini</div><div class="card">
        ${m.levels.map((l) => levelRow(g, m, l)).join('')}
        <div class="small muted mt">Dihitung ulang setiap hari dari posisi terakhir Anda dan sisa waktu.</div></div>`;
    }
    h += `<div class="section-title">Grafik perjalanan</div><div class="card chart">${chartNumeric(g, m)}</div>`;
    if (!m.reached && !m.overdue) h += viewPlan(g, m);
    h += viewLogs(g, m);
  } else {
    h += `<div class="section-title">Tahapan menuju mimpi</div><div class="card">${milestoneList(g, m)}
      <div class="small muted mt">Tanggal target tahapan yang belum selesai dihitung ulang otomatis dari sisa waktu. Bobot lebih besar = jatah waktu lebih panjang.</div></div>`;
    h += `<div class="section-title">Grafik perjalanan</div><div class="card chart">${chartMilestone(g, m)}</div>`;
  }
  h += `<div class="section-title">Cara target dihitung</div><div class="card"><details><summary>Penjelasan singkat</summary>${explainHTML(g)}</details></div>`;
  return h;
}

function viewPlan(g, m) {
  const remaining = m.e - Math.max(m.now, m.s);
  const auto = remaining <= 120 ? 'week' : remaining <= 1100 ? 'month' : remaining <= 3000 ? 'quarter' : 'year';
  const gran = planGran[g.id] || auto;
  const a = m.anchorT;
  const rows = [];
  let prev = m.notStarted ? m.start : m.current;
  let d = a;
  while (d < m.e && rows.length < 120) {
    const p = periodOf(gran, d);
    const end = Math.min(p.pe + 1, m.e);
    const tgt = roundTarget(m.plan(end), g, m.dir);
    rows.push({ label: p.label, tgt, delta: d === a && (tgt - prev) * m.dir < 0 ? 0 : tgt - prev, cur: d === a });
    prev = tgt;
    d = p.pe + 1;
  }
  const opts = Object.entries(GRAN).map(([k, v]) => `<button data-gran="${k}" class="${k === gran ? 'on' : ''}">${v}</button>`).join('');
  return `<div class="section-title">Rencana ke depan (dari posisi sekarang)</div>
  <div class="card">
    <div class="seg" id="granSeg">${opts}</div>
    <div class="small muted mt">Baris pertama = sisa yang perlu dicapai di periode yang sedang berjalan.</div>
    <table class="plan mt"><thead><tr><th>Periode</th><th class="num">Perubahan</th><th class="num">Target akhir</th></tr></thead>
    <tbody>${rows.map((r) => `<tr class="${r.cur ? 'cur' : ''}"><td>${esc(r.label)}${r.cur ? ' <span class="small">(sekarang)</span>' : ''}</td>
      <td class="num">${r.delta >= 0 ? '+' : '−'}${withUnit(Math.abs(r.delta), g)}</td><td class="num">${withUnit(r.tgt, g)}</td></tr>`).join('')}</tbody></table>
    ${rows.length >= 120 ? '<div class="small muted mt">Ditampilkan 120 periode pertama. Pilih periode yang lebih panjang untuk melihat semuanya.</div>' : ''}
  </div>`;
}

function viewLogs(g, m) {
  const logs = m.logs.slice().reverse();
  return `<div class="section-title">Riwayat progres</div><div class="card">
    ${logs.length ? logs.map((l) => `<div class="task">
      <div class="grow"><div><b>${withUnit(l.value, g)}</b> <span class="small muted">· ${fmtDate(dn(l.date))}</span></div>
      ${l.note ? `<div class="small muted">${esc(l.note)}</div>` : ''}</div>
      <button class="btn sm danger" data-dellog="${l.id}" aria-label="Hapus catatan">Hapus</button></div>`).join('')
      : `<div class="small muted">Posisi awal: ${withUnit(m.start, g)} pada ${fmtDate(m.s)}. Belum ada catatan progres.</div>`}
  </div>`;
}

function milestoneList(g, m) {
  if (!m.ms.length) return '<div class="small muted">Belum ada tahapan. Tambahkan lewat tombol Edit.</div>';
  return m.ms.map((x) => {
    let sub;
    if (x.done) sub = `Selesai ${x.doneDate ? fmtDate(dn(x.doneDate)) : ''}`;
    else {
      const left = m.due[x.id] - m.now;
      const shift = m.due[x.id] - m.plannedDue[x.id];
      sub = `Target ${fmtDate(m.due[x.id])} · ${left <= 0 ? 'hari ini' : humanDuration(left) + ' lagi'}`;
      if (shift <= -3) sub += ` <span style="color:var(--warn)">(dipadatkan ${-shift} hari dari rencana awal)</span>`;
    }
    return `<div class="task ${x.done ? 'done' : ''}">
      <button class="chk ${x.done ? 'on' : ''}" data-ms="${g.id}:${x.id}" aria-label="${x.done ? 'Batalkan' : 'Tandai selesai'}">${x.done ? '✓' : ''}</button>
      <div class="grow"><div class="t">${esc(x.title)}${x.weight > 1 ? ` <span class="badge">bobot ${x.weight}</span>` : ''}</div><div class="small muted">${sub}</div></div></div>`;
  }).join('');
}

function explainHTML(g) {
  if (g.type === 'milestone') return `<ul>
    <li>Rentang waktu dari mulai sampai tenggat dibagi ke setiap tahapan sesuai bobotnya.</li>
    <li>Kalau Anda <b>tertinggal</b>, tahapan yang belum selesai dijadwalkan ulang ke <b>sisa waktu</b> mulai hari ini, sehingga jadwalnya dipadatkan.</li>
    <li>Kalau Anda <b>lebih cepat</b>, jadwal awal tetap dipakai, jadi Anda punya waktu cadangan. Anda boleh tetap mengerjakan tahapan berikutnya lebih awal.</li>
    <li>Status membandingkan persentase tahapan selesai dengan persentase waktu yang sudah terpakai.</li></ul>`;
  const c = CURVES[g.curve] || CURVES.linear;
  return `<ul>
    <li><b>Pola kemajuan:</b> ${c.name} — ${c.desc}</li>
    <li>Setiap hari, aplikasi melihat <b>posisi terakhir Anda</b> (catatan sampai kemarin) dan <b>sisa waktu sampai tenggat</b>, lalu membuat rencana baru mengikuti pola kemajuan. Semua target — tahun, kuartal, bulan, minggu, hari, dan tabel “Rencana ke depan” — diambil dari rencana yang sama, jadi angkanya selalu konsisten.</li>
    <li>Progres yang Anda catat hari ini langsung mengurangi “sisa” target hari ini dan periode lainnya. Besok, rencananya dihitung ulang dari posisi baru Anda.</li>
    <li>Kalau Anda tertinggal, sisa jarak dibagi ke waktu yang lebih sedikit sehingga target kecil berikutnya <b>naik</b>. Kalau Anda lebih cepat, target berikutnya <b>turun</b>.</li>
    <li>Status “Sesuai jalur / Tertinggal / Lebih cepat” membandingkan posisi Anda dengan rencana awal.</li></ul>`;
}

function bindGoal(g) {
  $$('#granSeg button').forEach((b) => b.addEventListener('click', () => { planGran[g.id] = b.dataset.gran; render(); }));
  $$('[data-dellog]').forEach((b) => b.addEventListener('click', () => {
    if (!confirm('Hapus catatan progres ini?')) return;
    g.logs = g.logs.filter((l) => l.id !== b.dataset.dellog);
    save(); render(); toast('Catatan dihapus');
  }));
}

/* ---------- Grafik (SVG) ---------- */
function chartFrame(xs0, xs1, y0, y1, series, now, yFmt) {
  const W = 600, H = 250, L = 52, R = 12, T = 12, B = 28;
  const X = (t) => L + (W - L - R) * (t - xs0) / Math.max(1, xs1 - xs0);
  const Y = (v) => T + (H - T - B) * (1 - (v - y0) / ((y1 - y0) || 1));
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik progres">`;
  for (let i = 0; i <= 4; i++) {
    const v = y0 + (y1 - y0) * i / 4, y = Y(v);
    svg += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="var(--line)" stroke-width="1"/>`;
    svg += `<text x="${L - 6}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${esc(yFmt(v))}</text>`;
  }
  svg += `<text x="${L}" y="${H - 8}" font-size="11" fill="var(--muted)">${fmtDate(xs0)}</text>`;
  svg += `<text x="${W - R}" y="${H - 8}" text-anchor="end" font-size="11" fill="var(--muted)">${fmtDate(xs1 - 1)}</text>`;
  if (now > xs0 && now < xs1) {
    svg += `<line x1="${X(now)}" x2="${X(now)}" y1="${T}" y2="${H - B}" stroke="var(--muted)" stroke-dasharray="2 4"/>`;
    svg += `<text x="${X(now)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="var(--text)">Hari ini</text>`;
  }
  for (const s of series) {
    if (!s.pts.length) continue;
    const d = s.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
    svg += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.w || 2.5}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''} stroke-linejoin="round" stroke-linecap="round"/>`;
    if (s.dots) for (const p of s.pts) svg += `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="3.5" fill="${s.color}"/>`;
  }
  return svg + '</svg>';
}
function legend(items) {
  return `<div class="legend">${items.map(([c, t, dash]) => `<span><i style="background:${dash ? `repeating-linear-gradient(90deg, ${c} 0 5px, transparent 5px 8px)` : c}"></i>${t}</span>`).join('')}</div>`;
}
function sample(fn, a, b, n = 60) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = a + (b - a) * i / n; pts.push([t, fn(t)]); }
  return pts;
}
function chartNumeric(g, m) {
  const xs0 = m.s, xs1 = Math.max(m.e, m.now + 1);
  const ideal = sample(m.ideal, m.s, m.e);
  const actual = [[m.s, m.start], ...m.logs.map((l) => [dn(l.date) + 1, l.value])];
  const series = [{ pts: ideal, color: 'var(--muted)', w: 1.5, dash: '1 0' }];
  if (!m.reached && m.now < m.e && m.now >= m.s) {
    series.push({ pts: sample(m.plan, m.anchorT, m.e, 40), color: 'var(--accent2)', dash: '6 5' });
  }
  series.push({ pts: actual, color: 'var(--accent)', dots: true });
  const vals = [m.start, m.target, ...m.logs.map((l) => l.value)];
  let y0 = Math.min(...vals), y1 = Math.max(...vals);
  const pad = (y1 - y0) * 0.08 || 1;
  y0 -= pad; y1 += pad;
  if (m.start >= 0 && m.target >= 0 && y0 < 0) y0 = 0;
  return chartFrame(xs0, xs1, y0, y1, series, m.now, (v) => fmtShort(v)) +
    legend([['var(--accent)', 'Realisasi'], ['var(--muted)', 'Rencana awal'], ['var(--accent2)', 'Rencana baru', true]]);
}
function chartMilestone(g, m) {
  const xs0 = m.s, xs1 = Math.max(m.e, m.now + 1);
  const ideal = [[m.s, 0], [m.e, 100]];
  const done = m.ms.filter((x) => x.done && x.doneDate).map((x) => ({ d: dn(x.doneDate) + 1, w: x.weight > 0 ? x.weight : 1 })).sort((a, b) => a.d - b.d);
  const pts = [[m.s, 0]];
  let acc = 0;
  for (const x of done) { pts.push([x.d, acc / m.totalW * 100]); acc += x.w; pts.push([x.d, acc / m.totalW * 100]); }
  pts.push([Math.min(Math.max(m.now, m.s), xs1), acc / m.totalW * 100]);
  return chartFrame(xs0, xs1, 0, 100, [{ pts: ideal, color: 'var(--muted)', w: 1.5 }, { pts, color: 'var(--accent)' }], m.now, (v) => Math.round(v) + '%') +
    legend([['var(--accent)', 'Tahapan selesai'], ['var(--muted)', 'Rencana awal']]);
}

/* ---------- Mencatat progres ---------- */
function openLogModal(g) {
  const m = analyze(g);
  let mode = 'set';
  openModal(`
    <h2>Catat progres</h2>
    <div class="small muted" style="margin-bottom:12px">${esc(g.title)} · sekarang <b>${withUnit(m.current, g)}</b>, target ${withUnit(m.target, g)}</div>
    <div class="seg" id="modeSeg" style="margin-bottom:12px">
      <button data-mode="set" class="on">Posisi baru</button><button data-mode="add">Tambah / kurangi</button>
    </div>
    <div class="field"><label for="lv" id="lvLabel">Posisi saya sekarang${g.unit ? ` (${esc(g.unit)})` : ''}</label>
      <input id="lv" type="text" inputmode="decimal" autocomplete="off" placeholder="${esc(fmt(m.current, g))}">
      <div class="hint" id="lvHint">Contoh: 7.500.000 atau 7,5jt atau 72,4</div></div>
    <div class="field"><label for="ld">Tanggal</label><input id="ld" type="date" value="${todayStr()}" min="${g.startDate}" max="${todayStr()}"></div>
    <div class="field"><label for="ln">Catatan (opsional)</label><input id="ln" type="text" placeholder="Apa yang berhasil hari ini?"></div>
    <div class="btn-row"><button class="btn" data-close>Batal</button><button class="btn primary grow" id="saveLog">Simpan</button></div>`);
  const lv = $('#lv');
  setTimeout(() => lv.focus(), 50);
  $$('#modeSeg button').forEach((b) => b.addEventListener('click', () => {
    mode = b.dataset.mode;
    $$('#modeSeg button').forEach((x) => x.classList.toggle('on', x === b));
    $('#lvLabel').textContent = mode === 'set' ? `Posisi saya sekarang${g.unit ? ` (${g.unit})` : ''}` : 'Tambah berapa? (pakai minus untuk mengurangi)';
    lv.placeholder = mode === 'set' ? fmt(m.current, g) : '+0';
  }));
  const submit = () => {
    const raw = parseNum(lv.value);
    if (!isFinite(raw)) { lv.focus(); toast('Masukkan angka yang valid'); return; }
    const date = $('#ld').value || todayStr();
    const base = mode === 'add' ? m.valueAt(dn(date) + 1) : 0;
    const value = mode === 'add' ? base + raw : raw;
    g.logs = g.logs || [];
    g.logs.push({ id: uid(), date, value, note: $('#ln').value.trim(), ts: Date.now() });
    save(); closeModal();
    const after = analyze(g);
    if (after.reached && !m.reached) toast('🎉 Goal tercapai! Luar biasa!');
    else toast('Progres tersimpan — target kecil sudah disesuaikan');
    render();
  };
  $('#saveLog').addEventListener('click', submit);
  lv.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
}

function toggleMilestone(g, mid) {
  const x = g.milestones.find((y) => y.id === mid);
  if (!x) return;
  x.done = !x.done;
  x.doneDate = x.done ? todayStr() : null;
  save();
  const m = analyze(g);
  toast(m.reached ? '🎉 Semua tahapan selesai! Mimpi tercapai!' : x.done ? 'Tahapan selesai — jadwal sisanya disesuaikan' : 'Tahapan dibuka kembali');
  render();
}

/* ---------- Form Goal ---------- */
const CATEGORIES = ['Cita-cita', 'Grand Goal', 'WIG (Wildly Important Goal)', 'VIG (Very Important Goal)', 'Goal Tahunan', 'Lainnya'];
function viewForm(g) {
  const isEdit = !!g;
  const v = g || { title: '', category: 'Cita-cita', why: '', type: 'numeric', unit: '', startValue: '', target: '', integer: false, curve: 'linear', startDate: todayStr(), endDate: ds(addMonths(today(), 12)), milestones: [] };
  const msText = (v.milestones || []).map((x) => x.title + (x.weight > 1 ? ` | ${x.weight}` : '')).join('\n');
  return `<form id="gform" class="card" novalidate>
    <div class="field"><label for="f_title">Apa mimpi / goal Anda?</label>
      <input id="f_title" type="text" required value="${esc(v.title)}" placeholder="Contoh: Punya dana darurat Rp 100 juta"></div>
    <div class="field"><label for="f_cat">Kategori</label>
      <select id="f_cat">${[...new Set([...CATEGORIES, v.category])].map((c) => `<option ${c === v.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
    <div class="field"><label for="f_why">Kenapa ini penting bagi Anda? <span class="muted">(opsional)</span></label>
      <textarea id="f_why" placeholder="Alasan ini akan muncul di halaman goal sebagai pengingat saat motivasi turun.">${esc(v.why)}</textarea></div>

    <div class="field"><span class="lab">Bagaimana progresnya diukur?</span>
      <div class="seg" id="typeSeg">
        <button type="button" data-type="numeric" class="${v.type === 'numeric' ? 'on' : ''}">Dengan angka</button>
        <button type="button" data-type="milestone" class="${v.type === 'milestone' ? 'on' : ''}">Dengan tahapan</button>
      </div>
      <div class="hint" id="typeHint"></div></div>

    <div id="numFields">
      <div class="two">
        <div class="field"><label for="f_start">${isEdit ? 'Posisi awal' : 'Posisi sekarang'}</label>
          <input id="f_start" type="text" inputmode="decimal" value="${v.startValue === '' ? '' : esc(fmt(v.startValue))}" placeholder="5.000.000"></div>
        <div class="field"><label for="f_target">Target</label>
          <input id="f_target" type="text" inputmode="decimal" value="${v.target === '' ? '' : esc(fmt(v.target))}" placeholder="100.000.000"></div>
      </div>
      <div class="field"><label for="f_unit">Satuan</label>
        <input id="f_unit" type="text" value="${esc(v.unit)}" placeholder="Rp, kg, buku, km, klien, …">
        <div class="chips">${['Rp', 'kg', 'buku', 'km', 'jam', 'halaman', 'pelanggan', '%'].map((u) => `<button type="button" class="chip" data-unit="${u}">${u}</button>`).join('')}</div></div>
      <div class="field"><label class="check"><input id="f_int" type="checkbox" ${v.integer ? 'checked' : ''}> Satuan bulat (tidak bisa pecahan, mis. buku, klien)</label></div>
      <div class="field"><label for="f_curve">Pola kemajuan</label>
        <select id="f_curve">${Object.entries(CURVES).map(([k, c]) => `<option value="${k}" ${k === v.curve ? 'selected' : ''}>${c.name}</option>`).join('')}</select>
        <div class="hint" id="curveHint"></div></div>
    </div>

    <div id="msFields">
      <div class="field"><label for="f_ms">Tahapan menuju goal (satu per baris, berurutan)</label>
        <textarea id="f_ms" rows="7" placeholder="Lulus TOEFL 550&#10;Daftar beasiswa | 2&#10;Wawancara&#10;Berangkat kuliah S2">${esc(msText)}</textarea>
        <div class="hint">Tambahkan <b>| angka</b> untuk bobot (perkiraan lama relatif). Contoh: <i>Menulis skripsi | 3</i> mendapat jatah waktu 3× lebih panjang.</div></div>
    </div>

    <div class="two">
      <div class="field"><label for="f_sd">Tanggal mulai</label><input id="f_sd" type="date" value="${esc(v.startDate)}"></div>
      <div class="field"><label for="f_ed">Tenggat</label><input id="f_ed" type="date" value="${esc(v.endDate)}"></div>
    </div>
    <div class="chips" style="margin-top:-6px">${[[1, '1 bln'], [3, '3 bln'], [6, '6 bln'], [12, '1 thn'], [24, '2 thn'], [36, '3 thn'], [60, '5 thn'], [120, '10 thn']].map(([k, t]) => `<button type="button" class="chip" data-dur="${k}">${t}</button>`).join('')}</div>
    <div class="hint small muted mt" id="durInfo"></div>

    <div id="preview" class="mt"></div>
    <div class="btn-row mt">
      ${isEdit ? `<button type="button" class="btn danger" id="delGoal">Hapus</button>` : ''}
      <button type="submit" class="btn primary grow">${isEdit ? 'Simpan perubahan' : 'Buat rencana'}</button>
    </div>
  </form>`;
}

function bindForm(g) {
  let type = g ? g.type : 'numeric';
  const syncType = () => {
    $$('#typeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.type === type));
    $('#numFields').hidden = type !== 'numeric';
    $('#msFields').hidden = type !== 'milestone';
    $('#typeHint').textContent = type === 'numeric'
      ? 'Untuk goal yang bisa diukur angka: tabungan, berat badan, jumlah buku, omzet, dll.'
      : 'Untuk goal berupa langkah-langkah: jadi dokter, buka usaha, kuliah ke luar negeri, dll.';
    updatePreview();
  };
  const updatePreview = () => {
    $('#curveHint').textContent = CURVES[$('#f_curve').value].desc;
    const sd = $('#f_sd').value, ed = $('#f_ed').value;
    const info = $('#durInfo');
    if (sd && ed) {
      const days = dn(ed) - dn(sd) + 1;
      info.textContent = days > 0 ? `Durasi: ${humanDuration(days)} (${days.toLocaleString('id-ID')} hari)` : 'Tenggat harus setelah tanggal mulai.';
    }
    const draft = readForm(type, g, true);
    const pv = $('#preview');
    if (!draft) { pv.innerHTML = ''; return; }
    const m = analyze(draft);
    if (draft.type === 'numeric' && m.levels && m.levels.length) {
      pv.innerHTML = `<div class="alert info"><b>Pratinjau target kecil pertama:</b>${m.levels.map((l) =>
        `<div>${LEVELS[l.level]}: ${m.dir > 0 ? 'tambah' : 'kurangi'} ${withUnit(Math.abs(l.need), draft)} <span class="muted">→ ${withUnit(l.tgt, draft)}</span></div>`).join('')}</div>`;
    } else if (draft.type === 'milestone' && draft.milestones.length) {
      const first = draft.milestones[0];
      pv.innerHTML = `<div class="alert info"><b>Pratinjau:</b> ${draft.milestones.length} tahapan, rata-rata ${humanDuration(Math.round(m.total / draft.milestones.length))} per tahapan. Tahapan pertama “${esc(first.title)}” ditargetkan selesai ${fmtDate(m.plannedDue[first.id])}.</div>`;
    } else pv.innerHTML = '';
  };

  $$('#typeSeg button').forEach((b) => b.addEventListener('click', () => { type = b.dataset.type; syncType(); }));
  $$('[data-unit]').forEach((b) => b.addEventListener('click', () => {
    $('#f_unit').value = b.dataset.unit;
    $('#f_int').checked = ['buku', 'pelanggan'].includes(b.dataset.unit);
    updatePreview();
  }));
  $$('[data-dur]').forEach((b) => b.addEventListener('click', () => {
    const sd = $('#f_sd').value || todayStr();
    $('#f_ed').value = ds(addMonths(dn(sd), Number(b.dataset.dur)) - 1);
    updatePreview();
  }));
  $('#gform').addEventListener('input', updatePreview);
  $('#gform').addEventListener('change', updatePreview);
  $('#gform').addEventListener('submit', (e) => {
    e.preventDefault();
    const draft = readForm(type, g, false);
    if (!draft) return;
    if (g) Object.assign(g, draft);
    else state.goals.push(draft);
    save();
    toast(g ? 'Perubahan disimpan — rencana dihitung ulang' : 'Rencana dibuat! Ayo mulai 🚀');
    go('#/goal/' + draft.id);
  });
  const del = $('#delGoal');
  if (del) del.addEventListener('click', () => {
    if (!confirm(`Hapus goal "${g.title}" beserta seluruh riwayatnya? Tindakan ini tidak bisa dibatalkan.`)) return;
    state.goals = state.goals.filter((x) => x.id !== g.id);
    save(); toast('Goal dihapus'); go('#/goals');
  });
  syncType();
}

/** Membaca form. silent=true untuk pratinjau (tanpa pesan error). */
function readForm(type, existing, silent) {
  const fail = (msg, el) => { if (!silent) { toast(msg); el && el.focus(); } return null; };
  const title = $('#f_title').value.trim();
  const sd = $('#f_sd').value, ed = $('#f_ed').value;
  if (!title && !silent) return fail('Tulis dulu nama goal Anda', $('#f_title'));
  if (!sd || !ed) return fail('Isi tanggal mulai dan tenggat', $('#f_sd'));
  if (dn(ed) < dn(sd)) return fail('Tenggat harus setelah tanggal mulai', $('#f_ed'));
  const base = {
    id: existing ? existing.id : uid(),
    title: title || 'Goal',
    category: $('#f_cat').value,
    why: $('#f_why').value.trim(),
    type, startDate: sd, endDate: ed,
    createdAt: existing ? existing.createdAt : Date.now(),
    logs: existing ? existing.logs || [] : [],
    milestones: existing ? existing.milestones || [] : [],
  };
  if (type === 'numeric') {
    const sv = parseNum($('#f_start').value), tv = parseNum($('#f_target').value);
    if (!isFinite(sv)) return fail('Isi posisi sekarang dengan angka', $('#f_start'));
    if (!isFinite(tv)) return fail('Isi target dengan angka', $('#f_target'));
    if (sv === tv) return fail('Target harus berbeda dari posisi sekarang', $('#f_target'));
    return { ...base, unit: $('#f_unit').value.trim(), startValue: sv, target: tv, integer: $('#f_int').checked, curve: $('#f_curve').value };
  }
  const lines = $('#f_ms').value.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return fail('Tulis minimal satu tahapan', $('#f_ms'));
  const old = existing ? existing.milestones || [] : [];
  const used = new Set();
  const milestones = lines.map((line) => {
    const mm = line.match(/^(.*?)\s*\|\s*(\d+(?:[.,]\d+)?)\s*$/);
    const t = (mm ? mm[1] : line).trim();
    const weight = mm ? Math.max(0.1, parseNum(mm[2])) : 1;
    const prev = old.find((o) => o.title === t && !used.has(o.id));
    if (prev) used.add(prev.id);
    return { id: prev ? prev.id : uid(), title: t, weight, done: prev ? prev.done : false, doneDate: prev ? prev.doneDate : null };
  });
  return { ...base, milestones, unit: '', curve: 'linear' };
}

/* ---------- Pengaturan ---------- */
function viewSettings() {
  return `
  ${installBanner(true)}
  <div class="section-title">Data Anda</div>
  <div class="card">
    <p class="small muted" style="margin-top:0">Semua data tersimpan <b>hanya di perangkat ini</b>. Buat cadangan secara berkala, terutama sebelum ganti HP atau menghapus data browser.</p>
    <div class="btn-row">
      <button class="btn" id="exportBtn">⬇ Ekspor cadangan</button>
      <label class="btn" for="importFile">⬆ Impor cadangan</label>
      <input type="file" id="importFile" accept="application/json,.json" hidden>
    </div>
  </div>
  <div class="card">
    <div class="btn-row"><button class="btn" data-demo>Muat contoh goal</button><button class="btn danger" id="resetBtn">Hapus semua data</button></div>
  </div>
  <div class="section-title">Tentang</div>
  <div class="card small">
    <b>Dream Path</b> memecah mimpi besar menjadi target kecil yang selalu disesuaikan dengan posisi nyata Anda dan sisa waktu.
    <details class="mt"><summary>Tips menulis goal yang baik</summary><ul>
      <li>Buat terukur: “Tabungan Rp 100 juta” lebih jelas daripada “kaya”.</li>
      <li>Tulis alasannya — alasan yang kuat menjaga motivasi.</li>
      <li>Catat progres minimal seminggu sekali supaya target kecil akurat.</li>
      <li>Untuk cita-cita yang tidak berupa angka, pecah menjadi tahapan konkret.</li></ul></details>
    <p class="muted">Versi 1.0 · bekerja offline</p>
  </div>`;
}
function bindSettings() {
  $('#exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `dream-path-backup-${todayStr()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('#importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data || !Array.isArray(data.goals)) throw new Error('format');
      if (!confirm(`Impor ${data.goals.length} goal? Data yang ada sekarang akan diganti.`)) return;
      state = data; save(); toast('Cadangan berhasil diimpor'); go('#/goals');
    } catch (err) { toast('File cadangan tidak valid'); }
  });
  $('#resetBtn').addEventListener('click', () => {
    if (!confirm('Hapus SEMUA goal dan riwayat di perangkat ini? Tindakan ini tidak bisa dibatalkan.')) return;
    state = { goals: [], version: 1 }; save(); toast('Semua data dihapus'); go('#/today');
  });
  const ib = $('#installBtn');
  if (ib) ib.addEventListener('click', doInstall);
}

/* ---------- Contoh ---------- */
function loadDemo() {
  const t = today();
  const d = (k) => ds(t + k);
  const g1 = {
    id: uid(), title: 'Dana darurat Rp 60 juta', category: 'VIG (Very Important Goal)', why: 'Supaya keluarga aman kalau terjadi hal tak terduga.',
    type: 'numeric', unit: 'Rp', startValue: 5000000, target: 60000000, integer: false, curve: 'linear',
    startDate: d(-90), endDate: d(-90 + 730), createdAt: Date.now(), milestones: [],
    logs: [
      { id: uid(), date: d(-60), value: 8000000, note: 'Gaji bulan pertama', ts: 1 },
      { id: uid(), date: d(-30), value: 10500000, note: '', ts: 2 },
      { id: uid(), date: d(-3), value: 12000000, note: 'Bonus kecil', ts: 3 },
    ],
  };
  const g2 = {
    id: uid(), title: 'Baca 24 buku tahun ini', category: 'Goal Tahunan', why: 'Belajar dari orang-orang terbaik.',
    type: 'numeric', unit: 'buku', startValue: 0, target: 24, integer: true, curve: 'linear',
    startDate: d(-40), endDate: d(-40 + 365), createdAt: Date.now(), milestones: [],
    logs: [{ id: uid(), date: d(-20), value: 2, note: '', ts: 1 }, { id: uid(), date: d(-2), value: 4, note: 'Atomic Habits selesai', ts: 2 }],
  };
  const ms = ['Lulus IELTS 7.0 | 2', 'Siapkan portofolio & CV', 'Daftar 5 beasiswa | 2', 'Wawancara beasiswa', 'Urus visa & keberangkatan'];
  const g3 = {
    id: uid(), title: 'Kuliah S2 di luar negeri', category: 'Cita-cita', why: 'Membuka pintu karier internasional.',
    type: 'milestone', unit: '', curve: 'linear', startDate: d(-60), endDate: d(-60 + 600), createdAt: Date.now(), logs: [],
    milestones: ms.map((line, i) => {
      const [title, w] = line.split('|').map((x) => x.trim());
      return { id: uid(), title, weight: w ? Number(w) : 1, done: i === 0, doneDate: i === 0 ? d(-5) : null };
    }),
  };
  state.goals.push(g1, g2, g3);
  save(); toast('3 contoh goal ditambahkan'); go('#/today');
}

/* ---------- Modal & toast ---------- */
function openModal(html) {
  $('#modalCard').innerHTML = html;
  $('#modal').hidden = false;
  $$('[data-close]', $('#modalCard')).forEach((b) => b.addEventListener('click', closeModal));
}
function closeModal() { $('#modal').hidden = true; $('#modalCard').innerHTML = ''; }
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

/* ---------- Install PWA ---------- */
let deferredPrompt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; if (['today', 'settings'].includes(route.name)) render(); });
window.addEventListener('appinstalled', () => { deferredPrompt = null; toast('Dream Path terpasang di HP Anda!'); render(); });
function installBanner(always) {
  if (isStandalone()) return always ? `<div class="card small muted">✓ Aplikasi sudah terpasang di perangkat ini.</div>` : '';
  if (deferredPrompt) return `<div class="card row"><div class="grow small"><b>Pasang Dream Path</b><br><span class="muted">Buka langsung dari layar utama, bisa offline.</span></div><button class="btn primary sm" id="installBtn" onclick="doInstall()">Pasang</button></div>`;
  return always ? `<div class="card small"><b>Pasang di HP Android</b><br><span class="muted">Buka halaman ini di Chrome, ketuk menu ⋮ lalu pilih <b>“Instal aplikasi”</b> atau <b>“Tambahkan ke layar utama”</b>.</span></div>` : '';
}
async function doInstall() {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  render();
}
window.doInstall = doInstall;

/* ---------- Mulai ---------- */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
// Hitung ulang saat aplikasi dibuka kembali di hari yang berbeda
let lastDay = todayStr();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && todayStr() !== lastDay) { lastDay = todayStr(); render(); }
});
render();
