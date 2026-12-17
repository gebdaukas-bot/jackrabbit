import { createContext, useContext, useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";

// Blend: one green theme for everyone, whatever the phone is set to. The same
// values live as CSS variables in index.html; screens use either.
const GREEN = { BG:"#132821", CARD:"#21392F", CARD2:"#21392F", BORDER:"#365047", TEXT:"#F4F5F0", MUTED:"#AEBEB5", MUTED2:"#AEBEB5" };

const ThemeContext = createContext(null);
const VALUE = { ...GREEN, theme: "dark" };

export function ThemeProvider({ children }) {
  // Light text on the status bar, always; and drop the old light/dark setting.
  useEffect(() => {
    try { localStorage.removeItem("jr_theme"); } catch {}
    delete document.documentElement.dataset.theme;
    if (Capacitor.isNativePlatform()) StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  }, []);
  return <ThemeContext.Provider value={VALUE}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
