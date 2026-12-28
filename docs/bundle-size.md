# Bundle sizes

Written from `pnpm size`, which builds small applications against `dist` and
fails when one of them loads code of a feature it does not use. Sizes are gzip
and include React (about 60 kB), Query and the other libraries used.

| Application | First load (gzip kB) | Loaded later (gzip kB) | Library code (kB, unminified) | Unwanted |
| --- | --- | --- | --- | --- |
| Button only | 15 | 0 | 5 | – |
| Minimal application | 131.3 | 0 | 64 | – |
| Authenticated application | 205.4 | 0 | 226 | – |
| CRUD application | 297.7 | 247.5 | 405 | – |
| Dashboard application | 236.3 | 0 | 267 | – |
| Calendar only | 50.6 | 0 | 60 | – |
| Everything | 634.1 | 180.1 | 673 | – |

"Button only" keeps React's DOM renderer out; it is the cost of the component
itself. "CRUD application" loads the code editor of `SchemaForm` later, when a
field needs it. "Everything" imports every module at once, which no application
should: routes are split by `createSPAConfig`.
