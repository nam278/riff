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

export type AiSettingsView = {
  /** Catalog select, refresh, prices and catalog errors. */
  showCatalog: boolean;
  /** Free-text model ID when the catalog is empty or failed (non-manual). */
  showModelIdInput: boolean;
  /** OpenCode usage/quota card. */
  showUsage: boolean;
  /** Reasoning-effort controls; manual providers never advertise efforts. */
  showEffort: boolean;
};

export function aiSettingsView(input: {
  isManual: boolean;
  modelsStatus: 'idle' | 'loading' | 'ready' | 'error';
  modelCount: number;
  effortCount: number;
}): AiSettingsView {
  if (input.isManual) {
    return {
      showCatalog: false,
      // Manual settings render their own Model ID field; this fallback input
      // belongs to a failed/empty catalog only.
      showModelIdInput: false,
      showUsage: false,
      showEffort: false,
    };
  }
  return {
    showCatalog: true,
    showModelIdInput:
      input.modelsStatus === 'error' ||
      (input.modelsStatus === 'ready' && input.modelCount === 0),
    showUsage: true,
    showEffort: input.effortCount > 0,
  };
}
