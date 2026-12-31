// Windmill (Tuulik): two players put gears on the pegs of a round meadow. A mill that gets joined to the crank turns clockwise for
// one of them and anticlockwise for the other. A gear turns about z at x = y = 0 and rests at z = 0; the grass is a little lower.
// Lengths in mm.
include <layout.scad>
include <meadow.scad>
use <../khe-calendar/khe-mark.scad>
use <../../fonts/FamiljenGrotesk-SemiBold.ttf>

/* [Fit] */
// A peg's diameter, mm. Thin pegs rub less, and rubbing is what makes a long chain of gears hard to turn
peg = 6.4;
// The hole in everything that stands on a peg, mm
hole = 6.8;
// The crank's own peg and the hole for it, mm. It is thicker, since a jammed machine is pushed through it
crank_peg = 10;
crank_hole = 10.4;
// How much thinner a tooth is than the gap it meshes with, mm
slack = 0.28;

/* [Hidden] */
mode = "game";
what = "";
slip = 0;
squeeze = 0.02;                  // how far the ribs in a roof bite into the square
$fn = 40;
fine = $fn >= 40;                // the page draws the shapes with less
eps = 0.01;
module_ = 2.25;
tip = 15.5;                      // where the teeth are cut off, or they would end in a point
grass = -1.2;                    // the board's top
ground = 0.6;                    // the bank round the rim
inlay = 0.4;                     // depth of the road and the daisies
rim = 122.5;
stone_top = 11;                  // the crank's millstone
crank_top = 14;                  // the top of the crank's peg
hub = 8.5; hub_top = 17;         // the wood round its hole, above the stone
boss = 6;                        // the square that carries the sails and the roof
cloth = 0.8; sails_top = roof_foot - tower;
F = "Familjen Grotesk:style=SemiBold";
assert(fontmetrics(font = F).font.family == "Familjen Grotesk", "the font did not load");

function xy(c) = step * [c[0] + c[1] / 2, c[1] * sqrt(3) / 2];
cells = [for (q = [-4 : 4], s = [-4 : 4]) if (abs(q + s) <= 4) [q, s]];
pegs = [for (c = cells) xy(c)];

/* Shapes */
module round_square(a, r) offset(r = r) square(a - 2 * r, center = true);
module octagon(across) rotate(22.5) circle(d = across / cos(22.5), $fn = 8);
module spin(n) for (k = [0 : n - 1]) rotate(360 * k / n) children();
// `children`, convex, h high with its edges bevelled by b at the bottom and by t at the top
module bevelled(h, b = 0, t = 0) hull() {
    translate([0, 0, b]) linear_extrude(h - b - t) children();
    linear_extrude(eps) offset(delta = -b) children();
    translate([0, 0, h - eps]) linear_extrude(eps) offset(delta = -t) children();
}

/* A gear: involute flanks at a pressure angle of 25 degrees, a tooth on +x. An involute moved inwards is the same one turned, so the
   bevelled outline is as exact as the whole one */
pitch_r = module_ * teeth / 2;
base_r = pitch_r * cos(25);
root_r = pitch_r - 1.25 * module_;
function roll(r) = r <= base_r ? 0 : sqrt((r / base_r) ^ 2 - 1);                         // the involute's parameter at radius r, in radians
function inv(r) = roll(r) * 180 / PI - atan(roll(r));                                     // and how far it has turned there, in degrees
half_tooth = 90 / teeth - slack / 2 / pitch_r * 180 / PI;                                 // half a tooth at the pitch circle, in degrees
function outline(d) = let(
    n = fine ? 5 : 2, soft = 0.3, wide = half_tooth + inv(pitch_r) - d / base_r * 180 / PI, end = tip - d - 0.2,
    side = concat([[root_r - d, wide + soft / root_r * 180 / PI], [root_r - d + soft, wide]],
        [for (i = [0 : n]) let(r = base_r + (end - base_r) * i / n) [r, wide - inv(r)]],
        [[tip - d, max(0.3, wide - inv(tip - d) - 0.7)]]))
    [for (k = [0 : teeth - 1]) each concat(
        [for (p = side) p[0] * [cos(360 * k / teeth - p[1]), sin(360 * k / teeth - p[1])]],
        [for (i = [len(side) - 1 : -1 : 0]) let(p = side[i]) p[0] * [cos(360 * k / teeth + p[1]), sin(360 * k / teeth + p[1])]])];
module wheel() let(c = 0.5, rings = [[outline(c), 0], [outline(0), c], [outline(0), thick - c], [outline(c), thick]], n = len(rings[0][0]))
    polyhedron([for (r = rings) for (p = r[0]) [p[0], p[1], r[1]]], concat(
        [[for (i = [0 : n - 1]) i], [for (i = [n - 1 : -1 : 0]) 3 * n + i]],
        [for (k = [0 : 2]) for (i = [0 : n - 1]) let(j = (i + 1) % n) [k * n + i, (k + 1) * n + i, (k + 1) * n + j, k * n + j]]));

/* The hole for the peg: open below, closed by a cone so that nothing has to be bridged */
module bore() rotate_extrude() let(top = peg_top + 0.6, r = hole / 2)
    polygon([[0, -1], [r + 0.5, -1], [r + 0.5, 0], [r, 0.5], [r, top], [0.4, top + r - 0.4], [0, top + r - 0.4]]);

// The crank's hole goes up into the handle, so its cone ends in a small flat before it comes out on top
module crank_bore() rotate_extrude($fn = fine ? 48 : 16) let(top = crank_top + 0.6, r = crank_hole / 2)
    polygon([[0, -1], [r + 0.5, -1], [r + 0.5, 0], [r, 0.5], [r, top], [2, top + r - 2], [0, top + r - 2]]);

module gear() difference() {
    wheel();
    translate([0, 0, thick - 1.2]) linear_extrude(2) difference() {
        circle(9.3); circle(5.9);
        spin(12) translate([8.7, 0]) scale([7.4 / 2, 3.3 / 2]) circle(1, $fn = fine ? 20 : 8);
    }
    translate([0, 0, -1]) cylinder(d = hole, h = thick + 2);
    translate([0, 0, -eps]) cylinder(d1 = hole + 1, d2 = hole, h = 0.5);
}

/* The crank: a millstone no wider than 11 mm above the teeth, or a neighbour would catch on it, and a wooden handle that leans out */
module crank_stone() difference() {
    union() {
        wheel();
        rotate_extrude() polygon([[0, 3], [10, 3], [10, thick - 0.4], [11, thick + 0.6], [11, stone_top - 0.8], [10.2, stone_top], [0, stone_top]]);
    }
    translate([0, 0, stone_top - 0.8]) linear_extrude(2) difference() {
        spin(9) hull() { translate([3.4, 0.6]) circle(0.5, $fn = 8); translate([12, 3.4]) circle(0.5, $fn = 8); }
        translate([-9, -5.5]) square([40, 11]);
        circle(hub);
    }
    crank_bore();
}
module crank_handle() {
    difference() {
        union() {
            translate([0, 0, stone_top]) bevelled(hub_top - stone_top, 0, 1) circle(hub, $fn = fine ? 48 : 16);
            handle_foot();
        }
        crank_bore();
    }
    translate([15.6, 0, 24.6]) hull() {
        linear_extrude(eps) octagon(11);
        translate([0, 0, 15.4]) linear_extrude(eps) octagon(8.2);
        translate([0, 0, 16.4 - eps]) linear_extrude(eps) octagon(6);
    }
}
module handle_foot() rotate([90, 0, 0]) translate([0, 0, -5.5]) bevelled(11, 1.2, 1.2) polygon([[-8, 11], [9.6, 11], [21.4, 22.8], [21.4, 25], [9, 25], [-8, 15]]);

/* A mill: a gear below, a tower above it, and flat sails that turn with it */
module mill_wheel() difference() { wheel(); bore(); }
module tower_openings() let(lean = atan2(3.8, tower - thick)) for (k = [0 : 3]) rotate(90 * k) translate([0, -9, thick]) rotate([90 - lean, 0, 0]) translate([0, 0, -0.8]) linear_extrude(3) {
    if (k % 2 == 0) { translate([-2.2, -0.2]) square([4.4, 5.6]); translate([0, 5.4]) circle(2.2); }
    else translate([-1.3, 3.9]) square([2.6, 3]);
    translate([-1.3, 11.9]) square([2.6, 3]);
}
module mill_tower() difference() {
    union() {
        hull() { translate([0, 0, thick]) linear_extrude(eps) octagon(18); translate([0, 0, tower - eps]) linear_extrude(eps) octagon(10.4); }
        translate([0, 0, tower - eps]) bevelled(7 + eps, 0, 0.6) round_square(boss, 0.8);
    }
    tower_openings();
    bore();
}
module sails_wood() translate([0, 0, cloth]) linear_extrude(sails_top - cloth) difference() {
    union() {
        circle(7.4);
        spin(4) { translate([0, -1.1]) square([20.6, 2.2]); translate([8, 6.1]) square([12.6, 1.2]); for (k = [0 : 3]) translate([8.1 + 11.5 * k / 3, 0]) square([1, 6.8]); }
    }
    round_square(boss + 0.4, 0.6);
}
module sails_cloth() linear_extrude(cloth) difference() {
    union() { circle(7.4); spin(4) translate([6, -1.1]) square([14.6, 8.3]); }
    round_square(boss + 0.7, 0.6);
}

/* The roof of whoever won the mill. Four ribs in it bite the square, its top is round, and the hole closes at 45 degrees */
module roof() difference() {
    union() {
        bevelled(1.6 + eps, 0.4, 0) octagon(14);
        translate([0, 0, 1.6]) hull() { linear_extrude(eps) octagon(14); translate([0, 0, 7.4 - eps]) linear_extrude(eps) octagon(7.4); }
        rotate_extrude() polygon(concat([[0, 8.6], [3.6, 8.6], [3.6, 9.4]], [for (k = [1 : 8]) let(a = 90 * k / 8) [3.6 * cos(a), 9.4 + 3 * sin(a)]]));
    }
    translate([0, 0, -eps]) linear_extrude(4.8 + eps) difference() {
        round_square(boss + 0.4, 0.5);
        for (a = [0 : 90 : 270]) rotate(a) translate([boss / 2 + 0.5 - squeeze, 0]) circle(0.5, $fn = 24);
    }
    translate([0, 0, -eps]) linear_extrude(0.4 + eps) round_square(boss + 1.2, 0.6);
    hull() { translate([0, 0, 4.7]) linear_extrude(eps) square(boss + 0.4, center = true); translate([0, 0, 7.4 - eps]) linear_extrude(eps) square(1, center = true); }
}

/* What grows and stands on the bank, all of it round on top */
module spruce(w, h) let(low = 1.2 + 0.64 * w, tier = (h - 2 - 0.64 * w) / 3, z = low + 3 * tier - 2.3) rotate_extrude($fn = fine ? 24 : 12)
    polygon(concat([[0, 0], [0.36 * w, 0], [0.36 * w, 1.2]],
        [for (k = [0 : 2]) each [[w * (1 - 0.2 * k), low + tier * k], k < 2 ? [w * (0.58 - 0.07 * k), low + tier * (k + 1) - 0.22 * w] : [2.3, z]]],
        [for (a = [18 : 18 : 90]) [2.3 * cos(a), z + 2.3 * sin(a)]]));
// The points of the arc from a through m to b, without a itself
function arc(a, m, b) = let(k = fine ? 7 : 4,
    d = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1])),
    c = [(a * a * (m[1] - b[1]) + m * m * (b[1] - a[1]) + b * b * (a[1] - m[1])) / d, (a * a * (b[0] - m[0]) + m * m * (a[0] - b[0]) + b * b * (m[0] - a[0])) / d],
    r = norm(a - c), from = atan2(a[1] - c[1], a[0] - c[0]), sweep = let(t = atan2(b[1] - c[1], b[0] - c[0]) - from) t - 360 * floor(t / 360))
    [for (i = [1 : k]) c + r * [cos(from + sweep * i / k), sin(from + sweep * i / k)]];
module oak(w, h) rotate_extrude($fn = fine ? 24 : 12) let(a = [0.86 * w, 0.28 * h + 0.52 * w])
    polygon(concat([[0, 0], [0.42 * w, 0], [0.36 * w, 0.28 * h], a], arc(a, [0.8 * w, 0.8 * h], [0, h])));
module stack(w, h) rotate_extrude($fn = fine ? 24 : 12) let(a = [w, 0.36 * h])
    polygon(concat([[0, 0], [0.84 * w, 0], a], arc(a, [0.74 * w, 0.78 * h], [0, h])));
module house(side, t, r, long, wide, wall) let(a = 30 + 60 * side, W = wide / 2, e = 0.9)
    rotate(a) translate([r, t + long / 2, 0]) rotate([90, 0, 0]) linear_extrude(long)
        polygon([[-W, 0], [W, 0], [W, wall], [W + e, wall + e], [0, wall + 2 * e + W], [-W - e, wall + e], [-W, wall]]);
module scenery() translate([0, 0, ground - 0.4]) {
    for (s = spruces) translate([s[0], s[1]]) spruce(s[2], s[3]);
    for (s = oaks) translate([s[0], s[1]]) oak(s[2], s[3]);
    for (s = stacks) translate([s[0], s[1]]) stack(s[2], s[3]);
    for (s = wall_stones) translate([s[0], s[1]]) rotate(s[3]) linear_extrude(s[4]) offset(r = 0.6, $fn = 16) square([1.6, s[2] - 1.2], center = true);
    house(2, 0, 115.2, 19, 6.4, 3.6); house(4, -14, 114.4, 12, 6, 3.4); house(4, 9, 115.4, 9, 5.4, 2.8);
}

/* The board */
module line(points, w) for (i = [1 : len(points) - 1]) hull() for (p = [points[i - 1], points[i]]) translate(p) circle(d = w, $fn = fine ? 20 : 8);
module rings() for (p = pegs) translate(p) circle(d = 12.6, $fn = fine ? 32 : 16);
module road_plan() difference() { union() { line(road_a, 4.6); line(road_b, 4); } rings(); }
round = fine ? 10 : 6;
petal = 1.74;                    // a little over 1.7, since a petal has few sides
module daisy() for (k = [0 : 4]) rotate(72 * k) translate([1.5, 0]) circle(d = petal, $fn = round);
module daisies_plan() for (d = daisies) translate([d[0], d[1]]) rotate(d[3]) scale(d[2]) daisy();
module mark_plan() translate([-52, 0]) {   // read from below
    translate([26.5, 0]) khe_mark(28.5, 1.1, $fn = 12);
    for (line = [["Ei sobi alla 3-aastasele.", -34], ["Väikesed osad, lämbumisoht.", -47]]) translate([-14.5, line[1]]) text(line[0], size = 8.2, font = F, $fn = 12);
}
module inlays(z, h) translate([0, 0, z]) linear_extrude(h) children();
module underside(z, h) translate([0, 0, z]) mirror([0, 1, 0]) linear_extrude(h) mark_plan();
module peg_on(p) translate([p[0], p[1], -0.4]) bevelled(peg_top + 0.4, 0, 0.8) circle(d = peg, $fn = fine ? 32 : 12);
module crank_peg_on() translate([0, 0, -0.4]) bevelled(crank_top + 0.4, 0, 1) circle(d = crank_peg, $fn = fine ? 48 : 16);
module all_pegs() { crank_peg_on(); for (p = pegs) if (norm(p) > 1) peg_on(p); }
around = fine ? 144 : 72;
module meadow() {
    translate([0, 0, base]) bevelled(grass - base, 0.8, 0) circle(rim, $fn = around);
    translate([0, 0, grass - 0.4]) {
        linear_extrude(ground - grass + 0.4) difference() {
            circle(rim - 1.2, $fn = around);
            circle(117.4, $fn = 6);
            for (p = pegs) if (norm(p) > 80) translate(p) circle(step / 2 + module_ + 1.4);
        }
        linear_extrude(0.4 - grass) rings();
    }
}
module board_whole() { meadow(); all_pegs(); scenery(); }
module board_road() inlays(grass - inlay, inlay) road_plan();
module board_daisies() inlays(grass - inlay, inlay) daisies_plan();
module board_mark() underside(base, 0.6);
module board_green() difference() {
    board_whole();
    inlays(grass - inlay, inlay + 0.1) { road_plan(); daisies_plan(); }
    underside(base - 0.1, 0.7);
}


/* What is printed: each colour apart and lying on the bed. The board, the crank, 32 gears, five mills, five sails, three blue roofs and three red */
module on_bed() translate([0, 0, -base]) children();
// The test piece: the crank's peg and the two rings round it, so that a chain of gears can take every turn
near = [for (c = cells) if (max(abs(c[0]), abs(c[1]), abs(c[0] + c[1])) <= 2) xy(c)];
module trial() on_bed() {
    for (p = near) translate([p[0], p[1], base]) bevelled(grass - base, 0.6, 0) circle(d = 15, $fn = 32);
    for (a = near, b = near) if (a[0] * 7 + a[1] < b[0] * 7 + b[1] && norm(a - b) < step + 1)
        translate([0, 0, base]) linear_extrude(grass - base) hull() { translate(a) circle(d = 7); translate(b) circle(d = 7); }
    for (p = near) { translate([p[0], p[1], grass - eps]) cylinder(d = 12.6, h = eps - grass); if (norm(p) > 1) peg_on(p); }
    crank_peg_on();
}

/* A game that red has won with two mills of three: [q, s, 1 for what turns against the crank] */
gears = [[1, 0, 1], [2, 0, 0], [0, -1, 1], [1, -2, 0], [1, -3, 1], [-1, 1, 1], [-2, 2, 0], [4, -2, 0], [-4, 1, 0], [-1, 4, 0], [2, 2, 0]];
mills = [[3, 0, 1], [0, -3, 0], [-3, 2, 1]];
module on(places) for (c = places) translate(concat(xy(c), 0)) rotate(c[2] ? 180 / teeth : 0) children();
module placed(name) on_bed() {
    if (name == "board") board_green();
    if (name == "gears") on(gears) gear();
    if (name == "stone") rotate(240) crank_stone();
    if (name == "handle") rotate(240) crank_handle();
    if (name == "wheels") on(mills) mill_wheel();
    if (name == "towers") on(mills) mill_tower();
    if (name == "sails") on(mills) translate([0, 0, tower]) sails_wood();
    if (name == "cloths") on(mills) translate([0, 0, tower]) sails_cloth();
    if (name == "blue-roof") on([mills[1]]) translate([0, 0, roof_foot]) roof();
    if (name == "red-roofs") on([mills[0], mills[2]]) translate([0, 0, roof_foot]) roof();
}
// Each shape once, at its own origin, for the game on the page (scripts/game_shapes.py)
module shape(name) {
    if (name == "board") { meadow(); scenery(); }
    if (name == "peg") peg_on([0, 0]);
    if (name == "crank-peg") crank_peg_on();
    if (name == "road") board_road();
    if (name == "daisy") inlays(grass - inlay, inlay) daisy();
    if (name == "gear") gear();
    if (name == "stone") crank_stone();
    if (name == "handle") crank_handle();
    if (name == "wheel") mill_wheel();
    if (name == "tower") mill_tower();
    if (name == "sails") sails_wood();
    if (name == "cloth") sails_cloth();
    if (name == "roof") roof();
}

/* Probes: what two things have in common */
turns = [0 : 5 : 25];
module probe(name) {
    if (name == "on-peg") intersection() { peg_on([0, 0]); translate([slip, 0, 0.01]) { gear(); mill_wheel(); mill_tower(); } }
    if (name == "crank-on-peg") intersection() { crank_peg_on(); translate([slip, 0, 0.01]) { crank_stone(); crank_handle(); } }
    if (name == "in-mesh") for (t = turns) intersection() { rotate(t) wheel(); translate([step - slip, 0, 0]) rotate(180 / teeth - t) wheel(); }
    if (name == "past-the-stone") for (t = turns) intersection() { rotate(t) crank_stone(); translate([step - slip, 0, 0]) rotate(180 / teeth - t) wheel(); }
    if (name == "clear-of-the-meadow") intersection() { union() { meadow(); scenery(); } for (p = pegs) translate([p[0], p[1], 0.02]) cylinder(r = tip + slip, h = thick); }
    if (name == "sails-on-square") intersection() { mill_tower(); translate([slip, 0, tower + 0.01]) { sails_wood(); sails_cloth(); } }
    if (name == "roof-on-square") intersection() { mill_tower(); translate([slip, 0, roof_foot + 0.01]) roof(); }
    if (name == "sails-apart") intersection() { cylinder(r = sails_r, h = 1); translate([step * sqrt(3) - slip, 0, 0]) cylinder(r = sails_r, h = 1); }
    if (name == "handle-apart") intersection() { rotate_extrude() translate([0, tower]) square([15.6 + 5.5 / cos(22.5), 16]); translate([step * sqrt(3) - slip, 0, tower]) cylinder(r = sails_r, h = 3); }
    if (name == "colours-apart") {
        intersection() { board_green(); union() { board_road(); board_daisies(); board_mark(); } }
        intersection() { board_road(); board_daisies(); }
        intersection() { crank_stone(); crank_handle(); }
        intersection() { mill_wheel(); mill_tower(); }
        intersection() { sails_wood(); sails_cloth(); }
    }
}
sails_r = norm([20.6, 7.3]);

if (mode == "game") for (name = ["board", "gears", "stone", "handle", "wheels", "towers", "sails", "cloths", "blue-roof", "red-roofs"]) placed(name);
if (mode == "board-green") on_bed() board_green();
if (mode == "board-brown") on_bed() board_road();
if (mode == "board-white") on_bed() board_daisies();
if (mode == "board-black") on_bed() board_mark();
if (mode == "board") on_bed() { board_green(); board_road(); board_daisies(); board_mark(); }
if (mode == "gear") gear();
if (mode == "crank-grey") crank_stone();
if (mode == "crank-brown") crank_handle();
if (mode == "crank") { crank_stone(); crank_handle(); }
if (mode == "mill-brown") mill_wheel();
if (mode == "mill-white") mill_tower();
if (mode == "mill") { mill_wheel(); mill_tower(); }
if (mode == "sails-white") sails_cloth();
if (mode == "sails-brown") sails_wood();
if (mode == "sails") { sails_cloth(); sails_wood(); }
if (mode == "roof") roof();
if (mode == "trial") trial();
if (mode == "placed") placed(what);
if (mode == "shape") shape(what);
if (mode == "probe") probe(what);
