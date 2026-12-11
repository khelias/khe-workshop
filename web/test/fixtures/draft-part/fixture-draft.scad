// A made-up part for the room's tests: a draft with an assembly and batch plates.
include <shapes.scad>
mode = "box";
if (mode == "box") { box_base(); box_cap(); }
if (mode == "base") box_base();
if (mode == "cap") box_cap();
