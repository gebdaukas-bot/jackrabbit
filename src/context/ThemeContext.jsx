import { createContext, useContext, useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";
import { pickStyle, saveStyle, tokensFor, loadFonts } from "../design/tokens";

const DARK  = { BG:"#060e1c", CARD:"#0c1830", CARD2:"#12213f", BORDER:"#2a4170", TEXT:"#ccd", MUTED:"#7d89a6", MUTED2:"#95a1bb" };
const LIGHT = { BG:"#f4f6f9", CARD:"#ffffff", CARD2:"#eef1f7", BORDER:"#d8e0ed", TEXT:"#1a2a44", MUTED:"#5f6f86", MUTED2:"#4a5a70" };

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
  // Visual directions on trial (design/tokens.js): a style applies only where a
  // screen opts in (Standings and score entry set `designScope`), so every other
  // screen keeps today's look.
  const [styleId, setStyleIdState] = useState(pickStyle);
  const [designScope, setDesignScope] = useState(false);
  const setStyleId = id => { saveStyle(id); setStyleIdState(id && tokensFor(id, theme) ? id : null); };
  const design = styleId && designScope ? tokensFor(styleId, theme) : null;
  useEffect(() => { if (design) loadFonts(design); }, [design?.id]);
  // The screens' CSS variables follow the style while it applies.
  useEffect(() => {
    const el = document.documentElement;
    const vars = design ? {
      "--bg": design.c.bg, "--bg-b": design.c.bg, "--text": design.c.text, "--text-b": design.c.text, "--strong": design.c.text,
      "--muted": design.c.muted, "--muted-b": design.c.muted, "--muted2": design.c.muted, "--muted2-b": design.c.muted,
      "--sep": design.c.divider, "--panel-a": design.c.raised, "--panel-b": design.c.raised, "--panel-c": design.c.raised, "--panel-d": design.c.raised, "--panel-e": design.c.surface, "--panel-f": design.c.raised,
      "--live": design.c.live, "--warn": design.c.warn, "--gold-text": design.c.gold, "--on-gold": design.c.onGold, "--faint": design.c.muted,
      "--sans": design.text, "--mono": design.text, "--glass-95": design.c.tab,
    } : {};
    for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
    if (design) el.dataset.style = design.id; else delete el.dataset.style;
    return () => { for (const k of Object.keys(vars)) el.style.removeProperty(k); };
  }, [design?.id, theme]);
  const palette = design ? { BG: design.c.bg, CARD: design.c.surface, CARD2: design.c.raised, BORDER: design.c.divider, TEXT: design.c.text, MUTED: design.c.muted, MUTED2: design.c.muted } : t;

  return (
    <ThemeContext.Provider value={{ ...palette, theme, toggle, design, styleId, setStyleId, setDesignScope }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
