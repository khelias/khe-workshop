// The phone's "Back" closes what is open over the page (a menu, a dialog, a film) before it leaves
// the page. Each open layer stands on an entry of its own in the browser's history: an iPhone's swipe
// and Safari's button know nothing else, while Chrome on Android also closes a native dialog by itself.
// A layer closed in another way leaves its entry where it is, for the next layer or for "Back", which
// then goes on past it: a step back made at the closing would race with a link tapped at the same time.
// Imports nothing and touches no DOM at load, so khe-sites can serve dist/back.js as it is.
const MARK = 'kheLayers';
let layers = [];
/** The marked entry that the page stands on, so that a step back from it is known from any other. */
let here = null;
/** What the page wrote on the entry that an open layer took over, such as another language. */
let kept = null;
let listens = false;
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const entryNow = () => {
    const state = window.history.state;
    const mark = isObject(state) ? state[MARK] : null;
    return isObject(mark) ? mark : null;
};
/** Marks the page's own entry and puts one over it for each open layer that has none. */
function stepOver() {
    const { history } = window;
    let entry = entryNow();
    if (entry === null || entry.depth === 0) {
        kept = null;
        const state = history.state;
        const takesMark = state === null || isObject(state);
        entry = {
            id: Math.random().toString(36).slice(2),
            depth: 0,
            scroll: entry?.scroll ?? history.scrollRestoration,
            ...(takesMark ? {} : { under: state }),
        };
        if (takesMark)
            history.replaceState({ ...state, [MARK]: entry }, '');
    }
    else {
        const { [MARK]: _mark, ...state } = history.state;
        kept = { state, href: window.location.href };
    }
    while (entry.depth < layers.length) {
        entry = { ...entry, depth: entry.depth + 1 };
        // The page may be scrolled under the layer, so closing it leaves the page where it is by then.
        history.scrollRestoration = 'manual';
        history.pushState({ ...(isObject(history.state) ? history.state : {}), [MARK]: entry }, '');
        history.scrollRestoration = entry.scroll;
    }
    here = entry;
}
/** Closes the layers over the first `count`, the newest first. */
function closeTo(count) {
    for (const layer of layers.splice(count).reverse())
        layer.close();
}
function onPopState(event) {
    const was = here;
    const now = entryNow();
    here = now;
    if (was === null || was.depth === 0)
        return;
    const { history } = window;
    const back = now ? now.id === was.id && now.depth < was.depth : 'under' in was && history.state === was.under;
    // Any other step is the page's own.
    if (!back)
        return;
    // The rest of the page need not hear of a step that only a layer took.
    event.stopImmediatePropagation();
    if (layers.length === 0) {
        history.scrollRestoration = was.scroll;
        history.back();
        return;
    }
    // Safari scrolls only after this event, by what is set then.
    setTimeout(() => { history.scrollRestoration = was.scroll; }, 100);
    if (kept)
        history.replaceState(now ? { ...kept.state, [MARK]: now } : was.under, '', kept.href);
    closeTo(Math.min(layers.length - 1, now?.depth ?? 0));
}
function listen() {
    if (listens)
        return;
    listens = true;
    // A reload, or "Back" from another page, may begin on the entry of a layer that is not open.
    here = entryNow();
    window.addEventListener('popstate', onPopState, { capture: true });
    // A page that comes back whole may come back under its layers.
    window.addEventListener('pageshow', (event) => {
        if (!event.persisted)
            return;
        here = entryNow();
        closeTo(here?.depth ?? 0);
    });
}
/**
 * Says that a layer is open now; `close` closes it when somebody goes back. Returns what the
 * page calls when the layer was closed in any way, which may also be after `close`.
 */
export function openLayer(close) {
    const layer = { close };
    listen();
    layers.push(layer);
    stepOver();
    return () => { layers = layers.filter((other) => other !== layer); };
}
/**
 * Makes "Back" close a native `<dialog>` or `popover`, however it is opened and closed. Call it once at
 * load for each; returns the undo, to be called before the element is taken out of the page.
 */
export function backCloses(element) {
    listen();
    const dialog = typeof HTMLDialogElement === 'function' && element instanceof HTMLDialogElement ? element : null;
    if (!dialog && !('popover' in element))
        return () => undefined;
    const isOpen = () => (dialog ? dialog.open : element.matches(':popover-open'));
    let closed;
    const look = () => {
        if (isOpen() === (closed !== undefined))
            return;
        if (closed) {
            closed();
            closed = undefined;
        }
        else {
            closed = openLayer(() => {
                // At once: it may be opened again before the browser tells that it closed.
                closed = undefined;
                if (!isOpen())
                    return;
                if (dialog)
                    dialog.close();
                else
                    element.hidePopover();
            });
        }
    };
    look();
    element.addEventListener('toggle', look);
    // Not every browser tells of a dialog that opens.
    const watcher = new MutationObserver(look);
    if (dialog)
        watcher.observe(dialog, { attributeFilter: ['open'] });
    return () => {
        element.removeEventListener('toggle', look);
        watcher.disconnect();
        closed?.();
        closed = undefined;
    };
}
/**
 * Makes "Back" close the header's rooms menu, and takes "Back" past a layer's entry that a reload left,
 * also where there is no menu. Returns the undo.
 */
export function wireRoomsMenu(root = document) {
    const menu = root.querySelector('.site-header__rooms-menu');
    listen();
    return menu ? backCloses(menu) : () => undefined;
}
