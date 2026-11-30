// Number formatting that matches the Corbelo design reference character for character.

/** A value the reference holds as a float: a whole number keeps one decimal place, so 14 is written "14.0". */
export function float(value: number): string {
  return Number.isInteger(value) ? value.toFixed(1) : String(value);
}

/** A value the reference writes as a whole number: the fraction is dropped. */
export function whole(value: number): string {
  return String(Math.trunc(value));
}

/**
 * One decimal place, rounding an exact half to the even digit as the reference does.
 * `toFixed` rounds an exact half up, and a value is an exact half only when it ends in .25 or .75.
 */
export function fixed1(value: number): string {
  if (Object.is(value, -0)) return "-0.0";
  if (!Number.isInteger(value * 4) || Number.isInteger(value * 2)) return value.toFixed(1);
  const tenths = Math.abs(value) * 10; // exact: a whole number plus one half
  const below = Math.floor(tenths);
  const rounded = below % 2 === 0 ? below : below + 1;
  const sign = value < 0 ? "-" : "";
  return `${sign}${Math.floor(rounded / 10)}.${rounded % 10}`;
}

/** Text placed inside an SVG element. */
export function escapeText(text: string): string {
  return text.replace(/[&<>]/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : "&gt;"));
}
