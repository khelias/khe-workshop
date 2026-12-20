// Poland relief map in one piece: the land rises inside a flat frame, with the
// voivodeship borders, a heart and a name inlaid flush in the frame's colour. Heights and shapes
// come from data/, prepared from open data by data/prep.py (ADR-003). It prints on its back, with
// two keyholes cut into the back, and in three colour parts: base (the frame and what the land
// stands on), land, inlay.

include <data/shapes.scad>
use <../../fonts/FamiljenGrotesk-SemiBold.ttf>

mode = "map";   // map | region | overlap | union_minus_parts | parts_minus_union | bed_margin | label_fits
region = "base";               // which part mode="region" renders: base | land | inlay
grid = cell_mm;                // the print's grid; the exports take cell_mm * coarse, every second cell
assert(grid == cell_mm || grid == cell_mm * coarse, "grid is cell_mm or cell_mm * coarse");

// A heart at a place with its name beside it, inlaid flush in the base's colour.
label = "";
place = [53.7784, 20.4801];    // latitude, longitude (Olsztyn)
label_side = "right";          // right | left of the heart, level with it, or upper right | upper left | lower right | lower left
label_font = "Familjen Grotesk:style=SemiBold";
label_cap = 5.4;               // the label's capital height
mark = "heart";                // heart | none
heart_w = 7;                   // the heart's width
inlay_depth = 0.6;             // the inlay's depth under the relief's top
borders = true;                // the voivodeship borders, border_mm wide, inlaid as the label is
label_clear = 0.8;             // the heart and label keep this far from the coast and the borders
frame_w = 5;                   // a flat band round the map in the base's colour, which prints in place of a brim
frame_h = 1.2;

head_d = 9.5;        // a screw head passes here
shank_w = 4.6;       // the screw's shank slides up this slot
slot_long = 14;      // head centre to slot end
keyhole_depth = 2.4; // into the back, under the base's top
keyhole_lip = 1.2;   // material under the head, from the back

bed = 260;
bed_edge = 5.1;      // a brim and its gap round the piece; the frame is less

$fn = 32;

assert(region == "base" || region == "land" || region == "inlay", "region is base, land or inlay");
assert(mark == "heart" || mark == "none", "mark is heart or none");
assert(frame_h <= base_mm, "the frame stays in the base");
assert(inlay_depth <= coast_mm, "the inlay stays above the base");
assert(keyhole_depth < base_mm, "the keyholes stay under the base's top");
labelled = label != "";
assert(!labelled || (let(f = fontmetrics(font = label_font).font) f.family == "Familjen Grotesk"
       && f.style == "SemiBold"), "the label font did not load");

map_w = (grid_cells[0] - 1) * cell_mm;
map_h = (grid_cells[1] - 1) * cell_mm;

// The relief down to the bed: surface() stands on its lowest value less one unit, so a slab
// under it reaches z = 0.
module relief() union() {
    scale([grid, grid, 0.01]) surface(file = grid == cell_mm ? "data/land.dat" : "data/land-coarse.dat", convexity = 5);
    translate([-1, -1, 0]) cube([map_w + 2, map_h + 2, base_mm + coast_mm]);
}

module outline2d() polygon(outline_points, outline_paths);
module land2d() polygon(land_points, land_paths);
module borders2d() if (borders) polygon(borders_points, borders_paths);
module frame2d() offset(r = frame_w) outline2d();

// EPSG:2180 (PUWG 1992): transverse Mercator on GRS80, central meridian 19 E, scale 0.9993
tm_a = 6378137;
tm_f = 1 / 298.257222101;
tm_e2 = 2 * tm_f - tm_f * tm_f;
tm_ep2 = tm_e2 / (1 - tm_e2);
function tm_m(p) = tm_a * ((1 - tm_e2 / 4 - 3 * tm_e2 ^ 2 / 64 - 5 * tm_e2 ^ 3 / 256) * p * PI / 180
    - (3 * tm_e2 / 8 + 3 * tm_e2 ^ 2 / 32 + 45 * tm_e2 ^ 3 / 1024) * sin(2 * p)
    + (15 * tm_e2 ^ 2 / 256 + 45 * tm_e2 ^ 3 / 1024) * sin(4 * p) - 35 * tm_e2 ^ 3 / 3072 * sin(6 * p));
function puwg(lat, lon) = let(
    n = tm_a / sqrt(1 - tm_e2 * sin(lat) ^ 2), t = tan(lat) ^ 2, c = tm_ep2 * cos(lat) ^ 2,
    a = cos(lat) * (lon - 19) * PI / 180, k0 = 0.9993)
    [500000 + k0 * n * (a + (1 - t + c) * a ^ 3 / 6 + (5 - 18 * t + t * t + 72 * c - 58 * tm_ep2) * a ^ 5 / 120),
     -5300000 + k0 * (tm_m(lat) + n * tan(lat) * (a ^ 2 / 2 + (5 - t + 9 * c + 4 * c * c) * a ^ 4 / 24
         + (61 - 58 * t + t * t + 600 * c - 330 * tm_ep2) * a ^ 6 / 720))];
function map_mm(lat, lon) = (puwg(lat, lon) - origin_m) * 1000 / map_scale;
for (q = tm_points) assert(norm(map_mm(q[0], q[1]) - [q[2], q[3]]) < 0.05, "the projection is off");

// a heart w wide: two circles on a square turned 45 degrees
module heart(w) { r = w / (2 + sqrt(2)); translate([0, -0.1 * w / 0.707]) rotate(45) {
    square(2 * r, center = true);
    translate([0, r]) circle(r); translate([r, 0]) circle(r); } }

cap_ratio = textmetrics("H", size = 10, font = label_font).size[1] / 10;  // capital height per text size

// each side: its name, which way from the heart, the baseline in capital heights
sides = [["right", 1, -0.5], ["left", -1, -0.5], ["upper right", 1, 0.3], ["upper left", -1, 0.3],
         ["lower right", 1, -1.3], ["lower left", -1, -1.3]];

module mark_label2d() if (labelled) {
    p = map_mm(place[0], place[1]);
    size = label_cap / cap_ratio;
    gap = heart_w / 2 + 0.25 * label_cap;
    side = sides[search([label_side], sides)[0]];
    assert(!is_undef(side), "label_side is right, left, or upper or lower right or left");
    translate(p) {
        if (mark == "heart") heart(heart_w);
        translate([side[1] * gap, side[2] * label_cap])
            text(label, size = size, font = label_font, halign = side[1] < 0 ? "right" : "left");
    }
}

module inlay2d() { borders2d(); mark_label2d(); }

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

// The parts. The inlay is not clipped to land: off the land it reaches outside the map, which the
// probes catch, rather than being trimmed away. The land is cut by everything above the inlay's
// floor, not by the inlay itself, so no face of the cut lies on the land's top.
module inlay_cutter() if (borders || labelled) difference() {
    linear_extrude(60) inlay2d();
    translate([0, 0, -inlay_depth]) relief();
}
module inlay_body() intersection() { relief(); inlay_cutter(); }
module base_body() difference() {
    union() { linear_extrude(frame_h) frame2d(); linear_extrude(base_mm) outline2d(); }
    keyholes();
}
module land_body() difference() {
    intersection() { relief(); linear_extrude(60) land2d(); }
    translate([-10, -10, -1]) cube([map_w + 20, map_h + 20, base_mm + 1]);
}
module map_body() { base_body(); land_body(); }
module part(r) if (r == "base") base_body(); else if (r == "land") difference() { land_body(); inlay_cutter(); }
    else inlay_body();

regions = ["base", "land", "inlay"];

if (mode == "map") map_body();
else if (mode == "region") part(region);
// Probes: no two parts overlap, and together they are the map exactly.
else if (mode == "overlap") for (i = [0 : 1], j = [i + 1 : 2]) intersection() { part(regions[i]); part(regions[j]); }
else if (mode == "union_minus_parts") difference() { map_body(); for (r = regions) part(r); }
else if (mode == "parts_minus_union") difference() { for (r = regions) part(r); map_body(); }
else if (mode == "bed_margin") {
    xs = [for (p = outline_points) p[0]];
    ys = [for (p = outline_points) p[1]];
    echo(bed_margin = bed - 2 * bed_edge - max(max(xs) - min(xs), max(ys) - min(ys)) - 2 * frame_w);
}
// the heart and label lie label_clear inside the land and away from the borders
else if (mode == "label_fits") if (labelled) {
    translate([0, 0, base_mm + 0.1]) linear_extrude(0.2) {
        difference() { mark_label2d(); offset(delta = -label_clear) land2d(); }
        intersection() { mark_label2d(); offset(delta = label_clear) borders2d(); }
    }
}
