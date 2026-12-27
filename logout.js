const { chromium } = require('playwright-core');
const fs = require('fs');
function findChrome() { for (const p of ['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/opt/google/chrome/chrome','/usr/bin/chromium','/usr/bin/chromium-browser']) if (fs.existsSync(p)) return p; }
(async () => {
  const raw = JSON.parse(fs.readFileSync('cookies.json', 'utf8'));
  const cookies = raw.filter(c => /(^|\.)muse\.ai$/.test(c.domain)).map(c => ({ name:c.name, value:c.value, domain:c.domain, path:c.path, expires:(c.session||c.expires===-1||c.expires===undefined)?-1:c.expires, httpOnly:!!c.httpOnly, secure:!!c.secure, sameSite:(c.sameSite==='None'?'None':(c.sameSite||'Lax')) }));
  const browser = await chromium.launch({ headless:true, executablePath:findChrome(), args:['--no-sandbox'] });
  const context = await browser.newContext({ viewport:{width:1400,height:1000}, locale:'en-US', timezoneId:'America/New_York', userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0' });
  await context.addCookies(cookies);
  const page = await context.newPage();
  const out = []; const logs = [];
  page.on('response', async resp => { const u=resp.url(); if(u.includes('/api/') && (u.includes('logout')||u.includes('session')||u.includes('signout')||u.includes('auth'))) { let b=''; try{b=(await resp.text()).slice(0,1200);}catch(e){} logs.push(resp.status()+' '+resp.request().method()+' '+u.replace('https://muse.ai','')+' :: '+b); } });
  await page.goto('https://muse.ai/', { waitUntil:'domcontentloaded', timeout:60000 });
  await page.waitForTimeout(9000);
  await page.locator('button[aria-label="Settings"]').first().click();
  await page.waitForTimeout(1500);
  await page.locator('[role="menuitem"]', { hasText: /^Settings/ }).first().click();
  await page.waitForTimeout(3000);
  const dlg = page.locator('[role="dialog"]').first();
  const items = await dlg.locator('button, [role="button"], [role="menuitem"]').allInnerTexts();
  out.push('DIALOG_CONTROLS ' + JSON.stringify(items));
  const logout = dlg.getByText('Log out', { exact:true }).first();
  out.push('LOGOUT_EL ' + await logout.count());
  await logout.click();
  await page.waitForTimeout(5000);
  const btns = await page.locator('button, [role="button"]').allInnerTexts();
  out.push('AFTER_CLICK_BUTTONS ' + JSON.stringify(btns).slice(0,2500));
  for (const b of btns) { if (/log\s*out|sign\s*out|confirm|yes|leave/i.test(b)) { const x = page.getByRole('button', { name: new RegExp('^\\s*' + b.trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&') + '\\s*$','i') }).first(); if (await x.count()) { out.push('CLICK_CONFIRM ' + b); await x.click(); await page.waitForTimeout(4000); break; } } }
  out.push('URL_AFTER ' + page.url());
  out.push('BODY_AFTER\n' + (await page.locator('body').innerText()).slice(0,1500));
  await page.screenshot({ path:'logout_after.png', fullPage:true });
  out.push('LOGS\n' + logs.join('\n'));
  // Verify old cookies can no longer access account API
  const c2 = await browser.newContext({ viewport:{width:1200,height:800}, userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' });
  await c2.addCookies(cookies);
  const p2 = await c2.newPage();
  await p2.goto('https://muse.ai/', { waitUntil:'domcontentloaded', timeout:60000 });
  await p2.waitForTimeout(6000);
  const chk = await p2.evaluate(async () => { try { const r = await fetch('/api/hatch/invite', {credentials:'include'}); return r.status + ' ' + (await r.text()).slice(0,500); } catch(e) { return 'ERR ' + e; } });
  out.push('OLD_COOKIE_API ' + chk);
  out.push('OLD_COOKIE_URL ' + p2.url());
  fs.writeFileSync('logout_result.txt', out.join('\n'));
  await browser.close();
})().catch(e => { fs.writeFileSync('logout_result.txt','ERR '+e.stack); console.error(e); process.exit(1); });
