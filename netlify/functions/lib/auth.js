// Pure passphrase comparison for the Generation_Gateway. Node stdlib only.
import { createHash, timingSafeEqual } from 'node:crypto';

// Hash to a fixed-length digest so timingSafeEqual never sees unequal lengths
// and the comparison time does not reveal the length of the expected value.
function digest(value) {
  return createHash('sha256').update(value, 'utf8').digest();
}

/**
 * True only when both arguments are strings and identical. Never throws.
 */
export function passphrasesMatch(submitted, expected) {
  if (typeof submitted !== 'string' || typeof expected !== 'string') return false;
  try {
    return timingSafeEqual(digest(submitted), digest(expected));
  } catch {
    return false;
  }
}
