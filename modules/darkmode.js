/**
 * GBDev Extension v2 — modules/darkmode.js
 * NOVO MÓDULO: Modo Escuro Universal.
 *
 * Força um tema escuro em QUALQUER site (mesmo os que não têm dark mode
 * próprio) usando a técnica de "smart invert": inverte as cores da página
 * inteira e reinverte imagens/vídeos/ícones para que continuem com
 * aparência natural. 100% local — não depende de nenhum serviço externo.
 *
 * Usa chrome.scripting.executeScript para injetar/remover uma tag
 * <style> controlada na própria página (função isolada, sem acesso a
 * variáveis deste arquivo — é executada no contexto da aba de destino).
 *
 * Também guarda, por domínio, se o modo escuro deve ser reaplicado
 * automaticamente na próxima visita (ver background/service-worker.js,
 * que escuta chrome.tabs.onUpdated para isso).
 */

import { getSlice, updateSlice } from "../utils/storage.js";

const STYLE_ELEMENT_ID = "gbdev-dark-mode-style";

function buildCss(brightness = 90, contrast = 100) {
  return `
    html {
      filter: invert(1) hue-rotate(180deg) brightness(${brightness}%) contrast(${contrast}%) !important;
      background: #fff !important;
    }
    img, video, picture, canvas, svg, iframe,
    [style*="background-image"], [style*="background: url"] {
      filter: invert(1) hue-rotate(180deg) !important;
    }
  `;
}

/** Executado DENTRO da página de destino — precisa ser autocontido */
function injectStyleInPage(cssText, styleId) {
  let style = document.getElementById(styleId);
  if (!style) {
    style = document.createElement("style");
    style.id = styleId;
    document.documentElement.appendChild(style);
  }
  style.textContent = cssText;
}

/** Executado DENTRO da página de destino — precisa ser autocontido */
function removeStyleInPage(styleId) {
  const style = document.getElementById(styleId);
  if (style) style.remove();
}

/** Executado DENTRO da página de destino — retorna se o modo escuro está ativo */
function checkStyleInPage(styleId) {
  return !!document.getElementById(styleId);
}

/**
 * Executado DENTRO da página de destino — amostra a cor de fundo efetiva
 * (body, depois html como fallback) e calcula a luminância relativa
 * (fórmula padrão WCAG) para decidir se a página é "clara". Ignora fundos
 * transparentes (percorre até achar uma cor sólida).
 */
function detectIsLightInPage() {
  function effectiveBackground(el) {
    while (el) {
      const bg = getComputedStyle(el).backgroundColor;
      const match = bg.match(/rgba?\(([^)]+)\)/);
      if (match) {
        const parts = match[1].split(",").map((n) => parseFloat(n.trim()));
        const alpha = parts.length === 4 ? parts[3] : 1;
        if (alpha > 0.5) return parts.slice(0, 3);
      }
      el = el.parentElement;
    }
    return [255, 255, 255]; // fallback: assume branco (a maioria dos sites sem bg explícito)
  }

  const [r, g, b] = effectiveBackground(document.body || document.documentElement);
  // Luminância relativa (WCAG 2.x)
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance > 0.5;
}

/** Roda o script de detecção na aba informada e devolve true/false */
export async function detectPageIsLight(tabId) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: detectIsLightInPage,
  });
  return !!result?.result;
}

export async function applyDarkMode(tabId, { brightness, contrast } = {}) {
  const state = await getSlice("darkMode");
  const css = buildCss(brightness ?? state.brightness, contrast ?? state.contrast);
  await chrome.scripting.executeScript({
    target: { tabId },
    func: injectStyleInPage,
    args: [css, STYLE_ELEMENT_ID],
  });
}

export async function removeDarkMode(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: removeStyleInPage,
    args: [STYLE_ELEMENT_ID],
  });
}

export async function isDarkModeActive(tabId) {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: checkStyleInPage,
    args: [STYLE_ELEMENT_ID],
  });
  return !!result?.result;
}

function hostnameOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** Alterna o modo escuro na aba ativa e lembra (ou esquece) a preferência para o domínio */
export async function toggleForActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("Nenhuma aba ativa encontrada.");
  if (!tab.url || tab.url.startsWith("chrome://") || tab.url.startsWith("chrome-extension://")) {
    throw new Error("Não é possível aplicar o modo escuro em páginas internas do navegador.");
  }

  const currentlyActive = await isDarkModeActive(tab.id);
  const state = await getSlice("darkMode");
  const host = hostnameOf(tab.url);
  let enabledOrigins = state.enabledOrigins || [];

  let autoDetectExcluded = state.autoDetectExcluded || [];

  if (currentlyActive) {
    await removeDarkMode(tab.id);
    enabledOrigins = enabledOrigins.filter((h) => h !== host);
    // Usuário desligou manualmente — respeita essa escolha e não deixa a
    // detecção automática (autoDetectLight) reativar sozinha neste host.
    if (host && !autoDetectExcluded.includes(host)) autoDetectExcluded = [...autoDetectExcluded, host];
  } else {
    await applyDarkMode(tab.id, state);
    if (host && !enabledOrigins.includes(host)) enabledOrigins = [...enabledOrigins, host];
    autoDetectExcluded = autoDetectExcluded.filter((h) => h !== host);
  }

  await updateSlice("darkMode", { enabledOrigins, autoDetectExcluded });
  return { active: !currentlyActive, host };
}

/** true se o host foi desativado manualmente pelo usuário (não deve ser reaplicado pela detecção automática) */
export async function isExcludedFromAutoDetect(url) {
  const host = hostnameOf(url);
  if (!host) return false;
  const state = await getSlice("darkMode");
  return (state.autoDetectExcluded || []).includes(host);
}

export async function removeOriginFromAutoList(host) {
  const state = await getSlice("darkMode");
  const enabledOrigins = (state.enabledOrigins || []).filter((h) => h !== host);
  await updateSlice("darkMode", { enabledOrigins });
  return enabledOrigins;
}

export async function updateIntensity({ brightness, contrast }) {
  await updateSlice("darkMode", { brightness, contrast });
}

/** Usado pelo background: decide se deve reaplicar automaticamente ao carregar uma página */
export async function shouldAutoApply(url) {
  const host = hostnameOf(url);
  if (!host) return false;
  const state = await getSlice("darkMode");
  return (state.enabledOrigins || []).includes(host);
}
