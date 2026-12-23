// The KHE mark: the cube with the name beside it, as khe.ee's header has them.
use <khe-cube.scad>
use <../../fonts/FamiljenGrotesk-SemiBold.ttf>
name_width = 2.874;  // the mark's width, for a cube 1 high

// The cube `height` mm tall, its faces `gap` mm apart, the whole centred on the origin.
module khe_mark(height, gap) translate([-name_width * height / 2, 0]) {
    translate([.43 * height, 0]) khe_cube(height, gap);
    translate([1.02 * height, 0]) text("KHE.ee", size = .44 * height, font = "Familjen Grotesk:style=SemiBold", valign = "center", spacing = .97);
}
