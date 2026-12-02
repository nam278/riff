/**
 * `/btw` preferences (v1.8–v1.9): the enabled toggle and the optional custom
 * system prompt in `Index.settings`.
 *
 * Follows the lookup preference pattern so the Settings UI and the panel share
 * one value and a click wins over the slower mount-time read.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { DEFAULT_SETTINGS, getRiffStorage } from '@/lib/storage';

import { BTW_SYSTEM_PROMPT_MAX_LENGTH } from '../btw';

export type BtwPreference = {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  /** Custom prompt; empty means the built-in default. */
  systemPrompt: string;
  setSystemPrompt: (prompt: string) => void;
  resetSystemPrompt: () => void;
};

export function useBtwPreference(): BtwPreference {
  const [enabled, setEnabledState] = useState(
    () => DEFAULT_SETTINGS.aiBtwEnabled,
  );
  const [systemPrompt, setSystemPromptState] = useState(
    () => DEFAULT_SETTINGS.aiBtwSystemPrompt,
  );
  const enabledPickedRef = useRef(false);
  const promptPickedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const index = await getRiffStorage().getIndex();
        if (cancelled) {
          return;
        }
        if (!enabledPickedRef.current) {
          setEnabledState(index.settings.aiBtwEnabled);
        }
        if (!promptPickedRef.current) {
          setSystemPromptState(
            index.settings.aiBtwSystemPrompt.slice(
              0,
              BTW_SYSTEM_PROMPT_MAX_LENGTH,
            ),
          );
        }
      } catch {
        // Storage unavailable: keep defaults for this panel session.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    enabledPickedRef.current = true;
    setEnabledState(next);

    void (async () => {
      try {
        await getRiffStorage().updateSettings({ aiBtwEnabled: next });
      } catch {
        // The in-memory preference still works for this panel session.
      }
    })();
  }, []);

  const setSystemPrompt = useCallback((next: string) => {
    promptPickedRef.current = true;
    const value = next.trim().slice(0, BTW_SYSTEM_PROMPT_MAX_LENGTH);
    setSystemPromptState(value);

    void (async () => {
      try {
        await getRiffStorage().updateSettings({ aiBtwSystemPrompt: value });
      } catch {
        // The in-memory preference still works for this panel session.
      }
    })();
  }, []);

  const resetSystemPrompt = useCallback(() => {
    setSystemPrompt('');
  }, [setSystemPrompt]);

  return {
    enabled,
    setEnabled,
    systemPrompt,
    setSystemPrompt,
    resetSystemPrompt,
  };
}
