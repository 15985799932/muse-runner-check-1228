const { chromium } = require('playwright-core');
const fs = require('fs');
const { execSync } = require('child_process');
function findChrome() { for (const p of ['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/opt/google/chrome/chrome','/usr/bin/chromium','/usr/bin/chromium-browser']) if (fs.existsSync(p)) return p; }
const out = [];
const logs = [];
function save() { fs.writeFileSync('login_result.txt', out.join('\n') + '\nLOGS\n' + logs.join('\n')); }
function sh(cmd) { try { return execSync(cmd, { shell: '/bin/bash', stdio: ['ignore', 'pipe', 'pipe'] }).toString(); } catch (e) { return 'ERR ' + String(e.message).slice(0, 200); } }
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: findChrome(), args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, locale: 'en-US', timezoneId: 'America/New_York', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0' });
  const page = await context.newPage();
  page.on('response', async resp => {
    const u = resp.url();
    if (u.includes('/api/')) {
      let b = '';
      try { b = (await resp.text()).slice(0, 1500); } catch (e) {}
      if (/invite|auth|login|otp|verify|code|session|user|peer|redeem|waitlist|account/i.test(u)) logs.push(resp.status() + ' ' + resp.request().method() + ' ' + u.replace('https://muse.ai', '') + ' :: ' + b);
    }
  });
  page.on('pageerror', e => logs.push('PAGE_ERR ' + String(e).slice(0, 300)));
  await page.goto('https://muse.ai/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(9000);
  out.push('START_URL ' + page.url());
  let email = page.locator('input[aria-label="Mobile number or email"], input[aria-label="手机号或邮箱"]').first();
  if (!(await email.count())) email = page.locator('input[type="email"], input[autocomplete*="username"]').first();
  if (!(await email.count())) { out.push('NO_EMAIL_INPUT'); save(); await browser.close(); return; }
  await email.click();
  await page.keyboard.type('3583488706@qq.com', { delay: 35 });
  await page.waitForTimeout(500);
  out.push('EMAIL_VALUE ' + await email.inputValue());
  const submit = page.locator('button[type="submit"]').first();
  if (await submit.count()) await submit.click(); else await page.keyboard.press('Enter');
  await page.waitForTimeout(10000);
  out.push('AFTER_EMAIL_URL ' + page.url());
  out.push('AFTER_EMAIL_BODY\n' + (await page.locator('body').innerText()).slice(0, 2200));
  out.push('AFTER_EMAIL_INPUTS\n' + JSON.stringify(await page.locator('input:visible').evaluateAll(is => is.map(i => ({ type: i.type, max: i.maxLength, aria: i.getAttribute('aria-label') || '', ph: i.placeholder || '', name: i.name || '', ac: i.autocomplete || '' })))));
  out.push('AFTER_EMAIL_BUTTONS ' + JSON.stringify(await page.locator('button:visible').allInnerTexts()));
  try { await page.screenshot({ path: 'login_done.png', fullPage: true }); } catch (e) {}
  save();
  const visInputs = page.locator('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):visible');
  const cinfo = await visInputs.evaluateAll(is => is.map(i => ({ max: i.maxLength, aria: i.getAttribute('aria-label') || '', ph: i.placeholder || '', type: i.type })));
  if (!cinfo.length) { out.push('NO_OTP_INPUTS_EXIT'); save(); await browser.close(); return; }
  let otp = null;
  const deadline = Date.now() + 20 * 60 * 1000;
  while (Date.now() < deadline) {
    const txt = sh('git fetch origin main -q 2>/dev/null && git show FETCH_HEAD:login_otp.txt 2>/dev/null');
    const m = txt.match(/\b(\d{6})\b/);
    if (m) { otp = m[1]; break; }
    await page.waitForTimeout(3000);
  }
  out.push('OTP_RECEIVED ' + (otp ? otp : 'no'));
  if (!otp) { save(); await browser.close(); return; }
  const cand = page.locator('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):visible');
  const cinfo2 = await cand.evaluateAll(is => is.map(i => ({ max: i.maxLength, aria: i.getAttribute('aria-label') || '', ph: i.placeholder || '', type: i.type })));
  out.push('OTP_CAND ' + JSON.stringify(cinfo2));
  if (cinfo2.length > 1 && cinfo2.every(x => x.max === 1)) {
    for (let i = 0; i < cinfo2.length && i < otp.length; i++) { await cand.nth(i).click(); await page.keyboard.type(otp[i]); }
  } else {
    const target = cand.last();
    await target.click();
    await page.keyboard.type(otp, { delay: 70 });
  }
  const rem = page.getByText(/记住此设备|Remember this device/i).first();
  if (await rem.count()) { try { await rem.click({ timeout: 2000 }); out.push('REMEMBER_CLICKED'); } catch (e) {} }
  await page.waitForTimeout(4500);
  let stillOtp = true;
  try {
    const bodyNow = await page.locator('body').innerText();
    stillOtp = /6-digit security code|6-digit code|Enter your code/i.test(bodyNow) && !/Invite friends/i.test(bodyNow);
    out.push('AFTER_OTP_TYPE_URL ' + page.url());
    out.push('AFTER_OTP_TYPE_BODY\n' + bodyNow.slice(0, 1400));
  } catch (e) { out.push('AFTER_OTP_TYPE_READ_ERR ' + String(e).slice(0, 200)); }
  if (stillOtp) {
    let btns = [];
    try { btns = await page.locator('button:visible').allInnerTexts(); } catch (e) { out.push('BTN_READ_ERR ' + String(e).slice(0, 200)); }
    out.push('OTP_STAGE_BUTTONS ' + JSON.stringify(btns));
    let clicked = false;
    for (const re of [/^\s*确认\s*$/, /^\s*Confirm\s*$/i, /^\s*Verify\s*$/i, /^\s*Continue\s*$/i, /^\s*Log in\s*$/i, /^\s*Sign in\s*$/i, /^\s*Next\s*$/i]) {
      try {
        const b = page.getByRole('button', { name: re }).first();
        if (await b.count() && await b.isEnabled().catch(() => false)) { await b.click({ timeout: 5000 }); clicked = true; out.push('CLICKED_BTN ' + re); break; }
      } catch (e) { out.push('BTN_CLICK_ERR ' + String(e).slice(0, 200)); }
    }
    if (!clicked) {
      try {
        const sb = page.locator('button[type="submit"]').first();
        if (await sb.count()) { await sb.click({ timeout: 5000 }); clicked = true; out.push('CLICKED_SUBMIT'); }
      } catch (e) { out.push('SUBMIT_CLICK_ERR ' + String(e).slice(0, 200)); }
    }
    out.push('SUBMIT_CLICKED ' + clicked);
  } else {
    out.push('OTP_AUTO_SUBMITTED');
  }
  await page.waitForTimeout(15000);
  for (let i = 0; i < 4; i++) {
    try {
      out.push('POST_LOGIN_URL ' + page.url());
      out.push('POST_LOGIN_BODY\n' + (await page.locator('body').innerText()).slice(0, 2200));
      break;
    } catch (e) { out.push('POST_LOGIN_READ_RETRY ' + i); await page.waitForTimeout(2500); }
  }
  try { await page.screenshot({ path: 'login_done.png', fullPage: true }); } catch (e) { out.push('SHOT_ERR ' + String(e).slice(0, 200)); }
  let api0 = '';
  try { api0 = await page.evaluate(async () => { const r = await fetch('/api/hatch/invite', { credentials: 'include' }); return r.status + ' ' + (await r.text()).slice(0, 3000); }); } catch (e) { api0 = 'ERR ' + String(e).slice(0, 200); }
  out.push('INVITE_BEFORE ' + api0);
  save();
  if (!api0.startsWith('200')) { await browser.close(); return; }
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(10000);
  let iclick = false;
  for (const loc of [page.locator('[aria-label="Invite"]'), page.getByRole('button', { name: /^Invite$/i }), page.locator('button', { hasText: /^Invite$/i }), page.getByText('Invite', { exact: true })]) {
    const n = await loc.count();
    out.push('INVITE_LOC count=' + n);
    if (n) { try { await loc.first().click({ force: true, timeout: 5000 }); iclick = true; out.push('INVITE_CLICKED'); break; } catch (e) { out.push('INVITE_CLICK_ERR ' + String(e).slice(0, 200)); } }
  }
  await page.waitForTimeout(7000);
  out.push('AFTER_INVITE_BODY\n' + (await page.locator('body').innerText()).slice(-5000));
  const dlg = page.locator('[role="dialog"]');
  const dc = await dlg.count();
  out.push('DIALOG_COUNT ' + dc);
  for (let i = 0; i < dc; i++) out.push('DIALOG_' + i + '_TEXT\n' + (await dlg.nth(i).innerText()).slice(0, 4000));
  out.push('BUTTONS_AFTER ' + JSON.stringify(await page.locator('button:visible').allInnerTexts()).slice(0, 3000));
  try { await page.screenshot({ path: 'invite_ui.png', fullPage: true }); } catch (e) { out.push('INVITE_SHOT_ERR ' + String(e).slice(0, 200)); }
  let api1 = '';
  try { api1 = await page.evaluate(async () => { const r = await fetch('/api/hatch/invite', { credentials: 'include' }); return r.status + ' ' + (await r.text()).slice(0, 4000); }); } catch (e) { api1 = 'ERR ' + String(e).slice(0, 200); }
  out.push('INVITE_AFTER ' + api1);
  save();
  await browser.close();
})().catch(e => { out.push('ERR ' + e.stack); save(); console.error(e); process.exit(1); });