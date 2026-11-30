/** A value the reference holds as a float: a whole number keeps one decimal place, so 14 is written "14.0". */
export declare function float(value: number): string;
/** A value the reference writes as a whole number: the fraction is dropped. */
export declare function whole(value: number): string;
/**
 * One decimal place, rounding an exact half to the even digit as the reference does.
 * `toFixed` rounds an exact half up, and a value is an exact half only when it ends in .25 or .75.
 */
export declare function fixed1(value: number): string;
/** Text placed inside an SVG element. */
export declare function escapeText(text: string): string;
