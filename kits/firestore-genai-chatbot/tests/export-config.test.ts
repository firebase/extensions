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

import { HarmBlockThreshold, HarmCategory } from "@google/generative-ai";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  GenerativeAIProvider,
  getProjectId,
  resolveConfig,
  type SafetySetting,
} from "../src/export-config";
import { logger } from "../src/logger";

describe("resolveConfig", () => {
  const base = { projectId: "p", model: "gemini-3.8-flash" };

  test("applies defaults", () => {
    const c = resolveConfig(base);
    expect(c.provider).toBe(GenerativeAIProvider.GOOGLE_AI);
    expect(c.collectionName).toBe("generate");
    expect(c.promptField).toBe("prompt");
    expect(c.responseField).toBe("response");
    expect(c.orderField).toBe("createTime");
    expect(c.candidatesField).toBe("candidates");
    expect(c.candidateCount).toBe(1);
    expect(c.enableDiscussionOptionOverrides).toBe(false);
    expect(c.enableGenkitMonitoring).toBe(false);
    expect(c.safetySettings).toEqual([]);
  });

  describe("vertex model location", () => {
    // FUNCTION_REGION is set by the Firebase CLI on deployed functions only,
    // so both the set and unset cases are reachable in practice.
    const originalRegion = process.env.FUNCTION_REGION;

    afterEach(() => {
      if (originalRegion === undefined) {
        delete process.env.FUNCTION_REGION;
      } else {
        process.env.FUNCTION_REGION = originalRegion;
      }
    });

    test("defaults to global", () => {
      process.env.FUNCTION_REGION = "europe-west4";
      expect(resolveConfig(base).vertex.modelLocation).toBe("global");
    });

    test('resolves the extension\'s "null" sentinel to the function region', () => {
      process.env.FUNCTION_REGION = "europe-west4";
      expect(
        resolveConfig({ ...base, vertexModelLocation: "null" }).vertex
          .modelLocation
      ).toBe("europe-west4");
    });

    test('leaves "null" unset with no function region', () => {
      delete process.env.FUNCTION_REGION;
      expect(
        resolveConfig({ ...base, vertexModelLocation: "null" }).vertex
          .modelLocation
      ).toBeUndefined();
    });

    test("an explicit location wins over the function region", () => {
      process.env.FUNCTION_REGION = "europe-west4";
      expect(
        resolveConfig({ ...base, vertexModelLocation: "europe-west2" }).vertex
          .modelLocation
      ).toBe("europe-west2");
      expect(
        resolveConfig({ ...base, vertexModelLocation: "global" }).vertex
          .modelLocation
      ).toBe("global");
    });
  });

  describe("retired models", () => {
    const originalRegion = process.env.FUNCTION_REGION;

    afterEach(() => {
      vi.restoreAllMocks();
      if (originalRegion === undefined) {
        delete process.env.FUNCTION_REGION;
      } else {
        process.env.FUNCTION_REGION = originalRegion;
      }
    });

    test("replaces a retired model on every client", () => {
      const c = resolveConfig({ ...base, model: "gemini-2.5-flash-lite" });
      expect(c.model).toBe("gemini-3.5-flash-lite");
      expect(c.vertex.model).toBe("gemini-3.5-flash-lite");
      expect(c.googleAi.model).toBe("gemini-3.5-flash-lite");
    });

    test('moves a "null" Vertex AI location in a US region to us', () => {
      process.env.FUNCTION_REGION = "us-central1";
      const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
      const c = resolveConfig({
        ...base,
        provider: "vertex-ai",
        model: "gemini-3.6-flash",
        vertexModelLocation: "null",
      });
      expect(c.vertex.model).toBe("gemini-3.8-flash");
      expect(c.vertex.modelLocation).toBe("us");
      expect(warn).toHaveBeenCalledWith(
        "Model 'gemini-3.6-flash' is retired or no longer available, using 'gemini-3.8-flash' instead in Vertex AI location 'us'. Reconfigure the extension to choose a model."
      );
    });

    test("moves a single-region Vertex AI location to the multi-region", () => {
      const c = resolveConfig({
        ...base,
        provider: "vertex-ai",
        model: "gemini-2.5-flash",
        vertexModelLocation: "europe-west1",
      });
      expect(c.vertex.model).toBe("gemini-3.8-flash");
      expect(c.vertex.modelLocation).toBe("eu");
    });

    test("keeps a multi-region location for a replaced model", () => {
      const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
      const c = resolveConfig({
        ...base,
        provider: "vertex-ai",
        model: "gemini-3.6-flash",
        vertexModelLocation: "global",
      });
      expect(c.vertex.modelLocation).toBe("global");
      expect(warn).toHaveBeenCalledWith(
        "Model 'gemini-3.6-flash' is retired or no longer available, using 'gemini-3.8-flash' instead. Reconfigure the extension to choose a model."
      );
    });

    test("keeps the Vertex AI location for a model that is not retired", () => {
      const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
      const c = resolveConfig({
        ...base,
        provider: "vertex-ai",
        model: "gemini-4-neon",
        vertexModelLocation: "us-central1",
      });
      expect(c.vertex.model).toBe("gemini-4-neon");
      expect(c.vertex.modelLocation).toBe("us-central1");
      expect(warn).not.toHaveBeenCalled();
    });

    test("keeps gemini-3.6-flash on Google AI", () => {
      const c = resolveConfig({ ...base, model: "gemini-3.6-flash" });
      expect(c.googleAi.model).toBe("gemini-3.6-flash");
    });
  });

  test("nests model and apiKey under provider buckets", () => {
    const c = resolveConfig({ ...base, apiKey: "secret" });
    expect(c.vertex.model).toBe("gemini-3.8-flash");
    expect(c.googleAi.model).toBe("gemini-3.8-flash");
    expect(c.googleAi.apiKey).toBe("secret");
  });

  test("passes through explicit options", () => {
    const c = resolveConfig({
      ...base,
      provider: "vertex-ai",
      enableOverrides: true,
      candidateCount: 3,
      temperature: 0.5,
    });
    expect(c.provider).toBe(GenerativeAIProvider.VERTEX_AI);
    expect(c.enableDiscussionOptionOverrides).toBe(true);
    expect(c.candidateCount).toBe(3);
    expect(c.temperature).toBe(0.5);
  });

  test("accepts safety settings built from the SDK enums", () => {
    const c = resolveConfig({
      ...base,
      safetySettings: [
        {
          category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
          threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
        },
      ],
    });
    expect(c.safetySettings).toEqual([
      {
        category: "HARM_CATEGORY_HATE_SPEECH",
        threshold: "BLOCK_ONLY_HIGH",
      },
    ]);
  });

  test("accepts string-literal safety settings, including values newer than the older SDK's enums", () => {
    const settings: SafetySetting[] = [
      { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
      { category: "HARM_CATEGORY_CIVIC_INTEGRITY", threshold: "OFF" },
    ];
    expect(
      resolveConfig({ ...base, safetySettings: settings }).safetySettings
    ).toEqual(settings);
  });

  test("rejects a safety setting that is not a category/threshold string pair", () => {
    expect(() =>
      resolveConfig({
        ...base,
        safetySettings: ["BLOCK_NONE"] as unknown as SafetySetting[],
      })
    ).toThrow("Invalid safety setting");
    expect(() =>
      resolveConfig({
        ...base,
        safetySettings: [
          { category: "HARM_CATEGORY_HATE_SPEECH" },
        ] as unknown as SafetySetting[],
      })
    ).toThrow("Invalid safety setting");
  });

  test("rejects an unknown provider with the extension's wording", () => {
    expect(() =>
      resolveConfig({
        ...base,
        provider: "vertexai" as unknown as GenerativeAIProvider,
      })
    ).toThrow("Invalid Provider: vertexai");
  });
});

describe("getProjectId", () => {
  const savedFirebaseConfig = process.env.FIREBASE_CONFIG;

  afterEach(() => {
    if (savedFirebaseConfig === undefined) {
      delete process.env.FIREBASE_CONFIG;
    } else {
      process.env.FIREBASE_CONFIG = savedFirebaseConfig;
    }
  });

  test("reads the project id from FIREBASE_CONFIG", () => {
    process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: "my-project" });
    expect(getProjectId()).toBe("my-project");
  });

  test("throws the extension's missing-var error when FIREBASE_CONFIG is not set", () => {
    delete process.env.FIREBASE_CONFIG;
    expect(getProjectId).toThrow(
      "Missing required environment variables: PROJECT_ID"
    );
  });

  test("throws the extension's missing-var error when FIREBASE_CONFIG has no project id", () => {
    process.env.FIREBASE_CONFIG = JSON.stringify({});
    expect(getProjectId).toThrow(
      "Missing required environment variables: PROJECT_ID"
    );
  });
});
