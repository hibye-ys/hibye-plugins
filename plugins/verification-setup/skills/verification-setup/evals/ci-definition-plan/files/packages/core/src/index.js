export function slugify(text) {
  return text.toLowerCase().replaceAll(" ", "-").replaceAll(/[^a-z0-9-]/g, "");
}

export function formatPrice(cents) {
  return "$" + (cents / 100).toFixed(2);
}
