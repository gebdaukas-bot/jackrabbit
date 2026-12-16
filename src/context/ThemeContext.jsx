import { createContext, useContext, useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";

const DARK  = { BG:"#1D2B24", CARD:"#2A3B32", CARD2:"#3A4E43", BORDER:"#40544A", TEXT:"#F3F7F4", MUTED:"#B9C5BD", MUTED2:"#B9C5BD" };
const LIGHT = { BG:"#EFF3EF", CARD:"#FFFFFF", CARD2:"#E4EAE5", BORDER:"#DDE4DE", TEXT:"#14211A", MUTED:"#566159", MUTED2:"#566159" };

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem("jr_theme") || "dark"; } catch { return "dark"; }
  });
  const t = theme === "light" ? LIGHT : DARK;
  // Set during render (not just in the effect) so getTeams() sees the new theme on this pass.
  if (typeof document !== "undefined") document.documentElement.dataset.theme = theme;

  // Screens also use CSS variables (defined in index.html) for shades they hard-code;
  // this flips them, and in the iOS app the status bar text to match.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    if (Capacitor.isNativePlatform())
      StatusBar.setStyle({ style: theme === "light" ? Style.Light : Style.Dark }).catch(() => {});
  }, [theme]);
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try { localStorage.setItem("jr_theme", next); } catch {}
  };
  return (
    <ThemeContext.Provider value={{ ...t, theme, toggle }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
