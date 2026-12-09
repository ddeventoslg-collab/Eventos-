import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ThemeContext, type Theme } from "./themeContext";
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem("eventflow-theme");
      if (saved === "light" || saved === "dark") return saved;
    } catch {
      /* Storage may be unavailable. */
    }
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("eventflow-theme", theme);
    } catch {
      /* Theme still works for this session. */
    }
  }, [theme]);
  const value = useMemo(
    () => ({
      theme,
      toggle: () =>
        setTheme((current) => (current === "light" ? "dark" : "light")),
    }),
    [theme],
  );
  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}
