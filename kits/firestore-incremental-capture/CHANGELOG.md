- fix: update `@google-cloud/bigquery` to ^8.3.1 (from ^7.6.0) and `@google-cloud/dataflow` to ^5.2.0 (from ^3.2.0), and update the `npm-shrinkwrap.json` dependency pins to patched releases of `semver` (7.8.6), `websocket-driver` (0.8.3), `proxy-addr` (2.0.8), `@grpc/grpc-js` (1.14.7), `body-parser` (2.4.0), `qs` (6.17.1), `fast-xml-parser` (5.12.1) and `protobufjs` (7.6.6), and drop `uuid`, `cross-spawn`, `brace-expansion`, `glob` and `minimatch`, which are no longer needed. The shrinkwrap ships with the package and fixes these versions in your install, so `npm audit fix` in your project could not update them. This clears every production advisory `npm audit` reported for 0.0.2-rc.3. The two client majors only raise their minimum Node.js version (the kit already requires Node.js 22); the kit's code is unchanged.

- docs: `LOCATION` now explains that it places the functions, that matching your Firestore database's location keeps them next to the data, and that it is also the Dataflow restore job's region unless `DATAFLOW_REGION` is set. No behaviour change; the functions were already deployed to this region.
- chore: run on firebase-functions ^7.3.3-rc.1, the same release candidate as the other kits
- The instance id now comes from `FIREBASE_KIT_INSTANCE_ID`, which the Firebase CLI (15.27.0 or later) provides to each kit instance; `INSTANCE_ID` is no longer a configuration parameter
- Fixed task dispatch failing with "Queue does not exist": the kit prefixed queue names with `kit-<instance id>-` itself, which the Admin SDK then prefixed again from `FIREBASE_KIT_INSTANCE_ID`. Changelog rows never reached BigQuery and restorations never started
- Full implementation, replacing the skeleton package: Firestore capture to a BigQuery changelog, Dataflow-based point-in-time restoration, and first-deploy provisioning. See the README for differences between the legacy extension and this kit.
- The restoration pipeline is consumed as a pinned, digest-verified release of GoogleCloudPlatform/firebase-extensions (`firestore-incremental-capture-pipeline-v0.1.0`) downloaded by `scripts/setup.sh`; Maven is no longer required.
- `onHttpRunRestoration` is deployed IAM-gated: `invoker: "private"` is set explicitly, so callers need `roles/run.invoker` on the function's Cloud Run service and must send an identity token. The legacy extension deployed this endpoint publicly invocable.

## Known issues

Both are pre-existing in the legacy extension and its pipeline; neither is new in this kit.

- Array fields do not survive restore: scalar arrays restore as arrays of empty maps, and reference, binary and null elements are corrupted or dropped, while the Dataflow job reports success ([GoogleCloudPlatform/firebase-extensions#1147](https://github.com/GoogleCloudPlatform/firebase-extensions/issues/1147)).
- The restoration pipeline's `adjustDate` shifts the restore point by the JVM's timezone offset on a non-UTC JVM. Dataflow workers run UTC, so deployed jobs are unaffected ([GoogleCloudPlatform/firebase-extensions#1149](https://github.com/GoogleCloudPlatform/firebase-extensions/issues/1149)).
