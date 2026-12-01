import { strict as assert } from "node:assert";
import { test } from "node:test";
import { maxFlawPins, overviewPhotos } from "../../listing-photos.ts";
import { listingEditWithCloseUps, listingWithCloseUps } from "./listing.ts";

const photo = (index: number) => `/api/media/aaaaaaaa-aaaa-4aaa-aaaa-${String(index).padStart(12, "0")}.webp`;
const [front, back, tag, closeUp] = [1, 2, 3, 4].map(photo);
const pin = { x: 20, y: 70, note: "Small mark" };
const fields = {
  title: "Vintage tee", brand: "Test", price: "50", category: "Tee", conditionGrade: "VINTAGE_FADE",
  pitInches: 22, lengthInches: 28, conditionNotes: "",
};

test("keeps legacy photos and pins editable without requiring close-ups", () => {
  const images = ["/sample/cotton-crew-front.svg", "/sample/cotton-crew-back.svg"];
  const saved = listingEditWithCloseUps.parse({ ...fields, images, flawPins: [pin, { ...pin, photo: "back" }] });
  assert.deepEqual(overviewPhotos(saved.images, saved.flawPins), images);
});

test("persists and retains up to one close-up per pin beyond the overview limit", () => {
  const closeUps = Array.from({ length: maxFlawPins }, (_, index) => photo(index + 4));
  const images = [front, back, tag, ...closeUps];
  const flawPins = closeUps.map(closeUp => ({ ...pin, closeUp }));
  const saved = listingWithCloseUps.parse({ ...fields, images, flawPins });
  assert.deepEqual(saved.flawPins, flawPins);
  assert.deepEqual(listingEditWithCloseUps.parse(saved).images, images);
  assert.deepEqual(overviewPhotos(saved.images, saved.flawPins), [front, back, tag]);
  assert.ok(listingWithCloseUps.safeParse({ ...fields, images: [front, closeUp], flawPins: [{ ...pin, closeUp }] }).success);
});

test("rejects invalid photo associations on publish and edit", () => {
  const marked = { ...pin, closeUp };
  for (const schema of [listingWithCloseUps, listingEditWithCloseUps]) {
    for (const values of [
      { images: [front], flawPins: [marked] },
      { images: [front, closeUp], flawPins: [{ ...marked, photo: "back" }] },
      { images: [closeUp, front], flawPins: [marked] },
      { images: [front, back, closeUp, closeUp], flawPins: [marked, marked] },
      { images: [front, back, tag, closeUp], flawPins: [pin] },
      { images: [front, closeUp], flawPins: [{ ...pin, closeUp: "https://example.com/flaw.webp" }] },
    ]) {
      assert.equal(schema.safeParse({ ...fields, ...values }).success, false);
    }
  }
});
