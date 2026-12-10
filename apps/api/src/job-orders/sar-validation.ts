import { BadRequestException } from '@nestjs/common';
import {
  requiredSarFields,
  SAR_DATE_FIELDS,
  SAR_FIELDS,
  SAR_LONG_FIELDS,
  SAR_OPTIONS,
  SAR_TIME_FIELDS,
  type SarFields,
} from '@nexus/shared';

export function validateSarFields(input: unknown): SarFields {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new BadRequestException('Invalid SAR fields');
  const values = input as Record<string, unknown>;
  const issues: Record<string, string> = {};
  const fields = {} as SarFields;
  for (const key of SAR_FIELDS) {
    const raw = Object.hasOwn(values, key) ? values[key] : '';
    if (typeof raw !== 'string') issues[key] = 'Enter text.';
    const value = typeof raw === 'string' ? raw.trim() : '';
    fields[key] = value;
    if (!value) continue;
    const limit = SAR_LONG_FIELDS.includes(key) ? 10000 : 255;
    const options = SAR_OPTIONS[key];
    if (value.length > limit || /[\u0000]/u.test(value))
      issues[key] = `Enter valid text up to ${limit} characters.`;
    else if (options && !options.includes(value))
      issues[key] = 'Choose a listed option.';
    else if (SAR_DATE_FIELDS.includes(key) && !validDate(value))
      issues[key] = 'Enter a valid date.';
    else if (
      SAR_TIME_FIELDS.includes(key) &&
      !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)
    )
      issues[key] = 'Enter a valid time.';
  }
  for (const key of requiredSarFields(fields)) {
    if (!fields[key]) issues[key] ??= 'This field is required.';
  }
  if (Object.keys(issues).length) {
    throw new BadRequestException({
      message: Object.entries(issues).map(
        ([key, message]) => `${key}: ${message}`,
      ),
      fields: issues,
    });
  }
  return fields;
}

function validDate(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !value.startsWith('0000-') &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
