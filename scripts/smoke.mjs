// End-to-end smoke test against the emulator build.
//   npm run emulators            (terminal 1, needs JDK 25)
//   npm run build:emu && npx vite preview --outDir dist --port 4173   (terminal 2)
//   node scripts/smoke.mjs [url]
// Drives the installed Microsoft Edge (no browser download) with two "devices".
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const URL_ = process.argv[2] || 'http://localhost:4173/';
const OUT = 'dev-dist/screens';
mkdirSync(OUT, { recursive: true });
const email = `smoke${Date.now()}@astro.test`, pw = 'Smoke-pass-1';
console.log('account:', email);
let failures = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failures++; };

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];
async function device(name, viewport = { width: 1280, height: 820 }) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('accounts:signInWithPassword')) errors.push(`${name} HTTP ${r.status()} ${r.url()}`); });
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(`${name} console: ${m.text()}`); });
  page.on('dialog', (d) => d.accept());
  await page.goto(URL_);
  return { ctx, page };
}
const taskTitles = (p) => p.$$eval('#view-tasks .task-title', (els) => els.map((e) => e.textContent));

// ── Device A: register ──
const A = await device('A');
await A.page.waitForSelector('#auth', { state: 'visible' });
await A.page.click('.atab:nth-child(2)');
await A.page.fill('#r-n', 'Smoke Tester');
await A.page.fill('#r-e', email);
await A.page.fill('#r-p', pw);
await A.page.click('#af-reg .abtn');
await A.page.waitForSelector('#app', { state: 'visible' });
ok((await A.page.textContent('#sb-name')) === 'Smoke Tester', 'register → app opens with display name');
await A.page.waitForFunction(() => document.getElementById('sync-pill').textContent.includes('Synced'), null, { timeout: 15000 });
ok(true, 'sync pill shows Synced');
ok((await A.page.textContent('#sb-xp')) === '0', 'new cloud account starts fresh (0 XP, no sample data)');

// add tasks, incl. an XSS payload
await A.page.evaluate(() => nav('tasks'));
await A.page.fill('#qi-t', 'Ship Astro APK');
await A.page.press('#qi-t', 'Enter');
await A.page.fill('#qi-t', '<img src=x onerror="window.__xss=1">');
await A.page.press('#qi-t', 'Enter');
ok((await taskTitles(A.page)).includes('Ship Astro APK'), 'quick-add task renders');
ok(!(await A.page.evaluate(() => window.__xss)), 'task title HTML is escaped (no XSS)');
// habit via modal
await A.page.evaluate(() => nav('habits'));
await A.page.evaluate(() => openModal('modal-habit'));
await A.page.fill('#nh-n', 'Read 20 pages');
await A.page.click('#modal-habit .btn-p');
await A.page.click('.habit-check');
ok((await A.page.textContent('#sb-xp')) !== '0', 'checking a habit awards XP');
await A.page.waitForTimeout(2500); // debounce + write
await A.page.screenshot({ path: `${OUT}/a-habits.png` });

// ── Device B: sign in, sees A's data ──
const B = await device('B', { width: 390, height: 844 });
await B.page.waitForSelector('#auth', { state: 'visible' });
await B.page.fill('#l-u', email);
await B.page.fill('#l-p', 'wrong-password');
await B.page.click('#af-login .abtn');
await B.page.waitForFunction(() => document.getElementById('l-err').textContent.length > 0);
ok(/Wrong email or password/.test(await B.page.textContent('#l-err')), 'wrong password shows friendly error');
await B.page.fill('#l-p', pw);
await B.page.click('#af-login .abtn');
await B.page.waitForSelector('#app', { state: 'visible' });
await B.page.evaluate(() => nav('tasks'));
ok((await taskTitles(B.page)).includes('Ship Astro APK'), 'device B sees task created on device A');
await B.page.screenshot({ path: `${OUT}/b-mobile-tasks.png` });

// B adds a task → A gets it live
await B.page.fill('#qi-t', 'Added on phone');
await B.page.press('#qi-t', 'Enter');
await A.page.evaluate(() => nav('tasks'));
await A.page.waitForFunction(() => [...document.querySelectorAll('#view-tasks .task-title')].some((e) => e.textContent === 'Added on phone'), null, { timeout: 15000 }).then(() => ok(true, 'device A receives device B change live'), () => ok(false, 'device A receives device B change live'));

// mobile "More" sheet → Finance
await B.page.click('#bni-more');
await B.page.click('#modal-more .more-item:first-child');
ok(await B.page.isVisible('#view-finance.on'), 'mobile More sheet navigates to Finance');
await B.page.screenshot({ path: `${OUT}/b-mobile-finance.png` });

// reload A → session persists
await A.page.reload();
await A.page.waitForSelector('#app', { state: 'visible', timeout: 15000 });
await A.page.evaluate(() => nav('tasks'));
ok((await taskTitles(A.page)).length === 3, 'reload keeps session and data (3 tasks)');

// AI without key → helpful message, no crash
await A.page.evaluate(() => { toggleChat(); });
await A.page.fill('#chat-in', 'Plan my day');
await A.page.click('#chat-send');
await A.page.waitForFunction(() => /API key/.test(document.getElementById('chat-msgs').textContent));
ok(true, 'AI chat without a key asks for one in Settings');

// sign out
await A.page.evaluate(() => logout());
await A.page.waitForSelector('#auth', { state: 'visible', timeout: 15000 });
ok(true, 'sign out returns to auth screen');

// ── Device C: offline mode with sample data, visit every view ──
const C = await device('C');
await C.page.waitForSelector('#auth', { state: 'visible' });
await C.page.click('.ademo button');
await C.page.waitForSelector('#app', { state: 'visible' });
ok((await C.page.textContent('#sync-pill')).includes('device only'), 'offline mode labelled "This device only"');
for (const v of ['dashboard', 'tasks', 'habits', 'finance', 'hustles', 'focus', 'vision', 'notes', 'recordings', 'social', 'aichat']) {
  await C.page.evaluate((x) => nav(x), v);
  await C.page.waitForTimeout(150);
  if (['dashboard', 'finance', 'tasks'].includes(v)) await C.page.screenshot({ path: `${OUT}/c-${v}.png` });
}
await C.page.evaluate(() => setTV('kanban'));
await C.page.evaluate(() => openFocus());
await C.page.click('#focus-play-btn');
await C.page.waitForTimeout(1200);
ok((await C.page.textContent('#focus-digits')) !== '25:00', 'focus timer ticks');
await C.page.evaluate(() => closeFocus());
await C.page.evaluate(() => newNote());
await C.page.fill('#ne-title', 'Note <b>x</b>');
await C.page.evaluate(() => { saveNote(); closeNoteEd(); });
ok((await C.page.textContent('.nc-title')) === 'Note <b>x</b>', 'notes save and escape HTML');

ok(errors.length === 0, `no page errors${errors.length ? ':\n  ' + errors.join('\n  ') : ''}`);
await browser.close();
console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
