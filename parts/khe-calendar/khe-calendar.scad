// KHE calendar: the KHE cube as a hexagon of 54 triangles that leans on its stand. The days run clockwise in the outer
// ring, the months in the next one and the weekdays round the middle. Nine pieces cover all but one of each.
include <layout.scad>
use <khe-cube.scad>
use <khe-mark.scad>
use <../../fonts/BarlowCondensed-Bold.ttf>

/* [Calendar] */
// The months' and weekdays' language: et or en
language = "et";
// Gap round each piece, mm; two pieces have twice this between them
clearance = 0.15;

/* [Hidden] */
mode = "board-plain";
piece = 0;
part = "blue";  // what the modes "leaning" and "shape" draw
side = 20;       // of one triangle; the letters and the plate of pieces are made for it
floor_h = 1.6;
rim_h = 3;       // above the floor
rim_w = 8;
rim_bevel = 1.6; // on the rim's outer edge, so that every side of the cube has its own shade
inlay_h = 0.4;   // depth of the letters, the lines and the marks
grid_w = 0.5;
cube_w = 1.6;    // the cube's three inner edges
stud_d = 3.2;    // at the triangles' corners; they hold the pieces on the leaning board
stud_h = 1;
dimple_d = 3.8;  // over the studs, on both faces of a piece
dimple_h = 1.2;
piece_h = 4;
piece_r = 0.8;   // a piece's outer corners
bevel = 0.4;     // on both faces of a piece, so either may lie up
label_inset = 0.6;
lean = 30;       // from upright
$fn = 48;

month_names = language == "et"
    ? ["JAAN", "VEEBR", "MÄRTS", "APR", "MAI", "JUUNI", "JUULI", "AUG", "SEPT", "OKT", "NOV", "DETS"]
    : ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
weekday_names = language == "et" ? ["E", "T", "K", "N", "R", "L", "P"] : ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
assert(language == "et" || language == "en", "language is et or en");
month_cap = 2.8;  // capital heights, mm
day_cap = 4.6;
weekday_cap = language == "et" ? 5.4 : 4.6;  // two letters in English, since T and S start two days each

F = "Barlow Condensed:style=Bold";
assert(let(f = fontmetrics(font = F).font) f.family == "Barlow Condensed" && f.style == "Bold",
       "the font did not load");
cap_ratio = textmetrics("H", size = 10, font = F).size[1] / 10;

/* The board */
H = sqrt(3) / 2;
field = 3 * side;
outer = field + rim_w / H;  // from the middle to a corner, before it is rounded
// Lattice point to mm, turned so that a corner of the hexagon points up
function point(p) = side * [p[1] * H, -p[0] - p[1] / 2];
function lattice(c) = [for (q = c[2] == 0 ? [[0, 0], [1, 0], [0, 1]] : [[1, 0], [1, 1], [0, 1]]) [c[0], c[1]] + q];
function corners(c) = [for (p = lattice(c)) point(p)];
tri = [for (c = cells) corners(c)];
function centroid(t) = (t[0] + t[1] + t[2]) / 3;
nodes = [for (a = [-3 : 3], b = [-3 : 3]) if (abs(a + b) <= 3) point([a, b])];
// On one of the cube's three inner edges, which run from the middle to the corners at 60, -60 and 180 degrees from the top
function on_edge(p) = norm(p) < .01 || len([for (t = [60, -60, 180]) if (norm(p / norm(p) - [-sin(t), cos(t)]) < .01) 1]) > 0;

module cell(i) polygon(tri[i]);
module hexagon(r) rotate(30) circle(r = r, $fn = 6);
module outline() offset(r = 3) offset(delta = -3) hexagon(outer);
module inside() offset(delta = clearance) hexagon(field);
// They reach a little under the rim, so the two never meet along one edge
module cube_edges() for (t = [60, -60, 180]) rotate(t) translate([-cube_w / 2, 0]) square([cube_w, field + .5]);
module grid_lines() intersection() {
    hexagon(field);
    for (t = [0, 60, 120], k = [-2 : 2]) rotate(t) translate([k * side * H - grid_w / 2, -field]) square([grid_w, 2 * field]);
}
module grid() difference() { grid_lines(); cube_edges(); }
// Those at the rim reach into it, or stop just short in another colour, so that the two never touch along one edge
module studs(white, reach = .1) intersection() {
    offset(delta = clearance + reach) hexagon(field);
    for (p = nodes) if (on_edge(p) == white) translate(p) circle(d = stud_d);
}

/* Labels: in the middle of the width the triangle leaves at the letters' height */
// A cell's upright side is on its left when its t is 0, on its right when it is 1
function label_x(c, cap) = let(from_tip = (cap * H + 2 * label_inset + side * H - label_inset) / 2)
    c[2] == 0 ? (c[1] + 1) * side * H - from_tip : c[1] * side * H + from_tip;
module words(at, words, cap) let(m = textmetrics(words, size = cap / cap_ratio, font = F))
    translate([at[0] - m.position[0] - m.size[0] / 2, at[1] - cap / 2]) text(words, size = cap / cap_ratio, font = F, $fn = 8);
module label(i, name, cap) words([label_x(cells[i], cap), centroid(tri[i])[1]], name, cap);
module cell_label(i) {
    for (k = [0 : 11]) if (months[k] == i) label(i, month_names[k], month_cap);
    for (k = [0 : 30]) if (days[k] == i) label(i, str(k + 1), day_cap);
    for (k = [0 : 6]) if (weekdays[k] == i) label(i, weekday_names[k], weekday_cap);
    for (b = blanks) if (b == i) translate(centroid(tri[i])) circle(r = 1.1, $fn = 24);
}
module labels() for (i = [0 : len(cells) - 1]) cell_label(i);
// K, H and E on the rim, each beside its own face of the cube
module rim_letters() let(out = (field + rim_w / 2 / H) * H) {
    words([0, field + 3.7], "K", 4.6);
    words([-out, 0], "H", 4.6);
    words([out, 0], "E", 4.6);
}

/* The board's colours */
top = floor_h + rim_h;
module inlay(z, h) translate([0, 0, z - inlay_h]) linear_extrude(h) children();
module board_solid() {
    linear_extrude(floor_h) outline();
    difference() {
        union() {
            linear_extrude(top - rim_bevel) outline();
            translate([0, 0, top - rim_bevel]) bevelled(rim_bevel);
        }
        translate([0, 0, floor_h]) linear_extrude(rim_h + 1) inside();
    }
}
// The outline drawn in by 45 degrees over `h`
module bevelled(h) hull() {
    linear_extrude(.001) outline();
    translate([0, 0, h - .001]) linear_extrude(.001) offset(delta = -h) outline();
}
module white_2d() { cube_edges(); labels(); }
module white() {
    inlay(floor_h, inlay_h) white_2d();
    translate([0, 0, floor_h]) linear_extrude(stud_h) studs(true, -.02);
    inlay(top, inlay_h) rim_letters();
}
module board_mark(h = inlay_h) translate([0, 0, inlay_h - h]) linear_extrude(h) translate([0, 34.5]) mirror([1, 0]) khe_cube(48, 1);
// The grid is a groove, left open. The cuts reach past the surface where it is open, so no skin is left over an inlay
module floor_cuts() {
    inlay(floor_h, inlay_h) cube_edges();
    inlay(floor_h, 1) intersection() { hexagon(field); union() { white_2d(); grid_lines(); } }
}
module blue() {
    difference() {
        board_solid();
        floor_cuts();
        inlay(top, 1) rim_letters();
        board_mark(1);
    }
    inlay(floor_h, inlay_h + stud_h) studs(false);
}
// The whole, with nothing but the grid cut in
module board() {
    difference() { board_solid(); inlay(floor_h, 1) grid(); }
    inlay(floor_h, inlay_h + stud_h) { studs(true); studs(false); }
}
// In one colour the letters are cut in and the back is plain, since a wide shallow recess on the bed prints badly
module board_plain() {
    difference() {
        board_solid();
        floor_cuts();
        inlay(top, 1) rim_letters();
    }
    inlay(floor_h, inlay_h + stud_h) { studs(true); studs(false); }
}

/* The pieces */
function turn_of(a, b, c) = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
// A cell's corners counterclockwise in mm, still as lattice points
function wound(c) = let(q = lattice(c)) turn_of(point(q[0]), point(q[1]), point(q[2])) > 0 ? q : [q[0], q[2], q[1]];
function sides(k) = [for (i = pieces[k], q = [wound(cells[i])], n = [0 : 2]) [q[n], q[(n + 1) % 3]]];
function border(all) = [for (e = all) if (len([for (o = all) if (o[0] == e[1] && o[1] == e[0]) 1]) == 0) e];
function walk(edges, loop) = let(next = [for (e = edges) if (e[0] == loop[len(loop) - 1]) e[1]][0])
    next == loop[0] ? loop : walk(edges, concat(loop, [next]));
function straightened(q) = [for (n = [0 : len(q) - 1]) let(a = q[(n + len(q) - 1) % len(q)], b = q[(n + 1) % len(q)])
    if (abs(turn_of(a, q[n], b)) > 1e-6) q[n]];
function piece_outline(k) = let(e = border(sides(k)), loop = walk(e, [e[0][0]])) assert(len(loop) == len(e), "a piece touches itself") straightened([for (p = loop) point(p)]);
arc_steps = 6;
// The outline drawn in by `inset`, with as many points whatever the inset, so that two of them make a bevel
function ring(q, inset) = let(n = len(q)) [for (i = [0 : n - 1]) let(
        a = q[(i + n - 1) % n], p = q[i], b = q[(i + 1) % n],
        u = (p - a) / norm(p - a), v = (b - p) / norm(b - p),
        nu = [-u[1], u[0]], nv = [-v[1], v[0]],          // into the piece
        out = turn_of(a, p, b) > 0, deep = out ? inset + max(piece_r - (inset - clearance), 0) : inset,
        at = p + (nu + nv) * deep / (1 + nu * nv), r = deep - inset)
    each out ? [for (s = [0 : arc_steps]) let(w = -nu * (1 - s / arc_steps) - nv * s / arc_steps) at + r * w / norm(w)] : [at]];
module body(q) let(levels = [[0, clearance + bevel], [bevel, clearance], [piece_h - bevel, clearance], [piece_h, clearance + bevel]],
                   rings = [for (l = levels) [for (p = ring(q, l[1])) [p[0], p[1], l[0]]]], n = len(rings[0]))
    polyhedron([for (r = rings) each r], concat(
        [[for (i = [0 : n - 1]) i]], [[for (i = [n - 1 : -1 : 0]) 3 * n + i]],
        [for (l = [0 : 2], i = [0 : n - 1]) let(j = (i + 1) % n) each [[l * n + j, l * n + i, (l + 1) * n + i], [l * n + j, (l + 1) * n + i, (l + 1) * n + j]]]));
module piece(k) difference() {
    body(piece_outline(k));
    for (p = piece_nodes(k), z = [-1, piece_h - dimple_h]) translate([p[0], p[1], z]) cylinder(d = dimple_d, h = dimple_h + 1);
}
function piece_nodes(k) = let(all = [for (i = pieces[k], p = lattice(cells[i])) p])
    [for (n = [0 : len(all) - 1]) if (len([for (m = [0 : 1 : n - 1]) if (all[m] == all[n]) 1]) == 0) point(all[n])];
// For the print: three rows of three
function lowest(k, axis) = min([for (i = pieces[k], p = tri[i]) p[axis]]);
function highest(k, axis) = max([for (i = pieces[k], p = tri[i]) p[axis]]);
function sum(v, n) = n == 0 ? 0 : v[n - 1] + sum(v, n - 1);
module piece_plate() {
    space = 4;
    rows = [for (r = [0 : 2]) [for (n = [0 : 2]) r * 3 + n]];
    depths = [for (row = rows) max([for (k = row) highest(k, 1) - lowest(k, 1)]) + space];
    for (r = [0 : 2]) let(widths = [for (k = rows[r]) highest(k, 0) - lowest(k, 0) + space])
        for (n = [0 : 2]) let(k = rows[r][n]) translate([sum(widths, n) - lowest(k, 0), -sum(depths, r) - highest(k, 1)]) piece(k);
}

/* The stand: two ribs carry the board's back, a cradle its two lower sides. Solved where it stands */
half_w = 42;
depth = 130;     // how far back it reaches
cradle = 28;     // its height along the board
rest = 70;       // the ribs' height along the board
rib_x = 32;
rib_t = 5;
rail_h = 8;
tie = 12;        // the bar across the back
tie_h = 5;
lip_t = 3;       // in front of the board
lip_h = 4;
lift = 4;        // the board's lowest corner above the table
pad_d = 8.4;     // seats for stick-on rubber feet
pad_in = 6;
slot = top + 0.4;
front_y = -(slot + lip_t + lift * sin(lean)) / cos(lean);
// The board's own place to its place on the stand
module leaning() translate([0, 0, lift]) rotate([90 - lean, 0, 0]) translate([0, outer, 0]) children();
module along_board(z, h) translate([0, 0, lift]) rotate([90 - lean, 0, 0]) translate([0, 0, z]) linear_extrude(h) children();
module upright(x, w) translate([x, 0, 0]) rotate([90, 0, 90]) linear_extrude(w) children();
// The space over the board's two lower sides, its corner rounded as the board's is
module vee(up) offset(r = 3) offset(delta = -3) translate([0, up / H])
    polygon([[0, 0], [2 * field, 2 * field * tan(30)], [2 * field, 3 * outer], [-2 * field, 3 * outer], [-2 * field, 2 * field * tan(30)]]);
module stand_solid() difference() {
    union() {
        let(high = lift + cradle * cos(lean), back = cradle * sin(lean) + 3) upright(-half_w, 2 * half_w)
            polygon([[front_y, 0], [front_y + high * tan(lean), high], [back, high], [back, 0]]);
        let(y = rest * sin(lean), z = lift + rest * cos(lean)) for (x = [-rib_x, rib_x]) upright(x - rib_t / 2, rib_t)
            polygon([[0, 0], [0, lift], [y, z], [y + 4, z], [y + 4, z - 6], [cradle * sin(lean) + 17, rail_h + 4], [depth, tie_h], [depth, 0]]);
        linear_extrude(tie_h) translate([0, depth - tie / 2]) offset(r = 3) square([2 * half_w - 6, tie - 6], center = true);
    }
    along_board(0, slot) vee(0);
    along_board(slot - .01, 40) vee(lip_h);
    for (x = [-1, 1], y = [front_y + pad_in, depth - pad_in]) translate([x * (half_w - pad_in), y, -1]) cylinder(d = pad_d, h = 1.8);
}
module stand_mark(h = inlay_h) translate([0, 2.7, inlay_h - h]) linear_extrude(h) mirror([1, 0]) khe_mark(18, .8);
module stand_white() difference() { stand_solid(); stand_mark(1); }

if (mode == "board-plain") board_plain();
else if (mode == "board") board();
else if (mode == "blue") blue();
else if (mode == "white") white();
else if (mode == "mark") board_mark();
else if (mode == "pieces") piece_plate();
else if (mode == "stand") stand_solid();
else if (mode == "stand-white") stand_white();
else if (mode == "stand-mark") stand_mark();
// In their places on the stand, for the page
else if (mode == "leaning") leaning($fn = 32) {
    if (part == "blue") blue();
    else if (part == "white") white();
    else if (part == "mark") board_mark();
    else if (part == "piece") translate([0, 0, floor_h]) piece(piece);
    else assert(false, str("no part ", part));
}
// Each shape of the page's game, at the board's own origin. Its letters lie on the floor they are cut into in the print
else if (mode == "shape") {
    if (part == "blue") {
        difference() { board_solid(); inlay(floor_h, 1) intersection() { hexagon(field); union() { cube_edges(); grid(); } } }
        inlay(floor_h, inlay_h + stud_h) studs(false);
    }
    else if (part == "edges") { inlay(floor_h, inlay_h) cube_edges(); translate([0, 0, floor_h]) linear_extrude(stud_h) studs(true, -.02); }
    else if (part == "labels") { inlay(floor_h, inlay_h) labels(); inlay(top, inlay_h) rim_letters(); }
    else if (part == "piece") piece(piece);
    else if (part == "stand") stand_solid();
    else assert(false, str("no part ", part));
}
// Probes
else if (mode == "overlap") {
    intersection() { blue(); union() { white(); board_mark(); } }
    intersection() { white(); board_mark(); }
    intersection() { stand_white(); stand_mark(); }
}
else if (mode == "missing") { difference() { board_solid(); blue(); white(); board_mark(); inlay(floor_h, 1) grid(); } difference() { stand_solid(); stand_white(); stand_mark(); } }
else if (mode == "outside") {
    difference() { union() { blue(); white(); board_mark(); } board_solid(); translate([0, 0, floor_h - 1]) linear_extrude(1 + stud_h) { studs(true); studs(false); } }
    difference() { union() { stand_white(); stand_mark(); } stand_solid(); }
}
else if (mode == "gaps") linear_extrude(1) let(grow = .14) {  // the 0.28 mm the label promises
    for (a = [0 : 7], b = [a + 1 : 8]) intersection() { offset(delta = grow) polygon(ring(piece_outline(a), clearance)); offset(delta = grow) polygon(ring(piece_outline(b), clearance)); }
    difference() { for (k = [0 : 8]) offset(delta = 2 * grow) polygon(ring(piece_outline(k), clearance)); inside(); }
}
else if (mode == "studs") intersection() {  // 0.25 mm round a stud and 0.15 mm over it
    for (k = [0 : 8]) translate([0, 0, floor_h]) piece(k);
    translate([0, 0, floor_h - .01]) linear_extrude(stud_h + .16) offset(delta = .25) { studs(true); studs(false); }
}
else if (mode == "seated") intersection() {  // the board drawn 0.05 mm off the faces it rests on, and 0.3 mm thicker
    stand_solid();
    translate([0, 0, .05 / cos(30) / cos(lean)]) leaning() translate([0, 0, .05]) scale([1, 1, (top + .3) / top]) board_solid();
}
else if (mode == "labels") linear_extrude(1) {
    for (i = [0 : len(cells) - 1]) difference() { cell_label(i); offset(delta = -label_inset) cell(i); }
    intersection() { labels(); offset(delta = .3) cube_edges(); }
}
else if (mode == "sizes") echo(month_letters = textmetrics("H", size = month_cap / cap_ratio, font = F).size[1]);
else assert(false, str("no mode ", mode));
