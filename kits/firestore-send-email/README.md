# @firebase-function-kits/firestore-send-email

Send emails based on documents written to Cloud Firestore. This is the Trigger
Email from Firestore Firebase Extension as an npm package you add to your own
Firebase Functions codebase and deploy.

> **Pre-release:** this kit has not been released yet. The `latest` version on
> npm is a placeholder with no kit code. Pre-release builds are published under
> the `next` tag and may change between builds:
>
> ```sh
> npm install @firebase-function-kits/firestore-send-email@next
> ```

Each document written to your mail collection is rendered (optionally through
Handlebars templates) and delivered over SMTP (username/password, OAuth2, or
SendGrid). The function runs in your own Firebase project; there is no hosted
version, so you deploy it yourself.

Terms used below: a **codebase** is a directory of Cloud Functions source the
Firebase CLI deploys as a unit. A **kit** is this package declared by a `kit`
entry in `firebase.json`. An **instance** is one configured copy of the kit,
with its own `.env.<projectId>` and `processQueue` function; the CLI deploys
each instance as a codebase named after its instance id.

## Install

This assumes the latest Firebase CLI is installed and signed in, and that you
run the commands from your Firebase project directory (the one containing
`firebase.json`; `firebase init` creates it), linked to your project
(`firebase use <project-id>`). You also need Cloud Firestore on the Blaze plan
and Node.js 22 or later.

**Guided installer.** This creates the codebase under `function-kits/<kit-name>/`,
adds the `kit` entry to `firebase.json`, and prompts for each setting, writing
the answers to `function-kits/<kit-name>/config-<instance-id>/.env.<project-id>`:

```sh
firebase functions:kits:install --package @firebase-function-kits/firestore-send-email@next
```

It also asks for `FUNCTION_DEFAULT_REGION`. Enter the region your function will
run in (`us-central1` for `nam5`; see [Region](#region)).

**Your own codebase.** From the `functions/` directory that `firebase init
functions` creates, install the kit plus `firebase-functions` and
`firebase-admin` as direct dependencies on the major versions the kit uses
(currently 7 and 14):

```sh
npm install @firebase-function-kits/firestore-send-email@next firebase-functions@7 firebase-admin@14
npm install --save-dev typescript@5
```

## Required IAM

Nothing to do by hand. On the first deploy with Firebase CLI 15.23.0 or later,
the CLI asks you to confirm these roles (`This codebase uses declarative
security … Continue? (y/N)`), then creates a service account for the kit,
grants the roles below, enables the required APIs, and attaches that account to
`processQueue`. Do not set a custom runtime service account for this codebase —
it conflicts with that automatic setup.

Without a terminal (for example in CI), there is no one to answer prompts, so
confirm with `--force`. It accepts every prompt, so limit it to one instance:

```sh
firebase deploy --only functions:<instance-id> --force
```

| Role / API                           | Why                                                                                        |
| ------------------------------------ | ------------------------------------------------------------------------------------------ |
| `roles/datastore.user`               | read mail documents and write delivery status                                              |
| `roles/eventarc.eventReceiver`       | receive Gen2 Firestore trigger events                                                      |
| `roles/run.invoker`                  | allow Eventarc to invoke the Gen2 Cloud Run service                                        |
| `roles/eventarc.publisher`           | publish the kit's custom Eventarc events (the Extensions platform granted this implicitly) |
| `eventarcpublishing.googleapis.com`  | required by deploy declaration; non-interactive deploys without `--force` fail if disabled |

## Usage

With your own codebase, export `processQueue` from your functions entry file:

```ts
// functions/src/index.ts
export { processQueue } from "@firebase-function-kits/firestore-send-email";
```

and configure it in a `.env.<projectId>` file (see [Configuration](#configuration)
and [Uninstall](#uninstall) for `.env.<projectId>` precedence and uninstall
behavior).

Importing the package without exporting its function deploys nothing — the CLI
only deploys what your entry file exports.

## Deploy

Add a `kit` stanza to your project's `firebase.json` (Firebase CLI 15.27.0 or
later, behind the `kits` experiment):

```json
{
  "functions": [
    {
      "source": ".",
      "kit": "firestore-send-email",
      "instances": {
        "mail": "instances/mail"
      }
    }
  ]
}
```

Avoid using `"default"` as the instance id in a project that already has a
default functions codebase: the CLI rejects it with `functions codebase name and
kit instance ID must be mutually exclusive`.

`instances` maps each instance id to the directory (relative to `firebase.json`)
holding that instance's `.env.<projectId>`. Give each instance a directory of
its own: `functions:kits:uninstall` treats every `.env.*` file in it as instance
config. The CLI prefixes every function name with `kit-<instance-id>-`, so the
example above deploys as `kit-mail-processQueue`.

```sh
firebase experiments:enable kits
firebase deploy --only functions                 # all instances
firebase deploy --only functions:<instance-id>   # one instance
```

Deploy with the **latest** Firebase CLI. Older versions can fail to deploy the
kit or skip `.env` loading during region discovery.

**Check that it works.** In the [Firebase console](https://console.firebase.google.com/),
add a document to your `MAIL_COLLECTION` (default `mail`):

```json
{
  "to": ["recipient@example.com"],
  "message": {
    "subject": "Hello from Firebase",
    "text": "This is a test email."
  }
}
```

Within a few seconds, `processQueue` updates the document with a `delivery`
object showing `state: "SUCCESS"` (or `state: "ERROR"` with `delivery.error`).
Inspect execution logs with `firebase functions:log --only kit-<instance-id>-processQueue`.

## Configuration

Set values in a `.env.<projectId>` file, such as `.env.my-project`. Interactive
deploys load values from `.env.<projectId>` and prompt for any missing values,
writing answers back to `.env.<projectId>`.

- **Non-interactive deploys (CI / scripts):** a non-interactive deploy fails
  unless **every** parameter — including optional ones that have defaults — is
  present in `.env.<projectId>` (or `.env`).
- **`.env.<projectId>` overrides `.env`:** `firebase functions:kits:install`,
  `firebase ext:migrate`, and interactive deploys all write `.env.<projectId>`.
  Once `.env.<projectId>` exists, it silently overrides any later edits made to
  a plain `.env` file. Prefer `.env.<projectId>` (see also [Uninstall](#uninstall)).

Rows with a `(secret)` default live in Secret Manager. You can reuse existing
secrets with `FIREBASE_SECRET_REF_<NAME>`; the CLI connects them to the function
at deploy time.

`SMTP_PASSWORD` is attached to the function only when it is needed, which the
kit decides from the values in your `.env` files when the deploy loads it.
Whenever it is attached, it replaces any password in `SMTP_CONNECTION_URI`, as
in the extension.

| Situation                                                                                                                     | Prompted, if the secret does not exist yet? | Attached?         |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ----------------- |
| URI without a password (the usual setup)                                                                                      | Yes                                         | Yes               |
| URI with password in `.env`                                                                                                   | No                                          | No                |
| URI with password answered at the deploy prompt                                                                               | Yes                                         | First deploy only |
| `firebase ext:migrate` (instance had no `SMTP_PASSWORD`) or `firebase functions:kits:install`, with a URI that has a password | Yes, any non-empty value                    | No                |
| `FIREBASE_SECRET_REF_SMTP_PASSWORD` set to a secret in `.env` (an empty value counts as unset)                                | Yes, for the secret it names                | Yes               |
| `AUTH_TYPE=OAuth2` in `.env`, or a SendGrid URI (`smtp.sendgrid.net`)                                                         | Yes                                         | Yes               |

A URI answered at the deploy prompt is written to `.env.<projectId>` and only
counts from the next deploy, so answer the `SMTP_PASSWORD` prompt with your real
password, or with any value and run `firebase deploy` again. `firebase
ext:migrate` writes `FIREBASE_SECRET_REF_SMTP_PASSWORD` when the extension
instance had an `SMTP_PASSWORD` secret; remove it if you want the URI password
used.

We recommend putting the password in `SMTP_PASSWORD` rather than in the URI: a
password in the URI is stored in a plain environment variable, while the secret
is kept in Secret Manager. The URI form still works for existing setups.

For the emulator, leave `SMTP_PASSWORD` out of `.secret.local` when the URI
includes the password, because the emulator passes every `.secret.local` value
to the function.

A setting with **No** under "Can be blank" fails the deploy on a line like
`DEFAULT_FROM=`. Give it a value, or remove the line and answer the prompt.

| Field                 | Env var                | Can be blank | Default            | Description                                                               |
| --------------------- | ---------------------- | ------------ | ------------------ | ------------------------------------------------------------------------- |
| `mailCollection`      | `MAIL_COLLECTION`      | No           | `mail`             | Firestore collection of outbound mail docs                                |
| `defaultFrom`         | `DEFAULT_FROM`         | No           | —                  | Default From address                                                      |
| `defaultReplyTo`      | `DEFAULT_REPLY_TO`     | Yes          | (empty)            | Default Reply-To address                                                  |
| `databaseRegion`      | `DATABASE_REGION`      | Yes          | (prompted)         | Firestore database location; also places the function                     |
| `databaseId`          | `DATABASE`             | No           | `(default)`        | Firestore database id                                                     |
| `authType`            | `AUTH_TYPE`            | No           | `UsernamePassword` | `UsernamePassword` or `OAuth2`                                            |
| `smtpConnectionUri`   | `SMTP_CONNECTION_URI`  | Yes          | (empty)            | SMTP connection URI (username/password auth)                              |
| `smtpPassword`        | `SMTP_PASSWORD`        | —            | (secret)           | SMTP password                                                             |
| `host`                | `HOST`                 | Yes          | (empty)            | SMTP host (OAuth2)                                                        |
| `oauthPort`           | `OAUTH_PORT`           | Yes          | `465`              | SMTP port (OAuth2)                                                        |
| `oauthSecure`         | `OAUTH_SECURE`         | Yes          | `true`             | Use TLS (OAuth2)                                                          |
| `user`                | `USER`                 | Yes          | (empty)            | SMTP username (OAuth2)                                                    |
| `clientId`            | `CLIENT_ID`            | —            | (secret)           | OAuth2 client id                                                          |
| `clientSecret`        | `CLIENT_SECRET`        | —            | (secret)           | OAuth2 client secret                                                      |
| `refreshToken`        | `REFRESH_TOKEN`        | —            | (secret)           | OAuth2 refresh token                                                      |
| `templatesCollection` | `TEMPLATES_COLLECTION` | Yes          | (empty)            | Optional Handlebars templates collection                                  |
| `usersCollection`     | `USERS_COLLECTION`     | Yes          | (empty)            | Optional users collection for recipient lookup                            |
| `ttlExpireType`       | `TTL_EXPIRE_TYPE`      | No           | `never`            | TTL policy for processed docs                                             |
| `ttlExpireValue`      | `TTL_EXPIRE_VALUE`     | No           | `1`                | TTL amount when expire type is set                                        |
| `tlsOptions`          | `TLS_OPTIONS`          | Yes          | `{}`               | JSON TLS options for the SMTP transport                                   |
| —                     | `EVENTARC_CHANNEL`     | Yes          | (unset)            | Channel for the kit's [events](#events); unset or blank disables          |
| —                     | `EXT_SELECTED_EVENTS`  | Yes          | (unset)            | Comma-separated event types to publish; unset publishes all, blank none   |

A value that contains `#` may need quotes in the `.env.<projectId>` file; see
[Quote settings that contain a hash sign](../README.md#quote-settings-that-contain-a-hash-sign).

Single-quote JSON values such as `TLS_OPTIONS` in `.env.<projectId>`. In a
double-quoted value the CLI turns `\n` into a real newline, so a PEM certificate
no longer parses as JSON, and the kit falls back to `{"rejectUnauthorized":false}`
(certificate checks off) with only a warning:

```sh
TLS_OPTIONS='{"ca":"-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----\n"}'
```

The CLI does not check values that are already in the file, so the kit checks
them itself when the deploy loads it, as the extension did at install time. The
deploy fails with an error naming the setting if `DATABASE_REGION`,
`AUTH_TYPE`, `OAUTH_SECURE` or `TTL_EXPIRE_TYPE` is not one of its option values
or their labels (the error lists the allowed values), or if
`SMTP_CONNECTION_URI`, `MAIL_COLLECTION`, `DEFAULT_FROM` or `TTL_EXPIRE_VALUE`
is not in the format the extension accepted (the error gives the extension's
message). One error lists every bad setting, along with any required setting
left blank. The values are case sensitive. The emulator runs the same check, so
a bad value stops the function from loading there. An empty `OAUTH_SECURE` means
`true`, as it did in the extension.

An option's label (such as `Day`) is accepted because the extension's installer
accepted it, but it runs as it did in the extension: any `TTL_EXPIRE_TYPE`
label, `Never` included, leaves every document without a `delivery` field,
`OAUTH_SECURE=Yes` connects without TLS, and a `DATABASE_REGION` label is not a
region the function can deploy to. Use the values instead.

## Multiple instances

To process several mail queues, add one entry per instance to the `instances`
map, each pointing at its own config directory with its own `.env.<projectId>`:

```json
{
  "functions": [
    {
      "source": ".",
      "kit": "firestore-send-email",
      "instances": {
        "transactional": "instances/transactional",
        "marketing": "instances/marketing"
      }
    }
  ]
}
```

Instance ids must be unique across all kit stanzas and codebases in the project,
and every instance's function name is namespaced by its `kit-<instance-id>-`
prefix, so the instances cannot collide.

## Events

When `EVENTARC_CHANNEL` is configured, `processQueue` publishes lifecycle events
(`onStart`, `onProcessing`, `onSuccess`, `onError`, `onComplete`, `onPending`,
and `onRetry`) under `firebase.extensions.firestore-send-email.v1.*`.

`EXT_SELECTED_EVENTS` filters which event types are published (unset publishes
all seven; blank publishes none). `firebase ext:migrate` carries
`EXT_SELECTED_EVENTS` over from your extension instance, so check that it lists
the event types you expect. With `EVENTARC_CHANNEL` unset, nothing is published
and mail delivery is unaffected.

Each event's CloudEvent `source` is set by the Firebase CLI to the publishing
function (`projects/<project-id>/locations/<region>/services/kit-<instance-id>-processQueue`)
rather than the legacy extension instance path. If downstream Eventarc triggers
filter on `source`, update the filter to the new value.

## Failure handling

`processQueue` tracks delivery progress directly on each mail document under the
`delivery` field:

1. **Initialization & lease:** On first write, the document moves to `PENDING`,
   then `PROCESSING` with a 60-second processing lease (`delivery.leaseExpireTime`).
2. **Delivery & terminal states:** A successful send writes `delivery.state:
   "SUCCESS"` along with `delivery.info`. A permanent failure (such as payload
   validation failure, a missing template, or an SMTP rejection) writes
   `delivery.state: "ERROR"` and the error string in `delivery.error`. Documents
   in `SUCCESS` or `ERROR` are never reprocessed automatically.
3. **Retries:** If a document's processing lease expires or a run sets
   `delivery.state: "RETRY"`, a subsequent write to that document re-triggers
   delivery and increments `delivery.attempts`.
4. **How to find failures:** Query your `MAIL_COLLECTION` for documents where
   `delivery.state == "ERROR"` and inspect `delivery.error`, or check Cloud
   Logging with `firebase functions:log --only kit-<instance-id>-processQueue`.
   If `EVENTARC_CHANNEL` is enabled, subscribe to
   `firebase.extensions.firestore-send-email.v1.onError` for automated alerts.

Edge cases to be aware of:

- **Blank or unparseable `SMTP_CONNECTION_URI`:** If the function starts with a
  blank or unparseable URI (bypassing deploy-time checks), documents are left
  with **no `delivery` field** rather than `delivery.state: "ERROR"`.
- **Failed Eventarc publish:** If an Eventarc channel is deleted or unreachable,
  the kit logs a warning and continues sending mail rather than failing the
  invocation.
- **Region moves:** While switching regions, stop writers and let the mail
  collection drain first, because `processQueue` is the kit's only function and
  nothing reconciles missed writes afterwards.

## Migrating from the extension

Until the replacement listing is published, `firebase-tools` lists
`firebase/firestore-send-email` as `PENDING_PUBLISHER`, so a plain
`firebase ext:migrate` fails with `does not have an associated function kit`.
Enable the required experiments and pass `--package` explicitly:

```sh
firebase experiments:enable extMigrationFeatures
firebase experiments:enable secretEnvParams
firebase ext:migrate --ext-instance <instance-id> --package @firebase-function-kits/firestore-send-email@next
```

`ext:migrate` exports the extension instance's `.env.<projectId>` (including
`EXT_SELECTED_EVENTS`, `FUNCTION_DEFAULT_REGION`, and
`FIREBASE_SECRET_REF_SMTP_PASSWORD` to reuse the extension's existing Secret
Manager secret), deploys the kit, and offers to uninstall the extension.

To export an extension instance's configuration into a functions codebase
without running the interactive migration flow, use:

```sh
firebase ext:export --mode functions
```

If you prefer not to risk overlapping or missed emails during cutover, pause
writes to your mail collection, let pending documents reach `SUCCESS` or
`ERROR`, complete the deploy, verify a test document, and then uninstall the old
extension instance (`firebase ext:uninstall <instance-id>`).

## Uninstall

```sh
firebase functions:kits:uninstall --instance <instance-id>
```

This deletes the instance's function, its trigger, and the service account the
CLI created for it. It then removes the instance from `firebase.json` and
deletes its `.env.<projectId>` file. If it is the kit's only instance, it
removes the whole kit entry, leaving `"functions": []`. Despite what the prompt
says, it doesn't delete your functions source when the kit is exported from
your own codebase, as in [Usage](#usage).

The command asks you to confirm, twice if this is the kit's only instance. In a
non-interactive shell (CI, a script, any shell without a TTY, or when the CLI
detects an AI agent), add `--force`. Without it nothing is deleted: the command
exits 0 for the kit's only instance, and fails with `Command aborted.`
otherwise.

- **Plain `.env`.** The command only deletes what is deployed to a project with
  a `.env.<projectId>` (or `.env.<alias>`) file in the instance's config
  directory. With only a plain `.env`, it removes the instance from
  `firebase.json` and exits without an error, but the function keeps running
  and keeps sending mail. Rename the file first. If you already uninstalled,
  put the instance (or, if it was the only one, the whole kit entry) back in
  `firebase.json`, rename the file, and run the command again.
- **Several projects.** Give each its own `.env.<projectId>` (copy a shared
  `.env`, don't rename it) and run the command once per project with
  `--project <project-id>`. The instance stays in `firebase.json` until the
  last project's file is gone.
- **Other `.env.*` files.** Move any other `.env.*` file, such as `.env.local`
  (the emulator override) or a `.env.bak`, out of the config directory first.
  Next to a plain `.env` it makes the command fail with "contains no .env file
  for current project". Next to `.env.<projectId>` the command deletes the
  function but leaves the instance in `firebase.json`, and running it again
  fails with that error.

Uninstalling the extension also deleted its secrets and the service account's
IAM role bindings. The kit's uninstall leaves both:

- The instance's secrets in Secret Manager: `kit-<instance-id>-SMTP_PASSWORD`,
  `kit-<instance-id>-CLIENT_ID`, `kit-<instance-id>-CLIENT_SECRET` and
  `kit-<instance-id>-REFRESH_TOKEN`. Delete each with
  `gcloud secrets delete <secret> --project <project-id>`, unless another
  function uses it. A secret reused with `FIREBASE_SECRET_REF_<NAME>` keeps its
  own name instead of a `kit-<instance-id>-<NAME>` copy; delete it only if
  nothing else uses it.
- The deleted service account's project roles, shown in IAM as
  `deleted:serviceAccount:firebase-fn-<n>@<project-id>.iam.gserviceaccount.com?uid=<n>`.
  Note the `firebase-fn-<n>` account printed during uninstall, list its roles
  with:

  ```sh
  gcloud projects get-iam-policy <project-id> --flatten="bindings[].members" --filter="bindings.members:deleted:serviceAccount:firebase-fn-<n>@" --format="value(bindings.role,bindings.members)"
  ```

  and remove each binding with
  `gcloud projects remove-iam-policy-binding <project-id> --member='<member>' --role=<role> --condition=None`
  (keep the quotes around `<member>` so shells like zsh do not expand `?`).

## Differences from the Trigger Email from Firestore extension

This kit repackages the Trigger Email from Firestore extension as an npm package
(shipping `nodemailer` 9, matching extension 0.2.10). Core delivery behavior —
watched `MAIL_COLLECTION/{documentId}` path matching, `delivery` state machine,
60-second lease, Handlebars templates/partials, UID recipient lookup, SendGrid
and Outlook transport handling, and runtime settings (`cpu: "gcf_gen1"`,
`concurrency: 1`, internal-only ingress, 120s timeout; `setGlobalOptions` cannot
override these) — works the same way. Key differences:

- **Secrets naming & reuse.** The extension stored secrets as
  `ext-<instance-id>-<PARAM>`. The kit expects `kit-<instance-id>-SMTP_PASSWORD`,
  `kit-<instance-id>-CLIENT_ID`, `kit-<instance-id>-CLIENT_SECRET`, and
  `kit-<instance-id>-REFRESH_TOKEN`. To reuse an extension secret, set
  `FIREBASE_SECRET_REF_<NAME>=ext-<instance-id>-<NAME>` in `.env.<projectId>`
  (`ext:migrate` writes `FIREBASE_SECRET_REF_SMTP_PASSWORD` automatically).
  The three OAuth2 secrets are attached regardless of `AUTH_TYPE` (use
  placeholder values on username/password auth); on OAuth2 auth, create
  `SMTP_PASSWORD` with a placeholder unless sending through SendGrid
  (`smtp.sendgrid.net`), which always reads `SMTP_PASSWORD` as its API key.
- **Parameter types & defaults.** Most environment variable names carry over,
  but `OAUTH_PORT`, `OAUTH_SECURE`, and `TTL_EXPIRE_VALUE` changed parameter
  type compared to the extension, and several optional parameters gained
  defaults. Required parameters left blank (such as `DEFAULT_FROM=`) fail deploy
  instead of taking a default.
- **Eventarc channel & CloudEvent `source`.** Create the Eventarc channel
  yourself and set `EVENTARC_CHANNEL` (and optionally `EXT_SELECTED_EVENTS`) in
  `.env.<projectId>`. CloudEvent `source` now uses the Cloud Run function path
  (`projects/<project-id>/locations/<region>/services/kit-<instance-id>-processQueue`)
  instead of the extension instance path.
- **A failed event publish doesn't stop delivery.** If publishing an Eventarc
  event fails, the kit logs a warning and continues instead of failing the
  function.
- **Missing template errors.** Rendering a non-existent template now writes
  `Tried to render non-existent template '<name>'` to `delivery.error` instead
  of a `TypeError`.
- **Manual setup steps & OAuth2 helper.** Automatic deletion still requires
  creating a Firestore TTL policy on `delivery.expireAt` by hand, and the
  standalone `oauth2-refresh-token-helper.js` script stays in the extension
  repository (it still works as a plain download). SendGrid-specific payload
  features (`sendgridQueueId`, categories, dynamic templates) remain unchanged.

### Region

The extension had a Cloud Functions location setting. In the kit,
`DATABASE_REGION` decides where `processQueue` deploys so the function runs next
to your database: regional Firestore locations (`europe-west2`, `us-east1`, …)
are used as-is, and multi-region locations map to a Cloud Run region inside them
(`nam5` and `nam7` to `us-central1`, `eur3` to `europe-west1`). Values are case
sensitive (`NAM5` fails deploy). The Firestore trigger always fires in the
database's own region.

Placement requires Firebase CLI 15.28.0 or later. `firebase functions:kits:install`
and `firebase ext:migrate` write `DATABASE_REGION` to `.env.<projectId>` before
deploy; if you supply it at a `firebase deploy` prompt instead, it takes effect
on the following deploy.

With an explicit empty `DATABASE_REGION=` line in `.env.<projectId>`:

- In installer- or `ext:migrate`-generated codebases, `FUNCTION_DEFAULT_REGION`
  decides where the function deploys.
- Otherwise the Firebase CLI keeps the function's existing region, or lands a
  first deploy in `us-central1` (the CLI resolves default region before resolving
  the `DATABASE` param — see
  [firebase/firebase-tools#11020](https://github.com/firebase/firebase-tools/issues/11020)).
  You can override this with `FIREBASE_FUNCTIONS_DEFAULT_REGION`, though it
  affects every no-region function in the deploy.

Omitting `DATABASE_REGION` entirely fails non-interactive deploys. Changing an
existing install's region creates the new function before deleting the old one;
in non-interactive mode the deploy aborts with `deletion cannot proceed in
non-interactive mode` unless you pass `--force`. Stop writers and let the mail
collection drain before moving regions so writes are not missed during cutover.

## API surface

- **Main entry** (`@firebase-function-kits/firestore-send-email`): exports
  `processQueue`. The main entry reads environment variables when the module
  loads, so use it from Firebase deploy, emulator, or runtime. For your own
  triggers, import from `./lib` instead.
- **Library entry** (`@firebase-function-kits/firestore-send-email/lib`):
  exports `handleQueueDoc`, `resolveConfig`, `resolveSecret`, `preparePayload`,
  `Templates`, `validatePayload`, `ValidationError`, `isSendGrid`,
  `setSmtpCredentials`, `setupOAuth2`, `transportLayer`, and their TypeScript
  types (`SendEmailConfig`, `ResolvedSendEmailConfig`, `DeployTimeOptions`,
  `SecretValue`, `DocumentWriteEvent`, `HandlerContext`,
  `PreparePayloadDependencies`, and the payload/delivery types).

## Reporting bugs

File bugs in the
[firebase/extensions issue tracker](https://github.com/firebase/extensions/issues/new?template=bug.md)
using the bug template, with `firestore-send-email kit` in the title. Include:

- The kit version (run `npm ls @firebase-function-kits/firestore-send-email` in
  your `functions/` or `function-kits/<kit-name>/` directory), your
  `firebase-tools` version (`firebase --version`), and Node.js version.
- Your configuration from `.env.<projectId>` (or `.env`), with secrets and
  project details redacted.
- Steps to reproduce, the result you expected, and the result you got.
- Logs from `processQueue` in Cloud Logging (with its `kit-<instance-id>-`
  prefix).

If you migrated from the extension, say so and include the extension version
you migrated from.

## License

Apache-2.0
