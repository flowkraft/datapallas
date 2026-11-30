// What a message with pictures sends (pictures.ts userContent: the window's requestBody in chatSessions.ts and the chat pages'
// transports.ts use it) and how many wait. No browser: run with `npx --yes tsx@4.21.0 --test lib/hub-window/pictures.test.ts`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_PICTURES, addPictures, userContent } from "./pictures";

test("no pictures: the content is the text itself", () => {
  assert.equal(userContent("hi", []), "hi");
});

test("with pictures: the text first, then one image_url part each, in order", () => {
  assert.deepEqual(userContent("what is this?", ["data:image/jpeg;base64,AA", "data:image/jpeg;base64,BB"]), [
    { type: "text", text: "what is this?" },
    { type: "image_url", image_url: { url: "data:image/jpeg;base64,AA" } },
    { type: "image_url", image_url: { url: "data:image/jpeg;base64,BB" } },
  ]);
});

test("at most MAX_PICTURES wait for a message; the others are counted as left out", () => {
  assert.equal(MAX_PICTURES, 4);
  assert.deepEqual(addPictures(["a", "b", "c"], ["d", "e", "f"]), { pictures: ["a", "b", "c", "d"], dropped: 2 });
  assert.deepEqual(addPictures([], ["a"]), { pictures: ["a"], dropped: 0 });
});
