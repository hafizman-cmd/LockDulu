import { z } from "zod";
import { listing, listingEdit } from "../../../lib/validation.ts";
import { maxFlawPins, overviewPhotoNames, overviewPhotos, type ListingFlaw } from "../../listing-photos.ts";

const overviewLimit = overviewPhotoNames.length;
const maxListingPhotos = overviewLimit + maxFlawPins;
const flawPins = z.array(listing.shape.flawPins.element.extend({
  closeUp: listing.shape.images.element.optional(),
})).max(maxFlawPins);

function completePhotoSet({ images, flawPins }: { images: string[]; flawPins: ListingFlaw[] }) {
  const overview = overviewPhotos(images, flawPins);
  if (overview.length < (flawPins.some(pin => pin.photo === "back") ? 2 : 1) || overview.length > overviewLimit) return false;
  const closeUps = flawPins.flatMap(pin => pin.closeUp ? [pin.closeUp] : []);
  // Keep the front/back/tag slots first and store close-ups in the same media list for cleanup.
  return [...overview, ...closeUps].every((image, index) => image === images[index]) &&
    images.length === overview.length + closeUps.length && new Set(closeUps).size === closeUps.length;
}

const photoSetError = { message: "Add the garment photos first and attach each close-up to a flaw.", path: ["images"] };

export const listingWithCloseUps = listing.safeExtend({ images: z.array(listing.shape.images.element).min(1).max(maxListingPhotos), flawPins })
  .refine(completePhotoSet, photoSetError);
export const listingEditWithCloseUps = listingEdit.safeExtend({ images: z.array(listingEdit.shape.images.element).min(1).max(maxListingPhotos), flawPins })
  .refine(completePhotoSet, photoSetError);
