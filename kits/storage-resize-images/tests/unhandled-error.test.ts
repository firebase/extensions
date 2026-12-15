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

import { logger } from "firebase-functions";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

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

const cloudEvent = {
  specversion: "1.0",
  id: "event-1",
  source: "//storage.googleapis.com/projects/_/buckets/demo-bucket",
  type: "google.cloud.storage.object.v1.finalized",
  time: "2026-01-01T00:00:00.000Z",
  subject: "objects/notes.txt",
  data: { bucket: "demo-bucket", name: "notes.txt", contentType: "text/plain" },
};

async function invoke(event: unknown = cloudEvent): Promise<void> {
  vi.resetModules();
  const { generateResizedImage } = await import("../src/index");
  await (generateResizedImage as unknown as (e: unknown) => Promise<void>)(
    event
  );
}

async function expectLoggedAtError(
  invocation: Promise<void>,
  errorType: new (...args: never[]) => Error
): Promise<Error> {
  const err = await invocation.then(
    () => expect.fail("expected the trigger to throw"),
    (e: unknown) => e
  );
  expect(err).toBeInstanceOf(errorType);
  expect(logger.write).toHaveBeenCalledWith({
    severity: "ERROR",
    message: (err as Error).stack,
  });
  return err as Error;
}

beforeEach(() => {
  vi.stubEnv("IMG_BUCKET", "demo-bucket");
  vi.stubEnv("IMG_SIZES", "200x200");
  vi.spyOn(logger, "write").mockImplementation(() => {});
  vi.spyOn(logger, "error").mockImplementation(() => {});
  vi.spyOn(logger, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("an error loading config is logged at ERROR as its stack and rethrown", async () => {
  vi.stubEnv("CONTENT_FILTER_LEVEL", "bogus");

  const err = await expectLoggedAtError(invoke(), Error);
  expect(err.message).toBe("Invalid HarmBlockThreshold: bogus");
});

test("an error after config loads is logged at ERROR as its stack and rethrown", async () => {
  vi.stubEnv("SHARP_OPTIONS", "{}");
  const { name: _name, ...data } = cloudEvent.data;

  await expectLoggedAtError(invoke({ ...cloudEvent, data }), TypeError);
});

test("an event that completes logs no error", async () => {
  vi.stubEnv("SHARP_OPTIONS", "{}");

  await expect(invoke()).resolves.toBeUndefined();

  expect(logger.error).not.toHaveBeenCalled();
  expect(logger.write).not.toHaveBeenCalled();
});
