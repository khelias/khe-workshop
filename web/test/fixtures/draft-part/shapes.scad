// The two halves of the fixture's box, 40 mm square so a batch plate holds a 5 x 5 grid.
module box_base() difference() {
    translate([-20, -20, 0]) cube([40, 40, 10]);
    translate([-18, -18, 2]) cube([36, 36, 9]);
}
module box_cap() translate([-20, -20, 10]) cube([40, 40, 4]);
