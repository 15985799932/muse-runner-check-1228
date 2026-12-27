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
  page.on('response', async resp => { const u=resp.url(); if(u.includes('muse.ai/api/') && (u.includes('invite') || u.includes('redeem') || u.includes('usage') || u.includes('subscription') || u.includes('billing') || u.includes('wallet'))) { let b=''; try{b=(await resp.text()).slice(0,2000);}catch(e){} logs.push(resp.status()+' '+resp.request().method()+' '+u.replace('https://muse.ai','')+' :: '+b); } });
  page.on('pageerror', e => logs.push('PAGE_ERR '+String(e).slice(0,300)));
  const out = [];
  const save = () => fs.writeFileSync('redeem_result.txt', out.join('\n') + '\nLOGS\n' + logs.join('\n'));
  await page.goto('https://muse.ai/', { waitUntil:'domcontentloaded', timeout:60000 });
  await page.waitForTimeout(9000);
  await page.locator('button[aria-label="Settings"]').first().click();
  await page.waitForTimeout(1500);
  await page.locator('[role="menuitem"]', { hasText: /^Settings/ }).first().click();
  await page.waitForTimeout(3000);
  out.push('SETTINGS_TEXT\n' + (await page.locator('[role="dialog"]').first().innerText()).slice(0,4000));
  await page.getByRole('button', { name: /Redeem invite code/i }).first().click();
  await page.waitForTimeout(2000);
  let dlg = page.locator('[role="dialog"]').last();
  out.push('REDEEM_DIALOG_TEXT\n' + (await dlg.innerText()).slice(0,3000));
  const ins = await dlg.locator('input').evaluateAll(is => is.map(i => i.tagName + ' type=' + i.type + ' maxlength=' + i.getAttribute('maxlength') + ' inputmode=' + i.getAttribute('inputmode') + ' aria=' + (i.getAttribute('aria-label')||'')));
  out.push('REDEEM_INPUTS\n' + ins.join('\n'));
  out.push('REDEEM_HTML\n' + (await dlg.evaluate(e => e.outerHTML)).slice(0,3500));
  await page.screenshot({ path:'redeem_dialog.png', fullPage:true });
  const codes = ['7535B8','0GAYA0','COSWCT','INTE2W','657620'];
  for (const code of codes) {
    out.push('=== TRY ' + code + ' ===');
    const inputs = dlg.locator('input');
    const ic = await inputs.count();
    if (ic) {
      try { await inputs.first().click({ timeout: 3000 }); } catch(e) {}
      await page.keyboard.press('Control+A');
      await page.keyboard.press('Backspace');
      await page.keyboard.type(code, { delay: 80 });
    } else {
      await page.keyboard.press('Control+A');
      await page.keyboard.press('Backspace');
      await page.keyboard.type(code, { delay: 80 });
    }
    await page.waitForTimeout(500);
    out.push('AFTER_TYPE\n' + (await dlg.innerText()).slice(0,1500));
    const confirm = dlg.getByRole('button', { name: /^Confirm$/i }).first();
    out.push('CONFIRM_DISABLED ' + await confirm.isDisabled().catch(()=> 'na'));
    if (await confirm.count()) { await confirm.click({ timeout: 5000 }).catch(e => out.push('CONFIRM_CLICK_ERR '+String(e).slice(0,200))); }
    await page.waitForTimeout(3500);
    const bodyText = await page.locator('body').innerText();
    out.push('AFTER_CONFIRM_BODY\n' + bodyText.slice(0,5000));
    const dialogs = page.locator('[role="dialog"]');
    const dcount = await dialogs.count();
    out.push('DIALOGS_AFTER ' + dcount);
    if (dcount) out.push('DIALOG_LAST_TEXT\n' + (await dialogs.last().innerText()).slice(0,2000));
    await page.screenshot({ path:'redeem_result_' + code + '.png', fullPage:true });
    const lt = bodyText.toLowerCase();
    const failed = /not valid|used up|expired|too many|invalid|already redeemed|error|can't|can\u2019t|try again/.test(lt);
    const success = /redeemed|1 billion|billion tokens|success|added|received/i.test(bodyText) && !/redeem a friend's code/i.test(bodyText);
    out.push('HEURISTIC failed=' + failed + ' success=' + success);
    if (!failed && !(await page.getByRole('button', { name: /^Confirm$/i }).count())) { out.push('STOP_ASSUMED_SUCCESS'); break; }
    if (!failed && success) { out.push('STOP_ASSUMED_SUCCESS'); break; }
    save();
    await page.waitForTimeout(1000);
  }
  await page.waitForTimeout(1500);
  try {
    await page.reload({ waitUntil:'domcontentloaded', timeout:45000 });
    await page.waitForTimeout(8000);
    out.push('RELOADED_URL ' + page.url());
    await page.locator('button[aria-label="Settings"]').first().click();
    await page.waitForTimeout(1500);
    await page.locator('[role="menuitem"]', { hasText: /^Settings/ }).first().click();
    await page.waitForTimeout(3000);
    out.push('FINAL_SETTINGS_TEXT\n' + (await page.locator('[role="dialog"]').first().innerText()).slice(0,4000));
  } catch(e) { out.push('FINAL_RELOAD_ERR ' + String(e).slice(0,300)); }
  out.push('FINAL_URL ' + page.url());
  save();
  const nc = await context.cookies(); fs.writeFileSync('cookies_redeemed.b64', Buffer.from(JSON.stringify(nc)).toString('base64'));
  await browser.close();
})().catch(e => { fs.writeFileSync('redeem_result.txt','ERR '+e.stack); console.error(e); process.exit(1); });
