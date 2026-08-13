/**
 * GBDev Extension v2 — modules/volume.js
 * Interface de alto nível usada pela UI (popup/options) para controlar
 * o Volume Booster. Toda a lógica de Web Audio API real fica isolada em
 * workers/offscreen.js; este módulo apenas envia mensagens ao background.
 */

import { getSlice, updateSlice } from "../utils/storage.js";

function sendToBackground(payload) {
  return chrome.runtime.sendMessage({ scope: "gb-background", ...payload });
}

/** Retorna a aba ativa da janela atual */
export async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

/** Define o volume (0–300%) da aba ativa */
export async function setActiveTabVolume(percent) {
  const tab = await getActiveTab();
  if (!tab?.id) throw new Error("Nenhuma aba ativa encontrada.");
  const clamped = Math.min(300, Math.max(0, Math.round(percent)));
  const res = await sendToBackground({ action: "set-tab-volume", tabId: tab.id, percent: clamped });
  if (!res?.ok) throw new Error(res?.error || "Falha ao ajustar volume.");
  return clamped;
}

/** Aplica o mesmo volume a todas as abas com áudio ativo */
export async function setGlobalVolume(percent) {
  const clamped = Math.min(300, Math.max(0, Math.round(percent)));
  const tabs = await chrome.tabs.query({ audible: true });
  await Promise.all(
    tabs.map((tab) => sendToBackground({ action: "set-tab-volume", tabId: tab.id, percent: clamped }))
  );
  await updateSlice("volume", { globalBoost: clamped });
  return clamped;
}

/** Lê o volume atualmente configurado para a aba ativa (ou o global como fallback) */
export async function getActiveTabVolume() {
  const tab = await getActiveTab();
  const volumeState = await getSlice("volume");
  if (tab?.id && volumeState.perTab?.[tab.id]) return volumeState.perTab[tab.id].boost;
  return volumeState.globalBoost ?? 100;
}

/** Redefine a aba ativa para 100% (padrão) */
export async function resetActiveTabVolume() {
  return setActiveTabVolume(100);
}

/** Presets rápidos exibidos na UI */
export const VOLUME_PRESETS = [0, 100, 125, 150, 175, 200, 250, 300];
