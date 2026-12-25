// KHE calendar: a hexagon of 48 triangles round the KHE cube. The days 1 to 30 run clockwise in the outer
// ring, the months and 31 in the inner one. Eight pieces cover all but one month and one day.
include <layout.scad>
use <../khe-calendar/khe-cube.scad>
use <../../fonts/BarlowCondensed-Bold.ttf>

/* [Calendar] */
// The months' language: et or en
language = "et";
// Gap round each piece, mm; two pieces have twice this between them
clearance = 0.15;

/* [Hidden] */
mode = "tray";
part = "floor";  // what the mode "shape" draws
piece = 0;
side = 20;      // of one triangle; the letters and the plate of pieces are made for it
floor_h = 1.2;
rim_h = 3;       // above the floor
rim_w = 5;
lip_w = 2;       // of the floor, outside the rim
inlay_h = 0.4;   // depth of the letters, the lines and the cube
line_w = 0.5;
piece_h = 4;
piece_r = 0.8;   // a piece's corners
bevel = 0.4;     // on both faces of a piece, so either may lie up
bevel_step = 0.2;
day_cap = 4.6;   // capital heights, mm
month_cap = 2.8;
label_inset = 0.6;
cube_gap = 1.1;
$fn = 48;

month_names = language == "et"
    ? ["JAAN", "VEEBR", "MÄRTS", "APR", "MAI", "JUUNI", "JUULI", "AUG", "SEPT", "OKT", "NOV", "DETS"]
    : ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
assert(language == "et" || language == "en", "language is et or en");

F = "Barlow Condensed:style=Bold";
assert(let(f = fontmetrics(font = F).font) f.family == "Barlow Condensed" && f.style == "Bold",
       "the font did not load");
cap_ratio = textmetrics("H", size = 10, font = F).size[1] / 10;

/* The board */
H = sqrt(3) / 2;
// Lattice point to mm, turned so that a corner of the hexagon points up
function point(p) = side * [p[1] * H, -p[0] - p[1] / 2];
function corners(c) = [for (q = c[2] == 0 ? [[0, 0], [1, 0], [0, 1]] : [[1, 0], [1, 1], [0, 1]]) point([c[0], c[1]] + q)];
tri = [for (c = cells) corners(c)];
function centroid(t) = (t[0] + t[1] + t[2]) / 3;

module cell(i) polygon(tri[i]);
// Out and back by a hair, which welds cells that meet only along an edge or at a corner
module region(list) offset(delta = -.01) offset(delta = .01) for (i = list) cell(i);
module hexagon(r) rotate(30) circle(r = r, $fn = 6);
module board() difference() { hexagon(3 * side); hexagon(side); }
module outline(margin) let(r = 3) offset(r = r) offset(delta = margin - r) hexagon(3 * side);

/* Labels: in the middle of the width the triangle leaves at the letters' height */
// A cell's upright side is on its right when its t is 0, on its left when it is 1
function label_x(c, cap) = let(from_tip = (cap * H + 2 * label_inset + side * H - label_inset) / 2)
    c[2] == 0 ? (c[1] + 1) * side * H - from_tip : c[1] * side * H + from_tip;
module label(i, words, cap) let(m = textmetrics(words, size = cap / cap_ratio, font = F))
    translate([label_x(cells[i], cap) - m.position[0] - m.size[0] / 2, centroid(tri[i])[1] - cap / 2])
        text(words, size = cap / cap_ratio, font = F, $fn = 8);
module cell_label(i) {
    for (k = [0 : 11]) if (months[k] == i) label(i, month_names[k], month_cap);
    for (k = [0 : 30]) if (days[k] == i) label(i, str(k + 1), day_cap);
    for (b = blanks) if (b == i) translate(centroid(tri[i])) circle(r = 1.1);
}
// Reaches a little under the rim, so the two never meet along one edge
module grid() difference() {
    offset(delta = clearance + .2) board();
    for (i = [0 : len(cells) - 1]) offset(delta = -line_w / 2) cell(i);
}
module ink_2d() { grid(); for (i = [0 : len(cells) - 1]) cell_label(i); }
module rim_2d() difference() { outline(rim_w); offset(delta = clearance) board(); }

/* The tray's colours */
top = floor_h + rim_h;
module floor_solid() linear_extrude(floor_h) outline(rim_w + lip_w);
module rim_solid() translate([0, 0, floor_h]) linear_extrude(rim_h) rim_2d();
module tray() { floor_solid(); rim_solid(); }
module ink(h = inlay_h) translate([0, 0, floor_h - inlay_h]) linear_extrude(h) ink_2d();
module mark(h = inlay_h) translate([0, 0, top - inlay_h]) linear_extrude(h) khe_cube(2 * side - 4, cube_gap);
// The cuts reach past the surface, so no skin is left over an inlay
module white() difference() { floor_solid(); ink(1); }
module rim() difference() { rim_solid(); mark(1); }

/* The pieces */
module piece_2d(k, inset = 0) offset(r = piece_r, $fn = 24) offset(delta = -clearance - piece_r - inset) region(pieces[k]);
module piece(k) let(steps = round(bevel / bevel_step)) for (n = [0 : steps])
    translate([0, 0, n * bevel_step]) linear_extrude(piece_h - 2 * n * bevel_step) piece_2d(k, bevel - n * bevel_step);
// For the print: two rows of four
function lowest(k, axis) = min([for (i = pieces[k], p = tri[i]) p[axis]]);
function highest(k, axis) = max([for (i = pieces[k], p = tri[i]) p[axis]]);
function sum(v, n) = n == 0 ? 0 : v[n - 1] + sum(v, n - 1);
module piece_plate() {
    space = 1.5;
    for (row = [0, 1]) {
        first = row * 4;
        widths = [for (k = [first : first + 3]) highest(k, 0) - lowest(k, 0) + space];
        depth = max([for (k = [0 : 3]) highest(k, 1) - lowest(k, 1)]) + space;
        for (n = [0 : 3]) let(k = first + n)
            translate([sum(widths, n) - lowest(k, 0), -row * depth - highest(k, 1)]) piece(k);
    }
}

if (mode == "tray") tray();
else if (mode == "tray-plain") { white(); rim(); }
else if (mode == "white") white();
else if (mode == "ink") ink();
else if (mode == "rim") rim();
else if (mode == "mark") mark();
else if (mode == "pieces") piece_plate();
else if (mode == "placed") translate([0, 0, floor_h]) piece(piece);
// Each shape of the page's game, at the board's own origin; the colours that are flush in the print lie on the solid ones
else if (mode == "shape") {
    if (part == "floor") floor_solid();
    else if (part == "rim") rim_solid();
    else if (part == "mark") mark();
    else if (part == "lines") translate([0, 0, floor_h - inlay_h]) linear_extrude(inlay_h) grid();
    else if (part == "months") translate([0, 0, floor_h - inlay_h]) linear_extrude(inlay_h) for (i = months) cell_label(i);
    else if (part == "days") translate([0, 0, floor_h - inlay_h]) linear_extrude(inlay_h) for (i = concat(days, blanks)) cell_label(i);
    else if (part == "piece") piece(piece);
    else assert(false, str("no part ", part));
}
// Probes
else if (mode == "overlap") {
    intersection() { white(); union() { ink(); rim(); mark(); } }
    intersection() { ink(); union() { rim(); mark(); } }
    intersection() { rim(); mark(); }
}
else if (mode == "union_minus_parts") difference() { tray(); white(); ink(); rim(); mark(); }
else if (mode == "parts_minus_union") difference() { union() { white(); ink(); rim(); mark(); } tray(); }
else if (mode == "gaps") linear_extrude(1) let(grow = .14) {  // the 0.28 mm the label promises
    for (a = [0 : 6], b = [a + 1 : 7]) intersection() { offset(delta = grow) piece_2d(a); offset(delta = grow) piece_2d(b); }
    for (k = [0 : 7]) intersection() { offset(delta = 2 * grow) piece_2d(k); rim_2d(); }
}
else if (mode == "labels") linear_extrude(1)
    for (i = [0 : len(cells) - 1]) difference() { cell_label(i); offset(delta = -label_inset) cell(i); }
else if (mode == "sizes") echo(month_letters = textmetrics("H", size = month_cap / cap_ratio, font = F).size[1]);
else assert(false, str("no mode ", mode));
