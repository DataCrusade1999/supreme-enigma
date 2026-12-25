import "@testing-library/jest-dom/vitest";

// jsdom has no ResizeObserver, which riso-tape's radio buttons ask for. Nothing
// has a size here, so one that never reports is enough.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Nor matchMedia, which the 3D views ask before they start. No query matches,
// so they never do.
globalThis.matchMedia ??= (media) =>
  ({ media, matches: false, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList;

// Nor scrolling, which the command bar does to its selected row. Tests that run
// in Node have no elements at all.
if (typeof Element !== "undefined") Element.prototype.scrollIntoView ??= () => {};
