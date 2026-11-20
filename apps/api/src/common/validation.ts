import { ValidateIf } from 'class-validator';

/** Like @IsOptional(), but null is still validated (and rejected) — for fields that can be omitted, not cleared. */
export const OmitOnly = () => ValidateIf((_, v) => v !== undefined);
