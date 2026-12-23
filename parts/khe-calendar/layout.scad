// The board, read by khe-calendar.scad, by scripts/test_khe_calendar.py and by the page's game: one JSON list per line.
// A cell [a, b, t] of the triangle lattice has the corners (a,b), (a+1,b), (a,b+1) when t is 0
// and (a+1,b), (a+1,b+1), (a,b+1) when t is 1. The other lists name cells by their place in `cells`.
cells = [[-3, -1, 1], [-3, 0, 0], [-3, 0, 1], [-3, 1, 0], [-3, 1, 1], [-3, 2, 0], [-3, 2, 1], [-2, -2, 1], [-2, -1, 0], [-2, -1, 1], [-2, 0, 0], [-2, 0, 1], [-2, 1, 0], [-2, 1, 1], [-2, 2, 0], [-2, 2, 1], [-1, -3, 1], [-1, -2, 0], [-1, -2, 1], [-1, -1, 0], [-1, -1, 1], [-1, 0, 0], [-1, 0, 1], [-1, 1, 0], [-1, 1, 1], [-1, 2, 0], [-1, 2, 1], [0, -3, 0], [0, -3, 1], [0, -2, 0], [0, -2, 1], [0, -1, 0], [0, -1, 1], [0, 0, 0], [0, 0, 1], [0, 1, 0], [0, 1, 1], [0, 2, 0], [1, -3, 0], [1, -3, 1], [1, -2, 0], [1, -2, 1], [1, -1, 0], [1, -1, 1], [1, 0, 0], [1, 0, 1], [1, 1, 0], [2, -3, 0], [2, -3, 1], [2, -2, 0], [2, -2, 1], [2, -1, 0], [2, -1, 1], [2, 0, 0]];
// January to December and the 1st to the 31st, clockwise on the board, and Monday to Sunday round its middle
months = [11, 12, 13, 23, 24, 35, 34, 44, 43, 42, 41, 40];
days = [1, 2, 3, 4, 5, 6, 14, 15, 25, 26, 37, 36, 46, 45, 53, 52, 51, 50, 49, 48, 47, 39, 38, 28, 27, 16, 17, 7, 8, 0, 9];
weekdays = [21, 22, 33, 32, 31, 20, 29];
// Cells no date uses, always covered
blanks = [10, 30, 18, 19];
// The nine pieces as they lie on Thursday 24 December, the day's one solution
pieces = [[26, 36, 37, 45, 46, 53], [6, 13, 14, 15, 23, 25], [3, 4, 5, 10, 11, 12], [21, 22, 24, 33, 34, 35], [38, 39, 47, 48, 49, 50], [41, 42, 43, 44, 51, 52], [18, 19, 20, 29, 30, 31], [0, 1, 2, 8, 9], [7, 16, 17, 27]];
