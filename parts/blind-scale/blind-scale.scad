// Blind Scale (Pime kaal): two players lay hidden stones of 3 to 9 g on a scale that only says whose cup is heavier.
// A bat rocks on a ridge through a full moon, and its wing tips carry the cups. x runs from cup to cup, y toward the
// far player, z = 0 is the table. Lengths in mm.
use <../khe-calendar/khe-mark.scad>
use <../../fonts/FamiljenGrotesk-SemiBold.ttf>

/* [Fit] */
// Gap around the moon in the hill, the bar in the moon and the wing tips in the cups, on each side, mm
gap = 0.15;
// How far the ribs in those joints bite into what is pressed in, mm: more holds tighter, less goes in easier
squeeze = 0.08;

/* [Hidden] */
mode = "game";
what = "";
n = 5;
slip = 0;
$fn = 36;
eps = 0.01;
inlay = 0.4;      // depth of the numbers, the signs, the moths' spots and the KHE mark
arm = 76;         // from the ridge to the middle of a cup
ridge_z = 50;     // the ridge above the table
tilt = 7.2;       // a cup lands at this tilt
side = 21; high = 18.2; corner = 4;   // a stone
stones = [3 : 9];
bat_t = 3.6; bat_y = 7; pad = 2.2;               // a bat's thickness, its inner face from the middle, and the pad on it that keeps the wings 0.8 mm or more off the moon
cup_z = -9.6; cup_floor = 2.4; lip = 7; wall = 1.6; lane = side + 0.6; row = 4 * side + 10;   // from the ridge; four stones in one row, each as far from the ridge
moon_r = 44; moon_z = 32; moon_t = 8; seat = 2.4;

F = "Familjen Grotesk:style=SemiBold";
assert(fontmetrics(font = F).font.family == "Familjen Grotesk", "the font did not load");
cap = textmetrics("8", size = 10, font = F).size[1] / 10;

/* Shapes */
module box(size, r = 0) offset(r = r) square([size[0] - 2 * r, size[1] - 2 * r], center = true);
module softened(r) offset(r = -r) offset(r = 2 * r) offset(r = -r) children();
module tapered(h, inset) hull() {
    linear_extrude(eps) children();
    translate([0, 0, h - eps]) linear_extrude(eps) offset(delta = -inset) children();
}
module both_sides() { children(); mirror([1, 0]) children(); }
// The points of the arc from a through m to b, without a itself
function arc(a, m, b, k = 16) = let(
    d = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1])),
    c = [(a * a * (m[1] - b[1]) + m * m * (b[1] - a[1]) + b * b * (a[1] - m[1])) / d, (a * a * (b[0] - m[0]) + m * m * (a[0] - b[0]) + b * b * (m[0] - a[0])) / d],
    r = norm(a - c), from = atan2(a[1] - c[1], a[0] - c[0]), turn = function (p) let(t = atan2(p[1] - c[1], p[0] - c[0]) - from) t - 360 * floor(t / 360),
    s = turn(m) > turn(b) ? turn(b) - 360 : turn(b)) [for (i = [1 : k]) c + r * [cos(from + s * i / k), sin(from + s * i / k)]];
// An outline of points and arcs: [p] is a corner, [m, p] an arc through m to p
function outline(path, i = 1, done = undef) = let(p = is_undef(done) ? [path[0][0]] : done)
    i == len(path) ? p : outline(path, i + 1, concat(p, len(path[i]) == 1 ? path[i] : arc(p[len(p) - 1], path[i][0], path[i][1])));

/* The bat, from the point where it rests on the ridge; two of them stand 14 mm apart. The wings hang low, so its middle
   lies under the ridge and the empty scale comes back to level. */
bat_half = [[[0, 17]], [[1.8, 16.4], [3.4, 17.4]], [[4.6, 22.6], [7.6, 28.2]], [[10.6, 23], [10.2, 16.2]], [[10.4, 12.2], [9.2, 9.4]], [[18, 14.6], [31, 18.4]],
    [[36.2, 20]], [[39.6, 25]], [[41.2, 19.6]], [[55.6, 9.4], [62.6, -7.6]], [[62.6, -12]], [[70, -12]], [[70, -9.6]], [[82, -9.6]], [[82, -12]], [[88, -12]], [[88, -14]],
    [[78, -17.2], [67, -22.5]], [[57.5, -16.6], [47, -23]], [[35, -10.4], [24, -22.6]], [[16.6, -16.6], [9.4, -21.6]], [[5.6, -26], [0, -28]]];
module bat_plan() {
    module whole() both_sides() polygon(outline(bat_half));
    module ends() for (s = [-1, 1]) translate([75.6 * s, -10.5]) box([27, 4]);   // the tabs keep sharp corners, so they fill the slots
    difference() {
        union() {
            difference() { offset(r = -0.7) offset(r = 1.4) offset(r = -0.7) whole(); ends(); }
            intersection() { whole(); ends(); }
        }
        softened(0.5) polygon([[0, 0], [8.2, -6.88], [8.2, -14.4], [5.4, -17.2], [-5.4, -17.2], [-8.2, -14.4], [-8.2, -6.88]]);
        for (s = [-1, 1]) translate([4.3 * s, 11.6]) circle(d = 2.8);
    }
}
// The pad touches the moon close to the ridge, where rubbing hardly turns the scale
module bat(padded = true) { linear_extrude(bat_t) bat_plan(); if (padded) translate([0, 3.6, bat_t - eps]) cylinder(d1 = 5, d2 = 4, h = pad + eps); }

/* A rib in a joint, so that nothing needs glue: it stands on the plane x = 0, points along x and runs l up z. Its tip bites
   `squeeze` into the part across the gap and it fades out at both ends, where that part starts to go in. */
module rib(l, across = gap, fade = 0.8) if (squeeze > -gap) let(out = across + squeeze, foot = 0.2)
    hull() { translate([-foot, -0.8, 0]) cube([foot + eps, 1.6, l]); translate([-foot, -0.3, fade]) cube([foot + out, 0.6, l - 2 * fade]); }

/* A cup, z = 0 at its underside */
module cup() { cup_body(); for (s = [-1, 1]) translate([0, s * (bat_y + bat_t / 2), 0]) {
    for (x = [-4, 4], t = [-1, 1]) translate([x, t * (bat_t / 2 + gap), 0]) rotate(-90 * t) rib(cup_floor, fade = 0.6);
    for (t = [-1, 1]) translate([t * (6 + gap), 0, 0]) rotate(t > 0 ? 180 : 0) rib(cup_floor, fade = 0.6);
} }
module cup_body() difference() {
    linear_extrude(cup_floor + lip) box([lane + 2 * wall, row + 2 * wall], 4);
    translate([0, 0, cup_floor]) linear_extrude(lip + 1) box([lane, row], 3);
    translate([0, 0, cup_floor + lip - 0.8]) hull() { linear_extrude(eps) box([lane, row], 3); translate([0, 0, 0.8]) linear_extrude(eps) box([lane + 1.6, row + 1.6], 3.8); }
    for (s = [-1, 1]) translate([0, s * (bat_y + bat_t / 2), -1]) linear_extrude(cup_floor + 2) box([12 + 2 * gap, bat_t + 2 * gap]);
}

/* The moon and the bar with the ridge, both in the plane of x and z */
bar_w = 7; bar_top = bar_w / 2 / tan(30);
module bar_plan(more = 0) polygon([[-bar_w / 2 - more, -bar_top - 5 - more], [bar_w / 2 + more, -bar_top - 5 - more], [bar_w / 2 + more, -bar_top + 0.58 * more], [0, 2 * more], [-bar_w / 2 - more, -bar_top + 0.58 * more]]);
bar_l = 2 * (bat_y + bat_t + 3);
module bar() linear_extrude(bar_l) bar_plan();
module moon_plan(more = 0) difference() { translate([0, moon_z]) circle(r = moon_r + more, $fn = 160); translate([0, seat - 20]) box([100, 40]); }
craters = [[-24, 54, 15], [25, 58, 10], [-31, 33, 8], [30, 38, 14], [-8, 69, 8], [13, 66, 6], [-14, 27, 11], [17, 24, 8]];
module moon() { moon_body(); translate([0, ridge_z - bar_top, 0]) {
    for (s = [-1, 1]) translate([s * (bar_w / 2 + gap), -2.5, 0]) rotate(s > 0 ? 180 : 0) rib(moon_t);
    for (x = [-1.8, 1.8]) translate([x, -5 - gap, 0]) rotate(90) rib(moon_t);
} }
module moon_body() difference() {
    intersection() {
        translate([0, moon_z]) hull() { translate([0, 0, 0.8]) cylinder(r = moon_r, h = moon_t - 1.6, $fn = 160); cylinder(r = moon_r - 0.8, h = moon_t, $fn = 160); }
        translate([-60, seat, -1]) cube([120, 100, moon_t + 2]);
    }
    for (c = craters, z = [-1, moon_t - 0.6]) translate([c[0], c[1], z]) cylinder(d = c[2], h = z < 0 ? 1.6 : 2);
    translate([0, ridge_z, -1]) linear_extrude(moon_t + 2) bar_plan(gap);
}

/* A moth is the prize of a round */
moth_half = [[[0, 5.4]], [[1.4, 5.2]], [[6.4, 9.4], [13, 8.6]], [[12.6, 2.6], [8.4, -0.6]], [[9.4, -5.2], [6, -8]], [[3, -7.4], [1.5, -4.4]], [[0, -6.4]]];
module moth_plan() both_sides() polygon(outline(moth_half));
module moth_spots(more = 0) for (s = [-1, 1]) { translate([8.6 * s, 5, 2.4 - inlay]) cylinder(d = 3.4, h = inlay + more); translate([5.4 * s, -4, 2.4 - inlay]) cylinder(d = 2.4, h = inlay + more); }
module moth() difference() { linear_extrude(2.4) moth_plan(); moth_spots(1); }
module moth_bed(depth) translate([0, 0, -depth]) linear_extrude(depth + 1) offset(r = 0.4) moth_plan();

/* The forest floor: a hill for the moon and four spruces. A cup has landed when it lies on two of them, so their height
   sets the tilt, and with it how small a difference counts. */
tree_x = arm - 0.5; tree_y = 19.5; tip = 1.9;
tree_top = ridge_z + (cup_z - cup_floor) / cos(tilt) - tree_x * tan(tilt) - tip / cos(tilt) + tip;
module floor_mark(more = 0) translate([0, 0, -more]) mirror([0, 1, 0]) linear_extrude(inlay + more) khe_mark(29, 1);
module ground() { ground_body(); for (x = [-25, -9, 9, 25], t = [-1, 1]) translate([x, t * (moon_t / 2 + gap), seat - 0.2]) rotate(-90 * t) rib(10.2, fade = 1.5); }
module ground_body() difference() {
    union() {
        linear_extrude(2) box([180, 68], 24);
        translate([0, 0, 2 - eps]) hull() { linear_extrude(eps) box([180, 68], 24); translate([0, 0, 1]) linear_extrude(eps) box([178, 66], 23); }
        translate([0, 0, 2]) tapered(11, 11 * tan(32)) box([108, 26], 12);
        for (x = [-tree_x, tree_x], y = [-tree_y, tree_y]) translate([x, y, 2]) hull() { cylinder(r = 7.5, h = eps); translate([0, 0, tree_top - 2 - tip]) rotate_extrude() intersection() { translate([0.3, 0]) circle(r = tip); translate([0, -5]) square(10); } }
    }
    translate([0, moon_t / 2 + gap, 0]) rotate([90, 0, 0]) linear_extrude(moon_t + 2 * gap) moon_plan(0.2);
    moths_in() translate([0, 0, 0.8]) moth_bed(0.8);
    floor_mark(eps);
}

/* A rack: seven stones lean back on it, numbers toward their owner, and a mountain ridge hides them from the other side */
lean = 15; rack_l = 7 * (side + 0.6) + 5;
rack_a = [22, 7.4]; rack_b = rack_a + (high + 0.5) * [cos(lean), -sin(lean)];
function back(h, d = 0) = rack_b + h * [sin(lean), cos(lean)] + d * [cos(lean), -sin(lean)];
hills = [[-78.1, 0], [78.1, 0], [78.1, 22], [68.1, 25], [56.1, 30], [44.1, 26], [28.1, 33], [12.1, 26.5], [4, 29], [-9, 37], [-24, 28], [-37, 32], [-52, 25], [-64, 29], [-78.1, 22]];
module across(length) rotate([90, 0, 90]) translate([0, 0, -length / 2]) linear_extrude(length) children();
module rack() difference() {
    intersection() {
        union() {
            across(rack_l) polygon([[0, 0], [0, 3], [rack_a[0] - 1, 3], rack_a, rack_b, back(1.5, 0.02), back(1.5, 1.98), back(1.4, 1.98), [48, 0]]);   // the ridge below is the rest of the wall
            for (s = [-1, 1]) translate([s * (rack_l / 2 - 0.9), 0, 0]) across(1.8) polygon([rack_a - [0, 0.5], back(-0.5, 0.5), back(13, 0.5), rack_a + 13 * [sin(lean), cos(lean)]]);
            multmatrix([[-1, 0, 0, 0], [0, sin(lean), cos(lean), back(0, 2)[0]], [0, cos(lean), -sin(lean), back(0, 2)[1]], [0, 0, 0, 1]])
                translate([0, 0, -2]) linear_extrude(2) intersection() { softened(1.5) polygon(hills); translate([0, 31.2]) box([400, 60]); }
        }
        linear_extrude(60) { translate([0, 40]) box([rack_l, 68]); hull() for (s = [-1, 1]) translate([s * (rack_l / 2 - 6), 6]) circle(r = 6); }
    }
    for (x = [-44, 0, 44]) translate([x, 10, 3]) moth_bed(1);
}

/* Stones. They look and measure the same; a closed hollow sets the weight, so that each number weighs as much more than
   the one before and a cup of stones is worth the sum of its numbers. */
function rounded(a, r) = a * a - (4 - PI) * r * r;
seed = 27;        // even stone 9 has a tiny hollow
unit = (rounded(side, corner) * high - 0.64 * (4 * side - (8 - 2 * PI) * corner) - seed) / 9;
// mm3 added to each hollow, 3 to 9: a slicer fills small rings and roofs unevenly, and this evens the printed weights out
trim = [-85, -73, -88, -50, -22, 42, 0];
function layers(v) = round(v / 0.2) * 0.2;
function hollow_v(w, tall, roof) = let(top = w - 2 * roof, r = min(2.5, 0.45 * top)) rounded(w, r) * (tall - roof) + roof * (w * w + w * top + top * top) / 3 - (4 - PI) * r * r * roof;
function free_tall(w) = min(high - 2.4, 0.84 * w);
function free_roof(w) = max(1, (w - 14) / 2);     // the roof closes at 45 degrees and leaves at most about 14 mm to bridge
function find(f, v, lo = 2.5, hi = 40, i = 0) = i == 50 ? lo : let(m = (lo + hi) / 2) f(m) < v ? find(f, v, m, hi, i + 1) : find(f, v, lo, m, i + 1);
// [side, height, height of the roof, corner, bottom]; the heights are whole layers
function hollow(k) = let(v = (9 - k) * unit + seed + trim[k - 3], w0 = find(function (w) hollow_v(w, free_tall(w), free_roof(w)), v), tall = layers(free_tall(w0)), roof = layers(free_roof(w0)),
    w = find(function (w) hollow_v(w, tall, roof), v)) [w, tall, roof, min(2.5, 0.45 * (w - 2 * roof)), max(1.2, layers((high - tall) / 2))];
module inside(k) let(h = hollow(k)) translate([0, 0, h[4]]) {
    linear_extrude(h[1] - h[2] + eps) box([h[0], h[0]], h[3]);
    translate([0, 0, h[1] - h[2]]) hull() { linear_extrude(eps) box([h[0], h[0]], h[3]); translate([0, 0, h[2] - eps]) linear_extrude(eps) box([h[0] - 2 * h[2], h[0] - 2 * h[2]], h[3]); }
}
module moon_sign() difference() { circle(r = 6.6); translate([3.4, 1.6]) circle(r = 5.6); }
module star_sign() offset(r = 0.6) offset(delta = -0.6) polygon([for (i = [0 : 9]) (i % 2 == 0 ? 7.4 : 3.5) * [sin(36 * i), cos(36 * i)]]);
module sign(star, more = 0) translate([0, 0, high - inlay]) linear_extrude(inlay + more) if (star) star_sign(); else moon_sign();
module number(k, more = 0) translate([0, 0, -more]) mirror([0, 1, 0]) linear_extrude(inlay + more) {
    translate([0, -5.5]) offset(r = 0.08) text(str(k), size = 11 / cap, font = F, halign = "center");
    if (k == 6 || k == 9) translate([0, -7.6]) box([8, 1.4]);
}
module block() { hull() { linear_extrude(high) box([side - 1.6, side - 1.6], corner - 0.8); translate([0, 0, 0.8]) linear_extrude(high - 1.6) box([side, side], corner); } }
module stone(k, star) difference() { block(); inside(k); sign(star, 1); number(k, 1); }
module ink(k, star) { sign(star); number(k); }

/* The four plates, a corner at 0, 0 */
module at_stones(star) for (k = stones) translate([26 * (k - 3) + side / 2, 26 * (star ? 1 : 0) + side / 2, 0]) { $k = k; children(); }
module at_moths() for (i = [0 : 4]) translate([32 * i + 13.5, 54 + 9.75, 2.4]) rotate([180, 0, 0]) children();
module stones_white() { for (star = [false, true]) at_stones(star) stone($k, star); at_moths() moth(); }
module stones_black() at_stones(false) ink($k, false);
module stones_blue() { at_stones(true) ink($k, true); at_moths() moth_spots(); }
module bats() {
    for (i = [0, 1]) { translate([88, 63 * i + 28, 0]) bat(); translate([-14 + 104 * i + row / 2 + wall, 126 + lane / 2 + wall, 0]) rotate(90) cup(); }
}
module forest_blue() {
    translate([90, 34, 0]) ground();
    for (i = [0, 1]) translate([rack_l / 2, 80 + 64 * i, 0]) rack();
    translate([172 + bar_w / 2, 110 + bar_top + 5, 0]) bar();
}
module forest_black() translate([90, 34, 0]) floor_mark();
module moon_plate() translate([moon_r, -seat, 0]) moon();

/* The game set up: my rack in front, the other player's behind */
module upright() rotate([90, 0, 0]) children();                // the plane of x and z
module swing(t = 0) translate([0, 0, ridge_z]) rotate([0, t, 0]) children();
module frame_bats(padded = true) for (a = [0, 180]) rotate(a) translate([0, bat_y + bat_t, 0]) upright() bat(padded);   // both pads face the moon
module frame_cups() for (s = [-1, 1]) translate([s * arm, 0, cup_z - cup_floor]) cup();
module at_racks(which = [0, 1]) for (i = which) rotate(180 * i) translate([0, -122, 0]) children();
module in_rack(k) translate([(k - 6) * (side + 0.6), rack_a[0] + 0.25 * cos(lean) + side / 2 * sin(lean), rack_a[1] - 0.25 * sin(lean) + side / 2 * cos(lean)]) rotate([-90 - lean, 0, 0]) children();
module bar_in() translate([0, bar_l / 2, ridge_z]) upright() bar();
module moon_in() translate([0, moon_t / 2, 0]) upright() moon();
module moths_in() { translate([0, -22.6, 2.2]) children(); translate([0, 23.4, 2.2]) rotate(180) children(); }
module placed(part) {
    if (part == "ground") ground();
    if (part == "mark") floor_mark();
    if (part == "moon") moon_in();
    if (part == "bar") bar_in();
    if (part == "bats") swing() frame_bats();
    if (part == "cups") swing() frame_cups();
    if (part == "my-rack") at_racks([0]) rack();
    if (part == "other-rack") at_racks([1]) rack();
    if (part == "my-stones") at_racks([0]) for (k = stones) in_rack(k) stone(k, false);
    if (part == "my-ink") at_racks([0]) for (k = stones) in_rack(k) ink(k, false);
    if (part == "other-stones") at_racks([1]) for (k = stones) in_rack(k) stone(k, true);
    if (part == "other-ink") at_racks([1]) for (k = stones) in_rack(k) ink(k, true);
    if (part == "moths") moths_in() moth();
    if (part == "spots") moths_in() moth_spots();
}
// Each shape once, at its own origin, for the game on the page (scripts/game_shapes.py)
module shape(part) {
    if (part == "bat") translate([0, bat_t / 2, 0]) upright() bat();
    if (part == "cup") cup();
    if (part == "bar") translate([0, bar_l / 2, 0]) upright() bar();
    if (part == "moon") moon_in();
    if (part == "ground") ground();
    if (part == "rack") rack();
    if (part == "moth") moth();
    if (part == "spots") moth_spots();
    if (part == "number") number(n);
    if (part == "moon-sign") sign(false);
    if (part == "star-sign") sign(true);
}

/* Probes: what two things have in common */
module probe(name) {
    if (name == "moon-in-hill") intersection() { ground(); translate([slip, 0, slip]) moon_in(); }
    if (name == "bar-in-moon") intersection() { moon_in(); translate([slip, 0, 0]) bar_in(); }
    if (name == "bar-in-bats") intersection() { swing(tilt * slip) frame_bats(); translate([0, 0, -0.2]) bar_in(); }   // the notch is rounded, so a bat rests 0.15 mm higher
    if (name == "tips-in-cups") intersection() { frame_bats(); translate([slip, 0, 0]) frame_cups(); }
    if (name == "landed") intersection() { swing(tilt * slip) frame_cups(); ground(); }
    if (name == "off-the-moon") intersection() { translate([0, slip, 0]) swing(tilt) frame_bats(); moon_in(); }
    if (name == "swings-free") intersection() { swing(tilt * slip) { frame_bats(); frame_cups(); } union() { moon_in(); ground(); } }
    if (name == "stones-in-cup") intersection() { cup(); for (i = [0 : 3]) translate([slip, (i - 1.5) * side, cup_floor + 0.02]) block(); }
    if (name == "stones-in-rack") intersection() { rack(); translate([slip, 0, 0]) for (k = stones) in_rack(k) translate([0, 0, 0.02]) block(); }
    if (name == "moth-in-beds") intersection() { union() { ground(); translate([0, -100, 0]) rack(); } union() { translate([slip, 0, 0.02]) moths_in() linear_extrude(2) moth_plan(); translate([slip, -90, 2.02]) linear_extrude(2) moth_plan(); } }
    if (name == "colours-apart") { intersection() { stones_white(); union() { stones_black(); stones_blue(); } } intersection() { forest_blue(); forest_black(); } }
}

if (mode == "game") for (part = ["ground", "moon", "bar", "bats", "cups", "my-rack", "other-rack", "my-stones", "other-stones", "moths"]) placed(part);
if (mode == "stones-white") stones_white();
if (mode == "stones-black") stones_black();
if (mode == "stones-blue") stones_blue();
if (mode == "stones") { stones_white(); stones_black(); stones_blue(); }
if (mode == "bats") bats();
if (mode == "forest-blue") forest_blue();
if (mode == "forest-black") forest_black();
if (mode == "forest") { forest_blue(); forest_black(); }
if (mode == "moon") moon_plate();
if (mode == "placed") placed(what);
if (mode == "shape") shape(what);
if (mode == "probe") probe(what);
