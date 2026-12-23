// Over the Edge (Üle panga): seven planks, a limestone cliff that is also their box, and a lighthouse to get as far
// over the sea as a card asks. x runs out over the sea, the edge is at x = 0, z = 0 is under the sea's plate.
include <rock.scad>
use <../khe-calendar/khe-cube.scad>
use <../../fonts/FamiljenGrotesk-SemiBold.ttf>

/* [Planks] */
// Play of a tooth in its groove, on each side, mm
play = 0.25;

/* [Fit] */
// How far the ribs on the pines' pegs and on the waterfall bite into their sockets, mm: more holds tighter, less goes in easier
squeeze = 0.08;

/* [Hidden] */
mode = "game";
n = 5;
cell = 10;
lengths = [3, 4, 5, 6, 7, 8, 9];
plank_w = 20;
plank_h = 8;
tooth_w = 4.4;   // at its foot; the flanks rise at 45 degrees, so a tooth stops sliding and lets go when a plank tips
tooth_l = 12.4;
tooth_h = 1.2;
spare = 0.4;     // a groove is this much deeper than a tooth is high, so the flat faces carry
inlay = 0.6;     // depth of the numbers, the marks and the cube
sea_h = 4;
rock_h = 34;
floor_h = 2.4;
lid_h = 4.4;
lid_z = sea_h + rock_h;
top_z = lid_z + lid_h;
fall_x = -76;
pines = [[-105, 19, 18], [-94, 22, 13], [-46, 21, 16], [-106, -19, 14]];  // where each stands on the lid, and its height
lid_pegs = [[-110, -24.8], [-110, 24.8], [-8, -24.8], [-8, 24.8]];
sea_pegs = [[-108, -24], [-108, 24], [-10, -24], [-10, 24]];
tower_h = 36;
eps = 0.01;
$fn = 48;

F = "Familjen Grotesk:style=SemiBold";
assert(fontmetrics(font = F).font.family == "Familjen Grotesk", "the font did not load");
cap = textmetrics("8", size = 10, font = F).size[1] / 10;
// A little bolder than the font, so that a digit is two lines of the nozzle wide
module digit(k, high) offset(r = 0.08) text(str(k), size = high / cap, font = F, halign = "center");

/* Shapes */
module box(size, centre = [0, 0]) translate(centre) square(size, center = true);
// Extrudes a convex outline to height h while each side moves in by `inset`
module tapered(h, inset) hull() {
    linear_extrude(eps) children();
    translate([0, 0, h - eps]) linear_extrude(eps) offset(delta = -inset) children();
}
// Joins two outlines with as many corners
module loft(z0, z1, low, high) let(k = len(low)) polyhedron(
    [for (p = low) [p[0], p[1], z0], for (p = high) [p[0], p[1], z1]],
    [[for (i = [0 : k - 1]) i], [for (i = [k - 1 : -1 : 0]) k + i], for (i = [0 : k - 1]) let(j = (i + 1) % k) each [[i, k + i, k + j], [i, k + j, j]]]);
module line(points, width) for (i = [0 : len(points) - 2]) hull() for (p = [points[i], points[i + 1]]) translate(p) circle(d = width, $fn = 24);
// A smooth curve through the points (Catmull-Rom)
function curve(p, closed, steps = 8) = let(k = len(p), at = function (i) p[closed ? (i + k) % k : max(0, min(k - 1, i))]) [
    for (i = [0 : k - (closed ? 1 : 2)], s = [0 : steps - 1]) let(t = s / steps, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2))
        (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t) / 2,
    if (!closed) p[k - 1]];

// Stands on the face at z = 0, a hair into it
module tooth() { tapered(tooth_h, tooth_h) box([tooth_w, tooth_l]); translate([0, 0, -eps]) linear_extrude(2 * eps) box([tooth_w - 0.1, tooth_l - 0.1]); }
module groove() let(deep = tooth_h + spare) translate([0, 0, -eps]) tapered(deep + eps, deep) box([tooth_w + 2 * play, tooth_l + 0.8]);

/* A plank of k cells, x from 0. Solid, so its weight goes with its length as the tasks assume. */
module number_plan(k) translate([cell * floor((k - 1) / 2) + cell / 2, 1.6]) digit(k, 4.8);
module plank_number(k, more = 0) for (side = [0, 1])
    translate([side * k * cell, 0, 0]) rotate(side * 180)
        translate([side * (k * cell - 2 * (cell * floor((k - 1) / 2) + cell / 2)), -plank_w / 2 - more, 0])
            rotate([90, 0, 0]) mirror([0, 0, 1]) linear_extrude(inlay + more) number_plan(k);
module plank(k) difference() {
    union() {
        // The bevel is on the long sides only, off the ends that carry the tower
        hull() for (b = [[0, 0.8], [0.8, 0]])
            translate([b[0] / 2, -(plank_w - b[1]) / 2, b[0] / 2]) cube([k * cell - b[0], plank_w - b[1], plank_h - b[0]]);
        for (i = [0 : k - 1]) translate([cell * i + cell / 2, 0, plank_h]) tooth();
    }
    for (i = [0 : k - 1]) translate([cell * i + cell / 2, 0, 0]) groove();
    // Centimetre marks on both sides
    for (i = [1 : k - 1], side = [-1, 1]) translate([cell * i, side * plank_w / 2, plank_h / 2]) cube([0.8, 2 * inlay, plank_h - 2], center = true);
    plank_number(k, eps);
}

/* The lighthouse weighs as much as 2 cm of plank */
module turned(points) rotate_extrude($fn = 96) polygon(points);
function tower_r(z) = 4.8 - 0.9 * (z - 4) / tower_h;
module lighthouse_black(more = 0) {
    turned([[0, 18], [tower_r(18) + more, 18], [tower_r(26) + more, 26], [0, 26]]);
    turned([[0, 40], [3.9, 40], [4.8, 41], [4.8, 42.4], [0, 42.4]]);
    turned([[0, 47.4], [3.2, 47.4], [4.2, 48.4], [2.6, 50.6], [0.9, 51.8], [0.9, 53.4], [0, 53.4]]);
}
module lighthouse_white() difference() {
    union() {
        linear_extrude(4) offset(r = 1.6) box([9.6 - 3.2, 16 - 3.2]);
        turned([[0, 3], [4.8, 3], [4.8, 4], [3.9, 4 + tower_h], [3.2, 4 + tower_h], [3.2, 11.4 + tower_h], [0, 11.4 + tower_h]]);
    }
    groove();
    lighthouse_black(eps);
}
module lighthouse() { lighthouse_white(); lighthouse_black(); }

/* The cliff, z = 0 at its foot */
module cliff() difference() {
    union() {
        for (b = beds) loft(b[0], b[1], b[2], b[3]);
        // Fallen blocks at the foot
        for (block = [[[-58, -31.5], [-51, -32.4], [-47, -30], [-48, -25], [-57, -25]], [[-45, -30.4], [-41, -31.4], [-37.5, -29.6], [-38, -25], [-45, -25]],
                      [[-99, -30.6], [-94, -31.8], [-90, -29.6], [-91, -25], [-99, -25]], [[-120, 4], [-119.4, 9], [-114, 11], [-114, 2]]])
            tapered(3.4, 3.4 * tan(22)) polygon(block);
        for (p = lid_pegs) translate([p[0], p[1], rock_h - eps]) cylinder(d1 = 3.6, d2 = 3.6 - 4.8 * tan(6), h = 2.4 + eps);
    }
    translate([0, 0, floor_h]) linear_extrude(rock_h) offset(r = 2) box([99, 39], [-58.5, 0]);
    translate([0, 0, -1]) linear_extrude(rock_h + 8) box([9.2, 12], [fall_x, -31]);
    for (p = sea_pegs) translate([p[0], p[1], -eps]) cylinder(d = 3.2, h = 2.4);
}

/* The lid is the topmost bed and the ground the tower stands on, z = 0 at its underside */
module lid_cube(more = 0) translate([-50, 0, -more]) mirror([0, 1, 0]) linear_extrude(inlay + more) khe_cube(30, 1);
module lid() difference() {
    union() {
        loft(0, lid_h, lid_low, lid_high);
        for (i = [0 : 9]) translate([-cell * i - cell / 2, 0, lid_h]) tooth();
    }
    translate([0, 0, lid_h - 0.4]) linear_extrude(1) for (crack = [
        [[-20, 34], [-22, 24], [-31, 19], [-33, 11.6]], [[-31, 19], [-58, 15.5], [-66, 34]], [[-58, 15.5], [-84, 13], [-83, 34]],
        [[-28, -34], [-30, -21], [-40, -15], [-41, -11.6]], [[-30, -21], [-12, -16], [-9, -34]], [[-40, -15], [-62, -18], [-64, -34]],
        [[-90, -34], [-92, -20], [-88, -12]]]) line(crack, 0.8);
    translate([0, 0, -1]) linear_extrude(lid_h + 2) box([9.4, 12], [fall_x, -27.6]);
    for (p = lid_pegs) translate([p[0], p[1], -eps]) cylinder(d = 4.2, h = 2.8);
    for (p = pines) translate([p[0], p[1], lid_h - 2.4]) cylinder(d = 3.6, h = 3);
    lid_cube(eps);
}

/* A pine of height h; no neck is under 2.2 mm, so its tip survives handling */
module pine(h) { pine_body(h); if (squeeze > 0) for (a = [0, 120, 240]) rotate(a) hull() {   // ribs, so that it needs no glue
    translate([0, -0.8, -2.2]) cube([1.5, 1.6, 2.2]);
    translate([0, -0.3, -1.6]) cube([1.8 + squeeze, 0.6, 1]);
} }
module pine_body(h) let(a = 0.22 * h, b = 0.5 * h, c = 0.74 * h)
    turned([[0, -2.2], [1.6, -2.2], [1.6, a - 2.6], [4.2, a], [2, b - 1.6], [3.6, b], [1.7, c - 1.2], [2.9, c], [1.1, h], [0, h]]);

/* The waterfall: four strands, [x, width, profile in y and z]; its lip hooks over the box wall and fills the lid's notch */
strands = [
    [-80.4, 2.4, [[-28.1, 38.4], [-29.7, 37.6], [-30.5, 36], [-30.7, 24], [-31.5, 22], [-31.7, 6], [-33.1, 3], [-34.3, 0]]],
    [-78, 1.8, [[-27.5, 38.4], [-29.1, 37.6], [-29.9, 36], [-30.1, 17], [-30.9, 15], [-31.1, 8], [-32.5, 5], [-33.7, 0]]],
    [-76.2, 2.8, [[-28, 38.4], [-29.6, 37.6], [-30.4, 36], [-30.6, 29], [-31.4, 27], [-31.6, 5.4], [-33, 2.4], [-34.2, 0]]],
    [-73.4, 1.8, [[-27.6, 38.4], [-29.2, 37.6], [-30, 36], [-30.2, 12], [-31, 10], [-31.2, 7], [-32.6, 4], [-33.8, 0]]],
];
module waterfall() { waterfall_body(); if (squeeze > 0) hull() {   // a rib on the side that is up in the print takes up the play of the groove
    translate([-72, -27.1, 4]) cube([0.4, 1.6, 29]);
    translate([-72, -26.6, 6]) cube([0.8 + squeeze, 0.6, 25]);
} }
module waterfall_body() for (i = [0 : 3]) let(s = strands[i])
    translate([s[0], 0, 0]) rotate([90, 0, 90]) linear_extrude(s[1] + (i < 3 ? eps : 0))
        polygon([[-21.8, 34], [-21.8, 38.4], each s[2], [-25.1, 0], [-25.1, 34]]);

/* The sea: one plate under everything, its open water the ruler */
module sea_plan(inset = 0) offset(r = 9 - inset) box([212 - 18, 76 - 18], [-18, -2]);
module sea_white(more = 0) translate([0, 0, sea_h - inlay]) linear_extrude(inlay + more) {
    difference() { polygon(curve(surf, true)); box([104, 52], [-59, 0]); }
    for (i = [1 : 8]) { box([0.9, 48], [cell * i, -1]); translate([cell * i, -35]) digit(i, 6); }
}
module sea() difference() {
    union() {
        hull() for (s = [[0, 0.4], [0.4, 0], [sea_h - 1, 0], [sea_h - eps, 1]]) translate([0, 0, s[0]]) linear_extrude(eps) sea_plan(s[1]);
        for (p = sea_pegs) translate([p[0], p[1], sea_h - eps]) cylinder(d = 2.8, h = 2 + eps);
        translate([0, 0, sea_h - eps]) linear_extrude(0.4 + eps) for (p = [[15, 15], [25, 3], [35, 19], [45, -9], [55, 11], [65, -3], [75, 17], [35, -17], [15, -11],
            [65, 22], [55, -19], [75, -13], [25, 29], [48, 30], [70, 31], [4, 31]])
            translate(p) line(curve([[-3.4, -0.5], [-1.7, 0.6], [0, -0.4], [1.7, 0.6], [3.4, -0.5]], false), 0.9);
    }
    sea_white(1);
}

/* On the bed */
module plank_row(which) for (i = [0 : 6]) translate([24 * i, 0, plank_w / 2]) multmatrix([[0, 0, 1, 0], [1, 0, 0, 0], [0, 1, 0, 0]])
    if (which == "blue") plank(lengths[i]); else plank_number(lengths[i]);
module fall_on_bed() translate([24 * 7 + 4, 0, 80.4]) multmatrix([[0, 1, 0, 34.3], [0, 0, 1, 0], [1, 0, 0, 0]]) waterfall();
module lighthouse_spot() translate([-59, 48, 0]) children();
module pine_row() for (i = [0 : 3]) translate([24 * i, 0, 2.2]) pine(pines[i][2]);

/* In place: a tower that stands, 4, 7, 9 and 8 from the bottom up, and three planks left in the box */
tower = [[4, -30], [7, -60], [9, -60], [8, -20]];
module on_tower(i) translate([tower[i][1], 0, top_z + plank_h * i]) children();
in_box = [[3, -49.6], [5, -109.6], [6, -109.6]];
module boxed(i) translate([in_box[i][1], i == 1 ? -10.6 : 10.6, sea_h + floor_h + eps]) children();

item = 0;
slip = 0;
module placed(what) {
    if (what == "sea") sea();
    if (what == "sea-white") sea_white();
    if (what == "cliff") translate([0, 0, sea_h]) cliff();
    if (what == "waterfall") translate([0, 0, sea_h]) waterfall();
    if (what == "lid") translate([0, 0, lid_z]) lid();
    if (what == "lid-cube") translate([0, 0, lid_z]) lid_cube();
    if (what == "pines") for (p = pines) translate([p[0], p[1], top_z]) pine(p[2]);
    if (what == "plank") on_tower(item) plank(tower[item][0]);
    if (what == "number") on_tower(item) plank_number(tower[item][0]);
    if (what == "spare-planks") for (i = [0 : 2]) boxed(i) plank(in_box[i][0]);
    if (what == "spare-numbers") for (i = [0 : 2]) boxed(i) plank_number(in_box[i][0]);
    if (what == "lighthouse") translate([55, 0, top_z + 4 * plank_h]) lighthouse_white();
    if (what == "lighthouse-black") translate([55, 0, top_z + 4 * plank_h]) lighthouse_black();
}
what = "sea";

// The planks and the lighthouse put away in the closed box: [length, x, y, layer]
stow = [[8, -109.6, 10.6, 0], [9, -109.6, -10.6, 0], [6, -109.6, 10.6, 1], [3, -49.6, 10.6, 1], [5, -109.6, -10.6, 1], [4, -59.6, -10.6, 1], [7, -109.6, -10.6, 2]];
module stowed(i) if (i == 7) translate([-109, 10.6, sea_h + floor_h + 22 + eps]) rotate([0, 90, 0]) lighthouse();
    else translate([stow[i][1], stow[i][2], sea_h + floor_h + plank_h * stow[i][3] + eps]) plank(stow[i][0]);

if (mode == "planks-blue") { plank_row("blue"); fall_on_bed(); }
else if (mode == "planks-white") plank_row("white");
else if (mode == "planks") { plank_row("blue"); plank_row("white"); fall_on_bed(); }
else if (mode == "lid-white") { lid(); lighthouse_spot() lighthouse_white(); }
else if (mode == "lid-black") { lid_cube(); lighthouse_spot() lighthouse_black(); }
else if (mode == "lid") { lid(); lid_cube(); lighthouse_spot() lighthouse(); }
else if (mode == "cliff") cliff();
else if (mode == "sea-blue") sea();
else if (mode == "sea-white") sea_white();
else if (mode == "sea") { sea(); sea_white(); }
else if (mode == "pines") pine_row();
else if (mode == "placed") placed(what);
// Probes: `slip` mm is how far the upper one has slid
else if (mode == "stacked") intersection() { plank(5); translate([10 + slip, 0, plank_h]) plank(5); }
else if (mode == "on-the-lid") intersection() { lid(); translate([-20 + slip, 0, lid_h]) plank(5); }
else if (mode == "lighthouse-on") intersection() { plank(5); translate([45 + slip, 0, plank_h]) lighthouse(); }
else if (mode == "closed") intersection() { cliff(); translate([slip, 0, rock_h]) lid(); }
else if (mode == "on-the-sea") intersection() { union() { sea(); sea_white(); } translate([slip, 0, sea_h]) cliff(); }
else if (mode == "waterfall-in") intersection() { union() { cliff(); translate([0, 0, rock_h]) lid(); } waterfall(); }
else if (mode == "pines-in") intersection() { lid(); for (p = pines) translate([p[0], p[1], lid_h]) pine(p[2]); }
else if (mode == "put-away") {
    intersection() { union() { translate([0, 0, sea_h]) cliff(); translate([0, 0, lid_z]) lid(); } for (i = [0 : 7]) stowed(i); }
    for (i = [0 : 6]) intersection() { stowed(i); for (k = [i + 1 : 7]) stowed(k); }
}
// Each plate's colours fill it exactly and do not overlap
else if (mode == "overlap") {
    intersection() { plank(n); plank_number(n); }
    intersection() { lid(); lid_cube(); }
    intersection() { lighthouse_white(); lighthouse_black(); }
    intersection() { sea(); sea_white(); }
}
else for (w = ["sea", "sea-white", "cliff", "waterfall", "lid", "lid-cube", "pines", "spare-planks", "spare-numbers", "lighthouse", "lighthouse-black"]) placed(w);
