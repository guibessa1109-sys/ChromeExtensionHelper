/**
 * GBDev Extension v2 — options/options.js
 * Controlador do Dashboard completo. Liga a UI (SPA com navegação por
 * seções) aos módulos de negócio (converter, volume, vpn, dns) e à
 * camada de storage/tema compartilhada.
 */

import { $, $$, applyI18n, attachRippleAll, toast } from "../utils/utils.js";
import { applyStoredTheme, switchTheme, toggleHighContrast, saveCustomColors, THEME_LIST } from "../utils/theme.js";
import { getSlice, updateSlice, exportBackup, importBackup, resetAll, clearLogs } from "../utils/storage.js";
import {
  enqueueFiles, enqueueFromUrl, onQueueChange, getQueueSnapshot, pauseJob, resumeJob,
  cancelJob, clearFinished, downloadResult,
} from "../modules/converter.js";
import { getActiveTab, setActiveTabVolume, getActiveTabVolume, setGlobalVolume, VOLUME_PRESETS } from "../modules/volume.js";
import { getVpnStatus, connect as vpnConnect, disconnect as vpnDisconnect } from "../modules/vpn.js";
import { DNS_PROVIDERS, testAllProviders, openNativeDnsSettings } from "../modules/dns.js";
import {
  captureVisibleArea, downloadCapture, copyCaptureToClipboard,
  saveToHistory, getScreenshotHistory, clearScreenshotHistory,
} from "../modules/screenshot.js";
import {
  toggleForActiveTab, isDarkModeActive, updateIntensity, removeOriginFromAutoList,
} from "../modules/darkmode.js";
import { AI_PROVIDERS, getAiConfig, saveAiConfig, sendChatMessage, summarizeActiveTab, clearAiHistory, applyFreeDefaultPreset } from "../modules/ai.js";
import { runUpdateCheck, runLocalUpdateCheck, getUpdateState } from "../modules/updater.js";
import {
  isLocalFileApiSupported, pickUpdateJsonFile, getStoredHandle, buildUpdateJson, saveUpdateJsonFile,
} from "../modules/localUpdateFile.js";

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------
async function init() {
  applyI18n();
  await applyStoredTheme();
  attachRippleAll();
  setupNavigation();
  await renderHome();
  setupConverter();
  await setupVolume();
  await setupVpn();
  setupDns();
  await setupScreenshot();
  await setupDarkMode();
  await setupAi();
  await setupSettings();
  await setupLogs();
  await setupUpdates();

  chrome.storage.local.get(["_lastDashboardSection", "_pendingAiQuestion"], async ({ _lastDashboardSection, _pendingAiQuestion }) => {
    if (_lastDashboardSection) {
      navigateTo(_lastDashboardSection);
      chrome.storage.local.remove("_lastDashboardSection");
    }
    if (_pendingAiQuestion) {
      $("#aiChatInput").value = _pendingAiQuestion;
      chrome.storage.local.remove("_pendingAiQuestion");
      toast("Pergunta pronta no chat da IA — revise e clique em Enviar.", { type: "info", timeout: 4000 });
    }
  });
}

// ---------------------------------------------------------------------------
// Navegação (SPA simples por seções)
// ---------------------------------------------------------------------------
function setupNavigation() {
  $$(".gb-nav-item").forEach((btn) => {
    btn.addEventListener("click", () => navigateTo(btn.dataset.section));
  });
}

function navigateTo(section) {
  $$(".gb-nav-item").forEach((b) => b.classList.toggle("active", b.dataset.section === section));
  $$(".gb-section").forEach((s) => {
    s.hidden = s.dataset.section !== section;
  });
}

// ---------------------------------------------------------------------------
// HOME
// ---------------------------------------------------------------------------
async function renderHome() {
  const cards = [
    { icon: "🎬", title: "Conversor", desc: "Converta arquivos locais sem enviar nada à nuvem.", section: "converter" },
    { icon: "🔊", title: "Volume Booster", desc: "Amplifique o áudio de qualquer aba com equalização.", section: "volume" },
    { icon: "📸", title: "Captura de Tela", desc: "Print da aba atual, com download e cópia rápida.", section: "screenshot" },
    { icon: "🌙", title: "Modo Escuro", desc: "Força tema escuro em qualquer site, com memória por domínio.", section: "darkmode" },
    { icon: "🤖", title: "Assistente IA", desc: "Converse ou resuma páginas com sua própria chave de API.", section: "ai" },
    { icon: "🛡️", title: "VPN", desc: "Painel pronto para integração com provedor oficial.", section: "vpn" },
    { icon: "🌐", title: "DNS Seguro", desc: "Teste provedores e configure DoH no navegador.", section: "dns" },
  ];
  const wrap = $("#homeCards");
  wrap.innerHTML = "";
  cards.forEach((c) => {
    const el = document.createElement("div");
    el.className = "gb-card gb-home-card";
    el.innerHTML = `<span class="icon">${c.icon}</span><strong>${c.title}</strong><span class="desc">${c.desc}</span>`;
    el.addEventListener("click", () => navigateTo(c.section));
    wrap.appendChild(el);
  });

  const converter = await getSlice("converter");
  const list = $("#homeRecentActivity");
  list.innerHTML = "";
  const recent = (converter.history || []).slice(0, 5);
  if (recent.length === 0) {
    list.innerHTML = `<li class="gb-text-muted">Nenhuma atividade recente ainda.</li>`;
  } else {
    recent.forEach((entry) => {
      const li = document.createElement("li");
      li.innerHTML = `<span>${entry.fileName} → .${entry.to}</span><span class="gb-text-muted">${new Date(entry.date).toLocaleString("pt-BR")}</span>`;
      list.appendChild(li);
    });
  }
}

// ---------------------------------------------------------------------------
// CONVERSOR
// ---------------------------------------------------------------------------
function setupConverter() {
  const dropZone = $("#dropZone");
  const fileInput = $("#fileInput");
  const targetFormat = $("#targetFormat");
  const targetBitrate = $("#targetBitrate");

  // O clique para abrir o seletor de arquivos fica restrito à área do
  // dropzone (ícone + texto) — o formulário de formato/bitrate é um
  // elemento IRMÃO, fora dessa área, então nunca reabre o seletor de
  // arquivos ao ser clicado (bug corrigido na v2.0.0).
  dropZone.addEventListener("click", () => fileInput.click());
  dropZone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") fileInput.click(); });

  ["dragenter", "dragover"].forEach((evt) =>
    dropZone.addEventListener(evt, (e) => { e.preventDefault(); dropZone.classList.add("dragover"); })
  );
  ["dragleave", "drop"].forEach((evt) =>
    dropZone.addEventListener(evt, (e) => { e.preventDefault(); dropZone.classList.remove("dragover"); })
  );
  dropZone.addEventListener("drop", (e) => {
    const files = e.dataTransfer?.files;
    if (files?.length) enqueueFiles(files, targetFormat.value, Number(targetBitrate.value));
  });

  fileInput.addEventListener("change", () => {
    if (fileInput.files?.length) enqueueFiles(fileInput.files, targetFormat.value, Number(targetBitrate.value));
    fileInput.value = "";
  });

  // NOVO (v2.2.0) — conversão a partir de link direto de arquivo
  $("#btnConvertFromUrl").addEventListener("click", async () => {
    const input = $("#converterUrlInput");
    const btn = $("#btnConvertFromUrl");
    const url = input.value.trim();
    if (!url) {
      toast("Cole uma URL antes de converter.", { type: "warn" });
      return;
    }
    btn.disabled = true;
    btn.textContent = "Baixando…";
    try {
      await enqueueFromUrl(url, targetFormat.value, Number(targetBitrate.value));
      input.value = "";
      toast("Arquivo baixado e adicionado à fila.", { type: "success", timeout: 2200 });
    } catch (err) {
      toast(err.message || "Falha ao baixar/converter a partir do link.", { type: "error", timeout: 5000 });
    }
    btn.disabled = false;
    btn.textContent = "Baixar e converter";
  });

  // Lembra o formato/bitrate escolhidos por último (conveniência entre sessões)
  getSlice("converter").then((converter) => {
    if (converter.defaultFormat) targetFormat.value = converter.defaultFormat;
    if (converter.defaultBitrate) targetBitrate.value = String(converter.defaultBitrate);
  });
  targetFormat.addEventListener("change", () => updateSlice("converter", { defaultFormat: targetFormat.value }));
  targetBitrate.addEventListener("change", () => updateSlice("converter", { defaultBitrate: Number(targetBitrate.value) }));

  $("#btnClearFinished").addEventListener("click", () => clearFinished());

  onQueueChange(renderQueue);
  renderQueue(getQueueSnapshot());
  renderConverterHistory();
}

function renderQueue(queue) {
  const wrap = $("#queueList");
  wrap.innerHTML = "";
  if (queue.length === 0) {
    wrap.innerHTML = `<p class="gb-text-muted" style="font-size:12px;">Nenhum item na fila.</p>`;
    return;
  }
  queue.forEach((job) => {
    const el = document.createElement("div");
    el.className = "gb-queue-item";
    const statusLabel = {
      queued: "Na fila", converting: "Convertendo…", done: "Concluído",
      error: "Erro", canceled: "Cancelado", paused: "Pausado",
    }[job.status];

    el.innerHTML = `
      <div class="meta">
        <span>${job.file.name} <span class="gb-text-muted">(.${job.from} → .${job.to})</span></span>
        <span class="gb-badge ${job.status === "error" ? "gb-badge-warn" : job.status === "done" ? "gb-badge-ok" : ""}">${statusLabel}</span>
      </div>
      <div class="gb-progress-track"><div class="gb-progress-fill" style="width:${job.progress}%;"></div></div>
      <div class="actions"></div>
    `;

    const actions = el.querySelector(".actions");
    if (job.status === "queued") {
      actions.appendChild(makeBtn("Pausar", () => pauseJob(job.id)));
    }
    if (job.status === "paused") {
      actions.appendChild(makeBtn("Continuar", () => resumeJob(job.id)));
    }
    if (["queued", "converting", "paused"].includes(job.status)) {
      actions.appendChild(makeBtn("Cancelar", () => cancelJob(job.id), "gb-btn-danger"));
    }
    if (job.status === "done") {
      actions.appendChild(makeBtn("Baixar", () => downloadResult(job), "gb-btn-primary"));
    }
    if (job.status === "error" && job.error) {
      const errEl = document.createElement("div");
      errEl.className = "gb-text-muted";
      errEl.style.fontSize = "11px";
      errEl.style.marginTop = "4px";
      errEl.textContent = job.error;
      el.appendChild(errEl);
    }

    wrap.appendChild(el);
  });
  attachRippleAll(wrap);

  if (queue.some((j) => j.status === "done")) renderConverterHistory();
}

function makeBtn(label, onClick, extraClass = "") {
  const b = document.createElement("button");
  b.className = `gb-btn gb-btn-ghost ${extraClass}`.trim();
  b.textContent = label;
  b.addEventListener("click", onClick);
  return b;
}

async function renderConverterHistory() {
  const converter = await getSlice("converter");
  const wrap = $("#historyList");
  wrap.innerHTML = "";
  const history = converter.history || [];
  if (history.length === 0) {
    wrap.innerHTML = `<p class="gb-text-muted" style="font-size:12px;">Sem conversões no histórico ainda.</p>`;
    return;
  }
  history.slice(0, 20).forEach((entry) => {
    const row = document.createElement("div");
    row.className = "gb-row";
    row.style.justifyContent = "space-between";
    row.style.fontSize = "12px";
    row.innerHTML = `
      <span>${entry.fileName} <span class="gb-text-muted">→ .${entry.to}</span></span>
      <span class="gb-text-muted">${entry.sizeBefore} → ${entry.sizeAfter} · ${new Date(entry.date).toLocaleDateString("pt-BR")}</span>
    `;
    wrap.appendChild(row);
  });
}

// ---------------------------------------------------------------------------
// VOLUME BOOSTER
// ---------------------------------------------------------------------------
async function setupVolume() {
  const slider = $("#dashVolumeSlider");
  const badge = $("#dashVolumeBadge");
  const presetsWrap = $("#dashVolumePresets");

  const tab = await getActiveTab();
  $("#activeTabTitle").textContent = tab?.title?.slice(0, 40) || "Nenhuma aba ativa";

  presetsWrap.innerHTML = "";
  VOLUME_PRESETS.forEach((p) => {
    const b = document.createElement("button");
    b.className = "gb-btn gb-btn-ghost";
    b.textContent = `${p}%`;
    b.addEventListener("click", () => applyDashVolume(p));
    presetsWrap.appendChild(b);
  });
  attachRippleAll(presetsWrap);

  try {
    const current = await getActiveTabVolume();
    slider.value = current;
    badge.textContent = `${current}%`;
  } catch { /* nenhuma aba compatível */ }

  let debounceTimer;
  slider.addEventListener("input", () => {
    badge.textContent = `${slider.value}%`;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => applyDashVolume(Number(slider.value)), 120);
  });

  $("#btnResetVolume").addEventListener("click", () => applyDashVolume(100));

  $("#btnApplyGlobalVolume").addEventListener("click", async () => {
    try {
      const applied = await setGlobalVolume(Number(slider.value));
      toast(`Volume global aplicado: ${applied}%`, { type: "success" });
    } catch (err) {
      toast(err.message, { type: "error" });
    }
  });

  const volumeState = await getSlice("volume");
  $("#eqBass").value = volumeState.eqBass ?? 0;
  $("#eqTreble").value = volumeState.eqTreble ?? 0;
  $("#limiterToggle").checked = volumeState.limiterEnabled ?? true;

  $("#eqBass").addEventListener("change", () => updateSlice("volume", { eqBass: Number($("#eqBass").value) }));
  $("#eqTreble").addEventListener("change", () => updateSlice("volume", { eqTreble: Number($("#eqTreble").value) }));
  $("#limiterToggle").addEventListener("change", () => updateSlice("volume", { limiterEnabled: $("#limiterToggle").checked }));
}

async function applyDashVolume(percent) {
  try {
    const applied = await setActiveTabVolume(percent);
    $("#dashVolumeSlider").value = applied;
    $("#dashVolumeBadge").textContent = `${applied}%`;
  } catch (err) {
    toast(err.message || "Não foi possível ajustar o volume nesta aba.", { type: "error" });
  }
}

// ---------------------------------------------------------------------------
// VPN
// ---------------------------------------------------------------------------
async function setupVpn() {
  await refreshVpnUI();
  $("#btnVpnConnect").addEventListener("click", async () => {
    try {
      await vpnConnect();
    } catch (err) {
      toast(err.message, { type: "warn", timeout: 5000 });
    }
    await refreshVpnUI();
  });
  $("#btnVpnDisconnect").addEventListener("click", async () => {
    await vpnDisconnect();
    await refreshVpnUI();
    toast("VPN desconectada.", { type: "info" });
  });
}

async function refreshVpnUI() {
  const vpn = await getVpnStatus();
  $("#vpnStatusBadge").textContent = vpn.connected ? "conectado" : "desconectado";
  $("#vpnStatusBadge").className = `gb-badge ${vpn.connected ? "gb-badge-ok" : "gb-badge-off"}`;
  $("#vpnNotice").textContent = vpn.providerConfigured
    ? `Provedor configurado: ${vpn.providerName}. A conexão real depende da integração com a API/SDK desse provedor.`
    : "Nenhum provedor de VPN configurado. Conecte uma conta de um provedor compatível em Configurações.";
  $("#vpnIp").textContent = vpn.connected ? (vpn.lastServer?.ip || "—") : "—";
}

// ---------------------------------------------------------------------------
// DNS
// ---------------------------------------------------------------------------
function setupDns() {
  renderDnsProviders();
  $("#btnTestAllDns").addEventListener("click", async () => {
    toast("Testando provedores de DNS…", { type: "info", timeout: 1800 });
    const results = await testAllProviders();
    renderDnsProviders(results);
  });
  $("#btnOpenDnsSettings").addEventListener("click", openNativeDnsSettings);
}

function renderDnsProviders(results = {}) {
  const wrap = $("#dnsProviderCards");
  wrap.innerHTML = "";
  DNS_PROVIDERS.forEach((p) => {
    const r = results[p.id];
    const el = document.createElement("div");
    el.className = "gb-card";
    el.innerHTML = `
      <strong style="font-size:13px;">${p.name}</strong>
      <div class="gb-row" style="justify-content:space-between; margin-top:8px;">
        <span class="gb-text-secondary" style="font-size:12px;">Latência</span>
        <span class="gb-badge ${r?.ok ? "gb-badge-ok" : ""}">${r ? (r.ok ? `${r.latencyMs} ms` : "falhou") : "—"}</span>
      </div>
    `;
    wrap.appendChild(el);
  });
}

// ---------------------------------------------------------------------------
// CAPTURA DE TELA (novo módulo)
// ---------------------------------------------------------------------------
async function setupScreenshot() {
  await renderScreenshotHistory();

  $("#btnCapture").addEventListener("click", () => runCapture({ copy: false }));
  $("#btnCaptureCopy").addEventListener("click", () => runCapture({ copy: true }));
  $("#btnClearScreenshots").addEventListener("click", async () => {
    await clearScreenshotHistory();
    await renderScreenshotHistory();
    toast("Histórico de capturas limpo.", { type: "success" });
  });
}

async function runCapture({ copy }) {
  const format = $("#screenshotFormat").value;
  try {
    const { dataUrl, tabTitle, tabUrl } = await captureVisibleArea({ format });

    showScreenshotPreview(dataUrl);
    downloadCapture(dataUrl, tabTitle);
    await saveToHistory({ dataUrl, tabTitle, tabUrl });
    await renderScreenshotHistory();

    if (copy) {
      try {
        await copyCaptureToClipboard(dataUrl);
        toast("Captura salva, baixada e copiada para a área de transferência.", { type: "success" });
      } catch {
        toast("Captura salva e baixada — não foi possível copiar automaticamente para a área de transferência.", { type: "warn" });
      }
    } else {
      toast("Captura salva e baixada.", { type: "success" });
    }
  } catch (err) {
    toast(err.message || "Não foi possível capturar esta aba.", { type: "error" });
  }
}

function showScreenshotPreview(dataUrl) {
  $("#screenshotPreviewEmpty").style.display = "none";
  const img = $("#screenshotPreviewImg");
  img.src = dataUrl;
  img.style.display = "block";
}

async function renderScreenshotHistory() {
  const history = await getScreenshotHistory();
  const grid = $("#screenshotHistoryGrid");
  grid.innerHTML = "";

  if (history.length === 0) {
    grid.innerHTML = `<p class="gb-text-muted" style="font-size:12px;">Nenhuma captura no histórico ainda.</p>`;
    return;
  }

  if (history[0]) showScreenshotPreview(history[0].thumbnail);

  history.forEach((entry) => {
    const el = document.createElement("div");
    el.className = "gb-shot-thumb";
    el.innerHTML = `
      <img src="${entry.thumbnail}" alt="Captura: ${entry.title}" />
      <div class="caption">${entry.title || "Sem título"}</div>
    `;
    el.addEventListener("click", () => downloadCapture(entry.thumbnail, entry.title));
    grid.appendChild(el);
  });
}

// ---------------------------------------------------------------------------
// MODO ESCURO UNIVERSAL (novo módulo)
// ---------------------------------------------------------------------------
async function setupDarkMode() {
  await refreshDarkModeUI();

  const state = await getSlice("darkMode");
  $("#darkModeBrightness").value = state.brightness ?? 90;
  $("#darkModeContrast").value = state.contrast ?? 100;

  $("#btnToggleDarkMode").addEventListener("click", async () => {
    try {
      await toggleForActiveTab();
      await refreshDarkModeUI();
    } catch (err) {
      toast(err.message, { type: "error" });
    }
  });

  const debouncedIntensity = debounce(async () => {
    await updateIntensity({
      brightness: Number($("#darkModeBrightness").value),
      contrast: Number($("#darkModeContrast").value),
    });
    // Reaplica na aba atual, se já estiver ativo, para refletir o ajuste em tempo real.
    const tab = await getActiveTab();
    if (tab?.id && (await isDarkModeActive(tab.id))) {
      await toggleForActiveTab(); // desliga...
      await toggleForActiveTab(); // ...e liga de novo já com a nova intensidade
    }
  }, 250);

  $("#darkModeBrightness").addEventListener("input", debouncedIntensity);
  $("#darkModeContrast").addEventListener("input", debouncedIntensity);
}

async function refreshDarkModeUI() {
  const tab = await getActiveTab();
  $("#darkModeActiveTabLabel").textContent = tab?.title?.slice(0, 50) || "Nenhuma aba ativa";

  let active = false;
  try {
    active = tab?.id ? await isDarkModeActive(tab.id) : false;
  } catch { /* página interna do navegador — mantém desativado */ }

  $("#darkModeStatusBadge").textContent = active ? "ativado" : "desativado";
  $("#darkModeStatusBadge").className = `gb-badge ${active ? "gb-badge-ok" : "gb-badge-off"}`;

  await renderDarkModeOrigins();
}

async function renderDarkModeOrigins() {
  const state = await getSlice("darkMode");
  const wrap = $("#darkModeOriginsList");
  wrap.innerHTML = "";
  const origins = state.enabledOrigins || [];
  if (origins.length === 0) {
    wrap.innerHTML = `<p class="gb-text-muted" style="font-size:12px;">Nenhum site marcado ainda.</p>`;
    return;
  }
  origins.forEach((host) => {
    const row = document.createElement("div");
    row.className = "gb-row";
    row.style.justifyContent = "space-between";
    row.style.fontSize = "12.5px";
    row.innerHTML = `<span class="gb-mono">${host}</span>`;
    const removeBtn = document.createElement("button");
    removeBtn.className = "gb-btn gb-btn-ghost";
    removeBtn.textContent = "Remover";
    removeBtn.addEventListener("click", async () => {
      await removeOriginFromAutoList(host);
      await renderDarkModeOrigins();
    });
    row.appendChild(removeBtn);
    wrap.appendChild(row);
  });
}

// ---------------------------------------------------------------------------
// ASSISTENTE IA (novo módulo, v2.0.0)
// ---------------------------------------------------------------------------
async function setupAi() {
  const providerSelect = $("#aiProvider");
  providerSelect.innerHTML = "";
  const emptyOpt = document.createElement("option");
  emptyOpt.value = "";
  emptyOpt.textContent = "Selecione um provedor…";
  providerSelect.appendChild(emptyOpt);
  Object.entries(AI_PROVIDERS).forEach(([id, def]) => {
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = def.label;
    providerSelect.appendChild(opt);
  });

  const ai = await getAiConfig();
  providerSelect.value = ai.providerId || "";
  $("#aiApiKey").value = ai.apiKey || "";
  $("#aiModel").value = ai.model || "";
  $("#aiCustomEndpoint").value = ai.customEndpoint || "";
  $("#aiTemperature").value = ai.temperature ?? 0.7;
  $("#aiMaxTokens").value = ai.maxTokens ?? 1024;
  updateAiProviderHelpers(ai.providerId);

  providerSelect.addEventListener("change", () => updateAiProviderHelpers(providerSelect.value));

  $("#btnToggleKeyVisibility").addEventListener("click", () => {
    const input = $("#aiApiKey");
    input.type = input.type === "password" ? "text" : "password";
  });

  $("#btnUseFreeAiPreset").addEventListener("click", async () => {
    const { providerId, model } = await applyFreeDefaultPreset();
    providerSelect.value = providerId;
    $("#aiModel").value = model;
    updateAiProviderHelpers(providerId);
    toast("Preset aplicado! Cole sua chave gratuita do OpenRouter e clique em Salvar.", { type: "success", timeout: 4500 });
    $("#aiApiKey").focus();
  });

  $("#btnSaveAiConfig").addEventListener("click", async () => {
    await saveAiConfig({
      providerId: providerSelect.value,
      apiKey: $("#aiApiKey").value.trim(),
      model: $("#aiModel").value.trim(),
      customEndpoint: $("#aiCustomEndpoint").value.trim(),
      temperature: Number($("#aiTemperature").value),
      maxTokens: Number($("#aiMaxTokens").value),
    });
    toast("Configuração de IA salva.", { type: "success" });
  });

  $("#btnSendAiMessage").addEventListener("click", () => sendAiMessageFromInput());
  $("#aiChatInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") sendAiMessageFromInput();
  });

  $("#btnSummarizePage").addEventListener("click", async () => {
    setAiBusy(true);
    try {
      await summarizeActiveTab();
      await renderAiChat();
    } catch (err) {
      toast(err.message, { type: "error", timeout: 5000 });
    }
    setAiBusy(false);
  });

  $("#btnClearAiHistory").addEventListener("click", async () => {
    await clearAiHistory();
    await renderAiChat();
  });

  await renderAiChat();
}

function updateAiProviderHelpers(providerId) {
  const def = AI_PROVIDERS[providerId];
  $("#aiCustomEndpointWrap").classList.toggle("gb-hidden", providerId !== "custom");
  $("#aiModel").placeholder = def?.defaultModel ? `padrão: ${def.defaultModel}` : "ex.: gpt-4o-mini";
  const helpLink = $("#aiProviderHelpLink");
  if (def?.helpUrl) {
    helpLink.href = def.helpUrl;
    helpLink.classList.remove("gb-hidden");
  } else {
    helpLink.classList.add("gb-hidden");
  }
}

async function sendAiMessageFromInput() {
  const input = $("#aiChatInput");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  await renderAiChat({ pendingUserText: text });
  setAiBusy(true);
  try {
    await sendChatMessage(text);
  } catch (err) {
    toast(err.message, { type: "error", timeout: 6000 });
  }
  await renderAiChat();
  setAiBusy(false);
}

function setAiBusy(busy) {
  $("#btnSendAiMessage").disabled = busy;
  $("#btnSummarizePage").disabled = busy;
}

async function renderAiChat({ pendingUserText } = {}) {
  const ai = await getAiConfig();
  const wrap = $("#aiChatMessages");
  wrap.innerHTML = "";
  const history = ai.history || [];

  if (history.length === 0 && !pendingUserText) {
    wrap.innerHTML = `<p class="gb-text-muted" style="font-size:12px;">Configure um provedor e comece a conversar, ou peça um resumo da página atual.</p>`;
    return;
  }

  history.forEach((m) => wrap.appendChild(renderAiBubble(m.role, m.content)));
  if (pendingUserText) wrap.appendChild(renderAiBubble("user", pendingUserText));
  wrap.scrollTop = wrap.scrollHeight;
}

function renderAiBubble(role, content) {
  const bubble = document.createElement("div");
  bubble.className = "gb-card";
  bubble.style.padding = "10px 12px";
  bubble.style.fontSize = "12.5px";
  bubble.style.background = role === "user" ? "var(--gb-bg-2)" : "var(--gb-glass-bg)";
  bubble.innerHTML = `<strong style="font-size:11px; opacity:0.7;">${role === "user" ? "Você" : "IA"}</strong><div style="margin-top:4px; white-space:pre-wrap;"></div>`;
  bubble.querySelector("div").textContent = content;
  return bubble;
}

// ---------------------------------------------------------------------------
// CONFIGURAÇÕES
// ---------------------------------------------------------------------------
async function setupSettings() {
  const settings = await getSlice("settings");

  // Renderiza os cards de tema dinamicamente (8 temas — v2.2.0: +5 novos)
  const themeList = $("#themeOptionsList");
  themeList.innerHTML = THEME_LIST.map(
    (t) => `<label class="gb-row gb-gap-sm"><input type="radio" name="theme" value="${t.key}" /> ${t.label}</label>`
  ).join("");
  $$('input[name="theme"]').forEach((r) => {
    r.checked = r.value === settings.theme;
    r.addEventListener("change", () => switchTheme(r.value));
  });

  // Detecção automática de páginas com tema claro -> aplica Modo Escuro
  // Universal sozinho (v2.2.0). Ver modules/darkmode.js:detectPageIsLight
  // e background/service-worker.js (listener onUpdated).
  const darkModeSettings = await getSlice("darkMode");
  $("#autoDetectLightToggle").checked = !!darkModeSettings.autoDetectLight;
  $("#autoDetectLightToggle").addEventListener("change", (e) =>
    updateSlice("darkMode", { autoDetectLight: e.target.checked })
  );

  $("#languageSelect").value = settings.language;
  $("#languageSelect").addEventListener("change", async (e) => {
    await updateSlice("settings", { language: e.target.value });
    toast("Idioma salvo. Reabra o dashboard para aplicar totalmente.", { type: "info" });
  });

  $("#notificationsToggle").checked = settings.notificationsEnabled;
  $("#notificationsToggle").addEventListener("change", (e) =>
    updateSlice("settings", { notificationsEnabled: e.target.checked })
  );

  $("#highContrastToggle").checked = settings.highContrast;
  $("#highContrastToggle").addEventListener("change", () => toggleHighContrast());

  // --- Novas configurações (v2.0.0) ---
  $("#openDashboardOnClickToggle").checked = !!settings.openDashboardOnClick;
  $("#openDashboardOnClickToggle").addEventListener("change", async (e) => {
    await updateSlice("settings", { openDashboardOnClick: e.target.checked });
    await chrome.runtime.sendMessage({ scope: "gb-background", action: "apply-action-behavior" });
  });

  $("#confirmBeforeResetToggle").checked = settings.confirmBeforeReset ?? true;
  $("#confirmBeforeResetToggle").addEventListener("change", (e) =>
    updateSlice("settings", { confirmBeforeReset: e.target.checked })
  );

  const darkModeState = await getSlice("darkMode");
  $("#darkModeAutoDefaultToggle").checked = !!darkModeState.autoApplyDefault;
  $("#darkModeAutoDefaultToggle").addEventListener("change", (e) =>
    updateSlice("darkMode", { autoApplyDefault: e.target.checked })
  );

  // As opções de verificação automática de atualização (toggle + URL do
  // feed) agora ficam na aba "Atualizações" (setupUpdates()), por serem
  // mais intuitivas ali junto do restante do fluxo de atualização.

  if (settings.customColors) {
    $("#colorPrimary").value = settings.customColors.primary || "#58a6ff";
    $("#colorSecondary").value = settings.customColors.secondary || "#bc8cff";
    $("#colorBg").value = settings.customColors.background || "#0d1117";
    $("#colorCards").value = settings.customColors.cards || "#161b22";
  }
  ["colorPrimary", "colorSecondary", "colorBg", "colorCards"].forEach((id) => {
    $(`#${id}`).addEventListener("input", saveColorsDebounced);
  });

  $("#btnThemeToggle").addEventListener("click", async () => {
    const order = THEME_LIST.map((t) => t.key);
    const cur = (await getSlice("settings")).theme;
    const next = order[(order.indexOf(cur) + 1) % order.length];
    await switchTheme(next);
    $$('input[name="theme"]').forEach((r) => (r.checked = r.value === next));
  });
  $("#btnContrastToggle").addEventListener("click", () => toggleHighContrast());

  $("#btnExportBackup").addEventListener("click", async () => {
    const json = await exportBackup();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gbdev-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    toast("Backup exportado.", { type: "success" });
  });

  $("#btnImportBackup").addEventListener("click", () => $("#importFile").click());
  $("#importFile").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importBackup(text);
      toast("Backup restaurado com sucesso. Recarregando…", { type: "success" });
      setTimeout(() => location.reload(), 1200);
    } catch (err) {
      toast(err.message, { type: "error" });
    }
    e.target.value = "";
  });

  $("#btnClearCache").addEventListener("click", async () => {
    await updateSlice("dns", { lastResults: {} });
    toast("Cache local limpo.", { type: "success" });
  });

  $("#btnClearHistory").addEventListener("click", async () => {
    await updateSlice("converter", { history: [] });
    renderConverterHistory();
    toast("Histórico de conversões limpo.", { type: "success" });
  });

  $("#btnResetAll").addEventListener("click", async () => {
    const settingsNow = await getSlice("settings");
    if (settingsNow.confirmBeforeReset !== false) {
      if (!confirm("Isso vai restaurar TODAS as configurações e dados da extensão para o padrão de fábrica. Continuar?")) return;
    }
    await resetAll();
    toast("Configurações restauradas. Recarregando…", { type: "success" });
    setTimeout(() => location.reload(), 1000);
  });
}

const saveColorsDebounced = debounce(() => {
  saveCustomColors({
    primary: $("#colorPrimary").value,
    secondary: $("#colorSecondary").value,
    background: $("#colorBg").value,
    cards: $("#colorCards").value,
  });
}, 200);

function debounce(fn, ms) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
}

// ---------------------------------------------------------------------------
// LOGS
// ---------------------------------------------------------------------------
async function setupLogs() {
  await renderLogs();
  $("#btnClearLogs").addEventListener("click", async () => {
    await clearLogs();
    await renderLogs();
    toast("Logs limpos.", { type: "success" });
  });
  $("#btnExportLogs").addEventListener("click", async () => {
    const logs = await getSlice("logs");
    const blob = new Blob([JSON.stringify(logs, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gbdev-logs-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  });
}

async function renderLogs() {
  const logs = await getSlice("logs");
  const tbody = $("#logsTable tbody");
  tbody.innerHTML = "";
  if (!logs || logs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" class="gb-text-muted">Nenhum log registrado ainda.</td></tr>`;
    return;
  }
  logs.slice(0, 100).forEach((entry) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="gb-mono">${new Date(entry.timestamp).toLocaleTimeString("pt-BR")}</td>
      <td><span class="gb-badge ${entry.level === "error" ? "gb-badge-warn" : ""}">${entry.level}</span></td>
      <td>${entry.source}</td>
      <td>${entry.message}</td>
    `;
    tbody.appendChild(tr);
  });
}

// ---------------------------------------------------------------------------
// ATUALIZAÇÕES (v2.1.1 — sistema completo de verificação/aviso)
// ---------------------------------------------------------------------------
async function setupUpdates() {
  $("#currentVersionBadge").textContent = `v${chrome.runtime.getManifest().version}`;

  await setupLocalUpdateFile();

  const settings = await getSlice("settings");
  $("#autoCheckUpdatesToggle").checked = !!settings.autoCheckUpdates;
  $("#autoCheckUpdatesToggle").addEventListener("change", (e) =>
    updateSlice("settings", { autoCheckUpdates: e.target.checked })
  );
  $("#updateFeedUrlInput").value = settings.updateFeedUrl || "";
  $("#updateFeedUrlInput").addEventListener("change", (e) =>
    updateSlice("settings", { updateFeedUrl: e.target.value.trim() })
  );

  $("#btnCheckUpdates").addEventListener("click", async () => {
    const btn = $("#btnCheckUpdates");
    btn.disabled = true;
    $("#updateStatusBadge").textContent = "verificando…";
    try {
      const res = await chrome.runtime.sendMessage({ scope: "gb-background", action: "check-updates-now" });
      if (!res?.ok) throw new Error(res?.error || "Falha ao verificar atualizações.");
      toast("Verificação concluída.", { type: "success", timeout: 2000 });
    } catch (err) {
      toast(err.message, { type: "error" });
    }
    btn.disabled = false;
    await renderUpdateState();
  });

  $("#btnDismissUpdate").addEventListener("click", async () => {
    await chrome.runtime.sendMessage({ scope: "gb-background", action: "dismiss-update" });
    await renderUpdateState();
    toast("Aviso dispensado até a próxima versão sair.", { type: "info", timeout: 2500 });
  });

  $("#btnDownloadUpdate").addEventListener("click", async () => {
    const updates = await getSlice("updates");
    if (updates.downloadUrl) {
      chrome.tabs.create({ url: updates.downloadUrl });
    } else {
      toast("Nenhum link de download informado pelo feed de atualização.", { type: "warn" });
    }
  });

  await renderUpdateState();
}

// ---------------------------------------------------------------------------
// update.json LOCAL (v2.2.0) — ver modules/localUpdateFile.js
// ---------------------------------------------------------------------------
async function setupLocalUpdateFile() {
  const statusEl = $("#localUpdateFileStatus");

  if (!isLocalFileApiSupported()) {
    statusEl.textContent = "Recurso não suportado nesta versão do navegador.";
    $("#btnPickLocalUpdateFile").disabled = true;
    $("#btnCheckLocalUpdateFile").disabled = true;
  } else {
    const handle = await getStoredHandle();
    statusEl.textContent = handle ? `Arquivo selecionado: ${handle.name}` : "Nenhum arquivo selecionado.";
  }

  $("#btnPickLocalUpdateFile").addEventListener("click", async () => {
    try {
      const handle = await pickUpdateJsonFile();
      statusEl.textContent = `Arquivo selecionado: ${handle.name}`;
      toast("Arquivo local de atualização configurado.", { type: "success", timeout: 2200 });
    } catch (err) {
      if (err?.name !== "AbortError") toast(err.message || "Não foi possível selecionar o arquivo.", { type: "error" });
    }
  });

  $("#btnCheckLocalUpdateFile").addEventListener("click", async () => {
    const btn = $("#btnCheckLocalUpdateFile");
    btn.disabled = true;
    try {
      const result = await runLocalUpdateCheck();
      toast(
        result.available ? `Nova versão local disponível: v${result.latest}` : "Você já está na versão mais recente (arquivo local).",
        { type: result.available ? "warn" : "success", timeout: 2600 }
      );
      await renderUpdateState();
    } catch (err) {
      toast(err.message || "Falha ao verificar o arquivo local.", { type: "error" });
    }
    btn.disabled = false;
  });

  $("#btnGenerateUpdateJson").addEventListener("click", async () => {
    const version = $("#genUpdateVersion").value.trim();
    const notes = $("#genUpdateNotes").value.trim();
    const url = $("#genUpdateUrl").value.trim();
    if (!version) {
      toast("Informe a versão antes de gerar o arquivo.", { type: "warn" });
      return;
    }
    try {
      const json = buildUpdateJson({ version, notes, url });
      const result = await saveUpdateJsonFile(json, "update.json");
      toast(
        result.method === "download" ? "update.json baixado para sua pasta padrão." : "update.json salvo com sucesso.",
        { type: "success", timeout: 2600 }
      );
    } catch (err) {
      if (err?.name !== "AbortError") toast(err.message || "Falha ao gerar/salvar o update.json.", { type: "error" });
    }
  });
}

async function renderUpdateState() {
  const updates = await getSlice("updates");
  const settings = await getSlice("settings");
  const currentVersion = chrome.runtime.getManifest().version;

  $("#lastCheckedLabel").textContent = updates.lastCheckedAt
    ? new Date(updates.lastCheckedAt).toLocaleString("pt-BR")
    : "nunca";

  const statusBadge = $("#updateStatusBadge");
  if (!settings.updateFeedUrl) {
    statusBadge.textContent = "sem feed configurado";
    statusBadge.className = "gb-badge gb-badge-off";
  } else if (updates.available) {
    statusBadge.textContent = `nova versão: v${updates.latestVersion}`;
    statusBadge.className = "gb-badge gb-badge-warn";
  } else {
    statusBadge.textContent = "atualizado";
    statusBadge.className = "gb-badge gb-badge-ok";
  }

  const isDismissed = updates.dismissedVersion === updates.latestVersion;
  const showCard = updates.available && !isDismissed;
  $("#updateAvailableCard").classList.toggle("gb-hidden", !showCard);
  if (showCard) {
    $("#updateLatestVersionBadge").textContent = `v${updates.latestVersion}`;
    $("#updateNotesText").textContent = updates.notes || "Sem notas de versão fornecidas pelo feed.";
    $("#btnDownloadUpdate").disabled = !updates.downloadUrl;
  }

  // Selo no item de menu "Atualizações", visível em qualquer aba do Dashboard.
  $("#navUpdatesDot").classList.toggle("gb-hidden", !showCard);

  void currentVersion; // já exibido em #currentVersionBadge; mantido aqui por clareza semântica
}

document.addEventListener("DOMContentLoaded", init);
