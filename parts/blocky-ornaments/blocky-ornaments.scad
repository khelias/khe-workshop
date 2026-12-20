// Blocky tree ornaments: three flat pixel pictures, a tree, a bauble with the knitted
// eight-point star and a bunny in a Santa hat. The base colour fills the whole thickness and
// every other colour only the top `inlay`, so a plate changes colour a few times, not on
// every layer. Each ornament prints face up and hangs from the loop at its top.

design = "tree";   // tree | bauble | bunny
mode = "whole";    // whole | region | overlap | union_minus_parts | parts_minus_union
region = "G";      // a colour letter of the design, for mode "region"

px = 3;            // pixel size
thick = 4.2;
inlay = 0.6;       // three 0.2 mm layers of colour on top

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

// Each design's colours, its base colour first.
designs = [["tree", tree, "GWRY"], ["bauble", bauble, "RW"], ["bunny", bunny, "WKPR"]];
found = search([design], designs)[0];
assert(found != [], str("no design ", design));
entry = designs[found];
rows = entry[1];
colours = entry[2];
base = colours[0];

// Pixels of one letter between z0 and z1; "*" is every pixel.
module pixels(letter, z0, z1)
    for (r = [0 : len(rows) - 1], c = [0 : len(rows[r]) - 1])
        if (rows[r][c] != "." && (letter == "*" || rows[r][c] == letter))
            translate([c * px, (len(rows) - 1 - r) * px, z0]) cube([px, px, z1 - z0]);

module whole() pixels("*", 0, thick);

// The base colour is the slab under everything and its own pixels on top; another colour is
// only its pixels' top layers.
module colour_region(letter) {
    pixels(letter, thick - inlay, thick);
    if (letter == base) pixels("*", 0, thick - inlay);
}

module all_regions() for (i = [0 : len(colours) - 1]) colour_region(colours[i]);

if (mode == "whole") whole();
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
