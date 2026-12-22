import { createContext, type ReactNode, use } from 'react';

import { useDbQuery } from '@/core/db/use-db-query';

import { coreSettings, type Feature } from './core-settings';
import { SETTINGS_TABLE } from './define-settings';

export type CoreSettings = typeof coreSettings.defaults;

const Context = createContext<CoreSettings | null>(null);

/** Reads the shared settings once and keeps them current; renders nothing before that. */
export function CoreSettingsProvider({ children }: { children: ReactNode }) {
  const { data } = useDbQuery([SETTINGS_TABLE], (db) => coreSettings.load(db));
  if (!data) return null;
  return <Context value={data}>{children}</Context>;
}

export function useCoreSettings(): CoreSettings {
  const settings = use(Context);
  if (!settings) throw new Error('useCoreSettings outside CoreSettingsProvider');
  return settings;
}

/** The features turned on (see FEATURES). */
export const useFeatures = (): readonly Feature[] => useCoreSettings().features;
