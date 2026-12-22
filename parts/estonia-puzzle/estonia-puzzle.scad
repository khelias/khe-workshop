// Estonia puzzle: a small Estonia of square cells in a blue sea. Eight pieces and a heart fill it in one
// way only, turned and flipped pieces counted (scripts/test_estonia_puzzle.py).
include <layout.scad>
use <../khe-calendar/khe-cube.scad>

/* [Puzzle] */
// Gap round each piece, mm; two pieces have twice this between them
clearance = 0.15;

/* [Hidden] */
mode = "tray";
piece = 0;       // the piece of mode "placed", the heart last
cell = 6.5;
base_h = 1;      // white, the floor and the frame
sea_h = 3;       // blue, as deep as the land's recess
sea_w = 6;       // round the land
frame_w = 3;     // round the sea
smooth_r = 9;    // closes the bays of the outer edge
piece_h = 4;     // the land stands 1 mm above the sea
corner_r = 0.6;  // of a piece
heart_r = 2.4;   // of the heart, so that it reads as one
bevel = 0.4;     // on both faces of a piece, so either may lie up
bevel_step = 0.2;
cube_h = 36;     // the KHE cube on the tray's floor, seen when the pieces are out
cube_at = [58, 39];  // where it lies clear of the sea
cube_gap = 1.2;
inlay_h = 0.4;
$fn = 48;

all = concat(pieces, [heart]);
land = [for (list = all) each list];
function low(list, axis) = min([for (c = list) c[axis]]);
function size(list, axis) = (max([for (c = list) c[axis]]) + 1 - low(list, axis)) * cell;

// Out and back by a hair, which welds the cells
module region(list) offset(delta = -.01) offset(delta = .01) for (c = list) translate(c * cell) square(cell);
// The land's middle at the origin
module centred() translate([for (axis = [0, 1]) -low(land, axis) * cell - size(land, axis) / 2]) children();

/* The tray */
module recess_2d() offset(delta = clearance) region(land);
module sea_2d(extra = 0) offset(r = -smooth_r) offset(r = smooth_r + sea_w + extra) region(land);
module floor_solid() linear_extrude(base_h) sea_2d(frame_w);
module sea() translate([0, 0, base_h]) linear_extrude(sea_h) difference() { sea_2d(); recess_2d(); }
module tray() { floor_solid(); sea(); }
// Flush with the floor the pieces lie on
module cube_2d() translate(cube_at) khe_cube(cube_h, cube_gap);
module cube(h = inlay_h) translate([0, 0, base_h - inlay_h]) linear_extrude(h) cube_2d();
module base() difference() { floor_solid(); cube(1); }

/* The pieces */
module piece_2d(k, inset = 0) let(r = k == len(pieces) ? heart_r : corner_r)
    offset(r = r, $fn = 24) offset(delta = -clearance - r - inset) region(all[k]);
module piece(k) let(steps = round(bevel / bevel_step)) for (n = [0 : steps])
    translate([0, 0, n * bevel_step]) linear_extrude(piece_h - 2 * n * bevel_step) piece_2d(k, bevel - n * bevel_step);
// For the print: the rows of layout.scad, `space` mm apart
function wide(p) = size(pieces[p[0]], p[1]);
function deep(p) = size(pieces[p[0]], 1 - p[1]);
function sum(v, n) = n == 0 ? 0 : v[n - 1] + sum(v, n - 1);
module piece_plate(space = 2) for (row = [0, 1], n = [0 : len(rows[row]) - 1])
    let(p = rows[row][n], list = pieces[p[0]], widths = [for (q = rows[row]) wide(q) + space], first = max([for (q = rows[0]) deep(q)]))
        translate([sum(widths, n) + p[1] * wide(p), row * (first + space)]) rotate(p[1] * 90)
            translate([-low(list, 0) * cell, -low(list, 1) * cell]) piece(p[0]);

if (mode == "tray") centred() tray();
else if (mode == "base") centred() base();
else if (mode == "sea") centred() sea();
else if (mode == "cube") centred() cube();
else if (mode == "pieces") piece_plate();
else if (mode == "heart") piece(len(pieces));
else if (mode == "placed") centred() translate([0, 0, base_h]) piece(piece);
// Probes
else if (mode == "overlap") { intersection() { base(); union() { sea(); cube(); } } intersection() { sea(); cube(); } }
else if (mode == "union_minus_parts") difference() { tray(); base(); sea(); cube(); }
else if (mode == "parts_minus_union") difference() { union() { base(); sea(); cube(); } tray(); }
else if (mode == "cube_under_sea") linear_extrude(1) difference() { offset(delta = 1) cube_2d(); recess_2d(); }
else if (mode == "gaps") linear_extrude(1) let(grow = .14, last = len(all) - 1) {  // the 0.28 mm the label promises
    for (a = [0 : last - 1], b = [a + 1 : last]) intersection() {
        offset(delta = grow) piece_2d(a);
        offset(delta = grow) piece_2d(b);
    }
    for (k = [0 : last]) difference() { offset(delta = 2 * grow) piece_2d(k); recess_2d(); }
}
else assert(false, str("no mode ", mode));
