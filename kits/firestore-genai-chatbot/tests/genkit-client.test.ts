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

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("@genkit-ai/firebase", () => ({ enableFirebaseTelemetry: vi.fn() }));

vi.mock("@genkit-ai/google-genai", () => {
  const pluginFactory = (name: string) =>
    Object.assign(
      vi.fn((options: unknown) => ({ plugin: name, options })),
      { model: vi.fn((model: string) => ({ name: `${name}/${model}` })) }
    );
  return {
    googleAI: pluginFactory("googleai"),
    vertexAI: pluginFactory("vertexai"),
  };
});

vi.mock("genkit", () => ({ genkit: vi.fn(() => ({ generate: vi.fn() })) }));

vi.mock("genkit/logging", () => ({ logger: { setLogLevel: vi.fn() } }));

import { googleAI, vertexAI } from "@genkit-ai/google-genai";
import { GenerativeAIProvider, resolveConfig } from "../src/export-config";
import { GenkitDiscussionClient } from "../src/generative-client/genkit";

const baseInput = {
  projectId: "p",
  model: "gemini-3.8-flash",
  provider: GenerativeAIProvider.VERTEX_AI,
};

describe("GenkitDiscussionClient plugin registration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("registers the vertexai plugin against the global endpoint by default", () => {
    vi.stubEnv("FUNCTION_REGION", "europe-west4");

    new GenkitDiscussionClient(resolveConfig(baseInput));

    expect(vertexAI).toHaveBeenCalledWith({ location: "global" });
  });

  test('registers the function region for the "null" location', () => {
    vi.stubEnv("FUNCTION_REGION", "europe-west4");

    new GenkitDiscussionClient(
      resolveConfig({ ...baseInput, vertexModelLocation: "null" })
    );

    expect(vertexAI).toHaveBeenCalledWith({ location: "europe-west4" });
  });

  test("registers an explicit location over the function region", () => {
    vi.stubEnv("FUNCTION_REGION", "europe-west4");

    new GenkitDiscussionClient(
      resolveConfig({ ...baseInput, vertexModelLocation: "us" })
    );

    expect(vertexAI).toHaveBeenCalledWith({ location: "us" });
  });

  // Off a deployed function there is no region to pass. Leaving the plugin's
  // location unset keeps its own `GCLOUD_LOCATION` handling in play.
  test('passes no location when "null" resolves no region', () => {
    vi.stubEnv("FUNCTION_REGION", "");

    new GenkitDiscussionClient(
      resolveConfig({ ...baseInput, vertexModelLocation: "null" })
    );

    // toHaveBeenCalledWith treats `{ location: undefined }` as `{}`, so the
    // omission has to be asserted on the call itself.
    expect(vi.mocked(vertexAI).mock.lastCall?.[0]).toStrictEqual({});
  });
});

describe("GenkitDiscussionClient.createModelReference", () => {
  test.each([
    ["google-ai", "gemini-4-carbon", "googleai/gemini-4-carbon"],
    ["google-ai", "gemini-4-neon", "googleai/gemini-4-neon"],
    ["vertex-ai", "gemini-3.5-flash-lite", "vertexai/gemini-3.5-flash-lite"],
    ["vertex-ai", "my-tuned-model", "vertexai/my-tuned-model"],
  ])("resolves any %s model id (%s)", (provider, model, name) => {
    expect(
      GenkitDiscussionClient.createModelReference(model, provider).name
    ).toBe(name);
    const factory = provider === "google-ai" ? googleAI : vertexAI;
    expect(factory.model).toHaveBeenCalledWith(model);
  });

  test("generates with the configured model", () => {
    new GenkitDiscussionClient(
      resolveConfig({ ...baseInput, model: "gemini-4-neon" })
    );

    expect(vertexAI.model).toHaveBeenLastCalledWith("gemini-4-neon");
  });
});
