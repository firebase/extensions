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

import { messages } from "../../src/logs/messages";

const API_KEY = "AIzaSy-super-secret-key";

const config = {
  languages: ["en", "es"],
  location: "us-central1",
  inputFieldName: "input",
  outputFieldName: "translated",
  useGenkit: true,
  geminiProvider: "googleai",
  geminiModel: "gemini-2.5-flash",
  googleAIAPIKey: API_KEY,
};

describe.each([
  ["init", messages.init],
  ["start", messages.start],
])("messages.%s", (_, message) => {
  test("does not include the Google AI API key", () => {
    const logged = message(config);

    expect(JSON.stringify(logged)).not.toContain(API_KEY);
    expect(logged[1]).toEqual({ ...config, googleAIAPIKey: "********" });
  });

  test("does not change the original config", () => {
    message(config);

    expect(config.googleAIAPIKey).toBe(API_KEY);
  });

  test("leaves an unset API key unset", () => {
    const logged = message({ ...config, googleAIAPIKey: undefined });

    expect(logged[1]).toEqual({ ...config, googleAIAPIKey: undefined });
  });
});
