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

/**
 * Parity with the extension's `__tests__/function.test.ts` (the function is
 * exported and constructible), plus the deploy-manifest assertions the
 * extension gets for free from `extension.yaml`.
 *
 * The bug these guard against is resolving params with `.value()` at module
 * scope, which freezes deploy-time defaults — for `bucket` that binds the
 * trigger to the wrong bucket — instead of leaving a `{{ params.X }}`
 * expression the Firebase CLI resolves after loading `.env`.
 */

import { Expression } from "firebase-functions/params";
import { setGlobalOptions } from "firebase-functions/v2";
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("firebase-admin/app", async () => {
  const actual = await vi.importActual<typeof import("firebase-admin/app")>(
    "firebase-admin/app"
  );
  return {
    ...actual,
    getApps: vi.fn(() => []),
    initializeApp: vi.fn(),
  };
});

vi.mock("firebase-admin/storage", async () => {
  const actual = await vi.importActual<typeof import("firebase-admin/storage")>(
    "firebase-admin/storage"
  );
  return {
    ...actual,
    getStorage: vi.fn(() => ({ bucket: vi.fn(() => ({})) })),
  };
});

import { CONFIG_EXPRESSIONS } from "../src/config";
import { generateResizedImage } from "../src/index";

const cel = (value: unknown): string =>
  value instanceof Expression ? value.toCEL() : String(value);

describe("generateResizedImage", () => {
  test("is exported as a callable function", () => {
    expect(generateResizedImage).toBeInstanceOf(Function);
  });

  test("re-exports the library surface alongside the function", async () => {
    const index = await import("../src/index");
    expect(index.generateResizedImageHandler).toBeInstanceOf(Function);
    expect(index.resolveResizeImagesConfig).toBeInstanceOf(Function);
    expect(index.shouldResize).toBeInstanceOf(Function);
  });
});

describe("CONFIG_EXPRESSIONS", () => {
  test("bucket is a param expression, not a frozen default", () => {
    expect(CONFIG_EXPRESSIONS.bucket).toBeInstanceOf(Expression);
    expect(cel(CONFIG_EXPRESSIONS.bucket)).toBe("{{ params.IMG_BUCKET }}");
  });

  test("memory is a param expression, not a frozen default", () => {
    expect(CONFIG_EXPRESSIONS.memory).toBeInstanceOf(Expression);
    expect(cel(CONFIG_EXPRESSIONS.memory)).toBe("{{ params.FUNCTION_MEMORY }}");
  });

  test("no trigger-binding deploy option freezes to undefined", () => {
    expect(cel(CONFIG_EXPRESSIONS.bucket)).not.toContain("undefined");
    expect(cel(CONFIG_EXPRESSIONS.memory)).not.toContain("undefined");
  });
});

describe("generateResizedImage instance sizing", () => {
  const endpoint = (
    generateResizedImage as unknown as {
      __endpoint: {
        concurrency?: number;
        cpu?: number | string;
        ingressSettings?: string;
      };
    }
  ).__endpoint;

  test("handles one event per instance, as the extension's 1st gen trigger did", () => {
    expect(endpoint.concurrency).toBe(1);
  });

  test("sizes CPU from memory as 1st gen did", () => {
    expect(endpoint.cpu).toBe("gcf_gen1");
  });

  test("accepts only internal traffic", () => {
    expect(endpoint.ingressSettings).toBe("ALLOW_INTERNAL_ONLY");
  });
});

describe("generateResizedImage deploy region", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function importRegion(
    bucketRegion: string | undefined
  ): Promise<string[] | undefined> {
    vi.resetModules();
    vi.stubEnv("BUCKET_REGION", bucketRegion);
    const { generateResizedImage: fn } = await import("../src/index");

    return (fn as unknown as { __endpoint: { region?: string[] } }).__endpoint
      .region;
  }

  test("a multi-region bucket location places the function in a Cloud Run region", async () => {
    expect(await importRegion("us")).toEqual(["us-east1"]);
  });

  test("a regional bucket location places the function in that region", async () => {
    expect(await importRegion("europe-west4")).toEqual(["europe-west4"]);
  });

  test("no bucket location leaves the function without a region", async () => {
    expect(await importRegion(undefined)).toBeUndefined();
  });
});

describe("generateResizedImage global options", () => {
  // Global options persist for the rest of this file, so this runs last.
  test("takes maxInstances from setGlobalOptions but keeps internal-only ingress", () => {
    setGlobalOptions({ maxInstances: 500, ingressSettings: "ALLOW_ALL" });

    const endpoint = (
      generateResizedImage as unknown as {
        __endpoint: {
          maxInstances?: number;
          ingressSettings?: string;
          concurrency?: number;
          cpu?: number | string;
        };
      }
    ).__endpoint;

    expect(endpoint.maxInstances).toBe(500);
    expect(endpoint.ingressSettings).toBe("ALLOW_INTERNAL_ONLY");
    expect(endpoint.concurrency).toBe(1);
    expect(endpoint.cpu).toBe("gcf_gen1");
  });
});
