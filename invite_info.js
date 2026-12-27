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
  const logs = [];
  page.on('response', async resp => { const u=resp.url(); if(u.includes('/api/') && (u.includes('invite')||u.includes('referral'))) { let b=''; try{b=(await resp.text()).slice(0,3500);}catch(e){} logs.push(resp.status()+' '+resp.request().method()+' '+u.replace('https://muse.ai','')+' :: '+b); } });
  await page.goto('https://muse.ai/', { waitUntil:'domcontentloaded', timeout:60000 });
  await page.waitForTimeout(9000);
  out.push('URL ' + page.url());
  const invEl = page.locator('[aria-label="Invite"]').first();
  out.push('INVITE_EL ' + await invEl.count());
  if (await invEl.count()) { await invEl.click(); await page.waitForTimeout(3500); }
  out.push('INVITE_BODY\n' + (await page.locator('body').innerText()).slice(-4500));
  const dialogs = await page.locator('[role="dialog"]').allInnerTexts();
  out.push('DIALOGS\n' + dialogs.join('\n---\n').slice(0,3500));
  const links = await page.locator('a').evaluateAll(as => as.map(a => (a.innerText||'').trim().replace(/\s+/g,' ') + ' => ' + a.getAttribute('href') + ' aria=' + (a.getAttribute('aria-label')||'')));
  out.push('LINKS\n' + links.join('\n'));
  await page.screenshot({ path:'invite_dialog.png', fullPage:true });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  await page.locator('button[aria-label="Settings"]').first().click();
  await page.waitForTimeout(1500);
  await page.locator('[role="menuitem"]', { hasText: /^Settings/ }).first().click();
  await page.waitForTimeout(3000);
  out.push('SETTINGS_FINAL\n' + (await page.locator('[role="dialog"]').first().innerText()).slice(0,3500));
  await page.screenshot({ path:'balance_final.png', fullPage:true });
  out.push('LOGS\n' + logs.join('\n'));
  fs.writeFileSync('invite_result.txt', out.join('\n'));
  await browser.close();
})().catch(e => { fs.writeFileSync('invite_result.txt','ERR '+e.stack); console.error(e); process.exit(1); });
