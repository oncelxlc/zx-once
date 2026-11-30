import { beforeEach } from "vitest";

beforeEach(() => {
  // Each jsdom window is shared by the tests in its file, including saved preferences.
  globalThis.window?.localStorage.clear();
});
