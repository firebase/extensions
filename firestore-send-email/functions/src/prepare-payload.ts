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

import { DocumentData } from "firebase-admin/firestore";
import {
  validatePayload,
  attachmentSchema,
  attachmentsSchema,
  ValidationError,
} from "./validation";
import * as logs from "./logs";
import config from "./config";
import { z } from "zod";

let db: any;
let templates: any;

export function setDependencies(database: any, templatesInstance: any) {
  db = database;
  templates = templatesInstance;
}

function validateFieldArray(field: string, array?: string[]) {
  if (!Array.isArray(array)) {
    throw new Error(`Invalid field "${field}". Expected an array of strings.`);
  }

  if (array.find((item) => typeof item !== "string")) {
    throw new Error(`Invalid field "${field}". Expected an array of strings.`);
  }
}

export async function preparePayload(
  payload: DocumentData
): Promise<DocumentData> {
  validatePayload(payload);
  if (payload.message?.attachments !== undefined) {
    payload.message.attachments = attachmentsSchema.parse(
      payload.message.attachments
    );
  }

  const { template } = payload;

  if (templates && template) {
    if (!template.name) {
      throw new Error(`Template object is missing a 'name' parameter.`);
    }

    const templateRender = await templates.render(template.name, template.data);
    const mergeMessage = payload.message || {};

    const attachmentsInput = templateRender.attachments
      ? templateRender.attachments
      : mergeMessage.attachments;

    const attachmentsResult = attachmentsSchema.safeParse(attachmentsInput);
    if (!attachmentsResult.success) {
      throw new ValidationError(
        `Invalid attachments: ${attachmentsResult.error.issues
          .map((i) => i.message)
          .join(", ")}`
      );
    }
    let attachments = attachmentsResult.data;

    const handleTemplateValue = (value: any) => {
      if (value === null) {
        return undefined;
      }
      if (value === "") {
        return "";
      }
      if (value === undefined) {
        return undefined;
      }
      return value || undefined;
    };

    const templateContent = {
      subject: handleTemplateValue(templateRender.subject),
      html: handleTemplateValue(templateRender.html),
      text: handleTemplateValue(templateRender.text),
      amp: handleTemplateValue(templateRender.amp),
      attachments: attachments || [],
    };

    Object.keys(templateContent).forEach((key) => {
      if (templateContent[key] === undefined) {
        delete templateContent[key];
      }
    });

    payload.message = Object.assign(mergeMessage, templateContent);
  } else if (payload.message?.attachments !== undefined) {
    // Normalize attachments for non-template messages
    const attachmentsResult = attachmentsSchema.safeParse(
      payload.message.attachments
    );
    if (!attachmentsResult.success) {
      throw new ValidationError(
        `Invalid attachments: ${attachmentsResult.error.issues
          .map((i) => i.message)
          .join(", ")}`
      );
    }
    payload.message.attachments = attachmentsResult.data;
  }

  let to: string[] = [];
  let cc: string[] = [];
  let bcc: string[] = [];

  if (typeof payload.to === "string") {
    to = [payload.to];
  } else if (payload.to) {
    validateFieldArray("to", payload.to);
    to = to.concat(payload.to);
  }

  if (typeof payload.cc === "string") {
    cc = [payload.cc];
  } else if (payload.cc) {
    validateFieldArray("cc", payload.cc);
    cc = cc.concat(payload.cc);
  }

  if (typeof payload.bcc === "string") {
    bcc = [payload.bcc];
  } else if (payload.bcc) {
    validateFieldArray("bcc", payload.bcc);
    bcc = bcc.concat(payload.bcc);
  }

  if (!payload.toUids && !payload.ccUids && !payload.bccUids) {
    payload.to = to;
    payload.cc = cc;
    payload.bcc = bcc;
    return payload;
  }

  if (!config.usersCollection) {
    throw new Error("Must specify a users collection to send using uids.");
  }

  let uids: string[] = [];

  if (payload.toUids) {
    validateFieldArray("toUids", payload.toUids);
    uids = uids.concat(payload.toUids);
  }

  if (payload.ccUids) {
    validateFieldArray("ccUids", payload.ccUids);
    uids = uids.concat(payload.ccUids);
  }

  if (payload.bccUids) {
    validateFieldArray("bccUids", payload.bccUids);
    uids = uids.concat(payload.bccUids);
  }

  const toFetch: Record<string, string | null> = {};
  uids.forEach((uid) => (toFetch[uid] = null));

  const documents = await db.getAll(
    ...Object.keys(toFetch).map((uid) =>
      db.collection(config.usersCollection).doc(uid)
    ),
    {
      fieldMask: ["email"],
    }
  );

  const missingUids: string[] = [];

  documents.forEach((documentSnapshot) => {
    if (documentSnapshot.exists) {
      const email = documentSnapshot.get("email");

      if (email) {
        toFetch[documentSnapshot.id] = email;
      } else {
        missingUids.push(documentSnapshot.id);
      }
    } else {
      missingUids.push(documentSnapshot.id);
    }
  });

  logs.missingUids(missingUids);

  if (payload.toUids) {
    payload.toUids.forEach((uid) => {
      const email = toFetch[uid];
      if (email) {
        to.push(email);
      }
    });
  }

  payload.to = to;

  if (payload.ccUids) {
    payload.ccUids.forEach((uid) => {
      const email = toFetch[uid];
      if (email) {
        cc.push(email);
      }
    });
  }

  payload.cc = cc;

  if (payload.bccUids) {
    payload.bccUids.forEach((uid) => {
      const email = toFetch[uid];
      if (email) {
        bcc.push(email);
      }
    });
  }

  payload.bcc = bcc;

  return payload;
}
