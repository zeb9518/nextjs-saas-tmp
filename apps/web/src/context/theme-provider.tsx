"use client";
import { useTheme as useNextTheme } from "next-themes";
import { useEffect, useState } from "react";
export function useTheme() {
  const { theme, setTheme } = useNextTheme();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return {
    theme: ready ? theme || "system" : "system",
    defaultTheme: "system",
    setTheme,
    resetTheme: () => setTheme("system"),
  };
}
