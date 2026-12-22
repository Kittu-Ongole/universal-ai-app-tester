import test from "node:test";
import assert from "node:assert/strict";
import { normalizePlatform, toDatabasePlatform } from "../src/lib/platform.ts";

test("normalizes supported cloud platform values without losing iOS casing", () => {
  assert.equal(normalizePlatform("web"), "Web");
  assert.equal(normalizePlatform("android"), "Android");
  assert.equal(normalizePlatform("ios"), "iOS");
  assert.equal(normalizePlatform(" IOS "), "iOS");
});

test("rejects unknown platform values", () => {
  assert.equal(normalizePlatform("windows"), null);
  assert.equal(normalizePlatform(null), null);
});

test("maps UI platforms to database values", () => {
  assert.equal(toDatabasePlatform("Web"), "web");
  assert.equal(toDatabasePlatform("Android"), "android");
  assert.equal(toDatabasePlatform("iOS"), "ios");
});
