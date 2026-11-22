import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import { googleClientId } from "./calendar-config.js";

describe("googleClientId", { concurrency: false }, () => {
  const previous = process.env.GOOGLE_CLIENT_ID;

  afterEach(() => {
    if (previous === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previous;
  });

  test("is empty when unset", () => {
    delete process.env.GOOGLE_CLIENT_ID;
    assert.equal(googleClientId(), "");
  });

  test("returns a public client id", () => {
    process.env.GOOGLE_CLIENT_ID = " 123-abc.apps.googleusercontent.com ";
    assert.equal(googleClientId(), "123-abc.apps.googleusercontent.com");
  });

  test("refuses a client secret", () => {
    process.env.GOOGLE_CLIENT_ID = "GOCSPX-this-is-a-secret";
    assert.equal(googleClientId(), "");
  });

  test("refuses a value that is not a client id", () => {
    process.env.GOOGLE_CLIENT_ID = "<script>alert(1)</script>";
    assert.equal(googleClientId(), "");
  });
});
