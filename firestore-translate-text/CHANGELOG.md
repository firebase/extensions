## Version 0.1.33

**Important:** with Vertex AI, Gemini requests are now processed in a multi-region instead of in the extension's region (`LOCATION`): `us` for `us-*` regions and `eu` for `europe-*` regions. Vertex AI's `eu` multi-region covers EU member states only, so installs in non-EU `europe-*` regions such as `europe-west2` (London) and `europe-west6` (Zurich) are processed in the EU. Installs outside `us-*` and `europe-*` regions use Vertex AI's `global` endpoint, which has no data residency guarantee. The Google AI provider is unaffected.

fix: replace retired Gemini 2.5 models with Gemini 3.8 Flash (new default) and Gemini 3.5 Flash Lite. Installs still set to a retired model now use its replacement automatically.

feat: add Gemini 4 Carbon and Gemini 4 Neon as translation models

fix: call Gemini on Vertex AI through the `us` or `eu` multi-region (or `global` elsewhere), since current Gemini models are not served from single regions

chore: bump `genkit` and `@genkit-ai/google-genai` to 1.44, which supports multi-region Vertex AI locations

fix: grant the Vertex AI User role (`aiplatform.user`), so the Gemini (Vertex AI) provider works without granting it by hand

fix: name the target language in Gemini prompts, since some models misread a bare language code such as `it`

## Version 0.1.32

fix: stop logging the Google AI API key. If you use the Google AI provider, we recommend rotating your API key.

## Version 0.1.31

fix: update dependencies to address security vulnerabilities

## Version 0.1.30

chore: remove unused rimraf dependency

## Version 0.1.29

chore: bump dependencies

## Version 0.1.28

chore: switch from `googleai` and `vertexai` Genkit plugins to `google-genai`

fix - remove deprecated gemini-2.0-flash and gemini-2.0-flash-lite model options

## Version 0.1.27

chore: update Cloud Functions runtime to Node.js 22

## Version 0.1.26

chore: bump dependencies

## Version 0.1.25

feat - add Gemini 2.5 Flash Lite

## Version 0.1.24

feat - update to allow using Gemini models from Google AI or Vertex AI

feat - choose between latest 2.5 Gemini models from Google AI or Vertex AI

## Version 0.1.23

fixed - backfill feature is disabled for now

## Version 0.1.22

feat - move to Node.js 20 runtimes

## Version 0.1.21

feat - update docs and config setup for AI Translations with Gemini

docs - add disclaimer about prompt injection

## Version 0.1.20

feat - add optional Gemini translations powered by Firebase Genkit

## Version 0.1.19

fixed - bump dependencies, fix vulnerabilities

## Version 0.1.18

fixed - bump dependencies, fix vulnerabilities (#2061)

## Version 0.1.17

fixed - updated vulnerable dependencies

## Version 0.1.16

fix - temporarily disable backfill feature

## Version 0.1.15

fix - handle array values correctly in backfill

## Version 0.1.14

build - updated depenencies

## Version 0.1.13

feature - bump to node 18

## Version 0.1.12

feature - bump to nodejs16

## Version 0.1.11

No changes.

## Version 0.1.10

feature - upgrade extensions to the latest firebase-admin sdk

feature - add optional languages field param

## Version 0.1.9

feature - add lifecycle event to translate existing documents in the collection.

## Version 0.1.8

fixed - generate correct `package-lock.json` files after `lerna bootstrap` (#779)

fixed - update validate workflow to use node14

## Version 0.1.7

feature - add Taiwan and Singapore Cloud Function locations (#729)

## Version 0.1.6

feature - added Warsaw (europe-central2) location (#677)

feature - updated Cloud Functions runtime to Node.js 14 (#660)

fixed - Removed code coverage check on ci

## Version 0.1.5

docs - Improved documentation for input fields of type [`Map`](https://firebase.google.com/docs/firestore/manage-data/data-types#data_types).

## Version 0.1.4

feature - Support an input field of type [`Map`](https://firebase.google.com/docs/firestore/manage-data/data-types#data_types). If input is a `Map`, every value will be translated.

feature - Add new Cloud Functions locations. For more information about locations and their pricing tiers, refer to the [location selection guide](https://firebase.google.com/docs/functions/locations).

## Version 0.1.3

feature - Update Cloud Functions runtime to Node.js 10.

## Version 0.1.2

fixed - Fixed bug where target languages could not be reconfigured.

## Version 0.1.1

fixed - Fixed bug where param validation failed when a single language was entered.

fixed - Fixed "cold start" errors experienced when the extension runs after a period of inactivity (issue #48).

## Version 0.1.0

Initial release of the _Translate Text_ extension.
