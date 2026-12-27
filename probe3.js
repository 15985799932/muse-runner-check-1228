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
  const logs = [];
  page.on('response', async resp => { const u=resp.url(); if(u.includes('muse.ai/api/') || u.includes('muse.ai/graphql')) { let b=''; try{b=(await resp.text()).slice(0,1500);}catch(e){} logs.push(resp.status()+' '+resp.request().method()+' '+u.replace('https://muse.ai','')+' :: '+b); } });
  page.on('pageerror', e => logs.push('PAGE_ERR '+String(e).slice(0,300)));
  const out = [];
  await page.goto('https://muse.ai/', { waitUntil:'domcontentloaded', timeout:60000 });
  await page.waitForTimeout(9000);
  out.push('INITIAL_URL ' + page.url());
  out.push('INITIAL_TEXT\n' + (await page.locator('body').innerText()).slice(0,2500));
  const setBtn = page.locator('button[aria-label="Settings"]').first();
  out.push('SETTINGS_BTN ' + await setBtn.count());
  if (await setBtn.count()) { await setBtn.click(); await page.waitForTimeout(1800); }
  const mi = page.locator('[role="menuitem"]', { hasText: /^Settings/ }).first();
  out.push('SETTINGS_MENUITEM ' + await mi.count());
  if (await mi.count()) { await mi.click(); await page.waitForTimeout(3500); }
  out.push('AFTER_OPEN_URL ' + page.url());
  out.push('AFTER_OPEN_TEXT\n' + (await page.locator('body').innerText()).slice(0,9000));
  const dlg = page.locator('[role="dialog"]');
  out.push('DIALOG_COUNT ' + await dlg.count());
  if (await dlg.count()) out.push('DIALOG_TEXT\n' + (await dlg.first().innerText()).slice(0,6000));
  const links = await page.locator('a').evaluateAll(as => as.map(a => (a.innerText||'').trim().replace(/\s+/g,' ') + ' => ' + a.getAttribute('href')));
  out.push('LINKS\n' + links.join('\n'));
  const btns = await page.locator('button, [role=menuitem], [role=tab], [role=button], [role=option]').evaluateAll(bs => bs.map(b => { let t=(b.innerText||'').trim().replace(/\s+/g,' ').slice(0,80); let al=b.getAttribute('aria-label')||''; let r=b.getAttribute('role')||''; return '['+r+'] '+t+' [aria-label='+al+']'; }));
  out.push('CONTROLS\n' + btns.join('\n'));
  const inputs = await page.locator('input, textarea, select').evaluateAll(is => is.map(i => i.tagName + ' type=' + i.type + ' placeholder=' + (i.getAttribute('placeholder')||'') + ' aria=' + (i.getAttribute('aria-label')||'')));
  out.push('INPUTS\n' + inputs.join('\n'));
  await page.screenshot({ path:'settings_modal.png', fullPage:true });
  async function clickAndLog(name, textOrRegex, exact, shot) {
    const loc = typeof textOrRegex === 'string' ? page.getByText(textOrRegex, { exact: !!exact }) : page.getByText(textOrRegex);
    const cnt = await loc.count();
    out.push(name + '_COUNT ' + cnt);
    if (cnt) {
      try { await loc.first().click({ timeout: 5000 }); } catch (e) { out.push(name + '_CLICK_ERR ' + String(e).slice(0,200)); }
      await page.waitForTimeout(2200);
      out.push(name + '_TEXT\n' + (await page.locator('body').innerText()).slice(0,9000));
      if (shot) await page.screenshot({ path: shot, fullPage:true });
    }
  }
  await clickAndLog('GENERAL', 'General', true, 'settings_general.png');
  await clickAndLog('USAGE', /Usage/i, false, 'settings_usage.png');
  const redeemLoc = page.getByText(/Redeem|invite code/i);
  out.push('REDEEM_COUNT ' + await redeemLoc.count());
  if (await redeemLoc.count()) {
    out.push('REDEEM_ELEMENTS ' + (await redeemLoc.evaluateAll(es => es.map(e => (e.innerText||'').trim().replace(/\s+/g,' ').slice(0,120) + ' <' + e.tagName + '>'))).join(' | '));
    try { await redeemLoc.first().click({ timeout: 5000 }); await page.waitForTimeout(2500); out.push('AFTER_REDEEM\n' + (await page.locator('body').innerText()).slice(0,9000)); await page.screenshot({ path:'settings_redeem.png', fullPage:true }); } catch(e) { out.push('REDEEM_CLICK_ERR ' + String(e).slice(0,200)); }
  }
  out.push('FINAL_URL ' + page.url());
  out.push('LOGS\n' + logs.join('\n'));
  fs.writeFileSync('settings_result.txt', out.join('\n'));
  const nc = await context.cookies(); fs.writeFileSync('cookies_settings.b64', Buffer.from(JSON.stringify(nc)).toString('base64'));
  await browser.close();
})().catch(e => { fs.writeFileSync('settings_result.txt','ERR '+e.stack); console.error(e); process.exit(1); });
