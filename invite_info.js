const { chromium } = require('playwright-core');
const fs = require('fs');
function findChrome() { for (const p of ['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/opt/google/chrome/chrome','/usr/bin/chromium','/usr/bin/chromium-browser']) if (fs.existsSync(p)) return p; }
(async () => {
  const raw = fs.readFileSync('cookies.json', 'utf8');
  const cookies = JSON.parse(raw).filter(c => /(^|\.)muse\.ai$/.test(c.domain)).map(c => ({ name:c.name, value:c.value, domain:c.domain, path:c.path, expires:(c.session||c.expires===-1||c.expires===undefined)?-1:c.expires, httpOnly:!!c.httpOnly, secure:!!c.secure, sameSite:(c.sameSite==='None'?'None':(c.sameSite||'Lax')) }));
  const browser = await chromium.launch({ headless:true, executablePath:findChrome(), args:['--no-sandbox'] });
  const context = await browser.newContext({ viewport:{width:1400,height:1000}, locale:'en-US', timezoneId:'America/New_York', userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0' });
  await context.addCookies(cookies);
  const page = await context.newPage();
  const out = [];
  await page.goto('https://muse.ai/', { waitUntil:'domcontentloaded', timeout:60000 });
  await page.waitForTimeout(9000);
  out.push('URL ' + page.url());
  const inv = await page.evaluate(async () => { const r = await fetch('/api/hatch/invite', {credentials:'include'}); return (await r.text()).slice(0,6000); });
  out.push('INVITE_API\n' + inv);
  const inviteBtn = page.getByRole('button', { name: /^Invite$/i }).first();
  out.push('INVITE_BTN ' + await inviteBtn.count());
  if (await inviteBtn.count()) { await inviteBtn.click(); await page.waitForTimeout(3000); }
  out.push('INVITE_BODY\n' + (await page.locator('body').innerText()).slice(0,6000));
  const links = await page.locator('a').evaluateAll(as => as.map(a => (a.innerText||'').trim().replace(/\s+/g,' ') + ' => ' + a.getAttribute('href')));
  out.push('LINKS\n' + links.join('\n'));
  await page.screenshot({ path:'invite_dialog.png', fullPage:true });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1000);
  await page.locator('button[aria-label="Settings"]').first().click();
  await page.waitForTimeout(1500);
  await page.locator('[role="menuitem"]', { hasText: /^Settings/ }).first().click();
  await page.waitForTimeout(3000);
  out.push('SETTINGS_FINAL\n' + (await page.locator('[role="dialog"]').first().innerText()).slice(0,5000));
  await page.screenshot({ path:'balance_final.png', fullPage:true });
  fs.writeFileSync('invite_result.txt', out.join('\n'));
  const nc = await context.cookies(); fs.writeFileSync('cookies_final.b64', Buffer.from(JSON.stringify(nc)).toString('base64'));
  await browser.close();
})().catch(e => { fs.writeFileSync('invite_result.txt','ERR '+e.stack); console.error(e); process.exit(1); });
