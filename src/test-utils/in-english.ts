declare global {
  /** Read by jest.setup.js when a module's texts load; Arabic when not set. */
  var TEST_LANGUAGE: 'ar' | 'en' | undefined;
}

/** Loads a module with the app in English: `inEnglish(() => require('../render') as typeof import('../render'))`. */
export function inEnglish<T>(load: () => T): T {
  let loaded!: T;
  // An Arabic copy of the texts already loaded would be reused inside.
  jest.resetModules();
  jest.isolateModules(() => {
    globalThis.TEST_LANGUAGE = 'en';
    try {
      loaded = load();
    } finally {
      globalThis.TEST_LANGUAGE = undefined;
    }
  });
  return loaded;
}
