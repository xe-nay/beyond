# Muscle map

`male.json` and `female.json`: Yond flat, front (`v: f`) and back (`v: r`). The muscles, their division and their curves come from
[Open-Muscle-Map](https://github.com/PerspicaciousGuy/Open-Muscle-Map) (commit `df85e6c`), MIT licence (see `LICENSE`), with both sides made alike,
a clear space kept between them, and a head, eyes, hair and hands of our own. The plates are schematic
regions, not exact anatomy.

A plate has its outline `d`, bounds `b`, and either its part `m` (`src/domain/anatomy.ts`) or what else it is `k`. The chest and the middle of the
back are drawn whole on the whole body (`u`: the parts in them) and cut into their parts (`c`) for the close view inside an exercise. `at` is the
point the part's name points at.
