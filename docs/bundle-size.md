# Bundle sizes

Written from `pnpm size`, which builds small applications against `dist` and
fails when one of them loads code of a feature it does not use. Sizes are gzip
and include React (about 60 kB), Query and the other libraries used.

| Application | First load (gzip kB) | Loaded later (gzip kB) | Library code (kB, unminified) | Unwanted |
| --- | --- | --- | --- | --- |
| Button only | 15 | 0 | 5 | – |
| Minimal application | 128.7 | 0 | 52 | – |
| Authenticated application | 201.1 | 0 | 206 | – |
| CRUD application | 291.4 | 247.5 | 375 | – |
| Dashboard application | 232.1 | 0 | 247 | – |
| Everything | 618.7 | 180.1 | 598 | – |

"Button only" keeps React's DOM renderer out; it is the cost of the component
itself. "CRUD application" loads the code editor of `SchemaForm` later, when a
field needs it. "Everything" imports every module at once, which no application
should: routes are split by `createSPAConfig`.
