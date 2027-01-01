// A thing in hand is an entry of its own in the browser's history, so Back puts it back; closing it any other way goes back off
// that entry. One hand is open on a page at a time, whatever shelf it is of. main.js loads this with every page, before any hand,
// since a page may be loaded again on a hand's entry.
const marked = () => Boolean(history.state?.kheHand);
let inHand = null;
let leaving = false; // a step back of our own is on its way

function mark() {
  // The page may move under the hand, so putting back leaves it where it is by then; coming back from a link does not.
  history.scrollRestoration = 'manual';
  // The mark of a closed rooms menu (@khelias/ui/back) belongs to the entry below.
  history.pushState({ ...history.state, kheLayers: undefined, kheHand: true }, '');
  history.scrollRestoration = 'auto';
}
function leave() {
  leaving = true;
  history.back();
}

export function opened(hand) {
  inHand = hand;
  if (!leaving) mark();
}
export function closed() {
  inHand = null;
  if (marked() && !leaving) leave();
}

addEventListener('popstate', () => {
  const ours = leaving;
  leaving = false;
  if (marked()) {
    // Forward, with nothing in hand to show.
    if (!inHand) leave();
    return;
  }
  history.scrollRestoration = 'auto';
  if (!inHand) return;
  // Another thing was taken while the last one was put back.
  if (ours) mark(); else inHand.close();
});
if (marked()) leave();
