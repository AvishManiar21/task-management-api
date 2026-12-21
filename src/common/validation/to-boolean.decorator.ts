import { Transform } from 'class-transformer';

/**
 * Keep booleans strict under the global ValidationPipe's implicit conversion.
 *
 * Implicit conversion turns any non-empty string into `true` (even "false"),
 * so this reads the raw input instead: real booleans pass through, the strings
 * "true"/"false" (query parameters) are converted, and anything else is left
 * as-is for @IsBoolean() to reject.
 */
export function ToBoolean(): PropertyDecorator {
  return Transform(({ obj, key }) => {
    const raw = obj[key];
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return raw;
  });
}
