import { invoke } from "@tauri-apps/api/core";
import { useLayoutEffect, useRef } from "react";
import { isWindowsDesktop } from "../lib/isWindowsDesktop";
import type { Theme, ThemeTransition } from "./navigation";

/**
 * Capture the old WebView before changing its theme and glass tint together. The native caption
 * reads its colors after that change. It shares one HWND update queue across successive themes.
 */
export function useWorkbenchAppearance(theme: Theme, effect: ThemeTransition, transparencyPercent: number) {
  const captionUpdate = useRef(Promise.resolve());
  const lastTheme = useRef<"light" | "dark" | undefined>(undefined);

  useLayoutEffect(() => {
    const root = document.documentElement;
    // Keep the confirmed backdrop in place between snapshots and slider updates.
    if (isWindowsDesktop()) root.dataset.nativeBackdrop = "false";
    return () => {
      delete root.dataset.nativeBackdrop;
      delete root.dataset.translucent;
      root.style.removeProperty("--frame-transparency");
      root.style.removeProperty("--drawer-transparency");
    };
  }, []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const desktop = isWindowsDesktop();
    const systemTheme = window.matchMedia?.("(prefers-color-scheme: dark)");
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const forcedColors = window.matchMedia?.("(forced-colors: active)");
    const reducedTransparency = desktop ? window.matchMedia?.("(prefers-reduced-transparency: reduce)") : undefined;
    let revision = 0;
    let active: ViewTransition | undefined;

    function syncAppearance(dark: boolean, request: number) {
      // Skipping an old transition still runs its callback, possibly after a newer theme was applied.
      if (request !== revision) return;
      root.classList.toggle("dark", dark);
      root.dataset.theme = dark ? "dark" : "light";
      // The browser and Acrylic share a tint. Keep light chrome readable even over a dark desktop.
      const framePercent = dark ? transparencyPercent : Math.ceil(transparencyPercent * 28 / 100);
      root.dataset.translucent = String(framePercent > 0);
      root.style.setProperty("--frame-transparency", `${framePercent}%`);
      // The portalled drawer sits over page text and needs its own denser tint in either theme.
      root.style.setProperty("--drawer-transparency", `${transparencyPercent * 16 / 100}%`);
      if (!desktop) return;
      const effectivePercent = forcedColors?.matches || reducedTransparency?.matches ? 0 : framePercent;
      if (effectivePercent === 0) root.dataset.nativeBackdrop = "false";
      // Serialize HWND changes and use only the current reply to expose the WebView's transparent canvas.
      captionUpdate.current = captionUpdate.current.then(async () => {
        if (request !== revision) return;
        const colors = getComputedStyle(root);
        const available = await invoke<boolean>("set_main_window_chrome", {
          dark,
          transparencyPercent: effectivePercent,
          background: colors.getPropertyValue("--sidebar").trim(),
          foreground: colors.getPropertyValue("--sidebar-foreground").trim(),
          border: colors.getPropertyValue("--sidebar-border").trim(),
        });
        if (request === revision) root.dataset.nativeBackdrop = String(available === true && effectivePercent > 0);
      }).catch(error => {
        if (request !== revision) return;
        root.dataset.nativeBackdrop = "false";
        console.warn("无法同步原生窗口外观", error);
      });
    }

    function stopTransition() {
      if (!active) return;
      active.skipTransition();
      active = undefined;
      delete root.dataset.themeTransition;
    }

    function apply() {
      const request = ++revision;
      stopTransition();
      const dark = theme === "dark" || (theme === "system" && Boolean(systemTheme?.matches));
      const target = dark ? "dark" : "light";
      const changed = lastTheme.current !== undefined && lastTheme.current !== target && root.dataset.theme !== target;
      lastTheme.current = target;
      const commit = () => syncAppearance(dark, request);
      if (!changed || effect === "none" || reducedMotion?.matches || forcedColors?.matches
        || document.visibilityState === "hidden" || typeof document.startViewTransition !== "function") {
        commit();
        return;
      }

      root.dataset.themeTransition = effect;
      const transition = document.startViewTransition(commit);
      active = transition;
      // Skipped snapshots reject ready, but the browser still commits the theme and settles finished.
      void transition.ready.catch(() => {});
      void transition.finished.then(() => {
        if (active !== transition) return;
        active = undefined;
        delete root.dataset.themeTransition;
      });
    }

    function onMotionChange() {
      if (active && reducedMotion?.matches) apply();
    }
    apply();
    systemTheme?.addEventListener("change", apply);
    forcedColors?.addEventListener("change", apply);
    reducedTransparency?.addEventListener("change", apply);
    reducedMotion?.addEventListener("change", onMotionChange);
    return () => {
      revision++;
      stopTransition();
      systemTheme?.removeEventListener("change", apply);
      forcedColors?.removeEventListener("change", apply);
      reducedTransparency?.removeEventListener("change", apply);
      reducedMotion?.removeEventListener("change", onMotionChange);
    };
  }, [theme, effect, transparencyPercent]);
}
