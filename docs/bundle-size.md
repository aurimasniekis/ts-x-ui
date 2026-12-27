# Bundle sizes

Written from `pnpm size`, which builds small applications against `dist` and
fails when one of them loads code of a feature it does not use. Sizes are gzip
and include React (about 60 kB), Query and the other libraries used.

| Application | First load (gzip kB) | Loaded later (gzip kB) | Library code (kB, unminified) | Unwanted |
| --- | --- | --- | --- | --- |
| Button only | 15 | 0 | 5 | – |
| Minimal application | 128.9 | 0 | 53 | – |
| Authenticated application | 201.3 | 0 | 207 | – |
| CRUD application | 292.3 | 247.5 | 379 | – |
| Dashboard application | 232.3 | 0 | 248 | – |
| Calendar only | 50.2 | 0 | 58 | – |
| Everything | 625.6 | 180.1 | 631 | – |

"Button only" keeps React's DOM renderer out; it is the cost of the component
itself. "CRUD application" loads the code editor of `SchemaForm` later, when a
field needs it. "Everything" imports every module at once, which no application
should: routes are split by `createSPAConfig`.
