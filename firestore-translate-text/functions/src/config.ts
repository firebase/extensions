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

/**
 * Gemini models that have been retired, mapped to the model that replaces them.
 * Installs created before the model list changed may still have one of these
 * set, so swap it for a model that works. They must stay as GEMINI_MODEL
 * options in extension.yaml: an update is rejected if an install's current
 * value is not an option, so this mapping would never run.
 */
export const RETIRED_GEMINI_MODELS: Record<string, string> = {
  "gemini-2.5-pro": "gemini-3.8-flash",
  "gemini-2.5-flash": "gemini-3.8-flash",
  "gemini-2.5-flash-lite": "gemini-3.5-flash-lite",
};

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

export function resolveGeminiModel(model?: string): string {
  if (!model) return DEFAULT_GEMINI_MODEL;
  return RETIRED_GEMINI_MODELS[model] ?? model;
}

/**
 * Vertex AI location for Gemini calls. Current Gemini models aren't served
 * from single regions like us-central1, so map `us-*` regions to the `us`
 * multi-region, `europe-*` regions to `eu`, and anything else to `global`.
 * `eu` covers EU member states only, so non-EU regions such as europe-west2
 * (London) and europe-west6 (Zurich) are processed in the EU.
 */
export function vertexAILocation(region?: string): string {
  if (region?.startsWith("us-")) return "us";
  if (region?.startsWith("europe-")) return "eu";
  return "global";
}

export default {
  doBackfill: false,
  languages: Array.from(new Set(process.env.LANGUAGES.split(","))),
  location: process.env.LOCATION,
  vertexAILocation: vertexAILocation(process.env.LOCATION),
  inputFieldName: process.env.INPUT_FIELD_NAME,
  outputFieldName: process.env.OUTPUT_FIELD_NAME,
  languagesFieldName: process.env.LANGUAGES_FIELD_NAME,
  useGenkit: process.env.TRANSLATION_PROVIDER.includes("gemini"),
  geminiProvider: process.env.TRANSLATION_PROVIDER.split("-")[1],
  geminiModel: resolveGeminiModel(process.env.GEMINI_MODEL),
  googleAIAPIKey: process.env.GOOGLE_AI_API_KEY,
};
