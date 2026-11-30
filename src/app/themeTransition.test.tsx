// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { createAppStore } from "../store";
import { AppShell } from "./AppShell";
import { setTheme, setThemeTransition, setTransparencyPercent } from "./preferencesSlice";

const root = document.documentElement;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "startViewTransition");
  root.classList.remove("dark");
  delete root.dataset.theme;
  delete root.dataset.themeTransition;
});

/**
 * Tests release the update and the end of the animation separately. A skipped transition
 * still runs its update, so it can deliver a stale callback after a newer theme was selected.
 */
function captureTransition(update?: ViewTransitionUpdateCallback) {
  let capture = () => {};
  let finish = () => {};
  let skipped = false;
  const snapshot = new Promise<void>(resolve => { capture = resolve; });
  const animation = new Promise<void>(resolve => { finish = resolve; });
  const updateCallbackDone = snapshot.then(update);
  const ready = updateCallbackDone.then(() => {
    if (skipped) throw new DOMException("Skipped", "AbortError");
  });
  const finished = Promise.all([updateCallbackDone, animation]).then(() => {});
  return {
    updateCallbackDone, ready, finished, types: new Set<string>(),
    skipTransition() { skipped = true; },
    capture, finish,
  };
}

function mount() {
  const transitions: ReturnType<typeof captureTransition>[] = [];
  document.startViewTransition = update => {
    const transition = captureTransition(update);
    transitions.push(transition);
    return transition;
  };
  const system = Object.assign(new EventTarget(), { matches: false });
  const motion = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", (query: string) => query === "(prefers-color-scheme: dark)" ? system
    : query === "(prefers-reduced-motion: reduce)" ? motion : new EventTarget());
  const store = createAppStore();
  render(<Provider store={store}><MemoryRouter><AppShell /></MemoryRouter></Provider>);
  return { transitions, store, system, motion };
}

it.each(["fade", "wipe", "circle"] as const)("uses %s only when the resolved theme changes", async effect => {
  const { transitions, store } = mount();
  expect(root.dataset.theme).toBe("light");
  act(() => {
    store.dispatch(setTheme("light"));
    store.dispatch(setThemeTransition(effect));
    store.dispatch(setTransparencyPercent(35));
  });
  expect(transitions).toHaveLength(0);
  act(() => { store.dispatch(setTheme("dark")); });
  expect(transitions).toHaveLength(1);
  expect(root.dataset.theme).toBe("light");
  await act(async () => transitions[0].capture());
  expect(root.dataset.theme).toBe("dark");
  expect(root.dataset.themeTransition).toBe(effect);
  await act(async () => transitions[0].finish());
  expect(root.dataset.themeTransition).toBeUndefined();
});

it("keeps the latest theme and effect when a superseded transition updates and finishes late", async () => {
  const { transitions, store } = mount();
  act(() => { store.dispatch(setTheme("dark")); });
  const first = transitions[0];
  act(() => { store.dispatch(setTheme("light")); });
  await act(async () => first.capture());
  expect(root.dataset.theme).toBe("light");
  expect(root.classList.contains("dark")).toBe(false);
  act(() => {
    store.dispatch(setThemeTransition("circle"));
    store.dispatch(setTheme("dark"));
  });
  const current = transitions[transitions.length - 1];
  expect(current).not.toBe(first);
  await act(async () => current.capture());
  await act(async () => first.finish());
  expect(root.dataset.themeTransition).toBe("circle");
  expect(root.dataset.theme).toBe("dark");
  await act(async () => current.finish());
});

it("animates system theme changes and switches immediately with reduced motion or no effect", async () => {
  const { transitions, store, system, motion } = mount();
  system.matches = true;
  act(() => system.dispatchEvent(new Event("change")));
  expect(transitions).toHaveLength(1);
  await act(async () => transitions[0].capture());
  expect(root.dataset.theme).toBe("dark");
  motion.matches = true;
  act(() => motion.dispatchEvent(new Event("change")));
  expect(root.dataset.themeTransition).toBeUndefined();
  await act(async () => transitions[0].finish());
  system.matches = false;
  act(() => system.dispatchEvent(new Event("change")));
  expect(root.dataset.theme).toBe("light");
  motion.matches = false;
  act(() => motion.dispatchEvent(new Event("change")));
  act(() => {
    store.dispatch(setThemeTransition("none"));
    store.dispatch(setTheme("dark"));
  });
  expect(root.dataset.theme).toBe("dark");
  expect(transitions).toHaveLength(1);
});
