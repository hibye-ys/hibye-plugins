import { formatPrice } from "@demo/core";

export function receiptLine(item) {
  return `${item.name}: ${formatPrice(item.cents)}`;
}
