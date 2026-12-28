# Bundle sizes

Written from `pnpm size`, which builds small applications against `dist` and
fails when one of them loads code of a feature it does not use. Sizes are gzip
and include React (about 60 kB), Query and the other libraries used.

| Application | First load (gzip kB) | Loaded later (gzip kB) | Library code (kB, unminified) | Unwanted |
| --- | --- | --- | --- | --- |
| Button only | 15 | 0 | 5 | – |
| Minimal application | 131.1 | 0 | 63 | – |
| Authenticated application | 205.1 | 0 | 224 | – |
| CRUD application | 296.8 | 247.5 | 401 | – |
| Dashboard application | 235.9 | 0 | 265 | – |
| Calendar only | 50.6 | 0 | 60 | – |
| Everything | 633.3 | 180.1 | 669 | – |

"Button only" keeps React's DOM renderer out; it is the cost of the component
itself. "CRUD application" loads the code editor of `SchemaForm` later, when a
field needs it. "Everything" imports every module at once, which no application
should: routes are split by `createSPAConfig`.
