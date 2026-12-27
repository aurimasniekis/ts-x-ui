# Bundle sizes

Written from `pnpm size`, which builds small applications against `dist` and
fails when one of them loads code of a feature it does not use. Sizes are gzip
and include React (about 60 kB), Query and the other libraries used.

| Application | First load (gzip kB) | Loaded later (gzip kB) | Library code (kB, unminified) | Unwanted |
| --- | --- | --- | --- | --- |
| Button only | 15 | 0 | 5 | – |
| Minimal application | 128.9 | 0 | 53 | – |
| Authenticated application | 201.7 | 0 | 208 | – |
| CRUD application | 292.9 | 247.5 | 381 | – |
| Dashboard application | 232.6 | 0 | 249 | – |
| Calendar only | 50.6 | 0 | 59 | – |
| Everything | 626.4 | 180.1 | 635 | – |

"Button only" keeps React's DOM renderer out; it is the cost of the component
itself. "CRUD application" loads the code editor of `SchemaForm` later, when a
field needs it. "Everything" imports every module at once, which no application
should: routes are split by `createSPAConfig`.
