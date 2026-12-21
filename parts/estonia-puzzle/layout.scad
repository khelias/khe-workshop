// The cut, read by estonia-puzzle.scad and by scripts/test_estonia_puzzle.py: one JSON list per line.
// A cell is [column, row], counted from the south-west. The land is the estonia-relief part's
// data/small-coarse.dat in squares of 14 of its cells, moved by 4.67 cells to the north, where at least
// half of the values are over 300 (land). One square is moved by hand, [3, 5] to [1, 3], so that Saaremaa
// stays an island.
heart = [[5, 7], [6, 6], [6, 7], [6, 8], [7, 5], [7, 6], [7, 7], [8, 6], [8, 7], [8, 8], [9, 7]];
// The mainland's six pieces, Saaremaa and Hiiumaa
pieces = [[[10, 9], [10, 10], [11, 9], [12, 9], [13, 8], [13, 9], [14, 8], [14, 9], [15, 9]], [[4, 5], [4, 6], [4, 7], [4, 8], [5, 4], [5, 5], [5, 6], [5, 8], [6, 4], [6, 5], [7, 2], [7, 3], [7, 4], [8, 3]], [[6, 9], [7, 8], [7, 9], [8, 9], [9, 8], [9, 9], [10, 8], [11, 7], [11, 8], [12, 7], [12, 8], [13, 7]], [[8, 4], [9, 3], [9, 4], [10, 3], [10, 4], [11, 3], [12, 3], [13, 3], [13, 4], [13, 5], [14, 3]], [[10, 2], [11, 1], [11, 2], [12, 0], [12, 1], [12, 2], [13, 1], [13, 2], [14, 1], [14, 2]], [[8, 5], [9, 5], [9, 6], [10, 5], [10, 6], [10, 7], [11, 4], [11, 5], [11, 6], [12, 4], [12, 5], [12, 6]], [[0, 4], [1, 3], [1, 4], [1, 5], [2, 4], [2, 5]], [[1, 7], [2, 7]]];
// How the pieces print, in two rows: each its place in `pieces` and 1 when turned a quarter
rows = [[[1, 1], [5, 0], [0, 0], [2, 0], [3, 0]], [[4, 0], [6, 0], [7, 0]]];
