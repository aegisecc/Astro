// Drives the Astro debug app on a USB-connected phone over WebView DevTools,
// together with a desktop Edge "device", against the local Firebase emulators.
//   adb reverse tcp:9099 tcp:9099 && adb reverse tcp:8085 tcp:8085
//   adb forward tcp:9333 localabstract:webview_devtools_remote_<pid>
//   node scripts/phone-smoke.mjs [desktopUrl]
import { chromium } from 'playwright-core';
const DESK = process.argv[2] || 'http://localhost:4173/';
let fail = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fail++; };
const email = `phone${Date.now()}@astro.test`, pw = 'Phone-pass-1';

const phoneB = await chromium.connectOverCDP('http://localhost:9333');
const phone = phoneB.contexts()[0].pages()[0];
const perr = []; phone.on('pageerror', e => perr.push(e.message));
phone.on('dialog', d => d.accept());
// start signed out with a clean slate
await phone.evaluate(async () => { localStorage.clear(); for (const d of await indexedDB.databases()) indexedDB.deleteDatabase(d.name); });
await phone.reload();
await phone.waitForSelector('#auth', { state: 'visible', timeout: 15000 });
await phone.click('.atab:nth-child(2)');
await phone.fill('#r-n', 'Phone User'); await phone.fill('#r-e', email); await phone.fill('#r-p', pw);
await phone.click('#af-reg .abtn');
await phone.waitForSelector('#app', { state: 'visible', timeout: 20000 });
ok(true, 'phone: register works in the APK WebView');
await phone.waitForFunction(() => document.getElementById('sync-pill').textContent.includes('Synced'), null, { timeout: 20000 })
  .then(() => ok(true, 'phone: synced with Firestore'), () => ok(false, 'phone: synced with Firestore'));
await phone.evaluate(() => nav('tasks'));
await phone.fill('#qi-t', 'Made on the Xiaomi'); await phone.press('#qi-t', 'Enter');
await phone.waitForTimeout(2500);
await phone.screenshot({ path: 'dev-dist/screens/phone-tasks.png' });

const desk = await chromium.launch({ channel: 'msedge', headless: true });
const d = await (await desk.newContext({ serviceWorkers: 'block' })).newPage();
await d.goto(DESK); await d.waitForSelector('#auth', { state: 'visible' });
await d.fill('#l-u', email); await d.fill('#l-p', pw); await d.click('#af-login .abtn');
await d.waitForSelector('#app', { state: 'visible', timeout: 20000 });
await d.evaluate(() => nav('tasks'));
ok((await d.$$eval('#view-tasks .task-title', e => e.map(x => x.textContent))).includes('Made on the Xiaomi'), 'desktop sees the task made on the phone');
await d.fill('#qi-t', 'Made on the laptop'); await d.press('#qi-t', 'Enter');
await phone.waitForFunction(() => [...document.querySelectorAll('#view-tasks .task-title')].some(e => e.textContent === 'Made on the laptop'), null, { timeout: 20000 })
  .then(() => ok(true, 'phone receives laptop change live'), () => ok(false, 'phone receives laptop change live'));
await phone.screenshot({ path: 'dev-dist/screens/phone-synced.png' });
// More sheet + every view on the phone
if (await phone.isVisible('#bni-more')) { await phone.click('#bni-more'); await phone.click('#modal-more .more-item:first-child'); } else await phone.click('#sb .nb:nth-of-type(4)');
ok(await phone.isVisible('#view-finance.on'), 'phone: navigates to Finance (' + ((await phone.isVisible('#bni-more')) ? 'portrait' : 'landscape') + ' layout)');
for (const v of ['dashboard', 'habits', 'finance', 'hustles', 'vision', 'notes', 'recordings', 'social', 'aichat']) { await phone.evaluate(x => nav(x), v); await phone.waitForTimeout(150); }
await phone.evaluate(() => nav('dashboard')); await phone.waitForTimeout(500);
await phone.screenshot({ path: 'dev-dist/screens/phone-dashboard.png' });
ok(perr.length === 0, 'phone: no page errors' + (perr.length ? ': ' + perr.join(' | ') : ''));
await desk.close(); await phoneB.close();
console.log(fail ? `${fail} FAILED` : 'ALL PASSED'); process.exit(fail ? 1 : 0);
