/**
 * GBDev Extension v2 — theme.js
 * Aplica o tema selecionado (GitHub Dark / VS Code 1984 / Light) e
 * permite sobrescrever cores individuais (personalização avançada).
 */

import { getSlice, updateSlice } from "./storage.js";

const THEME_ATTR = "data-gb-theme";
const CONTRAST_ATTR = "data-gb-contrast";

const THEME_MAP = {
  githubDark: null,          // usa as variáveis padrão (:root)
  vscode1984: "vscode1984",
  light: "light",
  // Novos temas — v2.2.0
  dracula: "dracula",
  nord: "nord",
  solarizedDark: "solarizedDark",
  synthwave: "synthwave",
  slateMono: "slateMono",
};

/** Metadados usados pela UI para montar os cards/seletores de tema dinamicamente */
export const THEME_LIST = [
  { key: "githubDark", label: "GitHub Dark", dark: true },
  { key: "vscode1984", label: "VS Code 1984", dark: true },
  { key: "dracula", label: "Dracula", dark: true },
  { key: "nord", label: "Nord", dark: true },
  { key: "solarizedDark", label: "Solarized Dark", dark: true },
  { key: "synthwave", label: "Synthwave", dark: true },
  { key: "slateMono", label: "Slate Mono", dark: true },
  { key: "light", label: "Claro", dark: false },
];

/** Aplica o tema salvo (e alto contraste) ao <html> atual */
export async function applyStoredTheme(root = document.documentElement) {
  const settings = await getSlice("settings");
  setTheme(settings.theme, root);
  setHighContrast(settings.highContrast, root);
  if (settings.customColors) applyCustomColors(settings.customColors, root);
}

export function setTheme(themeKey, root = document.documentElement) {
  const value = THEME_MAP[themeKey] ?? null;
  if (value) root.setAttribute(THEME_ATTR, value);
  else root.removeAttribute(THEME_ATTR);
}

export function setHighContrast(enabled, root = document.documentElement) {
  if (enabled) root.setAttribute(CONTRAST_ATTR, "high");
  else root.removeAttribute(CONTRAST_ATTR);
}

/** Persiste e aplica a troca de tema em tempo real */
export async function switchTheme(themeKey, root = document.documentElement) {
  setTheme(themeKey, root);
  await updateSlice("settings", { theme: themeKey });
}

export async function toggleHighContrast(root = document.documentElement) {
  const settings = await getSlice("settings");
  const next = !settings.highContrast;
  setHighContrast(next, root);
  await updateSlice("settings", { highContrast: next });
  return next;
}

/**
 * Aplica cores personalizadas (primária, secundária, texto, background,
 * cards, botões, scrollbar, ícones) sobrescrevendo as CSS custom properties.
 * `colors` é um objeto parcial: { primary, secondary, text, background, cards }
 */
export function applyCustomColors(colors = {}, root = document.documentElement) {
  const map = {
    primary: "--gb-accent-blue",
    secondary: "--gb-accent-purple",
    text: "--gb-text-primary",
    background: "--gb-bg-0",
    cards: "--gb-bg-1",
  };
  for (const [key, cssVar] of Object.entries(map)) {
    if (colors[key]) root.style.setProperty(cssVar, colors[key]);
  }
}

export async function saveCustomColors(colors, root = document.documentElement) {
  applyCustomColors(colors, root);
  await updateSlice("settings", { customColors: colors });
}
