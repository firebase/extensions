- fix: replace retired Gemini 2.5 models with Gemini 3.8 Flash (new default) and Gemini 3.5 Flash Lite. Instances still set to a retired model now use its replacement automatically.
- feat: add Gemini 4 Carbon and Gemini 4 Neon as translation models
- fix: call Gemini on Vertex AI through the `us` or `eu` multi-region that contains the function's region (or `global` elsewhere), since current Gemini models are not served from single regions.

- fix: an Eventarc publish failure no longer fails the function. A channel that was deleted or is unreachable answers `PERMISSION_DENIED`, and the publish was awaited before the work the function exists to do, so the document was never translated. The publish failure is now logged as a warning and the invocation continues. Deploys also declare `eventarcpublishing.googleapis.com`, so the API is enabled on your project whether or not you use events.

- fix: a `null` input on update now fails the same way as the extension (a `TypeError` from `translateMultiple`, one error event, no write), instead of being routed to `translateSingle`.
- fix: `onStart` and `onCompletion` are now published on every invocation, including a write event that arrives without change data; that path used to return before either event was recorded, so subscribers missed a lifecycle pair the extension always emitted.
- Construct the translation client once per process instead of on every invocation, matching the legacy extension. This changes the exported `HandlerContext` type from `{ firestore, config, googleAiApiKey? }` to `{ config, service }`: `handleDocumentWrite` no longer builds the `TranslationService` itself and instead expects it on the context (build one with `createTranslationService`)
- Initial release of kit, see README for differences between the legacy extension and this kit
- The Google AI API key (and any other secret-shaped config value) is now masked as `<omitted>` in the config logged at startup and on each invocation; the legacy extension logs it in cleartext
