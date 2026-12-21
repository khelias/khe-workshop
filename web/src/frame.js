// Fits the camera to a set of points, such as the corners of a few boxes: how far it stands and
// how far the point it looks at is lifted, so they fill the view and sit in its middle, from a
// given direction. Scene axes, Y up, points relative to the point the camera looks at.

// The camera's back, right and up directions for an azimuth about Y and an elevation above the floor.
function basis(azimuth, elevation) {
  const [sinA, cosA, sinE, cosE] = [Math.sin(azimuth), Math.cos(azimuth), Math.sin(elevation), Math.cos(elevation)];
  return { back: [cosE * sinA, sinE, cosE * cosA], right: [cosA, 0, -sinA], up: [-sinA * sinE, cosE, -cosA * sinE] };
}

// Azimuth and elevation the camera starts from. A tall part is seen from a corner, a little above the
// bed; a flat one, a map or a chip, from in front and well above, or it would be a line. Between the
// two, in proportion: a part counts as tall once its height is a quarter of its narrower side.
const TALL_AIM = [0.62, 0.32];
const FLAT_AIM = [0, 0.95];
const TALL_FROM = 0.25;

const tallness = ([width, depth, height]) => Math.min(1, height / Math.min(width, depth) / TALL_FROM);

export function isFlat(size) {
  return tallness(size) < 1;
}

export function startAngles(size) {
  const tall = tallness(size);
  return tall === 1 ? TALL_AIM : FLAT_AIM.map((flat, index) => flat + (TALL_AIM[index] - flat) * tall);
}

// Points round the circle a box turns in, at its floor and its top, about its middle, so a view
// fitted to them holds the part through a whole turn.
export function turnPoints([width, depth, height]) {
  const radius = Math.hypot(width, depth) / 2;
  return Array.from({ length: 48 }, (_, index) => {
    const angle = (Math.floor(index / 2) * Math.PI) / 12;
    return [radius * Math.cos(angle), (index % 2 ? height : -height) / 2, radius * Math.sin(angle)];
  });
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Halves [low, high] until it closes on where `above` turns true, and returns its end where it is.
function bisect(low, high, above) {
  for (let step = 0; step < 40; step += 1) {
    const middle = (low + high) / 2;
    if (above(middle)) high = middle;
    else low = middle;
  }
  return high;
}

// The eight corners of a box from its low and high corner.
export function corners(low, high) {
  const found = [];
  for (const x of [low[0], high[0]]) for (const y of [low[1], high[1]]) for (const z of [low[2], high[2]]) found.push([x, y, z]);
  return found;
}

// `fill` is how much of the view's height and width the points may take.
export function fitPoints(cloud, azimuth, elevation, fovDeg, aspect, fill = 0.92) {
  const { back, right, up } = basis(azimuth, elevation);
  const points = cloud.map((corner) => ({ r: dot(corner, right), u: dot(corner, up), w: dot(corner, back) }));
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const tanH = tanV * aspect;
  // At a distance, the lift range that keeps every corner inside the view's height, or null.
  const lifts = (distance) => {
    let low = -Infinity;
    let high = Infinity;
    for (const { r, u, w } of points) {
      const depth = distance - w;
      if (depth <= 0 || Math.abs(r) > fill * depth * tanH) return null;
      low = Math.max(low, u - fill * depth * tanV);
      high = Math.min(high, u + fill * depth * tanV);
    }
    return low <= high ? [low, high] : null;
  };
  const near = Math.max(...points.map(({ w }) => w));
  let far = Math.max(near, 0) + 1;
  while (!lifts(far)) far *= 2;
  const distance = bisect(near, far, lifts);
  // Perspective draws near corners larger, so the lift that centres the box is found by halving too.
  const below = (lift) => {
    let [top, bottom] = [-Infinity, Infinity];
    for (const { u, w } of points) {
      const y = (u - lift) / ((distance - w) * tanV);
      [top, bottom] = [Math.max(top, y), Math.min(bottom, y)];
    }
    return top + bottom <= 0;
  };
  return { distance, lift: bisect(...lifts(distance), below), back, up };
}

// The wheel's deltaY that zooms OrbitControls by a pinch's change in scale: it multiplies a wheel with
// Ctrl by 10 and moves the camera to 0.95 to the power of a hundredth of that per wheel event.
export function pinchDelta(scale) {
  return (10 * Math.log(scale)) / Math.log(0.95);
}
