// The public index: the shelf is a picture with a link over each thing. A pressed one comes to hand, drawn in 3D over the
// picture; where that cannot run, fails or takes too long, the press goes where the link does.
const PATIENCE = 4000;
// How long the mouse or the keyboard rests on a thing before what it needs in hand is fetched.
const RESTS = 120;

export function startPicture(root) {
  const config = JSON.parse(root.querySelector('[data-shelf-config]').textContent);
  const parts = new Map(config.parts.map((part) => [part.id, part]));
  let engine = null;
  let waiting = null;
  const load = () => { engine ??= import('/workshop/assets/src/picture-hand.js?v=a13b982f3c').then(({ startHand }) => startHand(root, config)); return engine; };
  const fetchAhead = (link) => { load().then((hand) => hand.fetch(parts.get(link.dataset.part))).catch(() => {}); };

  async function press(link) {
    if (waiting) return;
    waiting = link;
    link.setAttribute('aria-busy', 'true');
    let late;
    try {
      await Promise.race([
        load().then((hand) => hand.bring(parts.get(link.dataset.part), link, () => waiting === link)),
        new Promise((_, fail) => { late = setTimeout(() => fail(new Error('late')), PATIENCE); }),
      ]);
    } catch {
      location.assign(link.href);
    } finally {
      clearTimeout(late);
      link.removeAttribute('aria-busy');
      waiting = null;
    }
  }

  for (const link of root.querySelectorAll('[data-shelf-names] a[data-part]')) {
    let rests;
    const rest = () => { clearTimeout(rests); rests = setTimeout(fetchAhead, RESTS, link); };
    link.addEventListener('pointerenter', ({ pointerType }) => { if (pointerType === 'mouse') rest(); });
    link.addEventListener('focus', rest);
    for (const kind of ['pointerleave', 'blur']) link.addEventListener(kind, () => clearTimeout(rests));
    link.addEventListener('click', (event) => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      press(link);
    });
  }
  root.dataset.ready = '';
}
