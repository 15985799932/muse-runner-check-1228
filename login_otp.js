const { chromium } = require('playwright-core');
const fs = require('fs');
const { execSync } = require('child_process');
function findChrome() { for (const p of ['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/opt/google/chrome/chrome','/usr/bin/chromium','/usr/bin/chromium-browser']) if (fs.existsSync(p)) return p; }
const out = [];
const logs = [];
function save() { fs.writeFileSync('login_result.txt', out.join('\n') + '\nLOGS\n' + logs.join('\n')); }
function sh(cmd) { try { return execSync(cmd, { shell: '/bin/bash', stdio: ['ignore', 'pipe', 'pipe'] }).toString(); } catch (e) { return 'ERR ' + String(e.message).slice(0, 200); } }
function commitTrace(tag) {
  save();
  try {
    sh('git add -A login_result.txt login_done.png invite_ui.png');
    sh('git commit -m "login trace ' + tag + '" || true');
    sh('git pull --rebase --autostash origin main || true');
    sh('git push origin HEAD:main || true');
  } catch (e) {}
}
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: findChrome(), args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, locale: 'en-US', timezoneId: 'America/New_York', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0' });
  const page = await context.newPage();
  page.on('response', async resp => {
    const u = resp.url();
    if (u.includes('/api/')) {
      let b = '';
      try { b = (await resp.text()).slice(0, 1200); } catch (e) {}
      if (/invite|auth|login|otp|verify|code|session|user|peer|redeem|waitlist|account/i.test(u)) logs.push(resp.status() + ' ' + resp.request().method() + ' ' + u.replace('https://muse.ai', '') + ' :: ' + b);
    }
  });
  page.on('pageerror', e => logs.push('PAGE_ERR ' + String(e).slice(0, 300)));
  await page.goto('https://muse.ai/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  out.push('START_URL ' + page.url());
  out.push('START_BODY\n' + (await page.locator('body').innerText()).slice(0, 1200));
  let email = page.locator('input[aria-label="Mobile number or email"], input[aria-label="手机号或邮箱"]').first();
  if (!(await email.count())) email = page.locator('input[type="email"], input[autocomplete*="username"]').first();
  if (!(await email.count())) { out.push('NO_EMAIL_INPUT'); out.push((await page.locator('input').evaluateAll(is => is.map(i => i.outerHTML))).join('\n')); commitTrace('noemail'); await browser.close(); return; }
  await email.click();
  await page.keyboard.type('3583488706@qq.com', { delay: 35 });
  await page.waitForTimeout(500);
  out.push('EMAIL_VALUE ' + await email.inputValue());
  const submit = page.locator('button[type="submit"]').first();
  out.push('SUBMIT_COUNT ' + await submit.count());
  if (await submit.count()) await submit.click(); else await page.keyboard.press('Enter');
  await page.waitForTimeout(10000);
  out.push('AFTER_EMAIL_URL ' + page.url());
  out.push('AFTER_EMAIL_BODY\n' + (await page.locator('body').innerText()).slice(0, 2500));
  out.push('AFTER_EMAIL_INPUTS\n' + JSON.stringify(await page.locator('input:visible').evaluateAll(is => is.map(i => ({ type: i.type, max: i.maxLength, aria: i.getAttribute('aria-label') || '', ph: i.placeholder || '', name: i.name || '', ac: i.autocomplete || '' })))));
  out.push('AFTER_EMAIL_BUTTONS ' + JSON.stringify(await page.locator('button:visible').allInnerTexts()));
  await page.screenshot({ path: 'login_done.png', fullPage: true });
  const visInputs = page.locator('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):visible');
  const cinfo = await visInputs.evaluateAll(is => is.map(i => ({ max: i.maxLength, aria: i.getAttribute('aria-label') || '', ph: i.placeholder || '', type: i.type })));
  commitTrace('afteremail');
  if (!cinfo.length) { out.push('NO_OTP_INPUTS_EXIT'); commitTrace('noinput'); await browser.close(); return; }
  let otp = null;
  const deadline = Date.now() + 12 * 60 * 1000;
  while (Date.now() < deadline) {
    const txt = sh('git fetch origin main -q 2>/dev/null && git show FETCH_HEAD:login_otp.txt 2>/dev/null');
    const m = txt.match(/\b(\d{6})\b/);
    if (m) { otp = m[1]; break; }
    await page.waitForTimeout(3000);
  }
  out.push('OTP_RECEIVED ' + (otp ? otp : 'no'));
  if (!otp) { commitTrace('no_otp'); await browser.close(); return; }
  try { await page.locator('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):visible').first().waitFor({ state: 'visible', timeout: 5000 }); } catch (e) {}
  const cand = page.locator('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):visible');
  const cinfo2 = await cand.evaluateAll(is => is.map(i => ({ max: i.maxLength, aria: i.getAttribute('aria-label') || '', ph: i.placeholder || '', type: i.type })));
  out.push('OTP_CAND ' + JSON.stringify(cinfo2));
  if (cinfo2.length > 1 && cinfo2.every(x => x.max === 1)) {
    for (let i = 0; i < cinfo2.length && i < otp.length; i++) { await cand.nth(i).click(); await page.keyboard.type(otp[i]); }
  } else {
    const target = cand.last();
    await target.click();
    await page.keyboard.type(otp, { delay: 90 });
  }
  const rem = page.getByText(/记住此设备|Remember this device/i).first();
  if (await rem.count()) { try { await rem.click({ timeout: 2000 }); out.push('REMEMBER_CLICKED'); } catch (e) {} }
  await page.waitForTimeout(500);
  const btns = await page.locator('button:visible').allInnerTexts();
  out.push('OTP_STAGE_BUTTONS ' + JSON.stringify(btns));
  let clicked = false;
  for (const re of [/^\s*确认\s*$/, /^\s*Confirm\s*$/i, /^\s*Verify\s*$/i, /^\s*Continue\s*$/i, /^\s*Log in\s*$/i, /^\s*Sign in\s*$/i]) {
    const b = page.getByRole('button', { name: re }).first();
    if (await b.count() && await b.isEnabled().catch(() => false)) { await b.click(); clicked = true; out.push('CLICKED_BTN ' + re); break; }
  }
  if (!clicked) {
    const sb = page.locator('button[type="submit"]').first();
    if (await sb.count()) { await sb.click(); clicked = true; out.push('CLICKED_SUBMIT'); }
  }
  out.push('SUBMIT_CLICKED ' + clicked);
  await page.waitForTimeout(15000);
  out.push('POST_LOGIN_URL ' + page.url());
  out.push('POST_LOGIN_BODY\n' + (await page.locator('body').innerText()).slice(0, 2000));
  await page.screenshot({ path: 'login_done.png', fullPage: true });
  const api0 = await page.evaluate(async () => { const r = await fetch('/api/hatch/invite', { credentials: 'include' }); return r.status + ' ' + (await r.text()).slice(0, 3000); });
  out.push('INVITE_BEFORE ' + api0);
  commitTrace('postlogin');
  if (!api0.startsWith('200')) { await browser.close(); return; }
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  const dom = await page.evaluate(() => {
    const res = [];
    const els = Array.from(document.querySelectorAll('*')).filter(e => e.children.length === 0 && (e.textContent || '').trim() === 'Invite');
    for (const e of els.slice(0, 8)) {
      let p = e; let chain = [];
      for (let i = 0; i < 4 && p; i++) { chain.push(p.tagName + ' role=' + (p.getAttribute('role') || '') + ' aria=' + (p.getAttribute('aria-label') || '') + ' title=' + (p.getAttribute('title') || '') + ' class=' + (p.className || '').toString().slice(0, 160) + ' html=' + p.outerHTML.slice(0, 1000)); p = p.parentElement; }
      res.push(chain.join('\nPARENT: '));
    }
    return res;
  });
  out.push('INVITE_DOM\n' + dom.join('\n=====\n').slice(0, 9000));
  let iclick = false;
  for (const loc of [page.locator('[aria-label="Invite"]'), page.getByRole('button', { name: /^Invite$/i }), page.locator('button', { hasText: /^Invite$/i }), page.getByText('Invite', { exact: true })]) {
    const n = await loc.count();
    out.push('INVITE_LOC count=' + n);
    if (n) { try { await loc.first().click({ force: true, timeout: 5000 }); iclick = true; out.push('INVITE_CLICKED'); break; } catch (e) { out.push('INVITE_CLICK_ERR ' + String(e).slice(0, 200)); } }
  }
  out.push('INVITE_CLICK_FLAG ' + iclick);
  await page.waitForTimeout(6000);
  out.push('AFTER_INVITE_BODY\n' + (await page.locator('body').innerText()).slice(-5000));
  const dlg = page.locator('[role="dialog"]');
  const dc = await dlg.count();
  out.push('DIALOG_COUNT ' + dc);
  for (let i = 0; i < dc; i++) out.push('DIALOG_' + i + '_TEXT\n' + (await dlg.nth(i).innerText()).slice(0, 4000));
  out.push('BUTTONS_AFTER ' + JSON.stringify(await page.locator('button:visible').allInnerTexts()).slice(0, 3000));
  out.push('LINKS_AFTER\n' + (await page.locator('a').evaluateAll(as => as.map(a => (a.innerText || '').trim().replace(/\s+/g, ' ') + ' => ' + a.getAttribute('href') + ' aria=' + (a.getAttribute('aria-label') || '')))).join('\n').slice(0, 4000));
  await page.screenshot({ path: 'invite_ui.png', fullPage: true });
  const api1 = await page.evaluate(async () => { const r = await fetch('/api/hatch/invite', { credentials: 'include' }); return r.status + ' ' + (await r.text()).slice(0, 4000); });
  out.push('INVITE_AFTER ' + api1);
  commitTrace('done');
  await browser.close();
})().catch(e => { out.push('ERR ' + e.stack); commitTrace('error'); console.error(e); process.exit(1); });
