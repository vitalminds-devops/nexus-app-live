import { MAX_RETAKES } from '@nexus/verifi-shared';
import { VerifiConflict } from './errors.js';

/** A photo in the category that replaced another one, and whether an administrator had sent that one back. */
export interface Replacement {
  replacedWasSentBack: boolean;
}

/** Retakes used in a category: replacements, except those of a photo an administrator sent back (section 6.3 step 5). */
export const retakesUsed = (replacements: readonly Replacement[]) => replacements.filter((r) => !r.replacedWasSentBack).length;

/** The retake-limit refusal for a new replacement, or null. The new photo itself isn't counted yet. */
export function retakeProblem(replacements: readonly Replacement[], replacingSentBack: boolean, limitEnabled: boolean): Error | null {
  if (!limitEnabled || replacingSentBack) return null;
  return retakesUsed(replacements) >= MAX_RETAKES
    ? new VerifiConflict(`All ${MAX_RETAKES} retakes for this category are used. Contact your supervisor.`)
    : null;
}
