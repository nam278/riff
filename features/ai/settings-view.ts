/**
 * Pure selection rules for AI settings: keep a saved model/effort when the
 * catalog still supports it, otherwise fall back to the provider default.
 * Manual model IDs stay selected but clear effort because their capabilities
 * are unknown.
 */

import { pickDefaultEffort, pickDefaultModel, type AiModel } from '@/lib/ai';

export type AiSelection = {
  modelId: string;
  effort: string;
};

/** Keep a supported effort; otherwise use the model's preferred level. */
export function pickEffortFor(
  model: AiModel | null,
  currentEffort: string,
): string {
  if (model === null || model.efforts.length === 0) {
    return '';
  }
  if (model.efforts.includes(currentEffort)) {
    return currentEffort;
  }
  return pickDefaultEffort(model);
}

export function resolveAiSelection(input: {
  models: readonly AiModel[];
  modelId: string;
  effort: string;
}): AiSelection {
  const modelId = input.modelId.trim();
  if (modelId.length === 0) {
    const fallback = pickDefaultModel(input.models);
    return {
      modelId: fallback?.id ?? '',
      effort: pickEffortFor(fallback, input.effort),
    };
  }

  const model =
    input.models.find((candidate) => candidate.id === modelId) ?? null;
  return { modelId, effort: pickEffortFor(model, input.effort) };
}
