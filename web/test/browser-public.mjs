// The public room in a real browser: the shelf's picture and its links, a thing in hand over it, what a press does when 3D
// cannot help, and the game. browser.mjs runs it when the built room is the public one.
import { join } from 'node:path';
import { ROUNDS, board as puzzleBoard } from '../src/estonia-puzzle-rules.js';
import { board } from '../src/khe-calendar-rules.js';

const SIZES = [[320, 568], [390, 844], [600, 900], [640, 900], [820, 1180], [1280, 860], [1920, 1080]];
const GAMES = ['over-the-edge', 'blind-scale', 'estonia-puzzle', 'khe-calendar', 'khe-calendar-v1', 'windmill'];
const PHONE = { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true };
const link = (page, id) => page.locator(`[data-shelf-names] a[data-part="${id}"]`);
const inHand = (page) => page.waitForFunction(() => document.querySelector('dialog[open]'), null, { timeout: 8000 });
// The links carry ?lang in a room with khe.ee's shell.
const pageOf = (id) => (address) => address.pathname.endsWith(`/${id}/`);
const followed = (page, id) => page.waitForURL(pageOf(id), { timeout: 8000 }).then(() => null, () => `the press did not go to ${id}`);

export async function checkPublic({ check, url, engines, pictures }) {
  const page = await engines.chromium.newPage();
  await page.goto(url);
  const ids = await page.locator('[data-shelf-names] a[data-part]').evaluateAll((links) => links.map((one) => one.dataset.part));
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
      for (const one of document.querySelectorAll('[data-shelf-names] a[data-part]')) {
        const place = one.getBoundingClientRect();
        const name = one.querySelector('span');
        const text = document.createRange();
        text.selectNodeContents(name.firstChild);
        const words = text.getBoundingClientRect();
        if (place.left < view.left || place.right > view.right || place.top < view.top || place.bottom > view.bottom) found.push(`${one.dataset.part} is off the shelf`);
        if (words.left < place.left || words.right > place.right || words.height > name.getBoundingClientRect().height + 3) found.push(`the name ${name.textContent} does not fit its board`);
        if (Math.min(place.width, place.height) < 44) found.push(`${one.dataset.part} is too small to press`);
        const play = one.parentElement.querySelector('.shelf__play > span')?.getBoundingClientRect();
        if (play && play.left < words.right) found.push(`the way to play covers the name ${name.textContent}`);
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
          !new URL(document.querySelector('[data-shelf-more]').href).pathname.endsWith('/') && `${name}: no page`];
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
      ...(ids.includes('over-the-edge') ? games({ check: on, url: `${url}over-the-edge/`, engine }) : []),
      ...(ids.includes('blind-scale') ? scales({ check: on, url: `${url}blind-scale/` }) : []),
      ...(ids.includes('windmill') ? mills({ check: on, url: `${url}windmill/` }) : []),
      ...(ids.includes('khe-calendar') ? CALENDARS.flatMap((version) => calendar({ check: on, url: `${url}${version.id}/`, engine, version })) : []),
      ...(ids.includes('estonia-puzzle') ? puzzle({ check: on, url: `${url}estonia-puzzle/`, engine }) : []),
      ...GAMES.map((id) => on(`${id} takes the whole window, on its side too, and Back gives the page back`, PHONE, async (page, context) => {
        const asked = [];
        page.on('request', (request) => { if (/\/stage\.js/.test(request.url())) asked.push(request.url()); });
        await ready(page, `${url}${id}/#game`);
        const found = [];
        const look = async (how) => found.push(...await page.evaluate((name) => {
          const [board, foot, leave] = ['.game__board, .game__view', '.game__actions', '[data-game-big]'].map((part) => document.querySelector(part).getBoundingClientRect());
          const outside = [board, foot, leave].some(({ left, right, top, bottom }) => left < 0 || right > innerWidth || top < 0 || bottom > innerHeight);
          const covers = document.elementFromPoint(innerWidth / 2, 4).closest('[data-game]');
          return [outside && `${name}: something is outside the window`, !covers && `${name}: the page's header is over it`, board.height < innerHeight * 0.55 && `${name}: the board is only ${board.height} px high`].filter(Boolean);
        }, how));
        const pressed = () => page.evaluate(() => document.querySelector('[data-game]').hasAttribute('data-big'));
        asked.length = 0;
        await page.locator('[data-game-big]').tap();
        await look('upright');
        const heights = await page.evaluate(() => {
          const line = document.querySelector('[data-game-status]'), said = line.textContent;
          const words = Object.values(JSON.parse(document.querySelector('[data-game-config]').textContent).text).filter((one) => typeof one === 'string');
          const all = words.map((one) => { line.textContent = one; return Math.round(document.querySelector('.game__board, .game__view').getBoundingClientRect().height); });
          line.textContent = said;
          return new Set(all).size;
        });
        if (heights > 1) found.push(`its words give the board ${heights} heights`);
        if (id === 'over-the-edge') {
          found.push(...await inPicture(page));
          if (engine === 'chromium') {
            const before = await ends(page), box = await page.locator('.game__plank').first().boundingBox();
            await stroke(await context.newCDPSession(page), box.x + box.width / 2, box.y + box.height * 0.7, { dx: 60 });
            if (before === await ends(page)) found.push('a finger does not move a plank');
          }
        }
        if (engine === 'chromium') await page.waitForFunction(() => document.fullscreenElement, null, { timeout: 3000 }).catch(() => found.push('the browser keeps its bars'));
        if (asked.length) found.push('the 3D stage below loads behind it');
        await page.goBack();
        await page.waitForFunction(() => !document.querySelector('[data-game]').hasAttribute('data-big') && !document.fullscreenElement, null, { timeout: 3000 });
        if (!page.url().includes(id)) found.push(`Back went to ${page.url()}`);
        await page.waitForTimeout(200);
        const top = await page.evaluate(() => document.querySelector('[data-game]').getBoundingClientRect().top);
        if (Math.abs(top - 77) > 2) found.push(`the game is left at ${top} px`);
        // The window itself is a moment later out of the full screen, and only then takes another size.
        if (engine === 'chromium') await page.waitForTimeout(800);
        await page.setViewportSize({ width: 750, height: 340 });
        // As an iPhone with its camera on the left, on the home screen.
        if (engine === 'chromium') await (await context.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 59, right: 59, bottom: 21 } });
        await page.locator('[data-game-big]').tap();
        await page.waitForTimeout(200);
        await look('on its side');
        if (engine === 'chromium') {
          // The board goes under the camera, what is pressed does not.
          found.push(...await page.evaluate(() => {
            const at = (one) => one.getBoundingClientRect(), board = at(document.querySelector('.game__board, .game__view'));
            const hidden = [...document.querySelectorAll('.game__piece, .game__stone, .game__side, .game__panel:not([hidden])')].filter((one) => at(one).width && (at(one).left < 59 || at(one).bottom > innerHeight - 21));
            return [(board.left || board.top || board.bottom < innerHeight) && 'the board leaves an edge of the screen empty', hidden.length && `${hidden.length} things are under the camera or the bar at the foot`, document.querySelector('[data-game]').hasAttribute('data-kept') && 'it takes the browser for one that keeps clear',
              at(document.querySelector('.game__actions')).right > innerWidth - 59 && 'a button is under the edge'].filter(Boolean);
          }));
        }
        await page.locator('[data-game-big]').tap();
        await page.waitForFunction(() => !history.state?.kheHand, null, { timeout: 3000 });
        return [...found, await pressed() && 'its button does not end it'];
      })),
    ];
  };
  await Promise.all([
    ...Object.keys(engines).filter((engine) => engines[engine]).flatMap(either),
    check('a browser that keeps the page off the camera itself has no room left for it twice', { ...PHONE, viewport: { width: 600, height: 340 } }, async (page, context) => {
      await (await context.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 59, bottom: 21 } });
      await page.addInitScript(() => { Object.defineProperty(screen, 'width', { value: 700 }); window.zoom = 1; Object.defineProperty(window, 'outerWidth', { get: () => innerWidth * window.zoom }); });
      await ready(page, `${url}windmill/`);
      await page.locator('[data-game-big]').tap();
      const start = () => page.evaluate(() => document.querySelector('.game__panel').getBoundingClientRect().left);
      const kept = await start();
      await page.evaluate(() => { window.zoom = 1.15; dispatchEvent(new Event('resize')); });
      const zoomed = await start();
      return [kept !== 16 && `the panel starts at ${kept} px`, zoomed !== 75 && `zoomed in it starts at ${zoomed} px, under the camera`];
    }),
    check('a mouse in a narrow window finds the way back from the full screen', { viewport: { width: 600, height: 700 } }, async (page) => {
      await ready(page, `${url}windmill/`);
      await page.locator('[data-game-big]').click();
      await page.waitForFunction(() => document.fullscreenElement, null, { timeout: 3000 });
      // Pressed twice at once it ends as it was.
      await page.evaluate(() => { const button = document.querySelector('[data-game-big]'); button.click(); button.click(); });
      await page.waitForTimeout(1000);
      const kept = await page.evaluate(() => document.querySelector('[data-game]').hasAttribute('data-big'));
      await page.addStyleTag({ content: '@media all { .game__big { display: none; } }' });
      await page.locator('[data-game-big]').click({ timeout: 3000 });
      return [!kept && 'the late end of the full screen closed it', await page.evaluate(() => document.querySelector('[data-game]').hasAttribute('data-big')) && 'it stays'];
    }),
    check('nothing in 3D loads before a thing is pointed at', {}, async (page) => {
      const asked = [];
      page.on('request', (request) => { if (/three|\.bin\.gz/.test(request.url())) asked.push(request.url()); });
      await page.goto(url);
      await page.waitForTimeout(1000);
      return asked.length && `it loaded ${asked.join()}`;
    }),
    check('data that never comes follows the link in 4 seconds', {}, async (page) => {
      // Held back in the page: with a route the browser fails to decode the empty shelf's picture, and the press gives up for that.
      await page.addInitScript(() => { const get = window.fetch; window.fetch = (from, ...rest) => (/shelf\.bin\.gz/.test(from) ? new Promise(() => {}) : get(from, ...rest)); });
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
    ...GAMES.filter((id) => ids.includes(id)).map((id) => check(`${id} is played from the shelf, whole in a phone's window`, PHONE, async (page) => {
      await page.goto(url);
      // Over the Edge at a task whose goal takes two lines.
      await page.evaluate(() => localStorage.setItem('khe-over-the-edge', '{"last":7}'));
      await page.locator(`li:has([data-part="${id}"]) .shelf__play > span`).tap();
      await followed(page, id);
      await page.waitForSelector('[data-game][data-ready]');
      return page.evaluate(() => {
        const under = document.querySelector('.game__board, .game__view').getBoundingClientRect(), foot = document.querySelector('.game__actions').getBoundingClientRect(), top = document.querySelector('[data-game]').getBoundingClientRect().top;
        return (top < 73 || under.top < top || foot.bottom > innerHeight) && `it stands from ${top} to ${foot.bottom} px`;
      });
    })),
    check('Back puts the thing back', {}, async (page) => {
      await page.goto(url);
      await page.waitForSelector('[data-shelf-picture][data-ready]');
      await link(page, ids[0]).click();
      await inHand(page);
      await page.goBack();
      await page.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 3000 });
      return page.url() !== url && `it went to ${page.url()}`;
    }),
    check('Back closes the rooms menu, and a menu closed before a thing was taken holds nothing up', {}, async (page) => {
      // The browser tells of an open or a closed menu a moment after it shows.
      const toggled = async (act) => {
        const told = page.evaluate(() => new Promise((done) => { document.addEventListener('toggle', () => done(), { capture: true, once: true }); }));
        await act();
        await told;
      };
      const menuOpen = () => page.evaluate(() => Boolean(document.querySelector('#khe-rooms:popover-open')));
      await page.goto(`${url}404`);
      await page.goto(url);
      await page.waitForSelector('[data-shelf-picture][data-ready]');
      await toggled(() => page.locator('.site-header__rooms').click());
      await page.goBack();
      if (await menuOpen() || page.url() !== url) return `the menu is ${await menuOpen() ? 'open' : 'closed'} at ${page.url()}`;
      await toggled(() => page.locator('.site-header__rooms').click());
      await toggled(() => page.keyboard.press('Escape'));
      await link(page, ids[0]).click();
      await inHand(page);
      await page.goBack();
      await page.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 3000 });
      if (page.url() !== url) return `the thing's Back went to ${page.url()}`;
      await page.goBack();
      await page.waitForURL('**/404', { timeout: 3000 });
      return false;
    }),
    check('coming back from a thing\'s page leaves no empty step behind', {}, async (page) => {
      await page.goto(`${url}404`);
      await page.goto(url);
      await page.waitForSelector('[data-shelf-picture][data-ready]');
      await link(page, ids[0]).click();
      await inHand(page);
      await page.locator('.shelf__actions a:not([hidden])').click();
      await page.waitForURL(pageOf(ids[0]));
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
// A finger's, as the browser gets it: a mouse's drag is never taken for the page's scrolling. Chromium only.
async function stroke(session, x, y, { dx = 0, dy = 0 }) {
  const touch = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  await touch('touchStart', { x, y });
  for (let i = 1; i <= 10; i += 1) await touch('touchMove', { x: x + dx * i / 10, y: y + dy * i / 10 });
  await touch('touchEnd');
}
const cmOf = (page) => page.evaluate(() => document.querySelector('.game__aim').getBoundingClientRect().height / JSON.parse(document.querySelector('[data-game-config]').textContent).pieces.mark);
const ends = (page) => page.locator('.game__plank').evaluateAll((planks) => planks.map((plank) => [plank.getAttribute('aria-label').match(/\d+/)[0], getComputedStyle(plank).getPropertyValue('--x'), getComputedStyle(plank).getPropertyValue('--row')].join(' ')).join());
// Every task's tower and mark are in Over the Edge's picture.
const inPicture = (page) => page.evaluate(() => {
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

function games({ check, url, engine }) {
  return [
    ...[[320, 568], [390, 844], [820, 1180], [1280, 860]].map(([width, height]) => check(`the game at ${width} px`, { viewport: { width, height } }, async (page) => {
      await ready(page, url);
      return inPicture(page);
    })),
    check('the first task solved by hand lights the lighthouse and is remembered', { reducedMotion: 'reduce', hasTouch: true }, async (page) => {
      await ready(page, url);
      await page.locator('[data-game-view]').scrollIntoViewIfNeeded();
      const cm = await cmOf(page);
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
    ...(engine === 'chromium' ? [check('a finger drags a plank all the way', { hasTouch: true, isMobile: true, reducedMotion: 'reduce' }, async (page, context) => {
      await ready(page, url);
      await page.locator('[data-game-view]').scrollIntoViewIfNeeded();
      const box = await page.locator('.game__plank').nth(1).boundingBox();
      await stroke(await context.newCDPSession(page), box.x + box.width / 2, box.y + box.height * 0.7, { dx: 3 * await cmOf(page) });
      const at = await ends(page);
      return at !== '5 -5 0,4 -1 1' && `the planks are at ${at}`;
    }), check('a second finger on the held plank does not take it away', { hasTouch: true, isMobile: true, reducedMotion: 'reduce' }, async (page, context) => {
      await ready(page, url);
      await page.locator('[data-game-view]').scrollIntoViewIfNeeded();
      const box = await page.locator('.game__plank').nth(1).boundingBox();
      const [x, y, far] = [box.x + box.width / 2, box.y + box.height * 0.7, 3 * await cmOf(page)];
      const session = await context.newCDPSession(page);
      const touch = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
      const held = (part) => ({ id: 1, x: x + far * part, y });
      await touch('touchStart', held(0));
      for (let i = 1; i <= 5; i += 1) await touch('touchMove', held(i / 10));
      // A second finger lands on the same plank and lifts while the first stays down. CDP cannot lift one
      // finger of two, so this one is the page's own pointer events, as the browser would send them.
      await page.locator('.game__plank').nth(1).evaluate((plank) => {
        for (const type of ['pointerdown', 'pointerup']) plank.dispatchEvent(new PointerEvent(type, { pointerId: 99, pointerType: 'touch', isPrimary: false, bubbles: true }));
      });
      for (let i = 6; i <= 10; i += 1) await touch('touchMove', held(i / 10));
      await touch('touchEnd');
      const at = await ends(page);
      return at !== '5 -5 0,4 -1 1' && `the planks are at ${at}`;
    })] : []),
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

async function withoutWebGL(page) {
  await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function none(type, ...rest) { return /webgl/.test(type) ? null : get.call(this, type, ...rest); }; });
  page.removeAllListeners('console');
}
// How much a game draws in half a second.
const draws = (page) => page.evaluate(async () => {
  const context = document.querySelector('[data-game-board]').getContext('webgl2');
  let count = 0;
  const draw = context.drawElements;
  context.drawElements = function counted(...rest) { count += 1; return draw.apply(this, rest); };
  await new Promise((done) => { setTimeout(done, 500); });
  return count;
});
// What holds for a game drawn live, whichever it is.
const playedLive = ({ check, url }, game) => [
  check(`without WebGL ${game} only has its rules`, {}, async (page) => {
    await withoutWebGL(page);
    await page.goto(url);
    await page.waitForSelector('[data-game][data-failed] [data-game-rules][open]');
    return !await page.locator('[data-game-status]').isVisible() && 'it does not say why';
  }),
  check(`off the screen nothing of ${game} is drawn`, {}, async (page) => {
    await ready(page, url);
    await page.evaluate(() => scrollTo(0, document.querySelector('[data-game]').getBoundingClientRect().bottom + 200));
    await page.waitForTimeout(800);
    const drawn = await draws(page);
    return drawn && `${drawn} draws`;
  }),
];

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
    ...playedLive({ check, url }, 'the scale'),
  ];
}

const turnOf = (page, side) => page.waitForFunction((k) => document.querySelectorAll('[data-game-side]')[k].hasAttribute('data-turn') || document.querySelector('[data-game]').dataset.state === 'choose', side, { timeout: 20000 });
const choosing = (page) => page.evaluate(() => document.querySelector('[data-game]').dataset.state === 'choose');
const ended = (page) => page.waitForFunction(() => document.querySelector('[data-game]').dataset.state === 'choose', null, { timeout: 8000 });
const won = (page) => page.locator('[data-game-words] h3').textContent();
// Lays a gear by the keyboard: the canvas marks the peg an arrow finds.
async function layByKeys(page, turn) {
  for (let k = 0; k < 8; k += 1) {
    await page.keyboard.press(['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'][(turn + (k >> 1)) % 4]);
    if (k >= turn % 3 && await page.locator('[data-game-board][data-free]').count()) break;
  }
  await page.keyboard.press('Enter');
}

function mills({ check, url }) {
  return [
    ...[[320, 568], [390, 844], [820, 1180], [1280, 860]].map(([width, height]) => check(`the windmills at ${width} px`, { viewport: { width, height }, reducedMotion: 'reduce' }, (page) => ready(page, url).then(() => page.evaluate(() => {
      const view = document.querySelector('.game__board').getBoundingClientRect(), panel = document.querySelector('[data-game-panel]');
      return [document.documentElement.scrollWidth > innerWidth && `the page is ${document.documentElement.scrollWidth} px wide`,
        panel.scrollHeight > panel.clientHeight + 1 && `the panel hides ${panel.scrollHeight - panel.clientHeight} px`,
        ...[...panel.querySelectorAll('button, label')].map((one) => { const { left, right, bottom, width: w, height: h } = one.getBoundingClientRect(); return (left < view.left || right > view.right || bottom > view.bottom || w < 44 || h < 40) && `${one.textContent} is ${Math.round(w)} by ${Math.round(h)} px or off the board`; })];
    })))),
    check('a game against the miller by the keyboard alone, and nothing is remembered', { reducedMotion: 'reduce' }, async (page) => {
      await ready(page, url);
      await page.locator('[data-game-start]').first().focus();
      await page.keyboard.press('Enter');
      let strayed = 0, scrolled = 0;
      for (let turn = 0; turn < 32 && !await choosing(page); turn += 1) {
        await turnOf(page, 0);
        if (await choosing(page)) break;
        strayed += await page.evaluate(() => !document.activeElement.matches('[data-game-board]'));
        await layByKeys(page, turn);
        if (turn < 3) { // while the miller thinks
          const at = await page.evaluate(() => scrollY);
          await page.keyboard.press('Space');
          scrolled += await page.evaluate((was) => scrollY !== was, at);
        }
        await page.waitForTimeout(50);
      }
      await ended(page);
      const kept = await page.evaluate(() => localStorage.length);
      return [!/^(?:Sina võitsid!|Mölder võitis\.) \d : \d$/.test(await won(page)) && `it ended with ${await won(page)}`, strayed && `the board was not in focus ${strayed} times`, scrolled && `Space scrolled the page ${scrolled} times`, kept && `it keeps ${kept} things`];
    }),
    check('two play by the mouse, a gear is taken back, and the loser starts the next game', { reducedMotion: 'reduce' }, async (page) => {
      await ready(page, url);
      await page.locator('[data-game-start]').nth(1).click();
      const board = page.locator('[data-game-board]'), box = await board.boundingBox();
      let turns = 0, tries = 0;
      const press = async () => { // points spread evenly over the board, until one finds a free peg
        for (let k = 0; k < 400 && !await choosing(page); k += 1) {
          tries += 1;
          await page.mouse.move(box.x + box.width * (0.06 + 0.88 * (tries * 0.7549 % 1)), box.y + box.height * (0.15 + 0.8 * (tries * 0.5698 % 1)));
          if (await page.locator('[data-game-board][data-free]').count()) { await page.mouse.down(); await page.mouse.up(); turns += 1; return; }
        }
        if (!await choosing(page)) throw new Error(`no free peg found after ${turns} gears`);
      };
      await turnOf(page, 0);
      await press();
      await turnOf(page, 1);
      const aimed = await board.evaluate((one) => one.hasAttribute('data-free'));
      await page.locator('[data-game-undo]').click();
      const back = await page.evaluate(() => [document.querySelector('[data-game-side]').hasAttribute('data-turn'), document.querySelector('[data-game-undo]').disabled].join());
      while (turns < 40 && !await choosing(page)) await press();
      await ended(page);
      const winner = /^Sinine/.test(await won(page)) ? 0 : 1;
      await page.locator('[data-game-start]').nth(1).click();
      const starts = await page.locator('[data-game-side]').first().evaluate((side) => (side.hasAttribute('data-turn') ? 0 : 1));
      return [aimed && 'the peg just taken is still offered', back !== 'true,true' && `taken back: ${back}`, starts === winner && 'the winner starts again'];
    }),
    ...playedLive({ check, url }, 'the windmills'),
  ];
}

// Each version of the calendar on a day of December 2026 that has one solution, and what it calls that day and the next.
const CALENDARS = [
  { id: 'khe-calendar', day: 24, pieces: 9, today: 'Neljapäev, 24. detsember', tomorrow: 'Reede, 25. detsember', white: true },
  { id: 'khe-calendar-v1', day: 27, pieces: 8, today: '27. detsember', tomorrow: '28. detsember', white: false },
];
const boxes = (page) => page.locator('.game__piece').evaluateAll((all) => all.map((one) => { const { left, top, width, height } = one.getBoundingClientRect(); return [left + width / 2, top + height / 2, width, height]; }));
const middle = (page) => page.locator('.game__board').evaluate((one) => one.scrollIntoView({ block: 'center' }));

// By the keyboard: piece k turned and flipped until it reaches the cells of `way`. `laid` gives the pieces on the board as the page keeps them.
async function walkTo(page, k, way, rules, laid) {
  await page.locator('.game__piece').nth(k).focus();
  const at = async () => { const mine = (await laid()).find(([piece]) => piece === k); return mine && rules.ways[k][mine[1]]; };
  const there = (one) => String(one?.cells) === String(way.cells);
  for (let i = 0; i < 2 * rules.turns && !there(await at()); i += 1) {
    if (i) await page.keyboard.press(i === rules.turns ? 'f' : 'r');
    if (!await at()) await page.keyboard.press('Enter');
    const first = await at();
    for (let n = 0; first && n < 90 && !there(await at()); n += 1) {
      await page.keyboard.press('ArrowRight');
      if ((await at()) === first) break;
    }
  }
  return there(await at());
}
// A game that has no rules to show without its board.
const saysWithoutWebGL = ({ check, url }, game) => check(`without WebGL ${game} says so`, {}, async (page) => {
  await withoutWebGL(page);
  await page.goto(url);
  await page.waitForSelector('[data-game][data-failed]');
  return [!/brauserit/.test(await status(page)) && 'it does not say why', await page.locator('.game__board').isVisible() && 'the empty board stays'];
});

function calendar({ check: on, url, engine, version: { id, day, pieces, today, tomorrow, white } }) {
  const check = (name, ...rest) => on(`${id}: ${name}`, ...rest);
  const laidOn = (page) => page.evaluate(([key, name]) => JSON.parse(localStorage.getItem(key) ?? '{}')[name] ?? [], [id, `2026-12-${day}`]);
  const openCalendar = async (page) => {
    await page.clock.setFixedTime(new Date(2026, 11, day, 9));
    await ready(page, url);
    await middle(page);
  };
  const solved = async (page) => {
    // It counts the ways once the last piece lies still.
    await page.waitForSelector('[data-game-status][data-kind="lit"]', { timeout: 5000 }).catch(() => {});
    return [!/ainus lahendus/.test(await status(page)) && `it says ${await status(page)}`, (await laidOn(page)).length !== pieces && `${(await laidOn(page)).length} pieces are kept`];
  };
  return [
    ...[[320, 568], [390, 844], [820, 1180], [1280, 860]].map(([width, height]) => check(`the calendar at ${width} px`, { viewport: { width, height } }, async (page) => {
      await openCalendar(page);
      return page.evaluate((name) => {
        const view = document.querySelector('.game__board').getBoundingClientRect();
        return [document.documentElement.scrollWidth > innerWidth && `the page is ${document.documentElement.scrollWidth} px wide`,
          document.querySelector('[data-game-date]').textContent !== name && 'it is another day',
          ...[...document.querySelectorAll('.game__piece')].map((one) => { const { left, right, top, bottom, width: wide, height: high } = one.getBoundingClientRect(); return (left < view.left || right > view.right || top < view.top || bottom > view.bottom || wide < 34 || high < 26) && `${one.ariaLabel} is at ${left}, ${top}, ${wide} x ${high}`; })];
      }, today);
    })),
    check('the calendar solved by dragging', { viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' }, async (page) => {
      await openCalendar(page);
      for (let i = 0; i < pieces; i += 1) await page.locator('[data-game-hint]').click();
      const hinted = await solved(page);
      const goals = await boxes(page);
      await page.locator('[data-game-clear]').click();
      const from = await boxes(page);
      for (const [k, [x, y]] of from.entries()) {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(goals[k][0], goals[k][1], { steps: 8 });
        await page.mouse.up();
      }
      return [...hinted, ...await solved(page)];
    }),
    ...[[390, 844], [1280, 900]].map(([width, height]) => check(`a piece just picked up stays in sight at ${width} px`, { viewport: { width, height }, reducedMotion: 'reduce' }, async (page) => {
      await openCalendar(page);
      // The share of the pieces' colour near a point of the page.
      const share = async (x, y) => {
        const picture = await page.screenshot({ clip: { x: Math.max(0, x - 30), y: Math.max(0, y - 30), width: 60, height: 60 } });
        return page.evaluate(async ([data, light]) => {
          const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
          const pen = new OffscreenCanvas(image.width, image.height).getContext('2d');
          pen.drawImage(image, 0, 0);
          const dots = pen.getImageData(0, 0, image.width, image.height).data;
          let count = 0;
          for (let i = 0; i < dots.length; i += 4) count += light ? dots[i + 2] > 130 && dots[i] > 150 : dots[i] < 80 && dots[i + 1] < 80;
          return count / dots.length * 4;
        }, [picture.toString('base64'), white]);
      };
      const lost = [];
      for (const [k, [x, y]] of (await boxes(page)).entries()) {
        const lying = await share(x, y);
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y - 10, { steps: 3 });
        await page.waitForTimeout(250);
        const held = await share(x, y - 10);
        await page.mouse.up();
        await page.waitForTimeout(50);
        if (held < lying * 0.9) lost.push(`piece ${k + 1} goes from ${lying.toFixed(2)} to ${held.toFixed(2)}`);
      }
      return lost;
    })),
    check('a drag the browser takes away puts the piece back where it lay', { viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' }, async (page) => {
      await openCalendar(page);
      await page.locator('[data-game-hint]').click();
      const [before, [[k]]] = [JSON.stringify(await boxes(page)), await laidOn(page)];
      await page.evaluate(() => document.querySelector('[data-game-board]').addEventListener('pointerdown', (event) => { window.pointer = event.pointerId; }));
      const [x, y] = (await boxes(page))[k];
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 200, y + 40, { steps: 4 });
      await page.evaluate(() => document.querySelector('[data-game-board]').dispatchEvent(new PointerEvent('pointercancel', { pointerId: window.pointer })));
      await page.mouse.up();
      await page.waitForTimeout(100);
      return [(await laidOn(page)).length !== 1 && 'it is no longer kept', JSON.stringify(await boxes(page)) !== before && 'it lies elsewhere'];
    }),
    check('a page left open overnight goes on to the new day', { reducedMotion: 'reduce' }, async (page) => {
      await openCalendar(page);
      const back = async (date) => { await page.clock.setFixedTime(date); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); return page.locator('[data-game-date]').textContent(); };
      const next = await back(new Date(2026, 11, day + 1, 8));
      await page.locator('[data-game-back]').click();
      const kept = await back(new Date(2026, 11, day + 2, 8));
      return [next !== tomorrow && `it shows ${next}`, kept !== today && `it left a day picked by hand for ${kept}`, await page.locator('[data-game-today]').isDisabled() && 'today cannot be pressed'];
    }),
    check('the calendar solved by the keyboard', { reducedMotion: 'reduce' }, async (page) => {
      await openCalendar(page);
      const { layout } = await page.evaluate(() => JSON.parse(document.querySelector('[data-game-config]').textContent));
      const rules = board(layout);
      for (const { piece, way } of rules.solve(rules.openOn(new Date(2026, 11, day)), [])) {
        if (!await walkTo(page, piece, way, rules, () => laidOn(page))) return `piece ${piece + 1} did not reach its place`;
      }
      return solved(page);
    }),
    check('a hint takes a wrong piece off before it lays a right one', { reducedMotion: 'reduce' }, async (page) => {
      await openCalendar(page);
      await page.locator('.game__piece').first().focus();
      await page.keyboard.press('Enter');
      const hint = page.locator('[data-game-hint]');
      await hint.click();
      const said = await status(page);
      await page.locator('.game__piece').first().focus();
      await page.keyboard.press('Enter');
      const left = await laidOn(page);
      for (let i = 0; i < pieces; i += 1) await hint.click();
      return [!/Võta kollane tükk ära/.test(said) && `it said ${said}`, left.length && 'the piece stayed', ...await solved(page), !await hint.isDisabled() && 'it still offers a hint'];
    }),
    check('a day left and opened again is as it was, and after a reload too', { reducedMotion: 'reduce' }, async (page) => {
      await openCalendar(page);
      for (let i = 0; i < 2; i += 1) await page.locator('[data-game-hint]').click();
      const before = JSON.stringify(await boxes(page));
      const on = () => page.locator('.game__piece').evaluateAll((all) => all.filter((one) => /laual$/.test(one.ariaLabel)).length);
      await page.locator('[data-game-next]').click();
      const other = [await on(), await page.locator('[data-game-date]').textContent()].join();
      await page.locator('[data-game-today]').click();
      const back = await on();
      await page.reload();
      await page.waitForSelector('[data-game][data-ready]');
      await middle(page);
      return [other !== `0,${tomorrow}` && `the next day is ${other}`, back !== 2 && `${back} pieces when back`, JSON.stringify(await boxes(page)) !== before && 'a reload moved them'];
    }),
    ...(engine === 'chromium' ? [check('a finger on a piece holds it, and beside it scrolls the page', { hasTouch: true, isMobile: true, reducedMotion: 'reduce' }, async (page, context) => {
      await openCalendar(page);
      const touch = await context.newCDPSession(page);
      const scrolled = async (x, y) => {
        await stroke(touch, x, y, { dy: -140 });
        await page.waitForTimeout(250);
        return page.evaluate(() => scrollY);
      };
      const start = await page.evaluate(() => scrollY);
      const [x, y] = (await boxes(page))[7];
      const held = await scrolled(x, y);
      const { left, top } = await page.locator('.game__board').evaluate((one) => one.getBoundingClientRect().toJSON());
      const beside = await scrolled(left + 14, top + 300);
      return [held !== start && `the page went ${held - start} px with a piece`, beside === held && 'the page did not scroll beside one'];
    })] : []),
    saysWithoutWebGL({ check, url }, 'the calendar'),
    check('at rest the calendar draws nothing', {}, async (page) => {
      await openCalendar(page);
      await page.waitForTimeout(600);
      const drawn = await draws(page);
      return drawn && `${drawn} draws`;
    }),
  ];
}

// The Estonia puzzle, opened where a visitor left it. A round begins once the loose pieces have left the board.
function puzzle({ check, url, engine }) {
  const kept = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('khe-estonia-puzzle')));
  const apart = (page) => page.waitForFunction(() => !document.querySelector('[data-game-hint]').disabled);
  const openPuzzle = async (page, round = 0, game = 0) => {
    await page.addInitScript((start) => { if (!localStorage.getItem('khe-estonia-puzzle')) localStorage.setItem('khe-estonia-puzzle', start); }, JSON.stringify({ round, game, laid: [] }));
    await ready(page, url);
    await middle(page);
    await apart(page);
  };
  const shown = (page) => page.evaluate(() => [...document.querySelectorAll('.game__piece')].flatMap((one, k) => (one.hidden ? [] : [k])));
  const whole = async (page) => [await page.locator('[data-game-status]').getAttribute('data-kind') !== 'lit' && `it says ${await status(page)}`, !await page.locator('[data-game-go]').isVisible() && 'there is no way on'];
  // Where the loose pieces wait and where they belong, by way of the hints.
  const places = async (page) => {
    const from = await boxes(page), loose = await shown(page);
    for (const _ of loose) await page.locator('[data-game-hint]').click();
    const to = await boxes(page);
    await page.waitForSelector('[data-game-status][data-kind="lit"]');
    await page.evaluate(() => localStorage.setItem('khe-estonia-puzzle', JSON.stringify({ round: 0, game: 0, laid: [] })));
    await ready(page, url);
    await middle(page);
    await apart(page);
    return loose.map((k) => ({ from: from[k], to: to[k] }));
  };
  const still = { reducedMotion: 'reduce' };
  return [
    ...[[320, 568, 1], [390, 844, 3], [820, 1180, 1], [1280, 860, 3]].flatMap(([width, height, games]) => ROUNDS.flatMap((sets, round) => sets.slice(0, games).map((_, game) => check(`the puzzle's round ${round + 1}, set ${game + 1}, at ${width} px`, { viewport: { width, height }, ...still }, async (page) => {
      await openPuzzle(page, round, game);
      return page.evaluate(() => {
        const view = document.querySelector('.game__board').getBoundingClientRect(), found = [document.documentElement.scrollWidth > innerWidth && `the page is ${document.documentElement.scrollWidth} px wide`];
        const all = [...document.querySelectorAll('.game__piece:not([hidden])')].map((one) => [one.ariaLabel, one.getBoundingClientRect()]);
        for (const [i, [name, a]] of all.entries()) {
          if (a.left < view.left || a.right > view.right || a.top < view.top || a.bottom > view.bottom) found.push(`${name} is out of the picture`);
          for (const [other, b] of all.slice(i + 1)) if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) found.push(`${name} lies on ${other}`);
        }
        return found;
      });
    })))),
    check('Estonia is put together by dragging, and the next round has other pieces', { viewport: { width: 1280, height: 900 }, ...still }, async (page) => {
      await openPuzzle(page);
      const found = [];
      for (const { from, to } of await places(page)) {
        await page.mouse.move(from[0], from[1]);
        await page.mouse.down();
        await page.mouse.move(to[0], to[1], { steps: 8 });
        await page.mouse.up();
      }
      await page.waitForTimeout(100);
      found.push(...await whole(page));
      const before = String(await shown(page));
      await page.locator('[data-game-go]').click();
      await apart(page);
      return [...found, (await kept(page)).round !== 1 && 'it did not go on', String(await shown(page)) === before && 'the same pieces are loose'];
    }),
    ...(engine === 'chromium' ? [check('Estonia is put together with a finger', { ...PHONE, ...still }, async (page, context) => {
      await openPuzzle(page);
      const touch = await context.newCDPSession(page), pieces = await places(page), start = await page.evaluate(() => scrollY), found = [];
      // A finger holds a piece 15 mm lower than it lies, and the heart is 32.2 mm wide.
      const low = 15 * pieces.at(-1).to[2] / 32.2 * 0.9;
      // One taken away by the system first, which must change nothing.
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pieces[0].from[0], y: pieces[0].from[1] }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pieces[0].to[0], y: pieces[0].to[1] + low }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
      found.push((await kept(page)).laid.length && 'a drag taken away laid the piece');
      for (const { from: [x, y], to } of pieces) await stroke(touch, x, y, { dx: to[0] - x, dy: to[1] + low - y });
      await page.waitForTimeout(100);
      return [...found, ...await whole(page), await page.evaluate(() => scrollY) !== start && 'the page went along'];
    })] : []),
    check('Estonia is put together by the keyboard, turned and flipped', still, async (page) => {
      await openPuzzle(page, 3);
      const { layout } = await page.evaluate(() => JSON.parse(document.querySelector('[data-game-config]').textContent));
      const rules = puzzleBoard(layout);
      for (const k of await shown(page)) {
        if (!await walkTo(page, k, rules.home[k], rules, async () => (await kept(page)).laid)) return `piece ${k + 1} did not reach its place`;
      }
      await page.waitForTimeout(100);
      return whole(page);
    }),
    check('a hint lifts a piece from a wrong place, and a round goes on after a reload', still, async (page) => {
      await openPuzzle(page, 3);
      const heart = page.locator('.game__piece').nth(8), hint = page.locator('[data-game-hint]');
      await heart.focus();
      await page.keyboard.press('Enter');
      await hint.click();
      const said = await status(page);
      await heart.focus();
      await page.keyboard.press('Enter');
      const off = (await kept(page)).laid.length;
      for (let i = 0; i < 2; i += 1) await hint.click();
      const before = [JSON.stringify(await boxes(page)), await status(page)];
      await page.reload();
      await page.waitForSelector('[data-game][data-ready]');
      await middle(page);
      const after = [JSON.stringify(await boxes(page)), await status(page)];
      return [!/vales kohas/.test(said) && `it said ${said}`, off && 'the piece stayed', !/^Veel 2 /.test(before[1]) && `it says ${before[1]}`, String(after) !== String(before) && 'a reload changed it'];
    }),
    ...[[390, 844], [1280, 860]].map(([width, height]) => check(`the arrows change the round with pieces still loose, at ${width} px`, { viewport: { width, height }, ...still }, async (page) => {
      await openPuzzle(page);
      const seen = [], went = async (name) => { await page.locator(`[data-game-${name}]`).click(); await apart(page); seen.push((await shown(page)).length); };
      await page.locator('[data-game-hint]').click();
      for (let i = 0; i < 6; i += 1) await went('next');
      for (let i = 0; i < 6; i += 1) await went('back');
      await went('again');
      return [String(seen) !== '3,4,4,5,6,9,6,5,4,4,3,3,3' && `loose were ${seen}`, (await kept(page)).laid.length && 'a round left is not begun anew', !await page.locator('[data-game-back]').isDisabled() && 'there is a round before the first'];
    })),
    ...[[null], [[8]], [['8', 0]], [[8, 9999], 'x']].map((laid) => check(`what the browser kept may be broken: ${JSON.stringify(laid)}`, still, async (page) => {
      await page.addInitScript((broken) => { localStorage.setItem('khe-estonia-puzzle', JSON.stringify({ round: 2, game: 0, laid: broken })); }, laid);
      await ready(page, url);
      await apart(page);
      return [(await shown(page)).length !== 4 && 'the round is not dealt', !await status(page) && 'it says nothing'];
    })),
    check('a round kept as a word begins the game', still, async (page) => {
      await page.addInitScript(() => { localStorage.setItem('khe-estonia-puzzle', JSON.stringify({ round: '1', game: 'x', laid: 3 })); });
      await ready(page, url);
      await apart(page);
      return !/1\/7/.test(await page.locator('[data-game-number]').textContent()) && 'it is another round';
    }),
    check('a piece in the hand is not laid by a key or a hint', { viewport: { width: 1280, height: 900 }, ...still }, async (page) => {
      await openPuzzle(page);
      for (let i = 0; i < 2; i += 1) await page.locator('[data-game-hint]').click();
      const [x, y] = (await boxes(page))[8];
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 60, y + 90, { steps: 4 });
      await page.keyboard.press('Enter');
      await page.evaluate(() => document.querySelector('[data-game-hint]').click());
      const { laid } = await kept(page);
      await page.mouse.up();
      return [laid.length !== 2 && `${laid.length} pieces lie`, !/^Veel üks/.test(await status(page)) && `it says ${await status(page)}`];
    }),
    check('a phone turned while the last piece lands still ends the round', { viewport: { width: 390, height: 844 } }, async (page) => {
      await openPuzzle(page);
      for (let i = 0; i < 3; i += 1) await page.locator('[data-game-hint]').click();
      await page.setViewportSize({ width: 844, height: 390 });
      await page.waitForSelector('[data-game-status][data-kind="lit"]', { timeout: 4000 }).catch(() => {});
      return whole(page);
    }),
    check('with reduced motion too Estonia stands whole until it is seen', { viewport: { width: 390, height: 844 }, ...still }, async (page) => {
      await page.addInitScript(() => { addEventListener('DOMContentLoaded', () => { document.querySelector('.game').style.marginTop = '2000px'; }); });
      await ready(page, url);
      await page.waitForTimeout(2600);
      const early = !await page.locator('[data-game-hint]').isDisabled();
      await middle(page);
      await apart(page);
      return early && 'it came apart off the screen';
    }),
    check('the last round ends the game, and a new one has other loose pieces', still, async (page) => {
      await openPuzzle(page);
      const first = String(await shown(page));
      await page.evaluate(() => localStorage.setItem('khe-estonia-puzzle', JSON.stringify({ round: 6, game: 0, laid: [] })));
      await page.reload();
      await page.waitForSelector('[data-game][data-ready]');
      await apart(page);
      for (let i = 0; i < 9; i += 1) await page.locator('[data-game-hint]').click();
      await page.waitForTimeout(100);
      const found = await whole(page);
      await page.locator('[data-game-go]').click();
      await apart(page);
      const { round, game } = await kept(page);
      return [...found, (round || game !== 1) && `it went to round ${round} of game ${game}`, String(await shown(page)) === first && 'the same pieces are loose'];
    }),
    saysWithoutWebGL({ check, url }, 'the puzzle'),
    check('the pieces hop out and the heart beats, and then nothing is drawn', {}, async (page) => {
      await openPuzzle(page);
      await page.waitForTimeout(1500);
      const waiting = await draws(page);
      for (let i = 0; i < 3; i += 1) await page.locator('[data-game-hint]').click();
      await page.waitForTimeout(2500);
      const beating = await draws(page);
      await page.waitForTimeout(6500);
      const after = await draws(page);
      return [waiting && `${waiting} draws before a move`, !beating && 'the heart does not beat', after && `${after} draws after the beats`];
    }),
  ];
}
