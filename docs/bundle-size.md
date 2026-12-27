# Bundle sizes

Written from `pnpm size`, which builds small applications against `dist` and
fails when one of them loads code of a feature it does not use. Sizes are gzip
and include React (about 60 kB), Query and the other libraries used.

| Application | First load (gzip kB) | Loaded later (gzip kB) | Library code (kB, unminified) | Unwanted |
| --- | --- | --- | --- | --- |
| Button only | 15 | 0 | 5 | – |
| Minimal application | 130.2 | 0 | 59 | – |
| Authenticated application | 203.2 | 0 | 215 | – |
| CRUD application | 294.4 | 247.5 | 388 | – |
| Dashboard application | 234.1 | 0 | 256 | – |
| Calendar only | 50.6 | 0 | 59 | – |
| Everything | 628.1 | 180.1 | 642 | – |

"Button only" keeps React's DOM renderer out; it is the cost of the component
itself. "CRUD application" loads the code editor of `SchemaForm` later, when a
field needs it. "Everything" imports every module at once, which no application
should: routes are split by `createSPAConfig`.
