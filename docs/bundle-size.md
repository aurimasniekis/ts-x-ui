# Bundle sizes

Written from `pnpm size`, which builds small applications against `dist` and
fails when one of them loads code of a feature it does not use. Sizes are gzip
and include React (about 60 kB), Query and the other libraries used.

| Application | First load (gzip kB) | Loaded later (gzip kB) | Library code (kB, unminified) | Unwanted |
| --- | --- | --- | --- | --- |
| Button only | 15 | 0 | 5 | – |
| Minimal application | 127.9 | 0 | 48 | – |
| Authenticated application | 198.5 | 0 | 192 | – |
| CRUD application | 288.4 | 247.5 | 360 | – |
| Dashboard application | 229.5 | 0 | 234 | – |
| Everything | 615.5 | 180.1 | 583 | – |

"Button only" keeps React's DOM renderer out; it is the cost of the component
itself. "CRUD application" loads the code editor of `SchemaForm` later, when a
field needs it. "Everything" imports every module at once, which no application
should: routes are split by `createSPAConfig`.
