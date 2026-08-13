/**
 * GBDev Extension v2 — popup/popup.js
 * Controlador do popup rápido (acesso instantâneo ao Volume Booster e
 * atalhos para as demais seções do dashboard completo).
 */

import { $, $$, applyI18n, attachRippleAll, toast } from "../utils/utils.js";
import { applyStoredTheme, switchTheme, THEME_LIST } from "../utils/theme.js";
import { getSlice, updateSlice } from "../utils/storage.js";
import { setActiveTabVolume, getActiveTabVolume, VOLUME_PRESETS } from "../modules/volume.js";
import { toggleForActiveTab } from "../modules/darkmode.js";

async function init() {
  applyI18n();
  await applyStoredTheme();
  attachRippleAll();
  await renderVolumePresets();
  await syncVolumeUI();
  await renderUpdateBanner();
  bindEvents();
}

async function renderUpdateBanner() {
  const updates = await getSlice("updates");
  const dismissed = updates.dismissedVersion === updates.latestVersion;
  if (!updates.available || dismissed) return;

  $("#updateBannerText").textContent = `Versão ${updates.latestVersion} disponível`;
  $("#updateBanner").classList.remove("gb-hidden");
  $("#btnViewUpdate").addEventListener("click", () => {
    chrome.storage.local.set({ _lastDashboardSection: "updates" }, () => {
      chrome.runtime.openOptionsPage();
    });
  });
}

async function renderVolumePresets() {
  const wrap = $("#volumePresets");
  wrap.innerHTML = "";
  for (const preset of VOLUME_PRESETS) {
    const btn = document.createElement("button");
    btn.className = "gb-btn gb-btn-ghost";
    btn.textContent = `${preset}%`;
    btn.dataset.preset = String(preset);
    btn.addEventListener("click", () => applyVolume(preset));
    wrap.appendChild(btn);
  }
  attachRippleAll(wrap);
}

async function syncVolumeUI() {
  try {
    const current = await getActiveTabVolume();
    $("#volumeSlider").value = current;
    $("#volumeValueBadge").textContent = `${current}%`;
    highlightActivePreset(current);
  } catch {
    // Sem aba ativa compatível (ex.: chrome://) — mantém defaults silenciosamente.
  }
}

function highlightActivePreset(value) {
  $$("#volumePresets .gb-btn").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.preset) === Number(value));
  });
}

async function applyVolume(percent) {
  try {
    const applied = await setActiveTabVolume(percent);
    $("#volumeSlider").value = applied;
    $("#volumeValueBadge").textContent = `${applied}%`;
    highlightActivePreset(applied);
  } catch (err) {
    toast(err.message || "Não foi possível ajustar o volume nesta aba.", { type: "error" });
  }
}

function bindEvents() {
  const slider = $("#volumeSlider");
  let debounceTimer;
  slider.addEventListener("input", () => {
    $("#volumeValueBadge").textContent = `${slider.value}%`;
    highlightActivePreset(slider.value);
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => applyVolume(Number(slider.value)), 120);
  });

  $("#btnTheme").addEventListener("click", async () => {
    const settings = await getSlice("settings");
    const order = THEME_LIST.map((t) => t.key);
    const next = order[(order.indexOf(settings.theme) + 1) % order.length];
    await switchTheme(next);
    const label = THEME_LIST.find((t) => t.key === next)?.label || next;
    toast(`Tema alterado para: ${label}`, { type: "success", timeout: 1600 });
  });

  $("#btnDashboard").addEventListener("click", () => chrome.runtime.openOptionsPage());

  $("#btnQuickDarkMode").addEventListener("click", async () => {
    try {
      const { active } = await toggleForActiveTab();
      toast(active ? "Modo escuro ativado nesta aba." : "Modo escuro desativado nesta aba.", { type: "success", timeout: 1800 });
    } catch (err) {
      toast(err.message, { type: "error" });
    }
  });
  $("#navConverter").addEventListener("click", () => openDashboardSection("converter"));
  $("#navScreenshot").addEventListener("click", () => openDashboardSection("screenshot"));
  $("#navAi").addEventListener("click", () => openDashboardSection("ai"));
  $("#navVpn").addEventListener("click", () => openDashboardSection("vpn"));
  $("#navDns").addEventListener("click", () => openDashboardSection("dns"));
  $("#navSettings").addEventListener("click", () => openDashboardSection("settings"));
}

function openDashboardSection(section) {
  chrome.storage.local.set({ _lastDashboardSection: section }, () => {
    chrome.runtime.openOptionsPage();
  });
}

document.addEventListener("DOMContentLoaded", init);
