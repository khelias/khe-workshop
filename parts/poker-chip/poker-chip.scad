// Poker chip: a remix of OptimalObjects' Easy 2-Piece Poker Chips (Thingiverse 6946415,
// CC BY-SA 4.0, see source/SOURCE.md). The two halves snap together around an M6 washer,
// for weight. Each face carries a flush colour inlay, printed face down in its first
// layers: a title under a star on the black half, a name on the gold half.

use <../../fonts/BarlowCondensed-Bold.ttf>

part = "black-half";
title = "ALL IN";
name = "ÄSS";

F = "Barlow Condensed:style=Bold";
CAP_PER_SIZE = 700 / 720;  // Barlow's cap height over OpenSCAD's text size

/* The face: text stays inside inner_r, the face's groove starts at 11.5 mm */
inner_r = 10.6;
title_cap = 6.2;
title_y = -1.2;
title_gap = 0.62;   // between letters
title_grow = 0.05;  // fuller strokes on the black half, where the first print lost thin ones
star_r = 2.7;
star_y = 8.2;
name_cap = 5.0;
name_gap = 0.5;     // added between letters: ÄSS keeps 0.65 mm between its inked letters, a long name less
dot_spread = 0.45;  // Ä, Ö and Ü dots move apart, up and grow, so the gap between them prints
dot_raise = 0.12;
dot_grow = 0.03;
black_depth = 0.6;
gold_depth = 0.4;

/* The washer, M6 DIN 9021, at its nominal 18 x 1.6 mm. A hot-dip galvanised one runs thicker,
   and those the chips were printed for closed in this pocket. */
pocket_r = 9.4;
black_floor = 0.8;
gold_floor = 0.6;
washer = [18, 6.4, 1.6];
half_h = 3.3;
plate_dx = 22;

$fn = 256;

assert(let(f = fontmetrics(font = F).font) f.family == "Barlow Condensed" && f.style == "Bold",
       "the font did not load");

/* Text, one letter at a time, so letters keep their gap and dots move apart */
UMLAUTS = "ÄÖÜ";
BASES = "AOU";
function size_of(cap) = cap / CAP_PER_SIZE;
function metrics(ch, cap) = textmetrics(ch, size = size_of(cap), font = F);
function base_of(ch) = [for (i = [0 : len(UMLAUTS) - 1]) if (UMLAUTS[i] == ch) BASES[i]];
function extra(ch, cap) = len(base_of(ch)) ? dot_spread + dot_grow * cap : 0;
function xs(s, cap, gap, i = 0, x = 0) =
    i >= len(s) ? [] :
    concat([x], xs(s, cap, gap, i + 1,
                   x + metrics(s[i], cap).advance[0]
                     + (i + 1 < len(s) ? gap + extra(s[i], cap) + extra(s[i + 1], cap) : 0)));
function inked(s) = [for (i = [0 : len(s) - 1]) if (s[i] != " ") i];
// Left, right, top and bottom of the inked letters, before centring.
function box(s, cap, gap) =
    let(x = xs(s, cap, gap), ink = inked(s), m = [for (i = ink) metrics(s[i], cap)],
        first = ink[0], last = ink[len(ink) - 1])
    [x[first] + metrics(s[first], cap).position[0],
     x[last] + metrics(s[last], cap).position[0] + metrics(s[last], cap).size[0],
     max([for (k = [0 : len(ink) - 1]) m[k].position[1] + m[k].size[1]
                                         + (len(base_of(s[ink[k]])) ? (dot_raise + dot_grow) * cap : 0)]),
     min([for (k = [0 : len(ink) - 1]) m[k].position[1]])];
// The largest scale, up to 1, at which a box of half width a and edge y (from the centre line
// cy) stays inside inner_r.
function fit_s(a, y, cy) =
    let(p = a * a + y * y, q = 2 * cy * y, r = cy * cy - inner_r * inner_r)
    (-q + sqrt(q * q - 4 * p * r)) / (2 * p);
function scale_of(s, cap, gap, cy) =
    let(b = box(s, cap, gap), a = (b[1] - b[0]) / 2)
    min(1, fit_s(a, b[2] - cap / 2, cy), fit_s(a, b[3] - cap / 2, cy));

module glyph(ch, cap) {
    base = base_of(ch);
    if (len(base)) {
        text(base[0], size = size_of(cap), font = F);
        m = metrics(ch, cap);
        mid = m.position[0] + m.size[0] / 2;
        for (side = [-1, 1])
            translate([side * dot_spread, dot_raise * cap]) offset(r = dot_grow * cap)
                intersection() {
                    difference() {
                        text(ch, size = size_of(cap), font = F);
                        text(base[0], size = size_of(cap), font = F);
                    }
                    translate([side < 0 ? mid - 40 : mid, -40]) square([40, 80]);
                }
    } else {
        text(ch, size = size_of(cap), font = F);
    }
}

// A line of text centred on its letters and its cap height, then fitted inside inner_r at cy.
module line(s, cap, gap, cy) {
    if (len(inked(s))) {
        x = xs(s, cap, gap);
        b = box(s, cap, gap);
        translate([0, cy]) scale(scale_of(s, cap, gap, cy))
            for (i = inked(s)) translate([x[i] - (b[0] + b[1]) / 2, -cap / 2]) glyph(s[i], cap);
    }
}

module star(r, inner = 0.45) {
    polygon([for (i = [0 : 9]) let(a = 90 + i * 36, rr = i % 2 ? r * inner : r) [rr * cos(a), rr * sin(a)]]);
}

module title_face() {
    offset(r = title_grow) line(title, title_cap, title_gap, title_y);
    translate([0, star_y]) star(star_r);
}

module name_face() line(name, name_cap, name_gap, 0);

/* The halves, face down as they print. The model's halves stand at x -100 and y 25 and -25. */
module pocket(floor) translate([0, 0, floor]) cylinder(r = pocket_r, h = half_h);

module black_object() difference() {
    union() {
        translate([100, -25, 0]) import("source/1_Top.stl");
        cylinder(r = 8, h = 1.5);              // fills the source's "1"
    }
    pocket(black_floor);
}

module gold_object() difference() {
    translate([100, 25, 0]) import("source/1_Base.stl");
    translate([0, 0, 1.56]) cylinder(r = 8, h = half_h);  // removes the source's raised "1"
    pocket(gold_floor);
}

// The face is seen from below, so the text is mirrored.
module ink(depth) translate([0, 0, -0.01]) linear_extrude(depth + 0.01) mirror([0, 1]) children();

module black_text() intersection() { black_object(); ink(black_depth) title_face(); }
module black_half() difference() { black_object(); ink(black_depth) title_face(); }
module gold_text() intersection() { gold_object(); ink(gold_depth) name_face(); }
module gold_half() difference() { gold_object(); ink(gold_depth) name_face(); }

/* Assembled: the black half turns over onto the gold one, the washer between them */
module up() translate([0, 0, half_h]) mirror([0, 0, 1]) mirror([0, 1, 0]) children();
module washer() translate([0, 0, gold_floor])
    difference() { cylinder(d = washer[0], h = washer[2]); translate([0, 0, -1]) cylinder(d = washer[1], h = washer[2] + 2); }

if (part == "black-half") black_half();
else if (part == "black-text") black_text();
else if (part == "black-object") black_object();
else if (part == "gold-half") gold_half();
else if (part == "gold-text") gold_text();
else if (part == "gold-object") gold_object();
else if (part == "plate-black-half") translate([-plate_dx, 0]) black_half();
else if (part == "plate-black-text") translate([-plate_dx, 0]) black_text();
else if (part == "plate-gold-half") translate([plate_dx, 0]) gold_half();
else if (part == "plate-gold-text") translate([plate_dx, 0]) gold_text();
else if (part == "black-up") up() black_half();
else if (part == "black-text-up") up() black_text();
else if (part == "washer") washer();
else if (part == "title-face") title_face();
else if (part == "name-face") name_face();
// Probes
else if (part == "overlap") {
    intersection() { black_half(); black_text(); }
    intersection() { gold_half(); gold_text(); }
}
else if (part == "union-minus-parts") {
    difference() { black_object(); black_half(); black_text(); }
    difference() { gold_object(); gold_half(); gold_text(); }
}
else if (part == "closed") intersection() { up() black_object(); gold_object(); }
else if (part == "washer-fits") intersection() { washer(); union() { up() black_object(); gold_object(); } }
else if (part == "sizes") {
    echo(name_cap = name_cap * scale_of(name, name_cap, name_gap, 0));
    echo(title_cap = title_cap * scale_of(title, title_cap, title_gap, title_y));
    cube(1);
}
else assert(false, str("unknown part ", part));
