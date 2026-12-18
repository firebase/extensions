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

import { describeLanguage } from "../../src/translate/languageName";

describe("describeLanguage", () => {
  test.each([
    ["it", 'Italian (language code "it")'],
    ["no", 'Norwegian (language code "no")'],
    ["ja", 'Japanese (language code "ja")'],
    ["zh-TW", 'Chinese (Taiwan) (language code "zh-TW")'],
    ["pt-BR", 'Brazilian Portuguese (language code "pt-BR")'],
  ])("names %s alongside its code", (code, expected) => {
    expect(describeLanguage(code)).toBe(expected);
  });

  test("falls back to the code when the language has no name", () => {
    expect(describeLanguage("qaa")).toBe('the language with code "qaa"');
  });

  test("falls back to the code when it is not a valid language tag", () => {
    expect(describeLanguage("not a code")).toBe(
      'the language with code "not a code"'
    );
  });
});

describe("GenkitTranslator prompt", () => {
  afterEach(() => {
    jest.resetModules();
    jest.dontMock("@genkit-ai/google-genai");
    jest.dontMock("genkit");
  });

  test("names the target language as well as its code", async () => {
    jest.resetModules();
    process.env.LANGUAGES = process.env.LANGUAGES || "en";
    process.env.TRANSLATION_PROVIDER =
      process.env.TRANSLATION_PROVIDER || "translate";
    const generate = jest.fn(async () => ({
      output: { translation: "Grazie mille" },
      text: "Grazie mille",
    }));
    jest.doMock("@genkit-ai/google-genai", () => ({
      __esModule: true,
      vertexAI: Object.assign(
        jest.fn(() => ({})),
        { model: jest.fn((name: string) => ({ name })) }
      ),
      googleAI: Object.assign(jest.fn(), { model: jest.fn() }),
    }));
    jest.doMock("genkit", () => ({
      __esModule: true,
      genkit: jest.fn(() => ({ generate })),
      z: { object: jest.fn(() => ({})), string: jest.fn() },
    }));

    const { GenkitTranslator } = require("../../src/translate/common");
    const translator = new GenkitTranslator({
      plugin: "vertexai",
      model: "gemini-3.5-flash-lite",
    });

    await expect(
      translator.translate("Thank you very much", "it")
    ).resolves.toBe("Grazie mille");
    const { prompt } = (generate.mock.calls[0] as any[])[0];
    expect(prompt).toContain(
      'Translate the following text to Italian (language code "it")\n'
    );
  });
});
