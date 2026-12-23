// The public room in a real browser: the shelf's picture and its links, a thing in hand over it, what a press does when 3D
// cannot help, and the game. browser.mjs runs it when the built room is the public one.
import { join } from 'node:path';

const SIZES = [[320, 568], [390, 844], [600, 900], [640, 900], [820, 1180], [1280, 860], [1920, 1080]];
const link = (page, id) => page.locator(`[data-shelf-names] a[data-part="${id}"]`);
const inHand = (page) => page.waitForFunction(() => document.querySelector('dialog[open]'), null, { timeout: 8000 });
const followed = (page, id) => page.waitForURL(`**/${id}/`, { timeout: 8000 }).then(() => null, () => `the press did not go to ${id}`);

export async function checkPublic({ check, url, engines, pictures }) {
  const page = await engines.chromium.newPage();
  await page.goto(url);
  const ids = await page.locator('[data-shelf-names] a').evaluateAll((links) => links.map((one) => one.dataset.part));
  await page.close();

  const fits = (width, height, colorScheme, engine) => check(`${engine} ${width} px ${colorScheme}`, { viewport: { width, height }, colorScheme, reducedMotion: 'reduce', deviceScaleFactor: pictures ? 2 : 1 }, async (page) => {
    const asked = [];
    page.on('request', (request) => { if (/assets\/shelf\//.test(request.url())) asked.push(request.url().match(/([\w-]+)\.webp/)[1]); });
    await page.goto(url);
    await page.waitForFunction(() => [...document.querySelectorAll('.shelf__view > picture img')].some((image) => image.getClientRects().length && image.complete && image.naturalWidth));
    const shape = width < 640 ? 'narrow' : 'wide';
    const problems = [asked.join() !== `${shape}-${colorScheme === 'dark' ? 'night' : 'day'}` && `it loaded ${asked.join()}`];
    problems.push(...await page.evaluate(() => {
      const found = [];
      if (document.documentElement.scrollWidth > innerWidth) found.push(`the page is ${document.documentElement.scrollWidth} px wide`);
      const view = document.querySelector('[data-shelf-view]').getBoundingClientRect();
      for (const one of document.querySelectorAll('[data-shelf-names] a')) {
        const place = one.getBoundingClientRect();
        const name = one.querySelector('span');
        const text = document.createRange();
        text.selectNodeContents(name.firstChild);
        const words = text.getBoundingClientRect();
        if (place.left < view.left || place.right > view.right || place.top < view.top || place.bottom > view.bottom) found.push(`${one.dataset.part} is off the shelf`);
        if (words.left < place.left || words.right > place.right || words.height > name.getBoundingClientRect().height + 3) found.push(`the name ${name.textContent} does not fit its board`);
        if (Math.min(place.width, place.height) < 44) found.push(`${one.dataset.part} is too small to press`);
      }
      return found;
    }));
    if (pictures) await page.screenshot({ path: join(pictures, `${engine}-${width}-${colorScheme}.png`), fullPage: true });
    for (const id of ids) {
      await link(page, id).click();
      await inHand(page);
      problems.push(...await page.evaluate(() => {
        const name = document.querySelector('[data-shelf-title]').textContent;
        const view = document.querySelector('[data-shelf-view]').getBoundingClientRect();
        const words = document.querySelector('[data-shelf-words]').getBoundingClientRect();
        const outside = [...document.querySelectorAll('.shelf__action')].filter((action) => action.getClientRects().length).some((action) => {
          const { left, right, top, bottom, height } = action.getBoundingClientRect();
          return left < 0 || right > innerWidth || top < 0 || bottom > innerHeight || height < 44;
        });
        return [outside && `${name}: a button does not fit`, Math.min(view.bottom, words.top) - Math.max(0, view.top) < 200 && `${name}: the words hide it`,
          !document.querySelector('[data-shelf-more]').href.endsWith('/') && `${name}: no page`];
      }));
      await page.locator('[data-shelf-back]').click();
      const back = await page.waitForFunction((part) => document.activeElement.dataset.part === part && !document.querySelector('[data-shelf-view]').dataset.empty, id, { timeout: 2000 }).catch(() => null);
      if (!back) problems.push(`${id} did not go back`);
    }
    return problems;
  }, engine);

  await Promise.all([
    ...SIZES.map(([width, height], i) => fits(width, height, i % 2 ? 'dark' : 'light', 'chromium')),
    ...(engines.webkit ? [fits(390, 844, 'light', 'webkit'), fits(820, 1180, 'dark', 'webkit')] : []),
  ]);
  const shown = (page) => page.evaluate(() => [...document.querySelectorAll('.shelf__view > picture')].filter((one) => one.getClientRects().length).map((one) => one.className).join());
  const either = (engine) => {
    const on = (name, options, steps) => check(`${engine}: ${name}`, options, steps, engine);
    return [
      on('without JavaScript the shelf is a page of links', { javaScriptEnabled: false }, async (page) => {
        await page.goto(url);
        await link(page, ids[0]).click();
        return followed(page, ids[0]);
      }),
      on('without WebGL a press follows the link', {}, async (page) => {
        await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function none(type, ...rest) { return /webgl/.test(type) ? null : get.call(this, type, ...rest); }; });
        await page.goto(url);
        await link(page, ids[1]).click();
        return followed(page, ids[1]);
      }),
      on('a thing without its data follows the link', {}, async (page) => {
        await page.route('**/shelf.bin.gz*', (route) => route.fulfill({ status: 404 }));
        await page.goto(url);
        await page.waitForSelector('[data-shelf-picture][data-ready]');
        await link(page, ids[2]).click();
        return followed(page, ids[2]);
      }),
      on('the theme switch wins over the system', { colorScheme: 'light' }, async (page) => {
        await page.goto(url);
        const seen = [await shown(page)];
        for (const theme of ['dark', 'light']) { await page.evaluate((name) => { document.documentElement.dataset.theme = name; }, theme); seen.push(await shown(page)); }
        return seen.join(' ') !== 'shelf__day shelf__night shelf__day' && `it showed ${seen.join(' ')}`;
      }),
      ...(ids.includes('over-the-edge') ? games({ check: on, url: `${url}over-the-edge/` }) : []),
      ...(ids.includes('blind-scale') ? scales({ check: on, url: `${url}blind-scale/` }) : []),
    ];
  };
  await Promise.all([
    ...Object.keys(engines).filter((engine) => engines[engine]).flatMap(either),
    check('nothing in 3D loads before a thing is pointed at', {}, async (page) => {
      const asked = [];
      page.on('request', (request) => { if (/three|\.bin\.gz/.test(request.url())) asked.push(request.url()); });
      await page.goto(url);
      await page.waitForTimeout(1000);
      return asked.length && `it loaded ${asked.join()}`;
    }),
    check('data that never comes follows the link in 4 seconds', {}, async (page) => {
      await page.route('**/shelf.bin.gz*', () => {});
      await page.goto(url);
      await page.waitForSelector('[data-shelf-picture][data-ready]');
      await link(page, ids[2]).click();
      await page.waitForTimeout(2000);
      const early = page.url() !== url;
      return [early && 'it gave up at once', await followed(page, ids[2])];
    }),
    check('with a data saver a press follows the link and nothing in 3D loads', {}, async (page) => {
      await page.addInitScript(() => { Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '4g' } }); });
      const asked = [];
      page.on('request', (request) => { if (page.url() === url && /three|\.bin\.gz/.test(request.url())) asked.push(request.url()); });
      await page.goto(url);
      await page.waitForTimeout(500);
      await link(page, ids[0]).click();
      return [await followed(page, ids[0]), asked.length && `it loaded ${asked.join()}`];
    }),
    check('after the graphics memory is lost a press follows the link', {}, async (page) => {
      await page.goto(url);
      await page.waitForSelector('[data-shelf-picture][data-ready]');
      await link(page, ids[0]).click();
      await inHand(page);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.querySelector('[data-shelf-canvas]').hidden);
      await page.evaluate(() => document.querySelector('[data-shelf-canvas]').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
      await page.waitForTimeout(100);
      await link(page, ids[0]).click();
      return followed(page, ids[0]);
    }),
    check('another thing can be pressed while the last one goes back', { viewport: { width: 1280, height: 860 } }, async (page) => {
      await page.goto(url);
      await page.waitForSelector('[data-shelf-picture][data-ready]');
      await link(page, ids[0]).click();
      await inHand(page);
      await page.waitForTimeout(900);
      await page.keyboard.press('Escape');
      const box = await link(page, ids[1]).boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await inHand(page);
      const [title, name] = [await page.locator('[data-shelf-title]').textContent(), await link(page, ids[1]).locator('span').first().textContent()];
      return !name.startsWith(title) && `${title} is in hand, not ${name}`;
    }),
    check('Back puts the thing back', {}, async (page) => {
      await page.goto(url);
      await page.waitForSelector('[data-shelf-picture][data-ready]');
      await link(page, ids[0]).click();
      await inHand(page);
      await page.goBack();
      await page.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 3000 });
      return page.url() !== url && `it went to ${page.url()}`;
    }),
    check('coming back from a thing\'s page leaves no empty step behind', {}, async (page) => {
      await page.goto(`${url}404`);
      await page.goto(url);
      await page.waitForSelector('[data-shelf-picture][data-ready]');
      await link(page, ids[0]).click();
      await inHand(page);
      await page.locator('[data-shelf-more]').click();
      await page.waitForURL(`**/${ids[0]}/`);
      await page.goBack();
      await page.waitForFunction(() => !history.state?.kheHand && history.scrollRestoration === 'auto', null, { timeout: 3000 });
      await page.goBack();
      return !page.url().endsWith('404') && `a second Back was at ${page.url()}`;
    }),
    check('a drag turns the thing, a tap puts it back, and nothing is drawn while still', { hasTouch: true }, async (page) => {
      await page.goto(url);
      await page.waitForSelector('[data-shelf-picture][data-ready]');
      await link(page, ids[0]).tap();
      await inHand(page);
      await page.waitForTimeout(900);
      await page.mouse.move(195, 250);
      await page.mouse.down();
      await page.mouse.move(260, 270, { steps: 5 });
      await page.mouse.up();
      const open = () => page.evaluate(() => Boolean(document.querySelector('dialog[open]')));
      const kept = await open();
      await page.touchscreen.tap(195, 250);
      await page.waitForTimeout(1200);
      const frames = await page.evaluate(async () => {
        const ask = requestAnimationFrame;
        let count = 0;
        window.requestAnimationFrame = (step) => { count += 1; return ask(step); };
        await new Promise((done) => { setTimeout(done, 800); });
        return count;
      });
      return [!kept && 'the drag put it back', await open() && 'the tap did not', frames && `${frames} frames while still`];
    }),
    check('a window turned with a thing in hand shows the other picture without it', {}, async (page) => {
      await page.goto(url);
      await page.waitForSelector('[data-shelf-picture][data-ready]');
      await link(page, ids[0]).click();
      await inHand(page);
      await page.setViewportSize({ width: 1280, height: 860 });
      await page.waitForTimeout(600);
      const source = await page.evaluate(() => document.querySelector('[data-shelf-emptied] img').src);
      return !source.includes('wide-day-empty') && `it showed ${source}`;
    }),
  ]);
}

const status = (page) => page.locator('[data-game-status]').textContent();
const ready = async (page, url) => { await page.goto(url); await page.waitForSelector('[data-game][data-ready]'); };
const ends = (page) => page.locator('.game__plank').evaluateAll((planks) => planks.map((plank) => [plank.getAttribute('aria-label').match(/\d+/)[0], getComputedStyle(plank).getPropertyValue('--x'), getComputedStyle(plank).getPropertyValue('--row')].join(' ')).join());

function games({ check, url }) {
  return [
    ...[[320, 568], [390, 844], [820, 1180], [1280, 860]].map(([width, height]) => check(`the game at ${width} px`, { viewport: { width, height } }, async (page) => {
      await ready(page, url);
      return page.evaluate(() => {
        const found = [document.documentElement.scrollWidth > innerWidth && `the page is ${document.documentElement.scrollWidth} px wide`];
        for (const button of document.querySelectorAll('[data-game-list] button')) {
          button.click();
          const view = document.querySelector('[data-game-view]').getBoundingClientRect();
          const [light, aim] = ['[data-game-light]', '[data-game-aim]'].map((name) => document.querySelector(name).getBoundingClientRect());
          if (light.top < view.top - light.height * 0.25) found.push(`task ${button.textContent}: the tower is over the picture`);
          if (aim.right > view.right) found.push(`task ${button.textContent}: the aim is cut`);
        }
        return found;
      });
    })),
    check('the first task solved by hand lights the lighthouse and is remembered', { reducedMotion: 'reduce', hasTouch: true }, async (page) => {
      await ready(page, url);
      await page.locator('[data-game-view]').scrollIntoViewIfNeeded();
      const cm = await page.evaluate(() => document.querySelector('[data-game-view]').clientHeight / JSON.parse(document.querySelector('[data-game-config]').textContent).pieces.tall);
      // Its answer: plank 5 a cm over the edge and plank 4 two.
      for (const [at, far] of [[0, 1], [1, 2]]) {
        const box = await page.locator('.game__plank').nth(at).boundingBox();
        const [x, y] = [box.x + box.width / 2, box.y + box.height * 0.7];
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + far * cm, y, { steps: 4 });
        await page.mouse.up();
      }
      await page.locator('[data-game-go]').click();
      await page.waitForSelector('[data-game-view][data-lit]');
      await page.reload();
      await page.waitForSelector('[data-game][data-ready]');
      const solved = await page.locator('[data-game-list] [data-solved]').count();
      return solved !== 1 && `${solved} tasks are remembered`;
    }),
    check('a tower too far falls, comes back as it was and says over what', {}, async (page) => {
      await ready(page, url);
      await page.locator('.game__plank').nth(1).focus();
      for (let i = 0; i < 4; i += 1) await page.keyboard.press('ArrowRight');
      const before = await ends(page);
      await page.locator('[data-game-go]').click();
      await page.waitForFunction(() => document.querySelector('[data-game-status]').dataset.kind === 'fell');
      const moved = await page.locator('.game__plank').evaluateAll((planks) => planks.some(({ style }) => style.translate || style.opacity));
      return [await ends(page) !== before && 'the planks are elsewhere', moved && 'a plank is still falling', !/laua 5 otsa/.test(await status(page)) && await status(page)];
    }),
    check('a plank held while the tower trembles stays where it was let go', {}, async (page) => {
      await ready(page, url);
      const box = await page.locator('.game__plank').nth(1).boundingBox();
      const [x, y] = [box.x + box.width / 2, box.y + box.height * 0.7];
      const before = await ends(page);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.evaluate(() => document.querySelector('[data-game-go]').click());
      await page.mouse.move(x + 60, y, { steps: 4 });
      return await ends(page) !== before && 'the plank moved';
    }),
    check('what another tab solved is kept', { reducedMotion: 'reduce' }, async (page) => {
      await ready(page, url);
      const other = await page.context().newPage();
      await ready(other, url);
      await page.evaluate(() => localStorage.setItem('khe-over-the-edge', JSON.stringify({ solved: [1, 2, 3], last: 3 })));
      await other.locator('[data-game-next]').click();
      const kept = await other.evaluate(() => JSON.parse(localStorage.getItem('khe-over-the-edge')).solved.length);
      return kept !== 3 && `${kept} are left`;
    }),
    check('a plank dragged up changes places, and the answer shown does not count', { reducedMotion: 'reduce' }, async (page) => {
      await ready(page, url);
      const box = await page.locator('.game__plank').first().boundingBox();
      await page.mouse.move(box.x + 20, box.y + box.height * 0.7);
      await page.mouse.down();
      await page.mouse.move(box.x + 20, box.y + box.height * 0.2, { steps: 4 });
      await page.mouse.up();
      const swapped = await ends(page);
      await page.locator('[data-game-answer]').click();
      await page.locator('[data-game-go]').click();
      await page.waitForSelector('[data-game-view][data-lit]');
      const solved = await page.locator('[data-game-list] [data-solved]').count();
      await page.locator('[data-game-go]').click();
      return [swapped !== '5 -5 1,4 -4 0' && `the planks are at ${swapped}`, solved && 'it counted', !/2\/44/.test(await page.locator('[data-game-number]').textContent()) && 'no next task'];
    }),
  ];
}

const free = '.game__stone:not(:disabled)';
const mine = (page) => page.waitForFunction((stones) => document.querySelector(stones) || !document.querySelector('[data-game-panel]').hidden, free, { timeout: 20000 });
const over = (page) => page.evaluate(() => !document.querySelector('[data-game-panel]').hidden);
// Blind Scale, by the mouse or by the keyboard alone, to its end: the first stone there is, and every third turn a round given away.
async function playOn(page, press) {
  await press('[data-game-start]');
  for (let turn = 1; turn < 40; turn += 1) {
    await mine(page);
    if (await over(page)) return;
    const yields = turn % 3 === 0 && await page.locator('[data-game-yield]').isEnabled();
    await press(yields ? '[data-game-yield]' : free);
  }
}

function scales({ check, url }) {
  return [
    ...[[320, 568], [390, 844], [820, 1180], [1280, 860]].map(([width, height]) => check(`the scale at ${width} px`, { viewport: { width, height }, reducedMotion: 'reduce' }, async (page) => {
      await ready(page, url);
      const problems = [];
      await page.locator('[data-game-start]').click();
      await mine(page);
      problems.push(...await page.evaluate((stones) => {
        const view = document.querySelector('.game__board').getBoundingClientRect();
        return [document.documentElement.scrollWidth > innerWidth && `the page is ${document.documentElement.scrollWidth} px wide`,
          ...[...document.querySelectorAll(stones)].map((stone) => { const { left, right, bottom, width, height } = stone.getBoundingClientRect(); return (left < view.left || right > view.right || bottom > view.bottom || width < 34 || height < 44) && `${stone.ariaLabel} is ${Math.round(width)} by ${Math.round(height)} px or off the board`; })];
      }, free));
      return problems;
    })),
    check('a game on the scale is played to its end and only its lesson is remembered', { reducedMotion: 'reduce' }, async (page) => {
      await ready(page, url);
      await playOn(page, (what) => page.locator(what).first().click());
      const kept = await page.evaluate(() => JSON.stringify({ ...localStorage }));
      const rows = await page.locator('.game__rounds tr').count();
      const lost = /^Öökull/.test(await page.locator('.game__title').textContent());
      await page.locator('[data-game-start]').click();
      await mine(page);
      // A round can be given away only once a stone is on the scale, so the owl laid one before the reader's turn.
      const owlBegan = await page.locator('[data-game-yield]').isEnabled();
      return [owlBegan !== lost && 'the next game is not started by the winner', kept !== '{"khe-blind-scale":"1"}' && `it keeps ${kept}`, (rows < 4 || rows > 7) && `${rows} rows of rounds`, !/0 : 0/.test(await page.locator('[data-game-score]').textContent()) && 'the next game does not begin at 0 : 0'];
    }),
    check('a game on the scale by the keyboard alone', { reducedMotion: 'reduce' }, async (page) => {
      await ready(page, url);
      await page.keyboard.press('Tab');
      let lost = 0;
      await playOn(page, async (what) => {
        if (what === free) lost += await page.evaluate((stones) => !document.activeElement.matches(stones), free);
        else await page.locator(what).focus();
        await page.keyboard.press('Enter');
      });
      return [!await over(page) && 'it did not end', lost && `a stone was not in focus ${lost} times`];
    }),
    check('without WebGL the scale shows its rules', {}, async (page) => {
      await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function none(type, ...rest) { return /webgl/.test(type) ? null : get.call(this, type, ...rest); }; });
      page.removeAllListeners('console');
      await page.goto(url);
      await page.waitForSelector('[data-game][data-failed] [data-game-rules][open]');
      return !await page.locator('[data-game-status]').isVisible() && 'it does not say why';
    }),
    check('off the screen the scale draws nothing', {}, async (page) => {
      await ready(page, url);
      await page.evaluate(() => scrollTo(0, document.querySelector('[data-game]').getBoundingClientRect().bottom + 200));
      await page.waitForTimeout(800);
      const drawn = await page.evaluate(async () => {
        const context = document.querySelector('[data-game-board]').getContext('webgl2');
        let count = 0;
        const draw = context.drawElements;
        context.drawElements = function counted(...rest) { count += 1; return draw.apply(this, rest); };
        await new Promise((done) => { setTimeout(done, 500); });
        return count;
      });
      return drawn && `${drawn} draws`;
    }),
  ];
}
