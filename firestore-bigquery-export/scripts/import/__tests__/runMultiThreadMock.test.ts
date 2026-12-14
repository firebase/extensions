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

import { runMultiThread } from "../src/run-multi-thread";
import * as workerpool from "workerpool";
import * as admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";
import { CliConfig } from "../src/types";
import { cpus } from "os";

// Mock helper functions
jest.mock("../src/helper", () => ({
  initializeFailedBatchOutput: jest.fn(),
}));

// Mock logs module
jest.mock("../src/logs", () => ({
  finishedImportingParallel: jest.fn(),
}));

// Mock cpus from os module
jest.mock("os", () => ({
  cpus: jest.fn().mockReturnValue(Array.from({ length: 4 }, () => ({}))),
}));

jest.mock("firebase-admin", () => ({
  app: jest.fn().mockReturnValue({ name: "mock-app" }),
}));

// One mock database per database id, so tests can tell which one was queried
jest.mock("firebase-admin/firestore", () => {
  const createPartitionsIterator = (numPartitions) => {
    let count = 0;
    return {
      next: jest.fn().mockImplementation(() => {
        if (count < numPartitions) {
          count++;
          return {
            value: {
              toQuery: () => ({
                _queryOptions: {
                  startAt: { values: [{ referenceValue: `doc${count}` }] },
                  endAt: { values: [{ referenceValue: `doc${count + 1}` }] },
                },
              }),
            },
            done: false,
          };
        }
        return { value: undefined, done: true };
      }),
    };
  };

  const databases = {};

  return {
    getFirestore: jest.fn((app, databaseId = "(default)") => {
      if (!databases[databaseId]) {
        databases[databaseId] = {
          collectionGroup: jest.fn().mockReturnValue({
            getPartitions: jest
              .fn()
              .mockImplementation(() => createPartitionsIterator(5)),
          }),
        };
      }
      return databases[databaseId];
    }),
  };
});

// Mock workerpool
jest.mock("workerpool", () => {
  let activeTasks = 0;

  return {
    pool: jest.fn().mockReturnValue({
      exec: jest.fn().mockImplementation(async () => {
        activeTasks++;
        await new Promise((resolve) => setTimeout(resolve, 10));
        activeTasks--;
        return 100; // Each worker processes 100 documents
      }),
      stats: jest.fn().mockImplementation(() => ({
        activeTasks,
        pendingTasks: 0,
      })),
      terminate: jest.fn().mockResolvedValue(undefined),
    }),
  };
});

describe("runMultiThread", () => {
  let mockConfig: CliConfig;

  beforeEach(() => {
    jest.clearAllMocks();

    mockConfig = {
      kind: "CONFIG",
      projectId: "test-project",
      firestoreInstanceId: "(default)",
      bigQueryProjectId: "test-bq-project",
      sourceCollectionPath: "collection/doc/subcollection",
      datasetId: "testDataset",
      tableId: "testTable",
      batchSize: 100,
      queryCollectionGroup: true,
      datasetLocation: "us",
      multiThreaded: true,
      useNewSnapshotQuerySyntax: false,
      useEmulator: false,
      rawChangeLogName: "testTable_raw_changelog",
      cursorPositionFile: "/tmp/cursor",
    };
  });

  it("should process all partitions and accumulate total documents", async () => {
    const total = await runMultiThread(mockConfig);

    // Check if worker pool was initialized correctly
    expect(workerpool.pool).toHaveBeenCalledWith(
      expect.stringContaining("/worker.js"),
      expect.objectContaining({
        maxWorkers: expect.any(Number),
        forkOpts: expect.any(Object),
      })
    );

    // Verify collection group query setup
    const db = getFirestore(admin.app());
    expect(db.collectionGroup).toHaveBeenCalledWith("subcollection");
    expect(
      db.collectionGroup("subcollection").getPartitions
    ).toHaveBeenCalledWith(mockConfig.batchSize);

    // Check total processed documents (5 partitions * 100 docs each)
    expect(total).toBe(500);
  });

  it("should use a non-default database in the main process and the workers", async () => {
    await runMultiThread({ ...mockConfig, firestoreInstanceId: "other-db" });

    expect(
      getFirestore(admin.app(), "other-db").collectionGroup
    ).toHaveBeenCalledWith("subcollection");
    expect(getFirestore(admin.app()).collectionGroup).not.toHaveBeenCalled();
    const { exec } = workerpool.pool();
    const workerDatabaseIds = (exec as jest.Mock).mock.calls.map(
      ([, [, workerConfig]]) => workerConfig.firestoreInstanceId
    );
    expect(workerDatabaseIds).toEqual(Array(5).fill("other-db"));
  });

  it("should handle worker errors gracefully", async () => {
    const mockPool = workerpool.pool();
    (mockPool.exec as jest.Mock).mockRejectedValueOnce(
      new Error("Worker error")
    );

    const total = await runMultiThread(mockConfig);

    // Should still process remaining partitions even if one fails
    expect(total).toBe(400); // 4 successful partitions * 100 docs each
  });

  it("should respect maxWorkers limit", async () => {
    const maxWorkers = Math.ceil(cpus().length / 2);
    const total = await runMultiThread(mockConfig);

    const mockPool = workerpool.pool();
    const poolStats = mockPool.stats();

    // Verify that active tasks never exceeded maxWorkers
    expect(poolStats.activeTasks).toBeLessThanOrEqual(maxWorkers);
  });
});
