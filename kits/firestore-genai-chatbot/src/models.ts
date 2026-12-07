/*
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

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
export const LITE_GEMINI_MODEL = "gemini-3.5-flash-lite";

/**
 * Retired Gemini models, matched after a `-00N` version suffix is removed.
 * An existing `.env` keeps the MODEL value it was deployed with, so older
 * configurations may still have one of these set.
 */
const RETIRED_GEMINI_MODELS: RegExp[] = [
  /^gemini-pro(-vision)?$/,
  /^gemini-1\.0-pro/,
  /^gemini-1\.5-(pro|flash)/,
  /^gemini-2\.0-flash/,
  /^gemini-2\.5-(pro|flash|flash-lite)$/,
  /^gemini-3-pro-preview$/,
];

/**
 * Models retired on Vertex AI only. The Gemini API on Google AI still serves
 * them, so they are left alone for that provider.
 */
const RETIRED_VERTEX_AI_MODELS: RegExp[] = [/^gemini-3\.6-flash$/];

/** The model to call: the replacement for a retired id, else the id itself. */
export function resolveGeminiModel(model: string, provider: string): string {
  const id = model.replace(/-\d{3}$/, "");
  const retired = [
    ...RETIRED_GEMINI_MODELS,
    ...(provider === "vertex-ai" ? RETIRED_VERTEX_AI_MODELS : []),
  ].some((pattern) => pattern.test(id));
  if (!retired) return model;
  return /flash-(lite|8b)/.test(id) ? LITE_GEMINI_MODEL : DEFAULT_GEMINI_MODEL;
}

/**
 * The Vertex AI location to use for a replacement model. Replacement models
 * are only served from the `global`, `us` and `eu` endpoints, so a single
 * region moves to the multi-region that contains it, or to `global`.
 */
export function replacementModelLocation(location?: string): string {
  if (!location || ["global", "us", "eu"].includes(location)) {
    return location || "global";
  }
  if (location.startsWith("us-")) return "us";
  if (location.startsWith("europe-")) return "eu";
  return "global";
}
