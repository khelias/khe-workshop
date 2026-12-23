#!/usr/bin/env node
// What the index does in a real browser, for either room. The private one's cabinets stand, fit and open in hand at each width, one
// theme each, and every failure gives the page back its tiles; the public one's shelf and its game are in browser-public.mjs. By hand only, since it needs Playwright and a graphics card:
//   PLAYWRIGHT_PATH=<khe-trips>/node_modules/playwright node web/test/browser.mjs <built room> [--pictures <folder>]
// WEBKIT=<path of Playwright's pw_run.sh> adds Safari's engine for the widths.
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values: { pictures }, positionals: [folder] } = parseArgs({ allowPositionals: true, options: { pictures: { type: 'string' } } });
if (!folder || !process.env.PLAYWRIGHT_PATH) throw new Error('usage: PLAYWRIGHT_PATH=... node web/test/browser.mjs <built room> [--pictures <folder>]');
const { chromium, webkit } = createRequire(import.meta.url)(resolve(process.env.PLAYWRIGHT_PATH));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
// A room built with --base /workshop/ stands under it, one without at the root.
const server = createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)).replace(/^\/workshop\//, '/');
  const file = join(folder, path.endsWith('/') ? `${path}index.html` : path);
  if (!existsSync(file) || !statSync(file).isFile()) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(response);
});
await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
const URL_ = `http://127.0.0.1:${server.address().port}/`;
if (pictures) mkdirSync(pictures, { recursive: true });

const engines = { chromium: await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] }) };
if (process.env.WEBKIT) engines.webkit = await webkit.launch({ executablePath: process.env.WEBKIT });
let failed = 0;
// A few pages at a time, so that a busy machine still draws each within its time.
const AT_ONCE = 8;
const waiting = [];
let open = 0;
async function check(...one) {
  if (open >= AT_ONCE) await new Promise((go) => { waiting.push(go); }); else open += 1;
  try { await checkOne(...one); } finally { if (waiting.length) waiting.shift()(); else open -= 1; }
}
async function checkOne(name, options, steps, engine = 'chromium') {
  const context = await engines[engine].newContext({ viewport: { width: 390, height: 844 }, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  // A file held back on purpose is no error of the page's.
  page.on('console', (message) => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
  let problems;
  try { problems = [await steps(page, context)].flat().filter(Boolean); } catch (error) { problems = [error.message.split('\n')[0]]; }
  problems.push(...errors);
  if (problems.length) failed += 1;
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${name}${problems.length ? `: ${problems.join('; ')}` : ''}`);
  await context.close();
}

const first = await engines.chromium.newPage();
await first.goto(URL_);
if (await first.locator('[data-shelf-picture]').count()) {
  await first.close();
  const { checkPublic } = await import('./browser-public.mjs');
  await checkPublic({ check, url: URL_, engines, pictures });
  await finish();
}
async function finish() {
  await Promise.all(Object.values(engines).map((engine) => engine.close()));
  server.close();
  process.exit(failed ? 1 : 0);
}

const stands = (page, number = 0) => page.waitForFunction((at) => {
  const names = document.querySelectorAll('[data-shelf-names]')[at];
  return names && !names.hidden && names.querySelector('button');
}, number);
// Every cabinet stands once the page has been seen to its end.
async function standAll(page) {
  await stands(page);
  const count = await page.locator('[data-shelf]').count();
  for (let at = 1; at < count; at += 1) {
    await page.locator('[data-shelf]').nth(at).scrollIntoViewIfNeeded();
    await stands(page, at);
  }
  return count;
}
// Down to a cabinet, which may have given the page back its cards by then.
async function goTo(page, at) {
  await stands(page);
  await page.evaluate((number) => document.querySelectorAll('[data-shelf]')[number].scrollIntoView(), at);
}
const shows = (page) => page.evaluate(() => {
  const seen = (selector) => [...document.querySelectorAll(selector)].some((element) => element.getClientRects().length > 0);
  return { cards: seen('main > .cards, .group:not(details) > .tiles'), boxes: seen('[data-shelf]'), hand: Boolean(document.querySelector('dialog[open]')) };
});
const cardsBack = async (page) => {
  await page.waitForFunction(() => document.documentElement.dataset.view !== 'shelf', null, { timeout: 12000 });
  const { cards, boxes, hand } = await shows(page);
  return [!cards && 'no cards', boxes && 'a cabinet still shows', hand && 'a part is still in hand'];
};
// Each cabinet's first data file, as a pattern for its requests.
const datas = (await first.locator('[data-shelf-config]').evaluateAll((configs) => configs.map((config) => JSON.parse(config.textContent).parts.find(({ data }) => data).data)))
  .map((data) => `**/${data.replace(/^(\.\/|\/workshop\/)/, '')}*`);
const boxes = datas.length;
await first.close();

// The names, the badges and the words in hand at one width, in one theme.
const fits = (width, height, colorScheme, engine) => check(`${engine} ${width} px ${colorScheme}`, { viewport: { width, height }, colorScheme, reducedMotion: 'reduce', deviceScaleFactor: pictures ? 2 : 1 }, async (page) => {
  // Whether the words of a thing in hand leave it no room.
  await page.addInitScript(() => {
    window.hidden = (cabinet) => {
      const view = cabinet.querySelector('[data-shelf-view]').getBoundingClientRect();
      return Math.min(view.bottom, cabinet.querySelector('[data-shelf-words]').getBoundingClientRect().top) - Math.max(0, view.top) < Math.min(200, view.height);
    };
  });
  await page.goto(URL_);
  const count = await standAll(page);
  const problems = await page.evaluate(() => {
    const found = [];
    if (document.documentElement.scrollWidth > innerWidth) found.push(`the page is ${document.documentElement.scrollWidth} px wide`);
    for (const button of document.querySelectorAll('[data-shelf-names] button')) {
      const place = button.getBoundingClientRect();
      const [name, badge] = button.children;
      if (name.scrollWidth > Math.ceil(place.width) || name.scrollHeight > name.clientHeight + 2) found.push(`the name ${name.textContent} is cut`);
      const pill = badge?.getBoundingClientRect();
      if (pill && (pill.left < place.left || pill.right > place.right || pill.bottom > name.getBoundingClientRect().top)) found.push(`the badge of ${name.textContent} is out of its place`);
    }
    const ids = [...document.querySelectorAll('[id]')].map(({ id }) => id);
    if (new Set(ids).size !== ids.length) found.push('an id is there twice');
    return found;
  });
  // A cabinet that has only just come in at the window's foot.
  for (let at = 0; at < count; at += 1) {
    const box = page.locator('[data-shelf]').nth(at);
    await box.evaluate((root) => {
      scrollTo({ top: scrollY + root.getBoundingClientRect().top - innerHeight + 120, behavior: 'instant' });
      root.querySelector('[data-shelf-names] button').click();
    });
    if (await box.evaluate((root) => new Promise((done) => { requestAnimationFrame(() => done(hidden(root))); }))) problems.push(`cabinet ${at + 1} at the window's foot: the words hide the part`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(50);
  }
  if (pictures) { await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: join(pictures, `${engine}-${width}-${colorScheme}.png`), fullPage: true }); }
  for (let at = 0; at < count; at += 1) {
    const box = page.locator('[data-shelf]').nth(at);
    for (const button of await box.locator('[data-shelf-names] button').all()) {
      await button.click();
      problems.push(...await box.evaluate((root) => {
        const name = root.querySelector('[data-shelf-title]').textContent;
        const words = root.querySelector('[data-shelf-words]').getBoundingClientRect();
        const outside = [...root.querySelectorAll('.shelf__action')].filter((action) => action.getClientRects().length).some((action) => {
          const { left, right, top, bottom, height } = action.getBoundingClientRect();
          return left < 0 || right > innerWidth || top < 0 || bottom > innerHeight || height < 44;
        });
        return [outside && `${name}: a button does not fit`, words.height > innerHeight * 0.6 && `${name}: the words take ${Math.round(words.height)} px of ${innerHeight}`,
          hidden(root) && `${name}: the words hide it`, !root.querySelector('[data-shelf-more]').href && `${name}: no page`];
      }));
      await box.locator('[data-shelf-back]').click();
      const back = await page.waitForFunction((element) => element === document.activeElement, await button.elementHandle(), { timeout: 1000 }).catch(() => null);
      if (!back) problems.push('the focus did not return');
    }
  }
  return problems;
}, engine);

const sizes = [[320, 568], [390, 844], [820, 1180], [1280, 860], [1920, 1080]];
await Promise.all([
  ...sizes.map(([width, height]) => fits(width, height, width === 390 ? 'dark' : 'light', 'chromium')),
  ...(engines.webkit ? [fits(390, 844, 'light', 'webkit'), fits(820, 1180, 'dark', 'webkit')] : []),
]);
await Promise.all([
  check('without JavaScript', { javaScriptEnabled: false }, async (page) => {
    await page.goto(URL_);
    return [!await page.locator('.cards, .tiles').first().isVisible() && 'no cards', await page.locator('[data-shelf]').first().isVisible() && 'a cabinet shows'];
  }),
  check('without WebGL', {}, async (page) => {
    await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function none(type, ...rest) { return /webgl/.test(type) ? null : get.call(this, type, ...rest); }; });
    await page.goto(URL_);
    return cardsBack(page);
  }),
  check('a picture that does not come leaves its frame, not the cards', {}, async (page) => {
    await page.route(/\/(cards|data\/plates)\//, (route) => route.fulfill({ status: 404 }));
    await page.goto(URL_);
    await standAll(page);
    return [!(await shows(page)).boxes && 'the cabinets are gone'];
  }),
  check('with a data saver', {}, async (page) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
    await page.goto(URL_);
    return cardsBack(page);
  }),
  ...datas.map((data, at) => check(`cabinet ${at + 1} without its data`, {}, async (page) => {
    await page.route(data, (route) => route.fulfill({ status: 404 }));
    await page.goto(URL_);
    if (at) await goTo(page, at);
    return cardsBack(page);
  })),
  ...datas.map((data, at) => check(`cabinet ${at + 1} whose data never comes`, {}, async (page) => {
    await page.route(data, () => {});
    await page.goto(URL_);
    if (at) await goTo(page, at);
    await page.waitForTimeout(2000);
    return [!(await shows(page)).boxes && 'it gave up at once', ...await cardsBack(page)];
  })),
  check('a lost graphics context with a part in hand', {}, async (page) => {
    await page.goto(URL_);
    await standAll(page);
    await page.locator('[data-shelf-names]').last().locator('button').first().click();
    await page.evaluate(() => document.querySelector('[data-shelf-canvas]').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
    return cardsBack(page);
  }),
  // A page of one cabinet is too short to leave it.
  boxes > 1 && check('a cabinet far from the page gives its memory back, and stands again when the page returns', { viewport: { width: 390, height: 500 } }, async (page) => {
    await page.goto(URL_);
    await standAll(page);
    const width = () => page.evaluate(() => document.querySelector('[data-shelf-canvas]').width);
    const sized = (small) => page.waitForFunction((wanted) => (document.querySelector('[data-shelf-canvas]').width === 1) === wanted, small, { timeout: 3000 });
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await sized(true);
    await page.evaluate(() => scrollTo(0, 0));
    await sized(false);
    // The middle of the first shelf's board, read right after a draw.
    const shown = await page.evaluate(() => new Promise((done) => {
      const canvas = document.querySelector('[data-shelf-canvas]');
      const copy = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }).getContext('2d');
      document.querySelector('[data-shelf-names] button').dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
      requestAnimationFrame(() => requestAnimationFrame(() => { copy.drawImage(canvas, 0, 0); done(copy.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3]); }));
    }));
    // Taken by keyboard from far below, it stands again for the part in hand.
    await page.locator('[data-shelf-names] button').first().focus();
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await sized(true);
    await page.evaluate(() => document.activeElement.click());
    await sized(false);
    return [await width() < 300 && 'it came back small', shown === 0 && 'it came back empty'];
  }),
  check('a keyboard finds the names of every cabinet', {}, async (page) => {
    await page.goto(URL_);
    await stands(page);
    await page.keyboard.press('Tab');
    for (let at = 1; at < boxes; at += 1) await stands(page, at);
  }),
  check('coming back, the cabinet stands at once', {}, async (page) => {
    await page.goto(URL_);
    await stands(page);
    await page.locator('[data-shelf-names] button').first().click();
    const link = page.locator('[data-shelf-more]').first();
    const href = await link.evaluate((page_) => page_.href);
    await link.click();
    await page.waitForURL(href);
    await page.goBack();
    await stands(page);
  }),
  check('Back puts the part back, however the last one was put back', {}, async (page) => {
    await page.goto(`${URL_}404`);
    await page.goto(URL_);
    await stands(page);
    const buttons = page.locator('[data-shelf-names] button');
    const inHand = () => page.waitForSelector('dialog[open]', { timeout: 3000 });
    const putBack = () => page.waitForFunction(() => !document.querySelector('dialog[open]') && !history.state?.kheHand, null, { timeout: 3000 });
    await buttons.first().click();
    await inHand();
    await page.goBack();
    await putBack();
    await buttons.first().click();
    await inHand();
    await page.keyboard.press('Escape');
    // Another one, while the step back is on its way.
    await page.evaluate(() => new Promise((done) => { setTimeout(() => { document.querySelectorAll('[data-shelf-names] button')[1].click(); done(); }); }));
    await page.waitForFunction(() => document.querySelector('dialog[open]') && history.state?.kheHand, null, { timeout: 3000 });
    await page.goBack();
    await putBack();
    const stayed = page.url() === URL_;
    await page.goBack();
    return [!stayed && 'Back left the page', !page.url().endsWith('404') && 'an entry of the hand was left behind'];
  }),
  check('a swipe scrolls, and nothing is drawn while still', { hasTouch: true, isMobile: true }, async (page, context) => {
    await page.goto(URL_);
    await stands(page);
    await page.waitForTimeout(700);
    const touch = await context.newCDPSession(page);
    await touch.send('Input.synthesizeScrollGesture', { x: 195, y: 500, yDistance: -250, gestureSourceType: 'touch' });
    const problems = [!await page.evaluate(() => scrollY) && 'the page did not scroll', (await shows(page)).hand && 'a swipe took a part'];
    await standAll(page);
    await page.waitForTimeout(500);
    const frames = await page.evaluate(async () => {
      const ask = requestAnimationFrame;
      let count = 0;
      window.requestAnimationFrame = (step) => { count += 1; return ask(step); };
      await new Promise((done) => { setTimeout(done, 800); });
      window.requestAnimationFrame = ask;
      return count;
    });
    return [...problems, frames && `${frames} frames while still`];
  }),
  check('a drag turns the part, and a tap puts it back', { hasTouch: true }, async (page) => {
    await page.goto(URL_);
    await stands(page);
    await page.locator('[data-shelf-names] button').nth(2).tap();
    await page.waitForTimeout(800);
    await page.mouse.move(195, 250);
    await page.mouse.down();
    await page.mouse.move(260, 270, { steps: 5 });
    await page.mouse.up();
    const kept = (await shows(page)).hand;
    await page.touchscreen.tap(195, 250);
    await page.waitForTimeout(200);
    return [!kept && 'the drag put it back', (await shows(page)).hand && 'the tap did not'];
  }),
]);
await finish();
