/**
 * GBDev Extension v2 — modules/screenshot.js
 * NOVO MÓDULO: Captura de Tela.
 *
 * Usa chrome.tabs.captureVisibleTab (API nativa e totalmente suportada do
 * Chrome) para tirar um "print" da área visível da aba atual — sem
 * depender de nenhum serviço externo. 100% local.
 *
 * Recursos:
 *  - Captura em PNG ou JPEG (com qualidade ajustável).
 *  - Download imediato do arquivo.
 *  - Cópia direta para a área de transferência.
 *  - Histórico das últimas capturas (miniatura + data), salvo no storage.
 */

import { uid } from "../utils/utils.js";
import { getSlice, updateSlice } from "../utils/storage.js";

/** Captura a área visível da janela/aba atual. Retorna uma dataURL (base64). */
export async function captureVisibleArea({ format = "png", quality = 92 } = {}) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) throw new Error("Nenhuma aba ativa encontrada para capturar.");

  // chrome.tabs.captureVisibleTab não funciona em páginas internas do
  // Chrome (chrome://, Chrome Web Store etc.) — a própria API do
  // navegador bloqueia isso por segurança, então tratamos o erro de
  // forma amigável em vez de deixá-lo estourar cru na UI.
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format,
      quality: format === "jpeg" ? quality : undefined,
    });
    return { dataUrl, tabTitle: tab.title || "captura", tabUrl: tab.url || "" };
  } catch (err) {
    const message = String(err?.message || err);
    if (message.includes("chrome:") || message.includes("Cannot access")) {
      throw new Error("Não é possível capturar páginas internas do navegador (chrome://, Web Store etc.).");
    }
    throw new Error(message);
  }
}

/** Aciona o download do PNG/JPEG capturado */
export function downloadCapture(dataUrl, fileNameHint = "captura") {
  const safeName = fileNameHint.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 60);
  const ext = dataUrl.startsWith("data:image/jpeg") ? "jpg" : "png";
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `gbdev_${safeName}_${Date.now()}.${ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Copia a imagem capturada diretamente para a área de transferência */
export async function copyCaptureToClipboard(dataUrl) {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
}

/** Salva a captura no histórico persistente (fatia própria: "screenshots") */
export async function saveToHistory({ dataUrl, tabTitle, tabUrl }) {
  const screenshots = (await getSlice("screenshots")) || { history: [] };
  const entry = {
    id: uid("shot"),
    title: tabTitle,
    url: tabUrl,
    date: new Date().toISOString(),
    thumbnail: dataUrl, // já é uma imagem leve da área visível; aceitável para histórico local
  };
  const history = [entry, ...((screenshots.history) || [])].slice(0, 30);
  await updateSlice("screenshots", { history });
  return entry;
}

export async function getScreenshotHistory() {
  const screenshots = await getSlice("screenshots");
  return screenshots?.history || [];
}

export async function clearScreenshotHistory() {
  await updateSlice("screenshots", { history: [] });
}
