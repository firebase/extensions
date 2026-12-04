# @firebase-function-kits/firestore-bigquery-export

Stream a Cloud Firestore collection to BigQuery. This is the Stream Firestore to
BigQuery Firebase Extension as an npm package you add to your own Firebase
Functions codebase and deploy.

Each document write is serialized and inserted into a BigQuery changelog table.
Failed writes buffer through a Cloud Tasks queue (`syncBigQuery`) and are
retried.

Terms used below: a **codebase** is a directory of Cloud Functions source the
Firebase CLI deploys as a unit. A **kit** is this package declared by a `kit`
entry in `firebase.json`. An **instance** is one configured copy of the kit,
with its own `.env` and four functions; the CLI deploys each instance as a
codebase named after its instance id.

## Install

This assumes the latest Firebase CLI is installed and signed in, and that you
run the commands from your Firebase project directory (the one containing
`firebase.json`; `firebase init` creates it), linked to your project
(`firebase use <project-id>`). You also need Cloud Firestore on
the Blaze plan and Node.js 24 (22 or later is supported).

**Guided installer.** This creates the codebase under `function-kits/<kit-name>/`,
adds the `kit` entry to `firebase.json`, and prompts for each setting, writing
the answers to `function-kits/<kit-name>/config-<instance-id>/.env.<project-id>`:

```sh
firebase functions:kits:install --package @firebase-function-kits/firestore-bigquery-export@latest
```

It also asks for `FUNCTION_DEFAULT_REGION`. Enter the region your functions
will run in (`us-central1` for `nam5`; see [Region](#region)).

**Your own codebase.** From the `functions/` directory that `firebase init
functions` creates, install the kit plus `firebase-functions` and
`firebase-admin` as direct dependencies, on the major versions the kit uses
(currently 7 and 14). The kit's shrinkwrap nests its own copies, which the CLI
can't see: without them the deploy fails with `Couldn't find firebase-functions
package in your source code`.

```sh
npm install @firebase-function-kits/firestore-bigquery-export@0.1.1 firebase-functions@7 firebase-admin@14
npm install --save-dev typescript@5
```

## Required IAM

Nothing to do by hand. On the first deploy the CLI asks you to confirm these
roles (`This codebase uses declarative security … Continue? (y/N)`), then
creates a service account for the kit, grants them, and enables the APIs. Don't
set a custom runtime service account.

Without a terminal (for example in CI), there's no one to answer, so confirm
with `--force`. It accepts every prompt, so limit it to one instance:

```sh
firebase deploy --only functions:<instance-id> --force
```

| Role / API                     | Why                                                       |
| ------------------------------ | --------------------------------------------------------- |
| `roles/bigquery.dataEditor`    | create the dataset, table and views; insert rows          |
| `roles/bigquery.user`          | run BigQuery jobs and materialized views                  |
| `roles/datastore.user`         | write failed rows to `BACKUP_COLLECTION` (always granted) |
| `roles/eventarc.eventReceiver` | receive Firestore trigger events                          |
| `roles/run.invoker`            | let Eventarc and Cloud Tasks invoke the functions         |
| `roles/cloudtasks.enqueuer`    | enqueue failed writes onto `syncBigQuery`                 |
| `firestore.googleapis.com`     | receive document change events                            |
| `bigquery.googleapis.com`      | write to BigQuery                                         |

Setting `EVENTARC_CHANNEL` also adds `roles/eventarc.publisher` and
`eventarcpublishing.googleapis.com`. For a dataset in another project, grant
the kit's service account the `bigquery.*` roles there. For a CMEK dataset,
grant the BigQuery service account access to your KMS key. For a private
`TRANSFORM_FUNCTION`, grant the kit's service account `roles/run.invoker` on
that function; the kit sends its ID token in the `X-Serverless-Authorization`
header, so callable transform functions keep working.

## Usage

With your own codebase, this layout keeps the codebase and the instance's
`.env` in the `functions/` directory that `firebase init functions` creates:

```text
my-project/
  .firebaserc
  firebase.json
  functions/
    package.json    # "main": "lib/index.js", "engines": { "node": "24" }, "scripts": { "build": "tsc" }
    tsconfig.json   # compiles src/ to lib/
    .env
    src/index.ts
```

```ts
// functions/src/index.ts
export {
  fsexportbigquery, // Firestore trigger
  syncBigQuery, // retries failed writes from the queue
  initBigQuerySync, // creates BigQuery resources after the first deploy
  setupBigQuerySync, // updates them after later deploys
} from "@firebase-function-kits/firestore-bigquery-export";
```

```sh
# functions/.env — set these before the first deploy
COLLECTION_PATH=users
DATASET_ID=firestore_export
TABLE_ID=users
DATABASE_REGION=nam5          # your Firestore database's location
DATASET_LOCATION=us           # keep BigQuery data near the database
BACKUP_COLLECTION=users_bigquery_failures
```

Any setting you leave out is asked for at deploy (see
[Configuration](#configuration)). Without `BACKUP_COLLECTION`, rows that fail
every retry are lost.

## Deploy

In the `functions` entry `firebase init` created, add `kit` and `instances` and
remove `codebase` (a `kit` entry can't have one):

```json
{
  "functions": [
    {
      "source": "functions",
      "kit": "firestore-bigquery-export",
      "instances": { "default": "functions" },
      "predeploy": ["npm --prefix \"$RESOURCE_DIR\" run build"]
    }
  ]
}
```

`kit` is any name you choose (up to 40 lowercase letters, digits, `_`, `-`).
`instances` maps each instance id to the directory holding its `.env`. Function
names get a `kit-<instance-id>-` prefix, so this deploys
`kit-default-fsexportbigquery` and so on. Commands that take a codebase take
the instance id.

```sh
firebase deploy --only functions                 # all instances
firebase deploy --only functions:<instance-id>   # one instance
```

Deploy with the **latest** Firebase CLI. Older versions can fail to deploy the
kit or deploy it with problems.

**Check that it works.** The first deploy runs `initBigQuerySync`, which creates
the dataset with a `<TABLE_ID>_raw_changelog` table (one row per change) and a
`<TABLE_ID>_raw_latest` view (current state per document). This takes a
minute or two; wait until `firebase functions:log --only
kit-<instance-id>-initBigQuerySync` shows the view. Then, in the
[Firebase console](https://console.firebase.google.com/), add a document to
your `COLLECTION_PATH` collection. With the `.env` from [Usage](#usage), add
this to `users`:

```text
Document ID: alice
Fields:      name (string) = Alice
             age (number)  = 30
```

Then run this in the
[BigQuery console](https://console.cloud.google.com/bigquery):

```sql
SELECT document_id, operation, data, timestamp
FROM `<project-id>.<DATASET_ID>.<TABLE_ID>_raw_changelog`
ORDER BY timestamp DESC LIMIT 10
```

For the example document, the table is
`<project-id>.firestore_export.users_raw_changelog`, and the newest row has
`document_id` `alice`, `operation` `CREATE` and `data`
`{"name":"Alice","age":30}`.

The row can take a minute to appear. If it's missing, wait until `firebase
functions:log --only kit-<instance-id>-fsexportbigquery` shows `Firestore event
received by onDocumentWritten trigger` (at `LOG_LEVEL=info`), then query again.

## Configuration

Settings go in the instance's `.env` (or `.env.<project-id>`). If a setting
isn't there, the deploy asks you for it, suggesting the default, and saves your
answer to `.env.<project-id>`.

A value that contains `#` may need quotes in `.env`; see
[Quote settings that contain a hash sign](../README.md#quote-settings-that-contain-a-hash-sign).

A setting with **No** under "Can be blank" fails the deploy on a line like
`DATASET_ID=`. Give it a value, or remove the line and answer the prompt.

| Env var                             | Default            | Can be blank | Description                                                        |
| ----------------------------------- | ------------------ | ------------ | ------------------------------------------------------------------ |
| `DATABASE_REGION`                   | (none)             | Yes          | Firestore location; places the functions. No default: always set   |
| `COLLECTION_PATH`                   | `posts`            | No           | Collection to export; `{wildcard}` segments match subcollections   |
| `DATASET_ID`                        | `firestore_export` | No           | BigQuery dataset                                                   |
| `TABLE_ID`                          | `posts`            | No           | Prefix of the changelog table and view                             |
| `DATASET_LOCATION`                  | `us`               | No           | Dataset location; used only when the dataset is created            |
| `DATABASE`                          | `(default)`        | No           | Firestore database id                                              |
| `BIGQUERY_PROJECT_ID`               | project id         | No           | Dataset project, if different                                      |
| `BACKUP_COLLECTION`                 | (empty)            | Yes          | Firestore collection for rows whose insert failed. Recommended.    |
| `MAX_DISPATCHES_PER_SECOND`         | `100`              | Yes          | `syncBigQuery` dispatch rate (1-500)                               |
| `MAX_ENQUEUE_ATTEMPTS`              | `3`                | Yes          | Enqueue attempts before giving up (1-10)                           |
| `TRANSFORM_FUNCTION`                | (empty)            | Yes          | URL of an HTTP function that transforms rows before insert         |
| `TABLE_PARTITIONING`                | `NONE`             | Yes          | `HOUR`, `DAY`, `MONTH`, `YEAR` or `NONE`                           |
| `TIME_PARTITIONING_FIELD`           | (empty)            | Yes          | Partitioning column name                                           |
| `TIME_PARTITIONING_FIELD_TYPE`      | `omit`             | Yes          | `TIMESTAMP`, `DATETIME`, `DATE` or `omit`                          |
| `TIME_PARTITIONING_FIRESTORE_FIELD` | (empty)            | Yes          | Firestore field to partition on                                    |
| `CLUSTERING`                        | (empty)            | Yes          | Up to 4 comma-separated columns, e.g. `data,document_id,timestamp` |
| `WILDCARD_IDS`                      | `false`            | Yes          | Add a `path_params` column of `{wildcard}` values as JSON          |
| `USE_NEW_SNAPSHOT_QUERY_SYNTAX`     | `no`               | No           | `yes` / `no`                                                       |
| `EXCLUDE_OLD_DATA`                  | `no`               | Yes          | Skip the previous document state on updates (`yes` / `no`)         |
| `VIEW_TYPE`                         | `view`             | No           | `view`, `materialized_incremental`, `materialized_non_incremental` |
| `MAX_STALENESS`                     | (empty)            | Yes          | Materialized views: e.g. `INTERVAL "8:0:0" HOUR TO SECOND`         |
| `REFRESH_INTERVAL_MINUTES`          | (empty)            | Yes          | Materialized views: refresh interval in minutes                    |
| `KMS_KEY_NAME`                      | (empty)            | Yes          | `projects/<p>/locations/<l>/keyRings/<r>/cryptoKeys/<k>`           |
| `LOG_LEVEL`                         | `info`             | No           | `debug`, `info`, `warn`, `error`, `silent`                         |
| `EVENTARC_CHANNEL`                  | (unset)            | Yes          | Channel for the kit's [events](#events); unset or blank disables   |
| `EXT_SELECTED_EVENTS`               | (unset)            | Yes          | Event types to publish; unset publishes all, blank publishes none  |

## Multiple instances

Add one entry per instance, each with its own config directory and `.env`.
Instance ids must be unique across the project.

```json
"instances": { "users": "instances/users", "orders": "instances/orders" }
```

## Events

With `EVENTARC_CHANNEL` set, the functions publish `onStart` and `onError` from
the trigger and `onSuccess` from `syncBigQuery`. Each event is published under
both `firebase.extensions.firestore-bigquery-export.v1.*` and the extension's
legacy `firebase.extensions.firestore-counter.v1.*`; write new triggers against
the first. `EXT_SELECTED_EVENTS` filters by exact type, legacy copies included.
A config exported from the extension carries its `EXT_SELECTED_EVENTS` over, so
check it lists what you expect.

## Provisioning

`initBigQuerySync` runs after the first deploy and `setupBigQuerySync` after
later ones, creating or updating the dataset, table and view (15 attempts, 60s
backoff). A redeploy with no changes is skipped, and so is
`setupBigQuerySync`. Writes never create resources: if they're missing, writes
fail into the queue and backup collection until a lifecycle task runs.

To run one by hand, run this from your codebase directory with `firebase-admin`
installed and application-default credentials (`gcloud auth
application-default login`). You need `roles/cloudtasks.enqueuer`, plus
`roles/iam.serviceAccountUser` on the kit's service account, which signs the
task; `KIT_SA` looks that account up:

```sh
export GOOGLE_CLOUD_PROJECT=<project-id> FUNCTION_REGION=us-central1
export KIT_SA=$(gcloud functions describe kit-<instance-id>-setupBigQuerySync \
  --region "$FUNCTION_REGION" --format 'value(serviceConfig.serviceAccountEmail)')
node -e '
const { initializeApp } = require("firebase-admin/app");
const { getFunctions } = require("firebase-admin/functions");
initializeApp({ serviceAccountId: process.env.KIT_SA });
getFunctions()
  .taskQueue("locations/'"$FUNCTION_REGION"'/functions/kit-<instance-id>-setupBigQuerySync")
  .enqueue({})
  .then(() => console.log("enqueued"));
'
```

## Failure handling

1. The trigger inserts the row inline. If that fails, the row is written to
   `BACKUP_COLLECTION` (when set) and the change is enqueued on `syncBigQuery`.
2. `syncBigQuery` tries up to 5 times, at least 60s apart, and writes to
   `BACKUP_COLLECTION` after each failed try. After the last one, the task is
   dropped. If every instance is busy, Cloud Run refuses the try with a 429
   before the kit's code runs, so no backup row is written.
3. If the enqueue also fails, the trigger logs an error, publishes `onError`
   and gives up. The event isn't redelivered.

Backup documents are keyed by event id, with the changelog columns under
`json`. Load those `json` objects into a temp table with the changelog's schema
(for example, export the collection and `bq load` the `json` field). Some are
left by failures that later succeeded, so merge them back with an anti-join on
`event_id`:

```sql
MERGE `<project-id>.<dataset>.<table>_raw_changelog` AS target
USING `<project-id>.<dataset>.<backup-temp-table>` AS backup
ON target.event_id = backup.event_id
WHEN NOT MATCHED THEN
  INSERT (timestamp, event_id, document_name, document_id, operation, data, old_data)
  VALUES (backup.timestamp, backup.event_id, backup.document_name,
          backup.document_id, backup.operation, backup.data, backup.old_data)
```

With `WILDCARD_IDS=true`, add `path_params` to both lists. With a custom
partition field, add your `TIME_PARTITIONING_FIELD` column too. For example,
with both and `TIME_PARTITIONING_FIELD=created_at`:

```sql
MERGE `<project-id>.<dataset>.<table>_raw_changelog` AS target
USING `<project-id>.<dataset>.<backup-temp-table>` AS backup
ON target.event_id = backup.event_id
WHEN NOT MATCHED THEN
  INSERT (timestamp, event_id, document_name, document_id, operation, data, old_data,
          path_params, created_at)
  VALUES (backup.timestamp, backup.event_id, backup.document_name,
          backup.document_id, backup.operation, backup.data, backup.old_data,
          backup.path_params, backup.created_at)
```

Limits, all shared with the extension:

- Failures before the insert (for example a broken `TRANSFORM_FUNCTION`) aren't
  backed up.
- Changes over 1 MB can't be enqueued. `EXCLUDE_OLD_DATA=yes` halves update
  payloads.
- The changelog can contain duplicate `event_id`s; the latest view is
  unaffected.
- Deleting or moving the functions leaves their Cloud Tasks queues behind as
  `DISABLED`.

## Migrating from the extension

Run the migration from your Firebase project directory, naming the extension
instance to replace (without `--ext-instance`, it asks you to pick one):

```sh
firebase ext:migrate --ext-instance <instance-id>
```

It exports the instance's configuration, deploys the kit, then offers to
uninstall the extension. Writes made while the new trigger warms up can reach
neither exporter. To avoid the gap, answer no to the uninstall prompt, confirm
the kit logs every write (see [Check that it works](#deploy)), then uninstall:

```sh
firebase ext:uninstall <instance-id> --immediate
```

Running both at once is safe: BigQuery deduplicates on the shared event id
(best effort), and the latest view is unaffected by any duplicate.

To recover writes already missed, re-import with
[`fs-bq-import-collection`](https://github.com/firebase/extensions/blob/master/firestore-bigquery-export/guides/IMPORT_EXISTING_DOCUMENTS.md),
pointed at the kit's dataset and table prefix, while writes are paused. It
imports every document's current value as an `IMPORT` row; deletes and
superseded updates can't be recovered.

## Differences from the Stream Firestore to BigQuery extension

- **Region.** The extension's install-time Cloud Functions location is gone.
  See [Region](#region).
- **`DATASET_LOCATION` can change**, but only takes effect when a dataset is
  created. To move, set a new `DATASET_ID` too, then backfill.
- **No companion tools.** `fs-bq-import-collection`, `gen-schema-view` and the
  cross-project grant scripts stay in the extension repository and work on the
  kit's tables.
- **A failed `onStart` publish** only logs a warning; the extension failed the
  execution.
- **Same runtime settings.** Concurrency 1, extension-sized CPU, internal-only
  trigger ingress, 540s task timeouts, 100 trigger instances and 500 for
  `syncBigQuery` (about 84 vCPU of regional Cloud Run quota). Raise
  `setGlobalOptions({ maxInstances })` for more trigger throughput.
- **`ext:migrate` carries global options.** Its generated entry file applies the
  extension's memory, timeout, ingress and instance limits through
  `setGlobalOptions`, wherever a function doesn't set its own. Check the
  `EXT_MIGRATED_SYSTEM_*` values in `.env`.

### Region

Functions deploy to the region derived from `DATABASE_REGION`: regional
locations as-is, `nam5` and `nam7` to `us-central1`, `eur3` to `europe-west1`.
The trigger still fires in the database's region. Set `DATABASE_REGION` in
`.env` before the first deploy; a value given at the deploy prompt only applies
from the next deploy.

With `DATABASE_REGION=` left blank, functions go to `FUNCTION_DEFAULT_REGION`
in installer- or migrate-generated codebases, and otherwise to `us-central1`
(or their current region). Changing region deletes and recreates the functions
and their queue.

## API surface

- **Main entry** (`@firebase-function-kits/firestore-bigquery-export`): the
  four functions and everything from the library entry. Importing it also
  registers the `afterFirstDeploy` / `afterRedeploy` tasks.
- **Library entry** (`@firebase-function-kits/firestore-bigquery-export/lib`):
  `handleDocumentWrite` and `handleSyncBigQueryTask` for registering triggers
  yourself, plus `ExportConfig`, `ResolvedExportConfig`, `resolveExportConfig`,
  `toTrackerConfig`, `ViewType`, `DocumentWriteEvent`, `HandlerContext`,
  `SerializedDocumentChange`, `ChangeType`, and the types
  `ChangeTrackerConfig` and `FirestoreBigQueryEventHistoryTracker`.

## Reporting bugs

File bugs in the
[firebase/extensions issue tracker](https://github.com/firebase/extensions/issues/new?template=bug.md)
using the bug template, with `firestore-bigquery-export kit` in the title.
Include:

- The kit version (run `npm ls @firebase-function-kits/firestore-bigquery-export`
  in your `functions/` or `function-kits/<kit-name>/` directory), your
  `firebase-tools` version (`firebase --version`) and Node.js version.
- Your configuration, with secrets and project details redacted. This is
  `functions/.env`, or `function-kits/<kit-name>/config-<instance-id>/.env.<project-id>`
  if you used the guided installer.
- Steps to reproduce, the result you expected, and the result you got.
- Logs from the `fsexportbigquery` and `syncBigQuery` functions in Cloud
  Logging (with their `kit-<instance-id>-` prefix if you deploy instances).
  Setting `LOG_LEVEL=debug` and reproducing again gives the most detail.

If you migrated from the extension, say so and include the extension version
you migrated from.

## License

Apache-2.0
