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
      effort: pickDefaultEffort(fallback),
    };
  }

  const model =
    input.models.find((candidate) => candidate.id === modelId) ?? null;
  if (model === null || model.efforts.length === 0) {
    return { modelId, effort: '' };
  }
  if (model.efforts.includes(input.effort)) {
    return { modelId, effort: input.effort };
  }
  return { modelId, effort: pickDefaultEffort(model) };
}
