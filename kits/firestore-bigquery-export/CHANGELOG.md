## Version 0.1.3

- fix: update the `npm-shrinkwrap.json` dependency pins to patched releases of `websocket-driver` (0.8.3). The shrinkwrap ships with the package and fixes these versions in your install, so `npm audit fix` in your project could not update them. This clears the critical advisory `npm audit` reported for 0.1.2. The remaining moderate advisories (`uuid`, `glob`, `minimatch`) come from `@google-cloud/bigquery` 7 and the Google Cloud client libraries, which pin those versions themselves. No behaviour change.
