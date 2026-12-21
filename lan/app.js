import { firebaseStore, demoStore } from './data.js';

// ---------- Hjälpfunktioner ----------
const $ = (s) => document.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.setAttribute('style', v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const MON = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const MONTH = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
const kr = (n) => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('sv-SE', { maximumFractionDigits: 2 }) + ' kr';
function parseDate(s) { const [y, m, d] = String(s || '').split('-').map(Number); return { y, m, d }; }
function fmtDate(s, withYear = true) { const { y, m, d } = parseDate(s); if (!y) return ''; return `${d} ${MON[m - 1]}` + (withYear ? ` ${y}` : ''); }
function longDate(s) { const { y, m, d } = parseDate(s); if (!y) return '____'; return `${d} ${MONTH[m - 1]} ${y}`; }
function monthName(ym) { const [y, m] = String(ym || '').split('-').map(Number); return y ? `${MONTH[m - 1]} ${y}` : ''; }
function today() { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; }
function parseAmount(s) { const n = Number(String(s).replace(/[\s\u00a0kr]/gi, '').replace(',', '.')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; }
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2600); }
async function copy(text, what) {
  try { await navigator.clipboard.writeText(text); }
  catch { const ta = h('textarea', {}, text); document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
  toast(`${what} kopierat`);
}
function words(n) {
  const small = ['noll', 'ett', 'två', 'tre', 'fyra', 'fem', 'sex', 'sju', 'åtta', 'nio', 'tio', 'elva', 'tolv', 'tretton', 'fjorton', 'femton', 'sexton', 'sjutton', 'arton', 'nitton'];
  const tens = ['', '', 'tjugo', 'trettio', 'fyrtio', 'femtio', 'sextio', 'sjuttio', 'åttio', 'nittio'];
  const under1000 = (x) => {
    let s = '';
    if (x >= 100) { s += small[Math.floor(x / 100)] + 'hundra'; x %= 100; }
    if (x >= 20) { s += tens[Math.floor(x / 10)]; x %= 10; if (x) s += small[x]; }
    else if (x > 0) s += small[x];
    return s;
  };
  if (!Number.isInteger(n) || n <= 0 || n >= 1e6) return '';
  const th = Math.floor(n / 1000), rest = n % 1000;
  return ((th ? (th === 1 ? 'et' : under1000(th)) + 'tusen' : '') + under1000(rest)) + ' kronor';
}

// Svenska datumväljare (dag, månad, år) i stället för webbläsarens egna,
// som visar amerikanskt format på engelskspråkiga datorer och telefoner.
function dateField(id, value, { withDay = true, yearFrom, yearTo } = {}) {
  const t = new Date();
  const [vy, vm, vd] = String(value || '').split('-').map(Number);
  const y0 = yearFrom ?? Math.min(t.getFullYear() - 1, vy || 9999), y1 = yearTo ?? Math.max(t.getFullYear() + 6, vy || 0);
  const opt = (v, label, sel) => h('option', { value: String(v), selected: sel }, label);
  const day = withDay ? h('select', { id: id + '-d', 'aria-label': 'Dag' }, Array.from({ length: 31 }, (_, i) => opt(i + 1, i + 1, (vd || t.getDate()) === i + 1))) : null;
  const mon = h('select', { id: withDay ? id + '-m' : id, 'aria-label': 'Månad' }, MONTH.map((m, i) => opt(i + 1, m, (vm || t.getMonth() + 1) === i + 1)));
  const yr = h('select', { id: id + '-y', 'aria-label': 'År' }, Array.from({ length: y1 - y0 + 1 }, (_, i) => opt(y0 + i, y0 + i, (vy || t.getFullYear()) === y0 + i)));
  if (day) day.id = id;
  const wrap = h('div', { class: 'datef' + (withDay ? '' : ' nod') }, day, mon, yr);
  Object.defineProperty(wrap, 'value', { get() {
    const y = Number(yr.value), m = Number(mon.value);
    if (!withDay) return `${y}-${String(m).padStart(2, '0')}`;
    const last = new Date(y, m, 0).getDate();
    const d = Math.min(Number(day.value), last);
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  } });
  return wrap;
}

// ---------- Tillstånd ----------
const params = new URLSearchParams(location.search);
const demoRole = params.get('demo');
const S = { user: undefined, config: undefined, payments: [], pending: [], tab: 'oversikt', denied: false, error: null };
let store, unsub = [];

function role() {
  if (demoRole) return demoRole === 'lantagare' ? 'borrower' : 'owner';
  if (!S.user || !S.config) return null;
  return S.user.email && S.user.email.toLowerCase() === String(S.config.ownerEmail || '').toLowerCase() ? 'owner' : 'borrower';
}

function calc() {
  const c = S.config;
  const pays = [...S.payments].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const paid = pays.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const amount = Number(c.amount) || 0;
  const left = Math.max(0, Math.round((amount - paid) * 100) / 100);
  const pct = amount ? Math.min(100, (paid / amount) * 100) : 0;
  const now = new Date();
  const [sy, sm] = String(c.goalStart || '').split('-').map(Number);
  // Antal målmånader som har passerat helt (innevarande månad räknas först när den är slut)
  const months = sy ? (now.getFullYear() - sy) * 12 + (now.getMonth() + 1 - sm) : 0;
  const target = Math.min(amount, Math.max(0, months) * (Number(c.monthly) || 0));
  const lastFull = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const yearHasPayment = pays.some(p => (p.date || '').startsWith(String(now.getFullYear())));
  return { pays, paid, left, pct, months, target, lastFull, diff: Math.round((paid - target) * 100) / 100, yearHasPayment, now };
}

// ---------- Start ----------
async function boot() {
  try { store = demoRole ? demoStore(demoRole) : await firebaseStore(); }
  catch (e) {
    render(() => h('div', { class: 'center' }, e.message === 'not-configured' ? 'Appen är inte kopplad till Firebase än (shared/firebase-config.js).' : 'Kunde inte starta appen. Ladda om sidan.'));
    return;
  }
  store.onUser(u => {
    S.user = u; S.denied = false; S.config = undefined; S.payments = []; S.pending = [];
    unsub.forEach(f => f && f()); unsub = [];
    if (u) {
      const onErr = (e) => { if (e && e.code === 'permission-denied') S.denied = true; else S.error = 'Kunde inte läsa data. Kontrollera nätet och ladda om.'; draw(); };
      unsub.push(store.watchConfig(c => { S.config = c; draw(); }, onErr));
      unsub.push(store.watchPayments(p => { S.payments = p; draw(); }, onErr));
      unsub.push(store.watchPending(p => { S.pending = p; draw(); }, onErr));
    }
    draw();
  });
}

function render(fn) { const m = $('#app'); m.replaceChildren(fn()); }

function draw() {
  const tabs = $('#tabs');
  if (S.user === undefined) { tabs.hidden = true; return render(() => h('p', { class: 'loading' }, 'Laddar…')); }
  if (!S.user) { tabs.hidden = true; return render(loginView); }
  if (S.denied) { tabs.hidden = true; return render(deniedView); }
  if (S.error) { tabs.hidden = true; return render(() => h('div', { class: 'center' }, S.error)); }
  if (S.config === undefined) { tabs.hidden = true; return render(() => h('p', { class: 'loading' }, 'Laddar…')); }
  if (S.config === null) { tabs.hidden = true; return render(setupView); }
  const r = role();
  const list = [['oversikt', 'Översikt'], ['betala', 'Betala'], ['skuldebrev', 'Skuldebrev']];
  if (r === 'owner') list.push(['installningar', 'Inställningar']);
  if (!list.some(([k]) => k === S.tab)) S.tab = 'oversikt';
  tabs.replaceChildren(...list.map(([k, label]) => h('button', { class: S.tab === k ? 'on' : '', onclick: () => { S.tab = k; draw(); scrollTo(0, 0); } }, label)));
  tabs.hidden = false;
  const view = { oversikt: overview, betala: payView, skuldebrev: docView, installningar: settingsView }[S.tab];
  render(() => h('div', {}, view(r), footer()));
}

function footer() {
  return h('p', { class: 'who' },
    demoRole ? `Demoläge (${demoRole === 'lantagare' ? 'låntagaren' : 'ägaren'}), exempeldata · ` : `Inloggad som ${S.user.email} · `,
    h('button', { onclick: () => store.signOut() }, 'Logga ut'));
}

// ---------- Vyer ----------
function loginView() {
  let err;
  return h('div', { class: 'center' },
    h('div', { style: 'font-size:22px;font-weight:700;color:var(--ink);margin-bottom:8px' }, 'Lånet'),
    h('p', {}, 'Logga in med ditt Google-konto.'),
    h('button', { class: 'btn', style: 'max-width:320px;margin:20px auto 0', onclick: async () => {
      try { await store.signIn(); } catch (e) { if (e && e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') { err.textContent = 'Inloggningen misslyckades. Försök igen.'; } }
    } }, 'Logga in med Google'),
    err = h('p', { class: 'error' }));
}

function deniedView() {
  return h('div', { class: 'center' },
    h('p', {}, `Kontot ${S.user.email} har inte åtkomst till den här appen.`),
    h('button', { class: 'btn ghost', style: 'max-width:320px;margin:20px auto 0', onclick: () => store.signOut() }, 'Logga in med ett annat konto'));
}

function setupView() {
  return h('div', {},
    h('h1', {}, 'Lånet'),
    h('p', { class: 'sub', style: 'margin-top:8px' }, 'Lånet är inte upplagt än. Om du är långivaren fyller du i uppgifterna nedan. Det du sparar blir ägarkontot: ' + S.user.email + '.'),
    configForm({ amount: 40000, goalStart: '2027-01', monthly: 850, endDate: '2031-12-31' }, true));
}

function overview(r) {
  const c = S.config, k = calc();
  const mine = r === 'borrower';
  const waiting = S.pending.filter(p => p.status !== 'rejected');
  const rejected = S.pending.filter(p => p.status === 'rejected');
  const started = k.months > 0;
  const [gy, gm] = String(c.goalStart || '').split('-').map(Number);
  const firstMonthRunning = k.months === 0 && gy === k.now.getFullYear() && gm === k.now.getMonth() + 1;
  let status, neutral = false;
  if (k.left === 0 && k.paid > 0) status = 'Lånet är helt återbetalt 🎉';
  else if (firstMonthRunning) { status = k.paid > 0 ? `${kr(k.paid)} betalt, första målmånaden pågår 👍` : 'Första målmånaden pågår'; neutral = k.paid === 0; }
  else if (!started) { status = `Målet räknas från ${monthName(c.goalStart)}`; neutral = true; }
  else if (k.diff > 0) status = `${kr(k.diff)} före målet 👍`;
  else if (k.diff === 0) status = 'Precis i fas med målet 👍';
  else { status = `${kr(-k.diff)} kvar till målet hittills`; neutral = true; }

  const nudge = r === 'owner' && k.left > 0 && !k.yearHasPayment && k.now.getMonth() >= 10 && (started || firstMonthRunning);

  return h('div', {},
    h('h1', {}, mine ? 'Mitt lån' : `Lånet till ${firstName(c.borrowerName)}`),
    h('div', { class: 'big' }, kr(k.left)),
    h('div', { class: 'sub' }, 'kvar att betala'),
    h('div', { class: 'prog' }, h('div', { style: `width:${k.pct.toFixed(1)}%` })),
    h('div', { class: 'sub' }, `${kr(k.paid)} av ${kr(c.amount)} återbetalt · ${Math.floor(k.pct)} %`),
    nudge && h('div', { class: 'notice' }, `Ingen betalning registrerad ${k.now.getFullYear()} än. Enligt skuldebrevet ska minst en inbetalning ske varje kalenderår.`),
    h('div', { class: 'card' },
      h('h2', {}, `Målet · ${kr(c.monthly)}/mån`),
      started && h('div', { class: 'row' }, h('span', {}, `Mål t.o.m. ${MONTH[k.lastFull.getMonth()]} (${k.months} mån)`), h('b', {}, kr(k.target))),
      started && h('div', { class: 'row' }, h('span', {}, 'Återbetalt'), h('b', {}, kr(k.paid))),
      h('div', { class: 'status' + (neutral ? ' neutral' : '') }, status)),
    (waiting.length || rejected.length) ? h('div', { class: 'card' },
      h('h2', {}, r === 'owner' ? `Att godkänna (${waiting.length})` : 'Väntar på godkännande'),
      waiting.map(p => pendingRow(p, r)),
      rejected.map(p => pendingRow(p, r))) : null,
    r === 'borrower'
      ? h('button', { class: 'btn', onclick: () => openBorrowerForm() }, '+ Jag har betalat')
      : h('button', { class: 'btn', onclick: () => openPaymentForm() }, '+ Ny betalning'),
    h('div', { class: 'card' },
      h('h2', {}, `Återbetalningar (${k.pays.length})`),
      k.pays.length ? k.pays.map(p => paymentRow(p, r)) : h('p', { class: 'sub' }, 'Inga återbetalningar än.')));
}
function firstName(n) { return String(n || '').trim().split(/\s+/)[0] || ''; }

function paymentRow(p, r) {
  const tag = p.type === 'avdrag' ? h('span', { class: 'tag t-av' }, 'Avdrag') : h('span', { class: 'tag t-in' }, 'Insättning');
  return h('div', { class: 'item' + (r === 'owner' ? ' tap' : ''), onclick: r === 'owner' ? () => openPaymentForm(p) : null },
    h('div', { class: 'left' }, fmtDate(p.date), tag, p.note ? h('small', {}, p.note) : null),
    h('span', { class: 'amt' }, kr(p.amount)));
}

function pendingRow(p, r) {
  const rej = p.status === 'rejected';
  return h('div', { class: 'item', style: 'flex-wrap:wrap' },
    h('div', { class: 'left' }, fmtDate(p.date), h('span', { class: 'tag ' + (rej ? 't-no' : 't-wait') }, rej ? 'Inte godkänd' : 'Väntar'),
      p.note ? h('small', {}, p.note) : null,
      rej && p.comment ? h('small', {}, `Kommentar: ${p.comment}`) : null),
    h('span', { class: 'amt grey' }, kr(p.amount)),
    h('div', { class: 'actions', style: 'width:100%' },
      r === 'owner' && !rej ? [
        h('button', { class: 'btn small', onclick: async (e) => { e.target.disabled = true; try { await store.approvePending(p); toast('Godkänd och inräknad'); } catch { toast('Kunde inte spara'); e.target.disabled = false; } } }, 'Godkänn'),
        h('button', { class: 'btn small ghost', onclick: () => openReject(p) }, 'Avvisa'),
      ] : null,
      (r === 'owner' && rej) || r === 'borrower' ? h('button', { class: 'btn small ghost', onclick: async () => {
        if (!confirm(r === 'borrower' && !rej ? 'Ta tillbaka den här betalningen?' : 'Ta bort raden?')) return;
        try { await store.deletePending(p.id); } catch { toast('Kunde inte ta bort'); }
      } }, r === 'borrower' && !rej ? 'Ångra' : 'Ta bort') : null));
}

function payView(r) {
  const c = S.config;
  return h('div', {},
    h('h1', {}, 'Så betalar du'),
    h('div', { class: 'card' },
      h('h2', {}, 'Konto för återbetalning'),
      h('div', { class: 'bank' },
        h('span', {}, 'Bank'), h('b', {}, c.bank), h('i'),
        h('span', {}, 'Clearingnr'), h('b', {}, c.clearing), h('button', { onclick: () => copy(c.clearing, 'Clearingnummer') }, 'KOPIERA'),
        h('span', {}, 'Kontonr'), h('b', {}, c.account), h('button', { onclick: () => copy(c.account, 'Kontonummer') }, 'KOPIERA'),
        h('span', {}, 'Mottagare'), h('b', {}, c.lenderName), h('i'))),
    h('p', { class: 'note' }, `Målet är cirka ${kr(c.monthly)} i månaden från ${monthName(c.goalStart)}, i en eller flera insättningar. Större summor när det passar går också bra.`),
    r === 'borrower' && h('p', { class: 'note' }, `När du har betalat: tryck på ”Jag har betalat” på översikten. Betalningen räknas när ${firstName(c.lenderName)} har sett att den kommit in.`),
    h('div', { class: 'card' },
      h('h2', {}, 'Om lånet'),
      h('div', { class: 'row' }, h('span', {}, 'Lånebelopp'), h('b', {}, kr(c.amount))),
      h('div', { class: 'row' }, h('span', {}, 'Ränta'), h('b', {}, 'Räntefritt')),
      h('div', { class: 'row' }, h('span', {}, 'Utbetalt'), h('b', {}, c.payoutDate ? fmtDate(c.payoutDate) : 'ej angivet')),
      h('div', { class: 'row' }, h('span', {}, 'Klart senast'), h('b', {}, fmtDate(c.endDate)))),
    h('button', { class: 'btn', onclick: exportExcel }, 'Exportera till Excel'));
}

function docParts() {
  const c = S.config, w = words(Number(c.amount));
  return {
    lender: c.lenderName, borrower: c.borrowerName,
    lan: `Jag, ${c.borrowerName}, har lånat ${kr(c.amount)}${w ? ` (${w})` : ''} av ${c.lenderName}. Beloppet har betalats ut till mig den ${longDate(c.payoutDate)}.`,
    villkor: [
      'Lånet är räntefritt.',
      `Målsättningen är att återbetala cirka ${kr(c.monthly)} per månad med start i ${monthName(c.goalStart)}. Återbetalning får ske i valfri form och takt, i en eller flera insättningar per månad, och även genom kvittning mot belopp som långivaren är skyldig låntagaren, om parterna är överens om det.`,
      'Minst en inbetalning ska ske varje kalenderår.',
      `Lånet ska vara helt återbetalt senast den ${longDate(c.endDate)}.`,
      'Förtida återbetalning, helt eller delvis, får ske när som helst.',
    ],
    betalning: `Återbetalning sker till långivarens konto i ${c.bank}, clearingnummer ${c.clearing}, kontonummer ${c.account}.`,
    underskrift: 'Skuldebrevet undertecknas elektroniskt av låntagaren med BankID. Signaturen visar låntagarens namn, personnummer och tidpunkt för underskriften.',
  };
}

function docView() {
  const d = docParts();
  const text = ['SKULDEBREV', '', `Låntagare: ${d.borrower}`, `Långivare: ${d.lender}`, '', 'LÅNET', d.lan, '', 'VILLKOR', ...d.villkor.map((v, i) => `${i + 1}. ${v}`), '', 'BETALNING', d.betalning, '', 'UNDERSKRIFT', d.underskrift].join('\n');
  return h('div', {},
    h('h1', {}, 'Skuldebrev'),
    h('p', { class: 'note' }, 'Det signerade originalet (BankID) är det som gäller. Här är samma text för att ha nära till hands.'),
    h('div', { class: 'doc' },
      h('div', { class: 'dh' }, 'SKULDEBREV'),
      h('div', { class: 'parties' },
        h('div', {}, h('small', {}, 'Låntagare'), h('b', {}, d.borrower)),
        h('div', {}, h('small', {}, 'Långivare'), h('b', {}, d.lender))),
      h('h3', {}, 'Lånet'), h('p', {}, d.lan),
      h('h3', {}, 'Villkor'), h('ol', {}, d.villkor.map(v => h('li', {}, v))),
      h('h3', {}, 'Betalning'), h('p', {}, d.betalning),
      h('h3', {}, 'Underskrift'), h('p', {}, d.underskrift)),
    h('button', { class: 'btn', onclick: () => print() }, 'Skriv ut / spara som PDF'),
    h('button', { class: 'btn ghost', onclick: () => copy(text, 'Texten') }, 'Kopiera som text'));
}

function settingsView() {
  return h('div', {},
    h('h1', {}, 'Inställningar'),
    h('p', { class: 'note' }, 'Uppgifterna används i översikten, under Betala och i skuldebrevet. Bara du kan ändra dem.'),
    configForm(S.config, false));
}

function configForm(c, first) {
  const f = {};
  const field = (key, label, type = 'text', extra = {}) => h('div', {}, h('label', { for: 'f-' + key }, label),
    f[key] = type === 'date' ? dateField('f-' + key, c[key] || (key === 'payoutDate' ? today() : ''), { yearFrom: 2024, yearTo: 2040 })
      : type === 'month' ? dateField('f-' + key, c[key] ? c[key] + '-01' : '', { withDay: false, yearFrom: 2024, yearTo: 2040 })
      : h('input', { id: 'f-' + key, type, value: c[key] ?? '', ...extra }));
  let err;
  return h('form', { onsubmit: async (e) => {
    e.preventDefault();
    const v = {
      ownerEmail: first ? S.user.email : c.ownerEmail,
      lenderName: f.lenderName.value.trim(), borrowerName: f.borrowerName.value.trim(),
      amount: parseAmount(f.amount.value), payoutDate: f.payoutDate.value, goalStart: f.goalStart.value,
      monthly: parseAmount(f.monthly.value), endDate: f.endDate.value,
      bank: f.bank.value.trim(), clearing: f.clearing.value.trim(), account: f.account.value.trim(),
    };
    if (!v.lenderName || !v.borrowerName || !v.bank || !v.clearing || !v.account || !v.goalStart || !v.endDate) { err.textContent = 'Fyll i alla fält (utbetalningsdatum kan vänta).'; return; }
    if (!(v.amount > 0) || !(v.monthly > 0)) { err.textContent = 'Belopp och månadsmål måste vara större än 0.'; return; }
    err.textContent = '';
    try { await store.saveConfig(v); toast('Sparat'); }
    catch (e2) { err.textContent = e2 && e2.code === 'permission-denied' ? 'Bara långivaren kan lägga upp och ändra lånet.' : 'Kunde inte spara. Försök igen.'; }
  } },
    h('div', { class: 'card' },
      h('h2', {}, 'Personer'),
      field('lenderName', 'Långivare (för- och efternamn)'),
      field('borrowerName', 'Låntagare (för- och efternamn)')),
    h('div', { class: 'card' },
      h('h2', {}, 'Lånet'),
      h('div', { class: 'grid2' }, field('amount', 'Lånebelopp (kr)', 'text', { inputmode: 'decimal' }), field('monthly', 'Mål per månad (kr)', 'text', { inputmode: 'decimal' })),
      field('payoutDate', 'Utbetalt', 'date'),
      field('goalStart', 'Målet räknas från', 'month'),
      field('endDate', 'Helt återbetalt senast', 'date')),
    h('div', { class: 'card' },
      h('h2', {}, 'Konto för återbetalning'),
      field('bank', 'Bank'),
      h('div', { class: 'grid2' }, field('clearing', 'Clearingnummer', 'text', { inputmode: 'numeric' }), field('account', 'Kontonummer', 'text', { inputmode: 'numeric' }))),
    h('button', { class: 'btn', type: 'submit' }, first ? 'Lägg upp lånet' : 'Spara'),
    err = h('p', { class: 'error' }));
}

// ---------- Formulär i bottenpanel ----------
function openSheet(build) {
  const sh = $('#sheet');
  const close = () => { sh.hidden = true; sh.replaceChildren(); };
  const panel = h('div', { class: 'panel' }, build(close));
  sh.replaceChildren(panel);
  sh.onclick = (e) => { if (e.target === sh) close(); };
  sh.hidden = false;
  const first = panel.querySelector('input'); if (first) setTimeout(() => first.focus(), 50);
}

function openPaymentForm(p) {
  const edit = !!p;
  let type = p ? p.type || 'insattning' : 'insattning';
  openSheet(close => {
    const k = calc();
    let amount, date, note, err, preview, seg;
    const upd = () => {
      const a = parseAmount(amount.value);
      const base = k.left + (edit ? Number(p.amount) || 0 : 0);
      preview.textContent = Number.isFinite(a) && a > 0 ? `Kvar efteråt: ${kr(Math.max(0, base - a))}` : '';
    };
    const segBtns = () => seg.replaceChildren(
      h('button', { type: 'button', class: type === 'insattning' ? 'on' : '', onclick: () => { type = 'insattning'; segBtns(); } }, 'Insättning'),
      h('button', { type: 'button', class: type === 'avdrag' ? 'on' : '', onclick: () => { type = 'avdrag'; segBtns(); } }, 'Avdrag/kvittning'));
    const form = h('form', { onsubmit: async (e) => {
      e.preventDefault();
      const a = parseAmount(amount.value);
      if (!(a > 0)) { err.textContent = 'Ange ett belopp.'; return; }
      if (!date.value) { err.textContent = 'Ange ett datum.'; return; }
      const v = { date: date.value, amount: a, type, note: note.value.trim().slice(0, 200) };
      try { edit ? await store.updatePayment(p.id, v) : await store.addPayment(v); close(); toast(edit ? 'Ändrat' : 'Sparat'); }
      catch { err.textContent = 'Kunde inte spara. Försök igen.'; }
    } },
      h('div', { class: 'title' }, edit ? 'Ändra betalning' : 'Ny betalning'),
      h('label', {}, 'Typ'), seg = h('div', { class: 'seg' }),
      h('label', { for: 'pa' }, 'Belopp (kr)'), amount = h('input', { id: 'pa', inputmode: 'decimal', value: p ? p.amount : '', oninput: () => upd() }),
      h('label', { for: 'pd' }, 'Datum'), date = dateField('pd', p ? p.date : today()),
      h('label', { for: 'pn' }, 'Anteckning (valfritt)'), note = h('input', { id: 'pn', maxlength: 200, placeholder: 't.ex. Swish, sportkontot…', value: p ? p.note || '' : '' }),
      preview = h('p', { class: 'note' }),
      h('button', { class: 'btn', type: 'submit' }, 'Spara'),
      edit && h('button', { class: 'btn danger', type: 'button', onclick: async () => {
        if (!confirm('Ta bort betalningen?')) return;
        try { await store.deletePayment(p.id); close(); toast('Borttagen'); } catch { err.textContent = 'Kunde inte ta bort.'; }
      } }, 'Ta bort betalningen'),
      h('button', { class: 'btn ghost', type: 'button', onclick: close }, 'Avbryt'),
      err = h('p', { class: 'error' }));
    segBtns(); upd();
    return form;
  });
}

function openBorrowerForm() {
  openSheet(close => {
    let amount, date, note, err;
    return h('form', { onsubmit: async (e) => {
      e.preventDefault();
      const a = parseAmount(amount.value);
      if (!(a > 0) || a > 100000) { err.textContent = 'Ange ett belopp.'; return; }
      if (!date.value) { err.textContent = 'Ange ett datum.'; return; }
      try { await store.addPending({ date: date.value, amount: a, note: note.value.trim().slice(0, 200) }, S.user.email); close(); toast('Skickat för godkännande'); }
      catch { err.textContent = 'Kunde inte spara. Försök igen.'; }
    } },
      h('div', { class: 'title' }, 'Jag har betalat'),
      h('p', { class: 'note' }, `Betalningen räknas när ${firstName(S.config.lenderName)} har sett att den har kommit in.`),
      h('label', { for: 'ba' }, 'Belopp (kr)'), amount = h('input', { id: 'ba', inputmode: 'decimal' }),
      h('label', { for: 'bd' }, 'Datum'), date = dateField('bd', today()),
      h('label', { for: 'bn' }, 'Anteckning (valfritt)'), note = h('input', { id: 'bn', maxlength: 200, placeholder: 't.ex. Swish, överföring…' }),
      h('button', { class: 'btn', type: 'submit' }, 'Skicka'),
      h('button', { class: 'btn ghost', type: 'button', onclick: close }, 'Avbryt'),
      err = h('p', { class: 'error' }));
  });
}

function openReject(p) {
  openSheet(close => {
    let comment, err;
    return h('form', { onsubmit: async (e) => {
      e.preventDefault();
      try { await store.rejectPending(p.id, comment.value.trim().slice(0, 200)); close(); toast('Avvisad'); }
      catch { err.textContent = 'Kunde inte spara.'; }
    } },
      h('div', { class: 'title' }, 'Avvisa betalning'),
      h('p', { class: 'note' }, `${kr(p.amount)}, ${fmtDate(p.date)}. Den räknas inte och ${firstName(S.config.borrowerName)} ser din kommentar.`),
      h('label', { for: 'rc' }, 'Kommentar (valfritt)'), comment = h('input', { id: 'rc', maxlength: 200, placeholder: 't.ex. Har inte kommit in än' }),
      h('button', { class: 'btn', type: 'submit' }, 'Avvisa'),
      h('button', { class: 'btn ghost', type: 'button', onclick: close }, 'Avbryt'),
      err = h('p', { class: 'error' }));
  });
}

// ---------- Excel ----------
async function exportExcel() {
  let X;
  try { X = await import('../shared/vendor/xlsx.js'); } catch { toast('Kunde inte ladda Excel-exporten'); return; }
  const c = S.config;
  const asc = [...S.payments].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  let left = Number(c.amount) || 0;
  const rows = [['Datum', 'Typ', 'Belopp (kr)', 'Anteckning', 'Kvar efter (kr)']];
  for (const p of asc) { left = Math.round((left - (Number(p.amount) || 0)) * 100) / 100; rows.push([p.date, p.type === 'avdrag' ? 'Avdrag/kvittning' : 'Insättning', Number(p.amount) || 0, p.note || '', left]); }
  const k = calc();
  const info = [
    ['Lånet', ''], ['Låntagare', c.borrowerName], ['Långivare', c.lenderName], ['Lånebelopp (kr)', Number(c.amount)],
    ['Utbetalt', c.payoutDate || ''], ['Ränta', 'Räntefritt'], ['Mål per månad (kr)', Number(c.monthly)], ['Målet räknas från', c.goalStart],
    ['Helt återbetalt senast', c.endDate], ['Konto', `${c.bank}, ${c.clearing}, ${c.account}`], ['', ''],
    ['Återbetalt (kr)', k.paid], ['Kvar att betala (kr)', k.left], ['Exporterad', today()],
  ];
  const wb = X.utils.book_new();
  const s1 = X.utils.aoa_to_sheet(rows); s1['!cols'] = [{ wch: 12 }, { wch: 18 }, { wch: 12 }, { wch: 40 }, { wch: 15 }];
  const s2 = X.utils.aoa_to_sheet(info); s2['!cols'] = [{ wch: 24 }, { wch: 40 }];
  X.utils.book_append_sheet(wb, s1, 'Återbetalningar');
  X.utils.book_append_sheet(wb, s2, 'Om lånet');
  X.writeFile(wb, `Lanet-${today()}.xlsx`);
}

boot();
