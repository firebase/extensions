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

import { readFileSync } from "fs";
import { resolve as pathResolve } from "path";
import * as yaml from "js-yaml";

process.env.LANGUAGES = process.env.LANGUAGES || "en";
process.env.TRANSLATION_PROVIDER =
  process.env.TRANSLATION_PROVIDER || "translate";

import {
  DEFAULT_GEMINI_MODEL,
  RETIRED_GEMINI_MODELS,
  resolveGeminiModel,
} from "../../src/config";

describe("resolveGeminiModel", () => {
  test("uses the default model when none is set", () => {
    expect(resolveGeminiModel(undefined)).toBe("gemini-3.8-flash");
    expect(resolveGeminiModel("")).toBe("gemini-3.8-flash");
  });

  test.each([
    ["gemini-2.5-pro", "gemini-3.8-flash"],
    ["gemini-2.5-flash", "gemini-3.8-flash"],
    ["gemini-2.5-flash-lite", "gemini-3.5-flash-lite"],
  ])("replaces retired model %s with %s", (retired, replacement) => {
    expect(resolveGeminiModel(retired)).toBe(replacement);
  });

  test("keeps a model that is not retired", () => {
    expect(resolveGeminiModel("gemini-4-carbon")).toBe("gemini-4-carbon");
  });

  test("default, replacement and retired models are all options in extension.yaml", () => {
    const extensionYaml = yaml.safeLoad(
      readFileSync(pathResolve(__dirname, "../../../extension.yaml"), "utf8")
    ) as any;
    const param = extensionYaml.params.find(
      (p: any) => p.param === "GEMINI_MODEL"
    );
    const values = param.options.map((o: any) => o.value);

    expect(param.default).toBe(DEFAULT_GEMINI_MODEL);
    for (const replacement of Object.values(RETIRED_GEMINI_MODELS)) {
      expect(values).toContain(replacement);
    }
    for (const retired of Object.keys(RETIRED_GEMINI_MODELS)) {
      expect(values).toContain(retired);
    }
  });
});
