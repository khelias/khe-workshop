// The KHE.ee cube, from khe-ui's src/mark.svg: three faces, each with its letter cut out.
view_height = 139;  // the mark's height in the SVG's units, its rounded outline included
centre = [80, 80];
ends = [[22.8, 47], [137.2, 47], [80, 146]];  // the inner edges run from the centre to these
letter_matrix = [[57.16, -33, 57.16, 33, 22.84, 47], [57.16, 33, 0, 66, 22.84, 47], [57.16, -33, 0, 66, 80, 80]];
letter_strokes = [  // K on the top face, H on the left, E on the right
    [[[.3, .24], [.3, .76]], [[.7, .24], [.33, .5], [.7, .76]]],
    [[[.3, .24], [.3, .76]], [[.7, .24], [.7, .76]], [[.3, .5], [.7, .5]]],
    [[[.32, .24], [.32, .76]], [[.32, .24], [.7, .24]], [[.32, .5], [.62, .5]], [[.32, .76], [.7, .76]]],
];

module rhombus(u, v) polygon([centre, u, u + v - centre, v]);
module letter(i) let(m = letter_matrix[i])
    multmatrix([[m[0], m[2], 0, m[4]], [m[1], m[3], 0, m[5]], [0, 0, 1, 0], [0, 0, 0, 1]])
        for (stroke = letter_strokes[i], k = [0 : len(stroke) - 2])
            hull() for (p = [stroke[k], stroke[k + 1]]) translate(p) circle(r = .09, $fn = 32);

// `height` mm tall round the origin, its faces `gap` mm apart
module khe_cube(height, gap) let(k = height / view_height) scale([k, -k]) translate(-centre) difference() {
    for (edges = [[0, 1], [0, 2], [1, 2]]) offset(r = 3.5, $fn = 48) rhombus(ends[edges[0]], ends[edges[1]]);
    for (end = ends) hull() for (p = [centre, 2 * end - centre]) translate(p) circle(d = gap / k, $fn = 24);
    for (i = [0 : 2]) letter(i);
}
