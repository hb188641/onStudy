/* Optional browser smoke test against the running development server.
 * npm install playwright in your tooling environment, then:
 * TEST_USER=... TEST_PASSWORD=... node tests/glass-browser.cjs
 * API fixtures are intercepted in the browser; no study data or AI jobs are written.
 */
const {chromium, webkit} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const base = process.env.BASE_URL || 'http://127.0.0.1:5086';
const screenshotDir = process.env.GLASS_SCREENSHOTS;
const units = [
  {id:91001, subject:'역사', title:'조선의 건국과 통치 체제', chars:1280},
  {id:91002, subject:'과학', title:'세포와 생명의 연속성', chars:2100},
  {id:91003, subject:'수학', title:'함수의 극한과 연속', chars:1640},
];
async function run(engine, name) {
  const browser = await engine.launch(name === 'chrome' ? {channel:'chrome', headless:true} : {headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:1000},colorScheme:'light'});
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    // Allow authentication and real static assets; intercept study reads only.
    await page.route('**/api/units', route => route.fulfill({json:{units}}));
    await page.route('**/api/quizzes', route => route.fulfill({json:{quizzes:[]}}));
    await page.goto(base);
    await page.locator('#login-id').fill(process.env.TEST_USER);
    await page.locator('#login-password').fill(process.env.TEST_PASSWORD);
    await page.getByRole('button',{name:'들어가기',exact:true}).click();
    await page.locator('.unit-card').first().waitFor();
    const nav = page.locator('.nav-sections');
    const expectedRenderer = name === 'chrome' ? 'refraction' : 'css';
    await page.waitForFunction(expected => document.querySelector('.nav-sections')?.dataset.glassRenderer === expected, expectedRenderer);
    assert.equal(await nav.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(255, 255, 255, 0.09)');
    if(name==='chrome') assert(await page.locator('feDisplacementMap').count() > 0);
    else assert.equal(await nav.evaluate(el => getComputedStyle(el).backdropFilter), 'blur(1.2px) saturate(1.12)');
    await nav.hover();
    await page.waitForFunction(()=>!!document.querySelector('.nav-sections').style.getPropertyValue('--light-x'));
    await page.locator('#account-toggle').click();
    await page.waitForFunction(expected => document.querySelector('.account-menu')?.dataset.glassRenderer === expected, expectedRenderer);
    await page.locator('#glass-toggle').click();
    await page.waitForFunction(()=>document.querySelectorAll('feDisplacementMap').length===0);
    assert.equal(await nav.evaluate(el=>getComputedStyle(el).backdropFilter),'none');
    await page.locator('#glass-toggle').click();
    await page.waitForFunction(expected=>document.querySelector('.nav-sections')?.dataset.glassRenderer===expected,expectedRenderer);
    await page.locator('#theme-toggle').click(); await page.locator('#theme-toggle').click();
    await page.keyboard.press('Escape'); await page.waitForTimeout(250);
    if(screenshotDir) await page.screenshot({path:`${screenshotDir}/${name}-dark.png`});
    for (const width of [320,390,768,1440]) {
      await page.setViewportSize({width,height:900}); await page.waitForTimeout(100);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${name}: overflow at ${width}`);
    }
    await page.evaluate(()=>localStorage.setItem('onstudy-theme','light'));
    await page.reload(); await page.locator('.unit-card').first().waitFor();
    await page.setViewportSize({width:390,height:844}); await page.waitForTimeout(250);
    if(screenshotDir) await page.screenshot({path:`${screenshotDir}/${name}-mobile.png`});
    await page.locator('.unit-card input[type=checkbox]').first().check();
    await page.locator('#context-dock>.glass-surface').waitFor();
    assert(!await page.locator('.mobile-tabs').isVisible());
    await page.waitForFunction(expected=>document.querySelector('#context-dock>.glass-surface')?.dataset.glassRenderer===expected,expectedRenderer);
    if(screenshotDir) await page.screenshot({path:`${screenshotDir}/${name}-dock.png`});
    await page.getByRole('button',{name:'선택 해제',exact:true}).click();
    await page.locator('.mobile-tabs').waitFor();
    // Repeated mounting/unmounting must not accumulate live SVG filters.
    for(let i=0;i<4;i++){
      await page.locator('.unit-card input[type=checkbox]').first().check();
      await page.getByRole('button',{name:'선택 해제',exact:true}).click();
    }
    await page.waitForTimeout(100);
    assert(await page.locator('feDisplacementMap').count()<=3,'Filter leak after dock swaps');
    await page.emulateMedia({reducedMotion:'reduce',contrast:'more'});
    await page.waitForFunction(()=>document.documentElement.dataset.glass==='off');
    assert.equal(await page.locator('.mobile-tabs').evaluate(el=>getComputedStyle(el).backdropFilter),'none');
    await page.waitForFunction(()=>document.querySelectorAll('feDisplacementMap').length===0);
    await page.emulateMedia({reducedMotion:'reduce',contrast:'no-preference'});
    await page.setViewportSize({width:1440,height:1000});await nav.hover();
    assert.equal(await nav.evaluate(el=>el.style.getPropertyValue('--light-x')),'');
    await page.goto(base+'/assets/glass-preview.html');await page.waitForTimeout(200);
    if(screenshotDir) await page.screenshot({path:`${screenshotDir}/${name}-comparison.png`,fullPage:true});
    await page.getByRole('button',{name:'격자',exact:true}).click();
    if(screenshotDir) await page.screenshot({path:`${screenshotDir}/${name}-grid.png`,fullPage:true});
    await page.locator('#enabled').uncheck();
    await page.waitForFunction(()=>document.querySelectorAll('feDisplacementMap').length===0);
    assert.deepEqual(errors,[]);
    console.log(`${name}: PASS — login, actual assets, renderer, theme, 4 widths, docks, cleanup, contrast, reduced motion, comparison`);
  } finally {await browser.close();}
}
(async()=>{assert(process.env.TEST_USER&&process.env.TEST_PASSWORD,'Set TEST_USER and TEST_PASSWORD');await run(chromium,'chrome');await run(webkit,'webkit');})().catch(e=>{console.error(e);process.exitCode=1});
