"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ThemeProvider as NextThemesProvider, useTheme, type ThemeProviderProps } from "next-themes";

export function ThemeProvider({ children, ...props }: ThemeProviderProps & { children: ReactNode }) {
  return <NextThemesProvider {...props}>{children}</NextThemesProvider>;
}

export function ThemeInitializer({ children }: { children: ReactNode }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    if (!mounted) return;
    const savedTheme = localStorage.getItem("theme");
    if (savedTheme && savedTheme !== theme) setTheme(savedTheme as "light" | "dark" | "system");
  }, [mounted, theme, setTheme]);

  if (!mounted) return <div className="min-h-screen bg-background" />;
  return <>{children}</>;
}
