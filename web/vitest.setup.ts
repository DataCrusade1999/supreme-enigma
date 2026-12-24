import "@testing-library/jest-dom/vitest";

// jsdom has no ResizeObserver, which riso-tape's radio buttons ask for. Nothing
// has a size here, so one that never reports is enough.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
