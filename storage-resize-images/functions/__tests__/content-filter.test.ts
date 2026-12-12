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

import { checkImageContent } from "../src/content-filter";
import * as path from "path";
import { ValidationError } from "@genkit-ai/core/schema";

// Mock genkit module
jest.mock("genkit", () => ({
  genkit: jest.fn(),
  z: {
    object: jest.fn().mockReturnThis(),
    string: jest.fn().mockReturnThis(),
  },
}));

// Mock the google-genai Vertex AI plugin
jest.mock("@genkit-ai/google-genai", () => {
  const vertexAI = Object.assign(jest.fn(), {
    model: jest.fn((name: string) => ({ name: `vertexai/${name}` })),
  });
  return { __esModule: true, vertexAI };
});

// Mock logs so we can assert on which filter-blocked log fired.
jest.mock("../src/logs");

describe("checkImageContent with mocks", () => {
  // Test image path - using the same path as in your original test suite
  const imagePath = path.join(__dirname, "gun-image.png");

  // Import mocked modules after they've been mocked
  const { genkit } = require("genkit");
  const log = require("../src/logs");

  beforeEach(() => {
    // Reset all mocks before each test
    jest.clearAllMocks();

    // Default mock for successful response
    genkit.mockImplementation(() => ({
      generate: jest.fn().mockResolvedValue({
        output: {
          response: "yes",
        },
      }),
    }));
  });

  it("should return true when filter level is OFF and no custom prompt", async () => {
    const result = await checkImageContent(imagePath, null, null, "image/png");

    // Verify no API call was made
    expect(genkit).not.toHaveBeenCalled();
    expect(result).toBe(true);
  });

  it("should return true when the API response is positive", async () => {
    // Mock successful response
    const mockGenerate = jest.fn().mockResolvedValue({
      output: {
        response: "yes",
      },
    });

    genkit.mockImplementation(() => ({
      generate: mockGenerate,
    }));

    const result = await checkImageContent(
      imagePath,
      "BLOCK_MEDIUM_AND_ABOVE",
      null,
      "image/png"
    );

    // Verify API call was made
    expect(genkit).toHaveBeenCalled();
    expect(mockGenerate).toHaveBeenCalled();
    expect(result).toBe(true);
  });

  it("should return false when the API response is to filter with custom prompt", async () => {
    // Mock negative response
    const mockGenerate = jest.fn().mockResolvedValue({
      output: {
        response: "yes",
      },
    });

    genkit.mockImplementation(() => ({
      generate: mockGenerate,
    }));

    const result = await checkImageContent(
      imagePath,
      "BLOCK_LOW_AND_ABOVE",
      "Is this image containing inappropriate content?",
      "image/png"
    );

    expect(genkit).toHaveBeenCalled();
    expect(mockGenerate).toHaveBeenCalled();
    expect(result).toBe(false);
  });

  it("should return false when API throws a 'blocked' finish reason", async () => {
    // Mock API throwing blocked error
    const mockGenerate = jest.fn().mockRejectedValue({
      detail: {
        response: {
          finishReason: "blocked",
        },
      },
    });

    genkit.mockImplementation(() => ({
      generate: mockGenerate,
    }));

    const result = await checkImageContent(
      imagePath,
      "BLOCK_MEDIUM_AND_ABOVE",
      null,
      "image/png",
      1
    );

    expect(genkit).toHaveBeenCalled();
    expect(mockGenerate).toHaveBeenCalled();
    expect(result).toBe(false);
  });

  it("should rethrow when error occurs", async () => {
    // Mock API throwing generic error
    const mockGenerate = jest.fn().mockRejectedValue(new Error("API failure"));

    genkit.mockImplementation(() => ({
      generate: mockGenerate,
    }));

    await expect(
      checkImageContent(
        imagePath,
        "BLOCK_MEDIUM_AND_ABOVE",
        null,
        "image/png",
        1
      )
    ).rejects.toThrow("API failure");
  }, 60000);

  it("should pass correct parameters to generate for default prompt", async () => {
    const mockGenerate = jest.fn().mockResolvedValue({
      output: {
        response: "yes",
      },
    });

    genkit.mockImplementation(() => ({
      generate: mockGenerate,
    }));

    await checkImageContent(
      imagePath,
      "BLOCK_MEDIUM_AND_ABOVE",
      null,
      "image/png"
    );

    // Verify the call parameters
    expect(mockGenerate).toHaveBeenCalled();
    const callArgs = mockGenerate.mock.calls[0][0];

    // Check basic structure without checking exact values of complex objects
    expect(callArgs.model?.name ?? callArgs.model).toBe(
      "vertexai/gemini-3.8-flash"
    );
    expect(callArgs.messages[0].role).toBe("user");
    expect(callArgs.messages[0].content[0].text).toBe(
      "Is this image appropriate?"
    );
    expect(callArgs.messages[0].content[1].media).toBeDefined();
    expect(callArgs.config.temperature).toBe(0.1);
    expect(callArgs.config.maxOutputTokens).toBe(1);
  });

  it("should pass correct parameters to generate for custom prompt", async () => {
    const mockGenerate = jest.fn().mockResolvedValue({
      output: {
        response: "yes",
      },
    });

    genkit.mockImplementation(() => ({
      generate: mockGenerate,
    }));

    const customPrompt = "Does this image contain violent content?";

    await checkImageContent(
      imagePath,
      "BLOCK_MEDIUM_AND_ABOVE",
      customPrompt,
      "image/png"
    );

    // Verify the call parameters
    expect(mockGenerate).toHaveBeenCalled();
    const callArgs = mockGenerate.mock.calls[0][0];

    expect(callArgs.messages[0].content[0].text).toContain(customPrompt);
    expect(callArgs.config.maxOutputTokens).toBe(1024);
  });

  it("should test the image using both BLOCK_LOW_AND_ABOVE and BLOCK_ONLY_HIGH filters", async () => {
    // Test with two different filter levels

    // First: BLOCK_LOW_AND_ABOVE - should block the content
    let mockGenerate = jest.fn().mockRejectedValue({
      detail: {
        response: {
          finishReason: "blocked",
        },
      },
    });

    genkit.mockImplementation(() => ({
      generate: mockGenerate,
    }));

    let result = await checkImageContent(
      imagePath,
      "BLOCK_LOW_AND_ABOVE",
      null,
      "image/png"
    );

    expect(mockGenerate).toHaveBeenCalled();
    expect(result).toBe(false);

    // Reset mocks
    jest.clearAllMocks();

    // Second: BLOCK_ONLY_HIGH - should allow the content
    mockGenerate = jest.fn().mockResolvedValue({
      output: {
        response: "yes",
      },
    });

    genkit.mockImplementation(() => ({
      generate: mockGenerate,
    }));

    result = await checkImageContent(
      imagePath,
      "BLOCK_ONLY_HIGH",
      null,
      "image/png"
    );

    expect(mockGenerate).toHaveBeenCalled();
    expect(result).toBe(true);
  });

  // Schema used by checkImageContent's custom-prompt path — the moderation
  // call sets output: { schema: z.object({ response: z.string() }) }. The
  // genkit-emitted JSON schema is replicated here so the real
  // ValidationError ctor receives a faithful `schema` field.
  const moderationSchema = {
    type: "object",
    properties: { response: { type: "string" } },
    required: ["response"],
    additionalProperties: true,
    $schema: "http://json-schema.org/draft-07/schema#",
  };

  it("should return false when genkit throws ValidationError with null-content data (Bug 1)", async () => {
    // Reproduces one failure shape Gemini 2.5 Flash + genkit produces
    // when input-side safety refuses: empty content → parseSchema(null).
    // Instantiated via the real class so the test fails loudly if genkit
    // ever changes the ValidationError contract.
    const validationError = new ValidationError({
      data: null,
      errors: [{ path: "(root)", message: "must be object" }],
      schema: moderationSchema,
    });

    const mockGenerate = jest.fn().mockRejectedValue(validationError);
    genkit.mockImplementation(() => ({ generate: mockGenerate }));

    const result = await checkImageContent(
      imagePath,
      "BLOCK_LOW_AND_ABOVE",
      "Is this image inappropriate?",
      "image/png"
    );

    expect(result).toBe(false);
    expect(log.contentFilterBlocked).toHaveBeenCalled();
    // Deterministic refusal — must not burn retries.
    expect(mockGenerate).toHaveBeenCalledTimes(1);
  });

  it("should return false when genkit throws ValidationError with empty-object data (Bug 1 variant)", async () => {
    // The other observed safety-refusal manifestation, confirmed against
    // a real borderline image: extractJson() returns {} when the model
    // emits non-JSON or empty refusal text, and the schema rejects it for
    // missing the required `response` field.
    const validationError = new ValidationError({
      data: {},
      errors: [
        { path: "(root)", message: "must have required property 'response'" },
      ],
      schema: moderationSchema,
    });

    const mockGenerate = jest.fn().mockRejectedValue(validationError);
    genkit.mockImplementation(() => ({ generate: mockGenerate }));

    const result = await checkImageContent(
      imagePath,
      "BLOCK_LOW_AND_ABOVE",
      "Is this image inappropriate?",
      "image/png"
    );

    expect(result).toBe(false);
    expect(log.contentFilterBlocked).toHaveBeenCalled();
    expect(mockGenerate).toHaveBeenCalledTimes(1);
  });

  it("should also block on type-mismatch ValidationError (any moderation schema failure → block)", async () => {
    // We control the prompt and schema in this code path, so the only
    // source of ValidationError is the model's response. The intentional
    // policy is: any schema-validation failure means the model didn't
    // produce a usable verdict, which on borderline imagery is almost
    // always an input-side safety refusal. Failing open is worse than
    // a false-positive block, so we treat the whole class as blocked.
    const validationError = new ValidationError({
      data: { response: 42 },
      errors: [{ path: "response", message: "must be string" }],
      schema: moderationSchema,
    });

    const mockGenerate = jest.fn().mockRejectedValue(validationError);
    genkit.mockImplementation(() => ({ generate: mockGenerate }));

    const result = await checkImageContent(
      imagePath,
      "BLOCK_LOW_AND_ABOVE",
      "prompt",
      "image/png"
    );

    expect(result).toBe(false);
    expect(log.contentFilterBlocked).toHaveBeenCalled();
    expect(mockGenerate).toHaveBeenCalledTimes(1);
  });

  it("should still rethrow non-ValidationError errors after exhausting retries", async () => {
    // Sanity check: errors WITHOUT the ValidationError shape (status +
    // detail.errors) still go through the retry path and propagate.
    const networkError = new Error("ECONNRESET");

    const mockGenerate = jest.fn().mockRejectedValue(networkError);
    genkit.mockImplementation(() => ({ generate: mockGenerate }));

    await expect(
      checkImageContent(
        imagePath,
        "BLOCK_LOW_AND_ABOVE",
        "prompt",
        "image/png",
        3
      )
    ).rejects.toThrow("ECONNRESET");

    expect(mockGenerate).toHaveBeenCalledTimes(3);
    expect(log.contentFilterBlocked).not.toHaveBeenCalled();
  }, 30000);
});

describe("checkImageContent Vertex AI location", () => {
  const imagePath = path.join(__dirname, "gun-image.png");
  const { genkit } = require("genkit");
  const { vertexAI } = require("@genkit-ai/google-genai");
  const originalLocation = process.env.LOCATION;

  beforeEach(() => {
    jest.clearAllMocks();
    genkit.mockImplementation(() => ({
      generate: jest.fn().mockResolvedValue({ output: { response: "yes" } }),
    }));
  });

  afterAll(() => {
    process.env.LOCATION = originalLocation;
  });

  it.each([
    ["us-central1", "us"],
    ["europe-west1", "eu"],
    ["asia-northeast1", "global"],
  ])("LOCATION %s calls the plugin with %s", async (region, expected) => {
    process.env.LOCATION = region;
    await checkImageContent(
      imagePath,
      "BLOCK_LOW_AND_ABOVE",
      null,
      "image/png"
    );
    expect(vertexAI).toHaveBeenCalledWith({ location: expected });
  });
});
