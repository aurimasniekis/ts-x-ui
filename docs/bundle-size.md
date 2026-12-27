# Bundle sizes

Written from `pnpm size`, which builds small applications against `dist` and
fails when one of them loads code of a feature it does not use. Sizes are gzip
and include React (about 60 kB), Query and the other libraries used.

| Application | First load (gzip kB) | Loaded later (gzip kB) | Library code (kB, unminified) | Unwanted |
| --- | --- | --- | --- | --- |
| Button only | 15 | 0 | 5 | – |
| Minimal application | 130.4 | 0 | 60 | – |
| Authenticated application | 204.1 | 0 | 219 | – |
| CRUD application | 295.3 | 247.5 | 393 | – |
| Dashboard application | 235 | 0 | 260 | – |
| Calendar only | 50.6 | 0 | 60 | – |
| Everything | 630.6 | 180.1 | 654 | – |

"Button only" keeps React's DOM renderer out; it is the cost of the component
itself. "CRUD application" loads the code editor of `SchemaForm` later, when a
field needs it. "Everything" imports every module at once, which no application
should: routes are split by `createSPAConfig`.
