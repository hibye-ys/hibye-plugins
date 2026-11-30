import { slugify, formatPrice } from "@demo/core";

export function productPath(name) {
  return `/products/${slugify(name)}`;
}

export function priceLabel(cents) {
  return formatPrice(cents);
}
