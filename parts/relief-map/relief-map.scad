// The relief map library (ADR-004): the land rises inside a flat frame, with borders, rivers,
// lakes, streets, hearts and names inlaid flush, and buildings standing on the ground. It draws
// nothing by itself. A map's entry file, written by map.py, includes the map's data/shapes.scad,
// defines land_surface(fine) beside the data, sets `parts` and the first mark's overrides
// (label, place, label_side, mark), then includes this file. It prints on its back, with two
// keyholes cut into the back, in the colour parts the spec names.

use <../../fonts/FamiljenGrotesk-SemiBold.ttf>

mode = "map";   // map | region | overlap | union_minus_parts | parts_minus_union | bed_margin | label_fits | thin | marks
region = "base";               // which part mode="region" renders, by its name in `parts`
grid = cell_mm;                // the print's grid; the room's models take cell_mm * coarse
assert(grid == cell_mm || grid == cell_mm * coarse, "grid is cell_mm or cell_mm * coarse");

label_font = "Familjen Grotesk:style=SemiBold";
label_cap = 5.4;               // the label's capital height
heart_w = 7;                   // the heart's width
dot_d = 4;                     // a dot's diameter
inlay_depth = 0.6;             // the inlay's depth under the relief's top
label_clear = 0.8;             // the heart and label keep this far from the coast and the borders
// frame_w and frame_h, the flat band round the map that prints in place of a brim, come with the data
thin_mm = 0.8;                 // the narrowest inlay two nozzle lines print; the probe opens at 0.05 less, as prep draws lines at exactly this width

head_d = 9.5;        // a screw head passes here
shank_w = 4.6;       // the screw's shank slides up this slot
slot_long = 14;      // head centre to slot end
keyhole_depth = 2.4; // into the back, under the base's top
keyhole_lip = 1.2;   // material under the head, from the back

back = true;         // the back text; map.py's room models and probes leave it out, it is only on the print
back_cap = 2.5;      // the back text's capital height: the sources' credits and the method
back_depth = 0.4;    // debossed this far into the back
back_lead = 1.6;     // line to line, in capital heights
back_bottom = 6;     // the last line's baseline above the outline's lower edge

bed = 260;
bed_edge = 5.1;      // a brim and its gap round the piece; the frame is less

$fn = 32;

assert(frame_h <= base_mm, "the frame stays in the base");
assert(inlay_depth <= coast_mm, "the inlay stays above the base");
assert(keyhole_depth < base_mm, "the keyholes stay under the base's top");
function count_in(list, x) = len([for (y = list) if (y == x) 1]);
assert(count_in([for (p = parts) p[0]], region) == 1, "region is one of the spec's parts");

// every mark: the first from the overrides, the rest from the spec
all_marks = concat([[place[0], place[1], mark, label, label_side]], extra_marks);
labelled = len([for (m = all_marks) if (m[3] != "") 1]) > 0;
for (m = all_marks) assert(m[2] == "heart" || m[2] == "dot" || m[2] == "none", "a mark is heart, dot or none");
assert(!labelled || (let(f = fontmetrics(font = label_font).font) f.family == "Familjen Grotesk"
       && f.style == "SemiBold"), "the label font did not load");

map_w = (grid_cells[0] - 1) * cell_mm;
map_h = (grid_cells[1] - 1) * cell_mm;

function has_layer(name) = count_in([for (p = parts) each p[1]], name) > 0;
function part_layers(name) = [for (p = parts) if (p[0] == name) each p[1]];
inlay_names = ["borders", "rivers", "water", "streets", "marks"];
function is_inlay(l) = count_in(inlay_names, l) > 0;

// The relief down to the bed: surface() stands on its lowest value less one unit, so a slab
// under it reaches z = 0.
module relief() union() {
    scale([grid, grid, 0.01]) land_surface(grid == cell_mm);
    translate([-1, -1, 0]) cube([map_w + 2, map_h + 2, base_mm + coast_mm]);
}

module outline2d() polygon(outline_points, outline_paths);
module land2d() polygon(land_points, land_paths);
module frame2d() if (frame_kind == "outline") offset(r = frame_w) outline2d();
    else offset(delta = frame_w) outline2d();

// transverse Mercator on GRS80: tm = [lat0, lon0, k0, x0, y0], checked against prep's control points
tm_a = 6378137;
tm_f = 1 / 298.257222101;
tm_e2 = 2 * tm_f - tm_f * tm_f;
tm_ep2 = tm_e2 / (1 - tm_e2);
function tm_m(p) = tm_a * ((1 - tm_e2 / 4 - 3 * tm_e2 ^ 2 / 64 - 5 * tm_e2 ^ 3 / 256) * p * PI / 180
    - (3 * tm_e2 / 8 + 3 * tm_e2 ^ 2 / 32 + 45 * tm_e2 ^ 3 / 1024) * sin(2 * p)
    + (15 * tm_e2 ^ 2 / 256 + 45 * tm_e2 ^ 3 / 1024) * sin(4 * p) - 35 * tm_e2 ^ 3 / 3072 * sin(6 * p));
function tmerc(lat, lon) = let(
    n = tm_a / sqrt(1 - tm_e2 * sin(lat) ^ 2), t = tan(lat) ^ 2, c = tm_ep2 * cos(lat) ^ 2,
    a = cos(lat) * (lon - tm[1]) * PI / 180, k0 = tm[2])
    [tm[3] + k0 * n * (a + (1 - t + c) * a ^ 3 / 6 + (5 - 18 * t + t * t + 72 * c - 58 * tm_ep2) * a ^ 5 / 120),
     tm[4] + k0 * (tm_m(lat) - tm_m(tm[0]) + n * tan(lat) * (a ^ 2 / 2 + (5 - t + 9 * c + 4 * c * c) * a ^ 4 / 24
         + (61 - 58 * t + t * t + 600 * c - 330 * tm_ep2) * a ^ 6 / 720))];
function map_mm(lat, lon) = (tmerc(lat, lon) - origin_m) * 1000 / map_scale;
for (q = tm_points) assert(norm(map_mm(q[0], q[1]) - [q[2], q[3]]) < 0.05, "the projection is off");

// a heart w wide: two circles on a square turned 45 degrees
module heart(w) { r = w / (2 + sqrt(2)); translate([0, -0.1 * w / 0.707]) rotate(45) {
    square(2 * r, center = true);
    translate([0, r]) circle(r); translate([r, 0]) circle(r); } }

cap_ratio = textmetrics("H", size = 10, font = label_font).size[1] / 10;  // capital height per text size

// each side: its name, which way from the heart, the baseline in capital heights
sides = [["right", 1, -0.5], ["left", -1, -0.5], ["upper right", 1, 0.3], ["upper left", -1, 0.3],
         ["lower right", 1, -1.3], ["lower left", -1, -1.3]];

// A mark is drawn only with a label: a mark with an empty label is no mark.
module one_mark2d(m) if (m[3] != "") {
    p = map_mm(m[0], m[1]);
    size = label_cap / cap_ratio;
    w = m[2] == "heart" ? heart_w : m[2] == "dot" ? dot_d : 0;
    gap = w / 2 + 0.25 * label_cap;
    side = sides[search([m[4]], sides)[0]];
    assert(!is_undef(side), "label_side is right, left, or upper or lower right or left");
    translate(p) {
        if (m[2] == "heart") heart(heart_w);
        if (m[2] == "dot") circle(d = dot_d);
        translate([side[1] * gap, side[2] * label_cap])
            text(m[3], size = size, font = label_font, halign = side[1] < 0 ? "right" : "left");
    }
}
module mark_label2d() for (m = all_marks) one_mark2d(m);

// One inlay layer in 2D. The marks win over every other layer, so a layer in another part than
// the marks gives way to them; layers in one part are drawn together.
module raw_layer2d(name) if (name == "marks") mark_label2d(); else if (has_layer(name)) layer2d(name);
module part_inlay2d(name) {
    mine = [for (l = inlay_names) if (count_in(part_layers(name), l) > 0) l];
    if (count_in(mine, "marks") == 0 && has_layer("marks")) difference() {
        union() for (l = mine) raw_layer2d(l);
        mark_label2d();
    }
    else for (l = mine) raw_layer2d(l);
}
module inlay2d() for (l = inlay_names) if (has_layer(l)) raw_layer2d(l);
module drawn2d() for (l = inlay_names) if (l != "marks" && has_layer(l)) raw_layer2d(l);

// a keyhole at its head centre; the slot runs up, so the piece hangs from the slot's end
module keyhole() translate([0, 0, -1]) {
    cylinder(d = head_d, h = keyhole_lip + 1);
    translate([-shank_w / 2, 0, 0]) cube([shank_w, slot_long, keyhole_lip + 1]);
    translate([0, 0, keyhole_lip + 1]) hull() {
        cylinder(d = head_d, h = keyhole_depth - keyhole_lip);
        translate([0, slot_long, 0]) cylinder(d = head_d, h = keyhole_depth - keyhole_lip);
    }
}
// the inlay's floor never reaches the pockets: it stays above base_mm, they end at keyhole_depth
module keyholes() for (k = keyholes) translate([k[0], k[1], 0]) keyhole();

// The back text, mirrored so it reads with the map turned over, centred near the lower edge, far
// below the keyholes.
module back_text() if (back && len(back_lines) > 0) {
    xs = [for (p = outline_points) p[0]];
    ys = [for (p = outline_points) p[1]];
    size = back_cap / cap_ratio;
    assert(len(keyholes) == 0 || min(ys) + back_bottom + len(back_lines) * back_cap * back_lead
           < min([for (k = keyholes) k[1]]) - head_d, "the back text reaches the keyholes");
    for (i = [0 : len(back_lines) - 1]) {
        assert(textmetrics(back_lines[i], size = size, font = label_font).advance[0] < max(xs) - min(xs) - 10,
               "a back line is wider than the back");
        translate([(min(xs) + max(xs)) / 2, min(ys) + back_bottom + (len(back_lines) - 1 - i) * back_cap * back_lead, -1])
            mirror([1, 0, 0]) linear_extrude(back_depth + 1)
                text(back_lines[i], size = size, font = label_font, halign = "center");
    }
}

// Buildings: each band is the roofs at one height, apart from every other band's, extruded from
// the base up to its top, so two bands meet at a wall and never overlap; the part keeps what
// stands above the relief, so it starts on the ground.
module buildings_solid() for (b = building_bands) linear_extrude(b[0]) building_band2d(b[1]);

// The parts. The inlay is not clipped to land: off the land it reaches outside the map, which the
// probes (map.py's tiling, check.py's parts_minus_union) catch, rather than being trimmed away. The land is cut by everything above the inlay's
// floor, not by the inlay itself, so no face of the cut lies on the land's top.
module inlay_cutter_of(name) difference() {
    linear_extrude(60) part_inlay2d(name);
    translate([0, 0, -inlay_depth]) relief();
}
module inlay_cutter() difference() {
    linear_extrude(60) inlay2d();
    translate([0, 0, -inlay_depth]) relief();
}
module base_body() difference() {
    union() { linear_extrude(frame_h) frame2d(); linear_extrude(base_mm) outline2d(); }
    keyholes();
    back_text();
}
module land_body() difference() {
    intersection() { relief(); linear_extrude(60) land2d(); }
    translate([-10, -10, -1]) cube([map_w + 20, map_h + 20, base_mm + 1]);
}
module buildings_body() difference() { buildings_solid(); relief(); }
module map_body() { base_body(); land_body(); if (has_layer("buildings")) buildings_body(); }

// A building stands above the relief, so it takes nothing from the land or the inlay under it.
module part(r) {
    layers = part_layers(r);
    if (count_in(layers, "base")) base_body();
    if (count_in(layers, "land")) difference() { land_body(); inlay_cutter(); }
    if (len([for (l = layers) if (is_inlay(l)) 1]) > 0) intersection() { relief(); inlay_cutter_of(r); }
    if (count_in(layers, "buildings")) buildings_body();
}

if (mode == "map") map_body();
else if (mode == "region") part(region);
// Probes: no two parts overlap, and together they are the map exactly (check.py runs the last two
// for a part; map.py compares volumes instead, see its PROBES).
else if (mode == "overlap") for (i = [0 : len(parts) - 2], j = [i + 1 : len(parts) - 1])
    intersection() { part(parts[i][0]); part(parts[j][0]); }
else if (mode == "union_minus_parts") difference() { map_body(); for (p = parts) part(p[0]); }
else if (mode == "parts_minus_union") difference() { for (p = parts) part(p[0]); map_body(); }
else if (mode == "bed_margin") {
    xs = [for (p = outline_points) p[0]];
    ys = [for (p = outline_points) p[1]];
    echo(bed_margin = bed - 2 * bed_edge - max(max(xs) - min(xs), max(ys) - min(ys)) - 2 * frame_w);
}
// the heart and label lie label_clear inside the land and away from the borders
else if (mode == "label_fits") {
    if (labelled) translate([0, 0, base_mm + 0.1]) linear_extrude(0.2) {
        difference() { mark_label2d(); offset(delta = -label_clear) land2d(); }
        if (has_layer("borders")) intersection() { mark_label2d(); offset(delta = label_clear) layer2d("borders"); }
    }
}
// what an opening at half the printable width takes off the drawn layers (not the marks, whose
// letters print at label_cap): thin bits, 1 mm high; map.py measures the largest one
else if (mode == "thin") linear_extrude(1) difference() {
    drawn2d();
    offset(r = thin_mm / 2 - 0.05) offset(r = -(thin_mm / 2 - 0.05)) drawn2d();
}
// the marks' inlay for all marks together: empty only when the relief leaves them none, as off
// the map; a mark off the land fails label_fits first
else if (mode == "marks") intersection() {
    relief();
    difference() { linear_extrude(60) mark_label2d(); translate([0, 0, -inlay_depth]) relief(); }
}
