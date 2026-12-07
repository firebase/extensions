/**
 * Copyright 2026 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *    https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

/**
 * From 1.43, `@genkit-ai/google-genai` sends current Gemini models (such as
 * gemini-3.8-flash) through the Interactions API, which rejects the default
 * `HARM_BLOCK_THRESHOLD_UNSPECIFIED` safety settings on Vertex AI and any
 * blocking threshold on Google AI, so every request fails. Keep Genkit below
 * 1.43 until the safety settings are sent in a form it accepts.
 */
describe("Genkit dependency ranges", () => {
  const pkg = JSON.parse(
    readFileSync(join(__dirname, "..", "package.json"), "utf8")
  );

  test.each([
    "genkit",
    "@genkit-ai/google-genai",
    "@genkit-ai/firebase",
    "@genkit-ai/google-cloud",
  ])("%s stays below 1.43", (name) => {
    expect(pkg.dependencies[name]).toMatch(/<1\.43\.0$/);
  });
});
