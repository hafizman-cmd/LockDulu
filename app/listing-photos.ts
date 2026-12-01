import type { Pin } from "../lib/catalog.ts";

export const overviewPhotoNames = ["Front", "Back", "Tag"] as const;
export const maxFlawPins = 12;
export type ListingFlaw = Pin & { closeUp?: string };

export function overviewPhotos(images: string[], flaws: ListingFlaw[]) {
  const closeUps = new Set(flaws.map(flaw => flaw.closeUp));
  return images.filter(image => !closeUps.has(image));
}

export function flawCount(count: number) {
  return `${count} ${count === 1 ? "flaw" : "flaws"} noted`;
}
