/*
 * Copyright 2019 Google LLC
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

import { getApps, initializeApp } from "firebase-admin/app";
import { getStorage } from "firebase-admin/storage";
import type { Role } from "firebase-functions/v2";
import { requiresAPI, requiresRole } from "firebase-functions/v2";
import { onObjectFinalized } from "firebase-functions/v2/storage";
import sharp from "sharp";
import {
  assertRequiredParams,
  CONFIG_EXPRESSIONS,
  envFunctionRegion,
  configFromEnv,
  validateParamFormatsFromEnv,
  validatePathListsFromEnv,
} from "./config";
import * as events from "./events";
import { resolveResizeImagesConfig } from "./export-config";
import { type HandlerContext, handleObjectFinalized } from "./handlers";
import * as logs from "./logs";

assertRequiredParams();
export * from "./lib";

const REQUIRED_ROLES: ReadonlyArray<Role> = [
  "roles/storage.admin",
  "roles/aiplatform.user",
  // Gen2 Storage triggers need Eventarc receive and run.invoker on the function SA.
  "roles/eventarc.eventReceiver",
  "roles/run.invoker",
  // The Extensions platform granted publish rights on the extension's Eventarc
  // channel implicitly from `events:` in extension.yaml. Kits get no implicit
  // grant, so without this the `channel.publish()` calls in ./events fail with
  // PERMISSION_DENIED and no custom event is ever delivered.
  "roles/eventarc.publisher",
];
const REQUIRED_APIS = [
  {
    api: "aiplatform.googleapis.com",
    reason:
      "Needed for Vertex AI content filtering when CONTENT_FILTER_LEVEL is set.",
  },
  {
    api: "storage-component.googleapis.com",
    reason: "Needed to use Cloud Storage.",
  },
  {
    api: "eventarcpublishing.googleapis.com",
    reason: "Publishes the extension's custom events to its Eventarc channel.",
  },
] as const;

for (const role of REQUIRED_ROLES) {
  requiresRole(role);
}

for (const { api, reason } of REQUIRED_APIS) {
  requiresAPI(api, reason);
}

sharp.cache(false);

validatePathListsFromEnv();
validateParamFormatsFromEnv();
let ctx: HandlerContext | undefined;

function getContext(): HandlerContext {
  if (ctx) {
    return ctx;
  }

  const resolved = resolveResizeImagesConfig(configFromEnv());
  if (getApps().length === 0) {
    initializeApp();
  }

  events.setupEventChannel();
  logs.init(resolved);

  ctx = {
    config: resolved,
    storage: getStorage(),
  };
  return ctx;
}

const functionRegion = envFunctionRegion();

export const generateResizedImage = onObjectFinalized(
  {
    ...(functionRegion ? { region: functionRegion } : {}),
    bucket: CONFIG_EXPRESSIONS.bucket,
    memory: CONFIG_EXPRESSIONS.memory,
    // The extension's 1st gen trigger handled one event per instance. Left
    // unset, the CLI defaults a 2nd gen function to 1 vCPU and concurrency 80,
    // so a burst of uploads lands on one instance and every resize shares its
    // CPU until the requests hit the 60s timeout. The trigger has no retry
    // policy, so those images are never resized.
    concurrency: 1,
    cpu: "gcf_gen1",
    // Only Eventarc invokes this trigger, so ingress is pinned and a global
    // `ingressSettings` does not apply. `maxInstances` is left to
    // `setGlobalOptions`.
    ingressSettings: "ALLOW_INTERNAL_ONLY",
  },
  async (event) => {
    // 2nd gen records every event as HTTP 200, even a failed one, so this
    // ERROR entry is what log-based alerts can match on.
    try {
      await handleObjectFinalized(event, getContext());
    } catch (err) {
      logs.unhandledError(err);
      throw err;
    }
  }
);
