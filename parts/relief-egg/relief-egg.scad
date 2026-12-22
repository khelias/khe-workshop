// Relief egg: the star egg's 40.6 x 51 mm egg with a raised belt of kaheksakands and zigzag
// ribs instead of inlays, so only the mark on the bottom changes colour. The seam sits
// 6 mm higher, near the widest belly, and the solved cube stands 5 mm above the spigot
// into the cap, so the cube is 21.6 mm against the star egg's 18. Inside is the Soma cube
// or, as `puzzle` "diabolical", the six flat pieces of the Diabolical cube.

// Set before the include: the Soma egg's pocket_floor and ceil_z, reassigned below, are
// evaluated where the Soma egg first assigns them.
protrude = 5;      // the solved cube stands this far above the spigot, to grip it

include <../soma-egg/soma-egg.scad>
use <../../fonts/FamiljenGrotesk-SemiBold.ttf>

// The Soma egg draws nothing of its own here; every mode is drawn below.
library = true;
mode = "egg";
puzzle = "soma";   // or "diabolical"

/* Pieces */
u = 7.2;
chamfer = 0.45;
bed_chamfer = 0.2; // smaller on the bed, so the first layer keeps its footprint

/* Egg: the star egg's outline, raised 6 mm against the seam */
egg_b = 40.6;
egg_l = 53.55;
egg_w = 3.15;
egg_zc = 3.9;
bottom_z = -20.32;
seam_chamfer = 0.45;

/* Thread */
spigot_h = 4.8;
pitch = 3;
thread_depth = 1.0;
thread_gap = 0.25;
wall_min = 1.5;

pocket_floor = spigot_h + protrude - 3 * u;
ceil_z = spigot_h + protrude + ceil_gap;

/* Relief */
relief_h = 0.48;
mark_depth = 0.4;  // two layers, flush: letters this small close up when sunk into the bed face
F = "Familjen Grotesk:style=SemiBold";
grow = 0.05;       // thickens small strokes so none is under 0.5 mm

$fn = 96;
steps = 64;

rc = a * sqrt(2);                  // pocket corner radius
r_upper = rc + 0.4;                // the cap's bore over the cube, above the thread
thread_top = spigot_h + 0.4;
r_groove = r_crest + thread_gap + 0.03;  // just past the cap's groove, whose end then opens into it whole

assert(let(f = fontmetrics(font = F).font) f.family == "Familjen Grotesk" && f.style == "SemiBold",
       "the mark font did not load");

// The Diabolical cube: six flat pieces of 2 to 7 cells, 13 packings up to rotation and
// reflection.
hard_pieces = [
    ["D2", [[0,0,0],[1,0,0]]],
    ["D3", [[0,0,0],[1,0,0],[0,1,0]]],
    ["D4", [[0,0,0],[1,0,0],[2,0,0],[1,1,0]]],
    ["D5", [[0,0,0],[1,0,0],[1,1,0],[2,1,0],[2,2,0]]],
    ["D6", [[0,0,0],[1,0,0],[2,0,0],[0,1,0],[1,1,0],[0,2,0]]],
    ["D7", [[0,0,0],[1,0,0],[2,0,0],[0,1,0],[1,1,0],[2,1,0],[1,2,0]]]
];

hard_solution = [
    ["D2", [[0,0,0],[1,0,0]]],
    ["D3", [[0,0,1],[0,1,1],[1,0,1]]],
    ["D4", [[0,1,0],[1,1,0],[1,1,1],[2,1,0]]],
    ["D5", [[2,0,0],[2,0,1],[2,1,1],[2,1,2],[2,2,2]]],
    ["D6", [[0,0,2],[0,1,2],[0,2,2],[1,0,2],[1,1,2],[2,0,2]]],
    ["D7", [[0,2,0],[0,2,1],[1,2,0],[1,2,1],[1,2,2],[2,2,0],[2,2,1]]]
];

assert(puzzle == "soma" || puzzle == "diabolical", str("no puzzle ", puzzle));
set_pieces = puzzle == "diabolical" ? hard_pieces : pieces;
set_solution = puzzle == "diabolical" ? hard_solution : solution;
lifted = puzzle == "diabolical" ? 4 : 0;  // the raised probe lifts a piece of the top layer

module chamfer_cube(s, c, cb) hull() {
    translate([0, 0, cb / 2 - c / 2]) cube([s, s - 2 * c, s - c - cb], center = true);
    translate([0, 0, cb / 2 - c / 2]) cube([s - 2 * c, s, s - c - cb], center = true);
    translate([0, 0, c / 2]) cube([s - 2 * c, s - 2 * c, s - c], center = true);
    translate([0, 0, -cb / 2]) cube([s - 2 * cb, s - 2 * cb, s - cb], center = true);
}

function has_cell(cells, p) = len([for (c = cells) if (c == p) 1]) > 0;

// Hulls over neighbouring cells and over each square of four, so a flat face of the piece
// has no chamfered dimple where cells meet.
module rpiece(cells, on_bed = true) {
    s = u - 2 * g;
    module cell(c) translate(c * u + [u / 2, u / 2, u / 2])
        chamfer_cube(s, chamfer, on_bed && c[2] == 0 ? bed_chamfer : chamfer);
    for (c = cells) cell(c);
    for (i = [0 : len(cells) - 1], j = [0 : len(cells) - 1])
        if (i < j && adjacent(cells[i], cells[j])) hull() { cell(cells[i]); cell(cells[j]); }
    for (c = cells, d = [[[1,0,0],[0,1,0],[1,1,0]], [[1,0,0],[0,0,1],[1,0,1]], [[0,1,0],[0,0,1],[0,1,1]]])
        if (has_cell(cells, c + d[0]) && has_cell(cells, c + d[1]) && has_cell(cells, c + d[2]))
            hull() for (q = [c, c + d[0], c + d[1], c + d[2]]) cell(q);
}

module rsolved(raise = 0) {
    for (i = [0 : len(set_solution) - 1])
        translate([-3 * u / 2, -3 * u / 2, pocket_floor + (i == lifted ? raise : 0)])
            rpiece(set_solution[i][1], false);
}

function slope(z) = (egg_r(z + 0.05) - egg_r(z - 0.05)) / 0.1;

// The Soma egg's spigot, its chamfer and thread run-out scaled to the finer thread.
module rspigot() {
    rotate_extrude() polygon([[0, -eps], [r_core, -eps], [r_core, spigot_h - 0.4],
                              [r_core - 0.4, spigot_h], [0, spigot_h]]);
    intersection() {
        helix(r_core - 0.2, r_crest, half_base, half_crest, -pitch, ceil((spigot_h + 2 * pitch) / pitch), 72);
        rotate_extrude() polygon([[0, 0], [r_crest + 1, 0], [r_crest + 1, spigot_h - 1.6],
                                  [r_core - 0.1, spigot_h - 0.4], [0, spigot_h - 0.4]]);
    }
}

// The frame of the shell's surface at angle t and height z: x along the belt, y up the
// shell, z out of it.
module at(t, z) {
    s = slope(z);
    l = sqrt(1 + s * s);
    n = [cos(t), sin(t), -s] / l;
    et = [-sin(t), cos(t), 0];
    em = cross(n, et);
    multmatrix([[et[0], em[0], n[0], egg_r(z) * cos(t)],
                [et[1], em[1], n[1], egg_r(z) * sin(t)],
                [et[2], em[2], n[2], z],
                [0, 0, 0, 1]]) children();
}

// One of the kaheksakand's eight points, a rhombus from the centre.
module star_point(s) polygon([[0, 0], s * [cos(-22.5), sin(-22.5)],
    s * [cos(-22.5) + cos(22.5), sin(-22.5) + sin(22.5)], s * [cos(22.5), sin(22.5)]]);

module kaheksakand2d(s, gap) for (k = [0 : 7]) rotate(45 * k) offset(delta = -gap) star_point(s);

module diamond(w, h) polygon([[0, -h], [w, 0], [0, h], [-w, 0]]);

// A convex outline raised from the shell with bevelled sides. Its foot is buried and
// may be shifted up the shell, so on the lower half, where the shell leans out, no
// underside starts in the air.
module rconvex(t, z, spin = 0, inset = 0.25, base_grow = 0.25, shift_em = 0) at(t, z) hull() {
    translate([0, -shift_em, -0.7]) rotate(spin) linear_extrude(0.05) offset(delta = base_grow) children();
    translate([0, 0, relief_h - 0.05]) rotate(spin) linear_extrude(0.05) offset(delta = -inset) children();
}

// Each of the eight points is its own facet, its centre left open.
module rkaheksakand(t, z, s, r_in, shift_em) for (k = [0 : 7])
    rconvex(t, z, spin = 90 + 45 * k, inset = 0.22, base_grow = 0.2, shift_em = shift_em)
        intersection() {
            offset(delta = -0.16) star_point(s);
            translate([r_in, -s]) square([2 * s, 2 * s]);
        }

// One stroke of a zigzag rib, its flanks at 45 degrees.
module rseg(t0, z0, t1, z1, w = 0.9, h = 0.45) hull() for (p = [[t0, z0], [t1, z1]])
    at(p[0], p[1]) translate([0, 0, -0.5]) cylinder(d1 = w + 2 * (h + 0.5), d2 = w, h = h + 0.5, $fn = 14);

module zigzag(z_mid, amp, count, phase = 0) {
    step = 360 / (2 * count);
    for (i = [0 : 2 * count - 1]) {
        up = i % 2 == 0 ? 1 : -1;
        rseg(phase + i * step, z_mid - up * amp, phase + (i + 1) * step, z_mid + up * amp);
    }
}

// Eight stars with a diamond between each pair.
module belt(t0, z, s, r_in, dw, dh, shift_em) for (i = [0 : 7]) {
    t = t0 + 45 * i;
    rkaheksakand(t, z, s, r_in, shift_em);
    rconvex(t + 22.5, z, shift_em = shift_em) diamond(dw, dh);
}

module relief_base() {
    belt(0, -7.8, 2.45, 1.05, 1.15, 2.0, 0.35);
    zigzag(-2.0, 0.85, 16);
}

module relief_cap() {
    belt(22.5, 11.2, 2.55, 1.1, 1.2, 2.1, 0);
    zigzag(2.6, 0.95, 16, 11.25);
    zigzag(19.6, 0.9, 12);
}

// Keeps the relief half a millimetre off the bed and the seam.
module clip(z0, z1) translate([-egg_b, -egg_b, z0 + 0.5]) cube([2 * egg_b, 2 * egg_b, z1 - z0 - 1]);

module glyphs(s, size) offset(delta = grow) text(s, size = size, font = F);

function advance(s, size) = textmetrics(s, size = size, font = F).advance[0];

// A kaheksakand over KHE.ee, drawn as it reads from below; part 0 is white, part 1 the accent.
module mark2d(part) {
    size = 3.7;
    x_ee = advance("KHE", size) + 0.04 * size;
    w = x_ee + advance(".ee", 0.75 * size);
    if (part == 0) translate([0, 3.2]) rotate(22.5) kaheksakand2d(2.15, 0.2);
    translate([-w / 2, -4.3]) {
        if (part == 0) glyphs("KHE", size);
        if (part == 1) translate([x_ee, 0]) glyphs(".ee", 0.75 * size);
    }
}

module mark_letters(part, below = 0) translate([0, 0, bottom_z - below])
    linear_extrude(mark_depth + below) mirror([1, 0, 0]) mark2d(part);

module bottom_layers() translate([-egg_b, -egg_b, bottom_z - 1]) cube([2 * egg_b, 2 * egg_b, 1 + mark_depth]);

// The base's colour regions: the shell, the dark bottom layers, and the mark in two colours.
// The letters reach below the bottom when they are cut out, so no sheet stays over them.
base_count = 4;
module base_region(i) {
    if (i == 0) difference() { rbase(); bottom_layers(); }
    else if (i == 1) difference() {
        intersection() { rbase(); bottom_layers(); }
        mark_letters(0, 1);
        mark_letters(1, 1);
    }
    else mark_letters(i - 2);
}

module rbase() difference() {
    union() {
        shell(bottom_z, 0);
        rspigot();
        intersection() { relief_base(); clip(bottom_z, 0); }
    }
    translate([-a, -a, pocket_floor]) cube([2 * a, 2 * a, 3 * u + 2]);
}

module rcap() {
    d = thread_gap * sqrt(2);
    r_bore = r_core + thread_gap;
    difference() {
        union() {
            shell(0, top_z);
            intersection() { relief_cap(); clip(0, top_z); }
        }
        // The step to the narrower bore is at 45 degrees, so it prints without support. It
        // starts at the thread groove's outer edge, all of it above the spigot: a flat roof
        // on the groove is a 1 mm ring that silk bridges into loose strands.
        rotate_extrude() polygon([[0, -1], [r_crest + thread_gap + 0.5, -eps], [r_bore, 1.0],
                                  [r_bore, thread_top - eps], [r_groove, thread_top - eps],
                                  [r_groove, thread_top], [r_upper, thread_top + r_groove - r_upper],
                                  [r_upper, ceil_z], [0, ceil_z]]);
        intersection() {
            helix(r_bore - 0.05, r_crest + thread_gap, half_base - thread_gap + 0.05 + d, half_crest + d,
                  -2 * pitch, ceil((thread_top + 3 * pitch) / pitch), 72);
            translate([0, 0, -1]) cylinder(r = r_crest + 2, h = thread_top + 1);
        }
    }
}

module pieces_plate() {
    for (i = [0 : len(set_pieces) - 1])
        translate([(i % 3) * 4.2 * u, floor(i / 3) * 3.8 * u, 0]) rpiece(set_pieces[i][1]);
}

test_r = r_crest + thread_gap + 2.2;

// The closed egg for viewing; the thread's play is filled, so its gaps do not read as a print.
if (mode == "egg") {
    rbase();
    rcap();
    difference() {
        cylinder(r = r_crest + thread_gap + 0.7, h = thread_top);
        translate([0, 0, -1]) cylinder(r = r_core - 0.5, h = thread_top + 2);
    }
}
else if (mode == "base") base_region(0);
else if (mode == "base_ground") base_region(1);
else if (mode == "base_mark") base_region(2);
else if (mode == "base_mark_accent") base_region(3);
else if (mode == "base_object") rbase();
else if (mode == "cap") rcap();
else if (mode == "pieces") pieces_plate();
else if (mode == "solved_piece") assert(piece < len(set_solution), str("no piece ", piece)) translate([-3 * u / 2, -3 * u / 2, pocket_floor]) rpiece(set_solution[piece][1], false);
else if (mode == "test_base") intersection() { rbase(); translate([0, 0, -2]) cylinder(r = test_r, h = spigot_h + 2); }
else if (mode == "test_cap") intersection() { rcap(); cylinder(r = test_r, h = ceil_z + 1.4); }
else if (mode == "test_piece") rpiece(pieces[1][1]);
else if (mode == "closed") intersection() { union() { rbase(); rcap(); } rsolved(); }
else if (mode == "raised") intersection() { rcap(); rsolved(lift); }
else if (mode == "thread") intersection() { rbase(); translate([0, 0, 0.05]) rcap(); }
// Probes: no two colour regions overlap, and together they are the base exactly.
else if (mode == "overlap") {
    for (i = [0 : base_count - 1], j = [0 : base_count - 1]) if (i < j) intersection() { base_region(i); base_region(j); }
}
else if (mode == "union_minus_parts") difference() { rbase(); for (i = [0 : base_count - 1]) base_region(i); }
else if (mode == "parts_minus_union") difference() { for (i = [0 : base_count - 1]) base_region(i); rbase(); }
else if (mode == "walls") {
    echo(corner_wall = r_core - rc);
    echo(bore_wall = egg_r(thread_top) - r_groove);
    echo(pocket_corner_wall = egg_r(pocket_floor) - rc);
    echo(cap_wall = egg_r(ceil_z) - r_upper);
    echo(floor = pocket_floor - bottom_z);
    echo(side_gap = a - (3 * u / 2 - g));
}
else assert(false, str("no mode ", mode));
