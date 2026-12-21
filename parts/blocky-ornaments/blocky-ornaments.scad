// Blocky tree ornaments: three flat pixel pictures, a tree, a bauble with the knitted
// eight-point star and a bunny in a Santa hat. An ornament turns on the tree, so its picture is
// on both faces: every other colour than the base is `inlay` deep at the top and at the bottom,
// and the base colour fills the middle. So a plate changes colour only in its three bottom and
// three top layers, as long as each ornament prints on its own plate: their base colours differ.
// Each prints flat and hangs from the loop at its top. They stand side by side, as the page
// shows them.

design = "tree";   // tree | bauble | bunny
mode = "whole";    // whole | set | region | overlap | union_minus_parts | parts_minus_union
region = "G";      // a colour letter of the design, for mode "region"

px = 3;            // pixel size
thick = 4.2;
inlay = 0.6;       // three 0.2 mm layers of colour on each face
gap = 12;          // between the ornaments, side by side

// One row a string, top row first. G green, R red, W white, Y yellow, K black, P pink.
tree = [
    ".......YYY.......",
    ".......Y.Y.......",
    ".......Y.Y.......",
    ".......YYY.......",
    "........Y........",
    ".......YYY.......",
    "......YYYYY......",
    ".......YYY.......",
    "........Y........",
    "........W........",
    ".......WGW.......",
    ".......GGG.......",
    "......WGRGW......",
    ".....WGGGGGW.....",
    "......GGGGG......",
    ".....WGRGGRW.....",
    "....WGGGGGGGW....",
    "...WGGGGGGGGGW...",
    "....RGGGGGGGR....",
    "...WGGGGRGGGGW...",
    "..WGGGGGGGGGGGW..",
    "..GGGGGGGGGRGGG..",
    ".WGGGRGGGGGGGGGW.",
    "WGGGGGGGGGGGGGGGW",
    "GGGGGGGGGGGGGGGGG",
    ".....RRRRRRR.....",
    "......RRRRR......",
    "......RRRRR......"
];

bauble = [
    ".....RRRRR.....",
    ".....R...R.....",
    ".....R...R.....",
    ".....RRRRR.....",
    "...RRRRRRRRR...",
    "..RRRRRRRRRRR..",
    ".RRRRWRRRWRRRR.",
    "RRRRRWWRWWRRRRR",
    "RRRRRWWWWWRRRRR",
    "RRWWWRWWWRWWWRR",
    "RRRWWWRWRWWWRRR",
    "RRRRWWWRWWWRRRR",
    "RRRWWWRWRWWWRRR",
    "RRWWWRWWWRWWWRR",
    "RRRRRWWWWWRRRRR",
    "RRRRRWWRWWRRRRR",
    ".RRRRWRRRWRRRR.",
    "..RRRRRRRRRRR..",
    "...RRRRRRRRR..."
];

bunny = [
    "............WW..",
    "........WWWWWP..",
    "........W..WWP..",
    "........W..WWP..",
    "..RRRR..WWWWWP..",
    ".RRRRRRRR...WP..",
    ".RR.RRRRRRR.WP..",
    "WWW..RRRRRRRRW..",
    "WWW..RRRRRRRRR..",
    ".....RRRRRRRRRR.",
    "....WWWWWWWWWWWW",
    "....WWWWWWWWWWWW",
    ".....WWWWWWWWWW.",
    ".....WWWWWWWWWW.",
    ".....WWWWWWWWWW.",
    ".....WWKWWWWKWW.",
    ".....WWKWWWWKWW.",
    ".....WWWWPPWWWW.",
    ".....WPWWWWWWPW.",
    ".....WWWWWWWWWW.",
    ".....WWWWWWWWWW."
];

// Each design's colours, its base colour first, in their order from left to right.
designs = [["bunny", bunny, "WKPR"], ["bauble", bauble, "RW"], ["tree", tree, "GWRY"]];
// The left edge of design n: the widths and gaps before it, the row centred on 0.
function row_before(n) = n == 0 ? 0 : row_before(n - 1) + len(designs[n - 1][1][0]) * px + gap;
function left(n) = row_before(n) - (row_before(len(designs)) - gap) / 2;
found = search([design], designs)[0];
assert(found != [], str("no design ", design));
colours = designs[found][2];
base = colours[0];

// A design's pixels of one letter between z0 and z1, in its place; "*" is every pixel.
module pixels(letter, z0, z1, n = found) {
    grid = designs[n][1];
    translate([left(n), 0, z0]) linear_extrude(z1 - z0)
        for (r = [0 : len(grid) - 1], c = [0 : len(grid[r]) - 1])
            if (grid[r][c] != "." && (letter == "*" || grid[r][c] == letter))
                translate([c, len(grid) / 2 - 1 - r] * px) square(px);
}

module whole(n = found) pixels("*", 0, thick, n);

// Every colour is its pixels in both faces; the base colour is the slab between them too.
module colour_region(letter) {
    pixels(letter, 0, inlay);
    pixels(letter, thick - inlay, thick);
    if (letter == base) pixels("*", inlay, thick - inlay);
}

module all_regions() for (i = [0 : len(colours) - 1]) colour_region(colours[i]);

if (mode == "whole") whole();
else if (mode == "set") for (n = [0 : len(designs) - 1]) whole(n);
else if (mode == "region") {
    assert(len(region) == 1 && search(region, colours) != [], str("no colour ", region, " in ", design));
    colour_region(region);
}
// Probes: no two colour regions overlap, and together they are the ornament exactly.
else if (mode == "overlap")
    for (i = [0 : len(colours) - 2], j = [i + 1 : len(colours) - 1])
        intersection() { colour_region(colours[i]); colour_region(colours[j]); }
else if (mode == "union_minus_parts") difference() { whole(); all_regions(); }
else if (mode == "parts_minus_union") difference() { all_regions(); whole(); }
else assert(false, str("no mode ", mode));
