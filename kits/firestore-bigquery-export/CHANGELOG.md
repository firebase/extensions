## Version 0.1.3

- fix: update the `npm-shrinkwrap.json` pin of `websocket-driver` from 0.7.5 to 0.8.3. Five advisories published on 2026-12-01 affect versions below 0.8.1, one critical (message corruption and denial of service from a crafted client message) and four high (denial of service). `websocket-driver` comes from `firebase-admin` through `@firebase/database` and `faye-websocket`. The shrinkwrap ships with the package and fixes this version in your install, so `npm audit fix` in your project could not update it. No behaviour change.
