import assert from "node:assert/strict";
import test from "node:test";
import { readStoredTests } from "../src/App";

const projectA = [{
  id: 101,
  name: "Project A only",
  platform: "Web",
  status: "Ready",
  detail: "A private test case",
  suite: "A suite"
}];
const projectB = [{
  id: 202,
  name: "Project B only",
  platform: "Android",
  status: "Draft",
  detail: "A separate test case",
  suite: "B suite"
}];

test("reads only the cache belonging to the requested project", () => {
  const values = new Map<string, string>([
    ["uaat.tests.v1:project-a", JSON.stringify(projectA)],
    ["uaat.tests.v1:project-b", JSON.stringify(projectB)]
  ]);
  const storage = { getItem: (key: string) => values.get(key) ?? null };

  assert.equal(readStoredTests("uaat.tests.v1:project-a", storage)[0].name, "Project A only");
  assert.equal(readStoredTests("uaat.tests.v1:project-b", storage)[0].name, "Project B only");
});

test("invalid project cache falls back to starter tests without reusing another project's data", () => {
  const values = new Map<string, string>([
    ["uaat.tests.v1:project-a", JSON.stringify(projectA)],
    ["uaat.tests.v1:project-b", JSON.stringify([{ malformed: true }])]
  ]);
  const storage = { getItem: (key: string) => values.get(key) ?? null };

  assert.equal(readStoredTests("uaat.tests.v1:project-b", storage)[0].name, "Homepage smoke test");
});

test("missing suite metadata is normalized safely", () => {
  const storage = {
    getItem: () => JSON.stringify([{
      id: 303,
      name: "Legacy test",
      platform: "iOS",
      status: "Needs review",
      detail: "Legacy record"
    }])
  };

  assert.equal(readStoredTests("uaat.tests.v1:legacy", storage)[0].suite, "Unassigned");
});
