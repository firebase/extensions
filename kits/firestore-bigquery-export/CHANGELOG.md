## Version 0.1.4

- fix: update the `npm-shrinkwrap.json` pins of `semver` (7.8.5 to 7.8.6), `@google-cloud/firestore` (9.1.0 to 9.4.1) and `uuid` (9.0.1 to 11.1.1). The shrinkwrap ships with the package and fixes these versions in your install, so `npm audit fix` in your project could not update them. This clears the 13 moderate advisories `npm audit` reports for 0.1.3: `semver` 7.8.6 fixes a regular expression denial of service in range parsing, `@google-cloud/firestore` 9.4.1 no longer pulls in `rimraf`, `glob` and `minimatch`, and `uuid` is raised through an `overrides` entry because `@google-cloud/bigquery` 7 and the change tracker's Google Cloud client libraries still require `uuid` 9. No behaviour change.

## Version 0.1.3

- fix: update the `npm-shrinkwrap.json` pin of `websocket-driver` from 0.7.5 to 0.8.3. Five advisories published on 2026-12-01 affect versions below 0.8.1, one critical (message corruption and denial of service from a crafted client message) and four high (denial of service). `websocket-driver` comes from `firebase-admin` through `@firebase/database` and `faye-websocket`. The shrinkwrap ships with the package and fixes this version in your install, so `npm audit fix` in your project could not update it. No behaviour change.

## Version 0.1.2

- fix: update the `npm-shrinkwrap.json` dependency pins to patched releases of `proxy-addr` (2.0.8, IP spoofing through IPv4-mapped IPv6 trust subnets), `@grpc/grpc-js` (1.14.7), `body-parser` (2.4.0), `brace-expansion` (2.1.8), `qs` (6.17.1), `fast-xml-parser` (5.12.1) and `cross-spawn` (7.1.2, command injection on Windows when spawning batch files). The shrinkwrap ships with the package and fixes these versions in your install, so `npm audit fix` in your project could not update them. This clears every critical, high and low advisory `npm audit` reported for 0.1.1. The remaining moderate advisories (`uuid`, `glob`, `minimatch`) come from `@google-cloud/bigquery` 7 and the Google Cloud client libraries, which pin those versions themselves. No behaviour change.

## Version 0.1.1

- fix: 0.1.0 shipped the kit's devDependencies in its `npm-shrinkwrap.json`, so a consumer `npm ci` under npm 10 (the Cloud Functions buildpack) fails with `EBADPLATFORM` on the `@esbuild/*` platform binaries. 0.1.1 ships the pruned shrinkwrap. Do not use 0.1.0.
- Initial release of kit, see README for differences between the legacy extension and this kit

## Version 0.1.0

- Initial release of kit, see README for differences between the legacy extension and this kit
