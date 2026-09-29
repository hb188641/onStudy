/* Isolated UI regression suite. Serve static/ at BASE_URL; all API calls are mocked. */
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const base = process.env.BASE_URL || 'http://127.0.0.1:5188';
const unit = { id: 1, title: '조선의 건국과 통치 체제', subject: '역사', chars: 1400, has_guide: true, total: 5, correct: 3, content: '교재 본문입니다. '.repeat(100), topics: ['건국'], guide: { one_line: '조선의 건국과 제도의 변화를 살펴봅니다.', topics: ['건국', '통치 체제'], terms: [{ term: '의정부', desc: '국정을 총괄하는 기관' }], sequence: [{ when: '1392년', event: '조선 건국' }], examples: [{ name: '정책', desc: '통치 제도를 정비했습니다.' }], connections: [{ cause: '건국', effect: '제도 정비' }], pitfalls: ['기관의 역할을 구분하세요.'] } };
const question = { id: 1, unit_id: 1, position: 0, type: 'mcq', question: '조선의 건국 연도는?', choices: ['1392년', '1443년'], prompts: [], answered: false, excluded: false, topic: '건국' };
async function run(engine, name) {
 const browser = await engine.launch(name === 'chrome' ? {channel:'chrome',headless:true} : {headless:true});
 try {
  const page = await browser.newPage({viewport:{width:1440,height:1000}});
  await page.addInitScript(() => {
    window.__viewTransitions = 0;
    if (document.startViewTransition) {
      const start = document.startViewTransition.bind(document);
      document.startViewTransition = (...args) => {
        window.__viewTransitions++;
        window.__viewMotion = [];
        const transition = start(...args);
        transition.ready.then(() => { window.__viewMotion = document.getAnimations().map(animation => animation.animationName).filter(Boolean); }).catch(() => {});
        return transition;
      };
    }
  });
  const errors=[]; page.on('pageerror', e=>errors.push(e.message));
  let authenticated = true;
  await page.route('**/api/**', async route => {
   const path = new URL(route.request().url()).pathname;
   let data;
   if(path==='/api/me') data={authenticated,user:'테스트관리자',admin:true,signup_open:true};
   else if(path==='/api/login') { authenticated=true; data={ok:true}; }
   else if(path==='/api/logout') { authenticated=false; data={ok:true}; }
   else if(path==='/api/units') data={units:[unit,{...unit,id:2,title:'긴제목'.repeat(20),subject:'과학'}]};
   else if(path==='/api/units/1') data={unit};
   else if(path==='/api/quizzes') data={quizzes:[{id:1,title:'조선 복습',total:1,answered:0,correct:0}]};
   else if(path==='/api/quiz/1'||path==='/api/quiz/2') data={quiz:{id:Number(path.at(-1)),title:'조선 복습',unit_ids:[1],questions:[{...question,id:Number(path.at(-1))}]}};
   else if(path==='/api/answer') data={result:{...question,answered:true,answer:0,user_answer:0,is_correct:true,explanation:'1392년에 건국했습니다.',evidence:'조선은 1392년에 건국되었다.'}};
   else if(path==='/api/quiz') data={quiz_id:2,count:1,missing:{}};
   else if(path==='/api/stats') data={units:[unit],topics:[{unit_id:1,unit_title:unit.title,topic:'조선의 건국',total:5,correct:1,rate:.2,weak:true,provisional:false}],wrong:[]};
   else if(path==='/api/admin/users') data={users:[{username:'테스트관리자',source:'env',admin:true,calls_total:2,tokens_total:1200,calls_today:1,tokens_today:600,units:2,quizzes:1}]};
   else if(path==='/api/admin/usage') data={days:14,daily:[],by_kind:[],by_user:[],outcomes:[]};
   else if(path==='/api/password') data={ok:true};
   else throw new Error(`Unmocked API: ${path}`);
   await route.fulfill({json:data});
  });
  async function visit(path, selector) { await page.goto(`${base}/react/#${path}`); await page.locator(`${selector}:visible`).first().waitFor(); }
  for(const [path,selector] of [['/','.unit-card'],['/edit/new','.editor-card'],['/unit/1','.guide-reading'],['/quiz/1','.question-card'],['/stats','.review-grid'],['/admin','.metric-grid']]) {
   await visit(path,selector);
   for(const width of [320,390,768,1440]) {
    await page.setViewportSize({width,height:900});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),`${name}: overflow ${path} at ${width}`);
    if (path === '/') {
      const search = page.getByLabel('단원 이름 검색');
      await search.focus();
      const bounds = await search.boundingBox();
      assert(bounds.height >= 44 && bounds.height <= 56, `${name}: search height ${bounds.height} at ${width}`);
    }
   }
  }
  await visit('/','.unit-card');
  await page.getByRole('button', {name:'과학',exact:true}).click();
  await page.waitForFunction(() => document.querySelectorAll('.unit-card').length === 1);
  assert(await page.evaluate(() => !document.startViewTransition || window.__viewTransitions > 0), 'React filter changes should use ViewTransition');
  await visit('/unit/1','.guide-reading');
  await page.getByRole('link',{name:'핵심 용어',exact:true}).click();
  assert(page.url().endsWith('#/unit/1'),'guide anchor must preserve router');
  await page.getByRole('button',{name:'이 단원으로 퀴즈 풀기'}).click();
  await page.locator('.quiz-setup-view').waitFor();
  assert(await page.evaluate(() => !document.startViewTransition || window.__viewTransitions > 0), 'React route changes should use ViewTransition');
  await page.getByRole('button',{name:'5문제 빠른 점검'}).click();
  assert.equal(await page.locator('.preset-grid [aria-pressed=true]').count(),1);
  await page.locator('input[type=number]').first().fill('3');
  assert.equal(await page.locator('.preset-grid [aria-pressed=true]').count(),0);
  await page.setViewportSize({width:320,height:800});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),'setup overflow');
  await page.waitForTimeout(250);
  const navBox = await page.locator('.mobile-nav').boundingBox();
  assert(navBox, 'workspace tabs remain accessible during editing');
  const actionBox = await page.locator('.setup-actions').boundingBox();
  assert(actionBox.y + actionBox.height <= navBox.y, 'mobile task actions must not overlap workspace tabs');
  await page.screenshot({path:`/tmp/onstudy-${name}-setup.png`,fullPage:true});
  await visit('/quiz/1','.question-card');
  await page.getByRole('button',{name:'1 1392년'}).click();
  await page.getByRole('button',{name:'제출',exact:true}).click();
  await page.getByRole('button',{name:'결과 보기',exact:true}).click();
  await page.getByRole('button',{name:'복습 권장 퀴즈',exact:true}).click();
  await page.locator('.question-card').waitFor();
  assert(page.url().endsWith('/quiz/2'),'new quiz after results');
  await page.locator('.account-menu summary').click();
  const menuMaterial = page.locator('.glass-menu .glass__warp');
  await menuMaterial.waitFor();
  const menuStart = await page.locator('.glass-menu').evaluate(el => ({opacity:getComputedStyle(el).opacity, transform:getComputedStyle(el).transform, blur:getComputedStyle(el.querySelector('.glass__warp')).backdropFilter}));
  assert.equal(menuStart.opacity, '1', 'glass parent must not fade');
  assert.equal(menuStart.transform, 'none', 'glass parent must not transform');
  await page.waitForTimeout(220);
  assert.equal(await menuMaterial.evaluate(el=>getComputedStyle(el).backdropFilter), menuStart.blur, 'glass blur must stay stable through menu animation');
  const passwordButton = page.getByRole('button',{name:'비밀번호 변경',exact:true});
  await passwordButton.hover();
  const hoverFill = await passwordButton.evaluate(el => getComputedStyle(el).backgroundColor);
  assert(/(?:\/\s*0\.06|,\s*0\.06)/.test(hoverFill), `menu hover must remain translucent: ${hoverFill}`);
  const backdrop = await page.locator('.glass-menu .glass__warp').evaluate(el => getComputedStyle(el).backdropFilter);
  assert(backdrop.includes('blur(1.5px)'), `clear glass blur: ${backdrop}`);
  await page.screenshot({path:`/tmp/onstudy-${name}-menu-hover.png`});
  await passwordButton.click();
  await page.locator('dialog[open]').waitFor();
  assert(await page.locator('input[autocomplete=current-password]').evaluate(el=>el===document.activeElement));
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog[open]').count(),0);
  await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
  await visit('/stats','.review-grid');
  const tabs = await page.locator('.mobile-nav a').evaluateAll(items => items.map(el => el.getBoundingClientRect().top));
  assert(tabs.every(top => top === tabs[0]), 'mobile tabs must share one row');
  assert.equal(await page.locator('.review-summary').evaluate(el=>getComputedStyle(el).animationName),'none');
  await page.screenshot({path:`/tmp/onstudy-${name}-stats-dark.png`,fullPage:true});
  assert(await page.locator('.react-liquid-material svg filter').count() > 0, 'React glass library must mount optical filters');
  await page.locator('.account-menu summary').click();
  await page.getByRole('button', {name: /투명 효과/}).click();
  await page.waitForFunction(() => document.querySelectorAll('.react-liquid-material').length === 0);
  assert(await page.locator('.glass-material-solid').count() > 0, 'transparency off uses solid surfaces');
  assert((await page.locator('.topbar').evaluate(el => getComputedStyle(el).backgroundImage)).startsWith('linear-gradient('), 'header keeps its gradient with glass disabled');
  await page.getByRole('button', {name: /투명 효과/}).click();
  await page.waitForFunction(() => document.querySelectorAll('.react-liquid-material svg filter').length > 0);
  await page.keyboard.press('Escape');
  await page.emulateMedia({reducedMotion:'no-preference'});
  // Independent tab workspaces: route, selection, draft, scroll and direction.
  await visit('/unit/1','.guide-reading');
  await page.evaluate(() => window.scrollTo(0, 350));
  const guideScroll = await page.evaluate(() => scrollY);
  await page.locator('.mobile-nav').getByRole('link',{name:'복습',exact:true}).click();
  await page.locator('.workspace:not([hidden]) .review-grid').waitFor();
  assert.equal(await page.locator('main').getAttribute('data-transition-direction'),'page-flow');
  await page.waitForFunction(() => window.__viewMotion?.includes('screen-in'));
  await page.getByLabel('약점 집중 퀴즈 문제 수').selectOption('15');
  await page.locator('.mobile-nav').getByRole('link',{name:'관리',exact:true}).click();
  await page.locator('.workspace:not([hidden]) .metric-grid').waitFor();
  assert.equal(await page.locator('main').getAttribute('data-transition-direction'),'page-flow');
  await page.locator('.mobile-nav').getByRole('link',{name:'단원',exact:true}).click();
  await page.locator('.guide-reading:visible').waitFor();
  assert(page.url().endsWith('/unit/1'), 'unit tab resumes guide');
  assert.equal(await page.locator('main').getAttribute('data-transition-direction'),'page-back');
  await page.waitForFunction(() => window.__viewMotion?.includes('screen-back-in'));
  assert(Math.abs(await page.evaluate(()=>scrollY)-guideScroll)<3, 'guide scroll restored');
  await page.locator('.mobile-nav').getByRole('link',{name:'복습',exact:true}).click();
  assert.equal(await page.getByLabel('약점 집중 퀴즈 문제 수').inputValue(),'15', 'review state retained');
  await page.goBack();
  await page.locator('.guide-reading:visible').waitFor();
  assert.equal(await page.locator('main').getAttribute('data-active-part'),'units');
  // Use desktop tabs while an editor action bar replaces mobile tabs.
  await page.setViewportSize({width:1440,height:1000});
  await visit('/edit/new','.editor-card');
  await page.getByLabel('단원 이름',{exact:true}).fill('보관되는 초안');
  await page.locator('.desktop-nav').getByRole('link',{name:'복습 분석',exact:true}).click();
  await page.locator('.review-grid:visible').waitFor();
  await page.locator('.desktop-nav').getByRole('link',{name:'단원',exact:true}).click();
  await page.locator('.editor-card:visible').waitFor();
  assert.equal(await page.getByLabel('단원 이름',{exact:true}).inputValue(),'보관되는 초안');
  await page.locator('.desktop-nav').getByRole('link',{name:'복습 분석',exact:true}).click();
  await page.getByRole('button',{name:'약점 집중 퀴즈',exact:true}).click();
  await page.locator('.workspace[data-part=review] .question-card:visible').waitFor();
  await page.locator('.workspace[data-part=review]').getByRole('button',{name:'2 1443년',exact:true}).click();
  await page.locator('.desktop-nav').getByRole('link',{name:'단원',exact:true}).click();
  await page.locator('.editor-card:visible').waitFor();
  await page.locator('.desktop-nav').getByRole('link',{name:'복습 분석',exact:true}).click();
  await page.locator('.workspace[data-part=review] .question-card:visible').waitFor();
  assert.equal(await page.locator('main').getAttribute('data-active-part'),'review', 'review-generated quizzes stay in review');
  assert.equal(await page.locator('.workspace[data-part=review] .choice.selected').count(),1,'unsubmitted quiz answer retained');
  authenticated=false;
  await page.reload();
  await visit('/login','.login-card');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),'login overflow');
  await visit('/signup','.login-card');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),'signup overflow');
  assert.deepEqual(errors,[]);
  console.log(`${name}: PASS — all routes, 4 widths, guide anchors, presets, quiz restart, dialog, dark/reduced motion, auth`);
 } finally {await browser.close()}
}
(async()=>{await run(chromium,'chrome'); await run(webkit,'webkit')})().catch(e=>{console.error(e);process.exitCode=1});
