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

process.env.LANGUAGES = process.env.LANGUAGES || "en";
process.env.TRANSLATION_PROVIDER =
  process.env.TRANSLATION_PROVIDER || "translate";

import { vertexAILocation } from "../../src/config";

describe("vertexAILocation", () => {
  test.each([
    ["us-central1", "us"],
    ["us-east4", "us"],
    ["europe-west1", "eu"],
    ["europe-north1", "eu"],
    ["asia-northeast1", "global"],
    ["northamerica-northeast1", "global"],
    [undefined, "global"],
  ])("%s -> %s", (region, expected) => {
    expect(vertexAILocation(region)).toBe(expected);
  });
});

describe("GenkitTranslator Vertex AI location", () => {
  afterEach(() => {
    jest.resetModules();
    jest.dontMock("@genkit-ai/google-genai");
  });

  test.each([
    ["us-central1", "us"],
    ["europe-west1", "eu"],
    ["asia-northeast1", "global"],
  ])("LOCATION %s calls the plugin with %s", (region, expected) => {
    jest.resetModules();
    process.env.LOCATION = region;
    const vertexAI = Object.assign(
      jest.fn(() => ({})),
      { model: jest.fn((name: string) => ({ name })) }
    );
    jest.doMock("@genkit-ai/google-genai", () => ({
      __esModule: true,
      vertexAI,
      googleAI: Object.assign(jest.fn(), { model: jest.fn() }),
    }));
    jest.doMock("genkit", () => ({
      __esModule: true,
      genkit: jest.fn(() => ({})),
      z: {},
    }));

    const { GenkitTranslator } = require("../../src/translate/common");
    new GenkitTranslator({ plugin: "vertexai", model: "gemini-3.8-flash" });

    expect(vertexAI).toHaveBeenCalledWith({ location: expected });
  });
});
