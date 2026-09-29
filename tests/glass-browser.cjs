/* Optional React browser smoke test against a running development server.
 * npm install playwright in a separate tooling environment, then:
 * TEST_USER=... TEST_PASSWORD=... node tests/glass-browser.cjs
 * Study reads are intercepted; no learning records or AI jobs are written.
 */
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const base = process.env.BASE_URL || 'http://127.0.0.1:5000';
const units = [
  { id: 91001, subject: '역사', title: '조선의 건국과 통치 체제', chars: 1280, has_guide: true, total: 10, correct: 8 },
  { id: 91002, subject: '과학', title: '세포와 생명의 연속성', chars: 2100, has_guide: false, total: 0, correct: 0 },
  { id: 91003, subject: '수학', title: '함수의 극한과 연속', chars: 1640, has_guide: true, total: 6, correct: 4 },
];

async function run(engine, name) {
  const browser = await engine.launch(name === 'chrome' ? { channel: 'chrome', headless: true } : { headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => { localStorage.setItem('onstudy-theme', 'auto'); localStorage.setItem('onstudy-glass', 'on'); });
    await page.route('**/api/units', route => route.fulfill({ json: { units } }));
    await page.route('**/api/quizzes', route => route.fulfill({ json: { quizzes: [] } }));
    await page.goto(base);
    await page.getByLabel('아이디').fill(process.env.TEST_USER);
    await page.getByLabel('비밀번호').fill(process.env.TEST_PASSWORD);
    await page.getByRole('button', { name: '들어가기', exact: true }).click();
    await page.locator('.unit-card').first().waitFor();

    assert.equal(await page.locator('.unit-card').count(), 3);
    await page.getByRole('button', { name: '과학', exact: true }).click();
    assert.equal(await page.locator('.unit-card').count(), 1);
    await page.getByRole('button', { name: '전체', exact: true }).click();
    await page.getByLabel('단원 이름 검색').fill('함수');
    assert.equal(await page.locator('.unit-card').count(), 1);
    await page.getByLabel('단원 이름 검색').fill('');

    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: overflow at ${width}`);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.unit-card input[type=checkbox]').first().check();
    await page.locator('.selection-bar').waitFor();
    await page.getByRole('button', { name: '선택 해제', exact: true }).click();
    assert(!await page.locator('.selection-bar').isVisible());

    await page.locator('.account-menu summary').click();
    await page.getByRole('button', { name: /화면 모드/ }).click();
    assert.equal(await page.evaluate(() => localStorage.getItem('onstudy-theme')), 'light');
    await page.getByRole('button', { name: /투명 효과/ }).click();
    assert(await page.locator('html').evaluate(element => element.classList.contains('reduce-transparency')));

    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.deepEqual(errors, []);
    console.log(`${name}: PASS — React login, filters, search, 4 widths, selection dock, theme, transparency, reduced motion`);
  } finally {
    await browser.close();
  }
}

(async () => {
  assert(process.env.TEST_USER && process.env.TEST_PASSWORD, 'Set TEST_USER and TEST_PASSWORD');
  await run(chromium, 'chrome');
  await run(webkit, 'webkit');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
