/**
 * GBDev Extension v2 — background/service-worker.js
 * Service Worker (Manifest V3) — módulo central de eventos.
 *
 * Responsabilidades:
 *  - Inicialização e defaults de storage na instalação/atualização.
 *  - Menu de contexto.
 *  - Atalhos de teclado (commands).
 *  - Roteamento de mensagens entre popup/options/content-scripts.
 *  - Gerenciamento do Offscreen Document usado pelo Volume Booster
 *    (Web Audio API não roda dentro do próprio service worker).
 *  - Notificações do sistema.
 */

import { getState, DEFAULT_STATE, addLog, getSlice, updateSlice } from "../utils/storage.js";
import { applyDarkMode, shouldAutoApply, toggleForActiveTab, detectPageIsLight, isExcludedFromAutoDetect } from "../modules/darkmode.js";
import { runUpdateCheck, getUpdateState } from "../modules/updater.js";

const OFFSCREEN_PATH = "workers/offscreen.html";

// ---------------------------------------------------------------------------
// Instalação / Atualização
// ---------------------------------------------------------------------------
chrome.runtime.onInstalled.addListener(async (details) => {
  const current = await chrome.storage.local.get(null);
  if (!current || Object.keys(current).length === 0) {
    await chrome.storage.local.set(DEFAULT_STATE);
  }

  buildContextMenus();
  await applyActionClickBehavior();
  await performAutomaticUpdateCheck();

  if (details.reason === "install") {
    await addLog("info", "Extensão instalada com sucesso.", "background");
    notify("GBDev Extension v2", "Instalação concluída. Clique no ícone para abrir o dashboard.");
  } else if (details.reason === "update") {
    await addLog("info", `Extensão atualizada para v${chrome.runtime.getManifest().version}.`, "background");
    // Uma atualização (real, feita pelo próprio Chrome ou recarregada
    // manualmente em chrome://extensions) é o melhor momento para limpar
    // qualquer aviso de "atualização disponível" para a versão que
    // acabou de ser instalada.
    const updates = await getSlice("updates");
    const current = chrome.runtime.getManifest().version;
    if (updates.latestVersion === current) {
      await updateSlice("updates", { available: false });
      await chrome.action.setBadgeText({ text: "" });
    }
  }
});

// Reaplica o comportamento do ícone e roda uma checagem de atualização
// também ao reiniciar o navegador — onInstalled não dispara nesse caso.
chrome.runtime.onStartup.addListener(async () => {
  await applyActionClickBehavior();
  await performAutomaticUpdateCheck();
});

/**
 * Decide se o clique no ícone da extensão abre o popup rápido (padrão) ou
 * vai direto para o Dashboard completo, conforme a configuração do usuário
 * em Configurações → Comportamento geral.
 */
async function applyActionClickBehavior() {
  const settings = await getSlice("settings");
  if (settings.openDashboardOnClick) {
    await chrome.action.setPopup({ popup: "" });
  } else {
    await chrome.action.setPopup({ popup: "popup/popup.html" });
  }
}

// Só dispara quando não há popup configurado (ver applyActionClickBehavior)
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

// ---------------------------------------------------------------------------
// Sistema de verificação de atualizações
// ---------------------------------------------------------------------------
const UPDATE_NOTIFICATION_ID = "gb-update-available";

/**
 * Roda a checagem de atualização (respeitando a configuração do usuário),
 * aplica o selo visual no ícone e, se for uma versão realmente nova
 * (ainda não notificada), dispara uma notificação do sistema.
 */
async function performAutomaticUpdateCheck() {
  const settings = await getSlice("settings");
  if (!settings.autoCheckUpdates || !settings.updateFeedUrl) {
    await chrome.action.setBadgeText({ text: "" });
    return;
  }

  try {
    await runUpdateCheck();
  } catch (err) {
    await addLog("warn", `Falha ao checar atualizações: ${String(err?.message || err)}`, "updates");
    return;
  }

  await applyUpdateIndicators();
}

/** Aplica o selo no ícone e dispara notificação para versões ainda não avisadas */
async function applyUpdateIndicators() {
  const updates = await getSlice("updates");

  if (!updates.available || !updates.latestVersion) {
    await chrome.action.setBadgeText({ text: "" });
    return;
  }

  // Selo visual persistente no ícone, mesmo que a notificação já tenha
  // sido dispensada — é o lembrete "silencioso" de que há algo novo.
  if (updates.dismissedVersion !== updates.latestVersion) {
    await chrome.action.setBadgeText({ text: "●" });
    await chrome.action.setBadgeBackgroundColor({ color: "#58a6ff" });
  } else {
    await chrome.action.setBadgeText({ text: "" });
  }

  // Notificação do sistema — apenas uma vez por versão nova detectada,
  // para não incomodar o usuário a cada checagem periódica.
  if (updates.notifiedVersion !== updates.latestVersion) {
    notify(
      "Atualização disponível — GBDev Extension",
      `A versão ${updates.latestVersion} já está disponível (você está na v${chrome.runtime.getManifest().version}). Clique para ver como atualizar.`,
      UPDATE_NOTIFICATION_ID
    );
    await updateSlice("updates", { notifiedVersion: updates.latestVersion });
    await addLog("info", `Nova versão detectada: v${updates.latestVersion}.`, "updates");
  }
}

chrome.notifications.onClicked.addListener((notificationId) => {
  if (notificationId === UPDATE_NOTIFICATION_ID) {
    chrome.storage.local.set({ _lastDashboardSection: "updates" }, () => {
      chrome.runtime.openOptionsPage();
    });
  }
});

// ---------------------------------------------------------------------------
// Menu de contexto
// ---------------------------------------------------------------------------
function buildContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "gb-open-dashboard",
      title: "Abrir GBDev Dashboard",
      contexts: ["action"],
    });
    chrome.contextMenus.create({
      id: "gb-boost-tab",
      title: "Aumentar volume desta aba (+25%)",
      contexts: ["page", "audio", "video"],
    });
    chrome.contextMenus.create({
      id: "gb-reset-volume",
      title: "Redefinir volume desta aba",
      contexts: ["page", "audio", "video"],
    });
    chrome.contextMenus.create({
      id: "gb-toggle-dark-mode",
      title: "Alternar Modo Escuro nesta página",
      contexts: ["page"],
    });
    chrome.contextMenus.create({
      id: "gb-separator-1",
      type: "separator",
      contexts: ["selection"],
    });
    chrome.contextMenus.create({
      id: "gb-ai-explain-selection",
      title: 'Perguntar à IA sobre: "%s"',
      contexts: ["selection"],
    });
  });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "gb-open-dashboard") {
    chrome.runtime.openOptionsPage();
  } else if (info.menuItemId === "gb-boost-tab" && tab?.id) {
    await adjustTabVolume(tab.id, 25);
  } else if (info.menuItemId === "gb-reset-volume" && tab?.id) {
    await setTabVolume(tab.id, 100);
  } else if (info.menuItemId === "gb-toggle-dark-mode" && tab?.id) {
    try {
      await toggleForActiveTab();
    } catch (err) {
      await addLog("warn", `Falha ao alternar modo escuro via menu: ${String(err?.message || err)}`, "darkmode");
    }
  } else if (info.menuItemId === "gb-ai-explain-selection" && info.selectionText) {
    // Guarda a pergunta pendente e abre o Dashboard já na aba de IA — o
    // envio de fato acontece lá (o background não deve fazer chamadas de
    // IA silenciosas em nome do usuário sem ele ver o resultado).
    await chrome.storage.local.set({
      _lastDashboardSection: "ai",
      _pendingAiQuestion: `Explique o seguinte trecho de forma clara e objetiva: "${info.selectionText}"`,
    });
    chrome.runtime.openOptionsPage();
  }
});

// ---------------------------------------------------------------------------
// Atalhos de teclado
// ---------------------------------------------------------------------------
chrome.commands.onCommand.addListener(async (command) => {
  if (command === "toggle-dashboard") {
    chrome.runtime.openOptionsPage();
  } else if (command === "quick-volume-boost") {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) await adjustTabVolume(tab.id, 25);
  }
});

// ---------------------------------------------------------------------------
// Notificações
// ---------------------------------------------------------------------------
function notify(title, message, id = undefined) {
  chrome.notifications.create(id, {
    type: "basic",
    iconUrl: "../icons/icon128.png",
    title,
    message,
    priority: 1,
  });
}

// ---------------------------------------------------------------------------
// Offscreen Document (necessário para Web Audio API / tabCapture no MV3)
// ---------------------------------------------------------------------------
let creatingOffscreen; // Promise usada para evitar corrida entre criações simultâneas

async function ensureOffscreenDocument() {
  const existing = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
  });
  if (existing.length > 0) return;

  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }

  creatingOffscreen = chrome.offscreen.createDocument({
    url: OFFSCREEN_PATH,
    reasons: ["USER_MEDIA"],
    justification: "Processar e amplificar o áudio da aba via Web Audio API (Volume Booster).",
  });
  await creatingOffscreen;
  creatingOffscreen = null;
}

/**
 * BUGFIX (v2.2.0) — "Cannot capture a tab with an active stream"
 *
 * Causa raiz: chrome.tabCapture.getMediaStreamId() lança esse erro quando é
 * chamado de novo para uma aba que JÁ tem uma captura ativa. O offscreen
 * document mantém o pipeline de Web Audio (e o MediaStream original) vivo em
 * memória enquanto o usuário mexe no volume — mas o service worker, antes
 * desse fix, pedia um streamId NOVO a cada clique/preset, ignorando que a
 * aba já estava sendo capturada. A partir do segundo ajuste, a chamada
 * falhava com exatamente esse erro.
 *
 * Fix: o service worker agora rastreia (em memória, Set) quais tabIds já
 * têm um stream de captura ativo. Só chama getMediaStreamId() na PRIMEIRA
 * vez para cada aba; nas próximas, envia direto "apply-boost" ao offscreen
 * document, que já sabe reutilizar o pipeline existente (ver
 * workers/offscreen.js -> applyBoost). O registro é limpo quando a aba
 * fecha, navega para outra origem, ou quando o volume é explicitamente
 * resetado/removido — para permitir recapturar depois sem erro.
 */
const activeCaptures = new Set();

/** Ajusta o volume de uma aba de forma relativa (delta em pontos percentuais) */
async function adjustTabVolume(tabId, deltaPercent) {
  const volumeState = await getSlice("volume");
  const current = volumeState.perTab?.[tabId]?.boost ?? volumeState.globalBoost ?? 100;
  const next = Math.min(300, Math.max(0, current + deltaPercent));
  await setTabVolume(tabId, next);
}

/** Define o volume absoluto (0–300%) de uma aba específica, via offscreen document */
async function setTabVolume(tabId, percent) {
  await ensureOffscreenDocument();

  if (!activeCaptures.has(tabId)) {
    try {
      const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
      activeCaptures.add(tabId);
      chrome.runtime.sendMessage({
        scope: "gb-offscreen",
        action: "apply-boost",
        tabId,
        streamId,
        percent,
      });
    } catch (err) {
      // Se por algum motivo o Chrome disser que já existe uma stream ativa
      // mesmo sem estarmos rastreando (ex.: service worker reiniciou e
      // perdeu o Set em memória, mas o offscreen document sobreviveu),
      // tratamos como "já capturado" e apenas atualizamos o ganho —
      // em vez de propagar o erro para a UI.
      if (String(err?.message || err).includes("active stream")) {
        activeCaptures.add(tabId);
        chrome.runtime.sendMessage({
          scope: "gb-offscreen",
          action: "apply-boost",
          tabId,
          streamId: null, // offscreen.js reaproveita o pipeline existente quando streamId é null
          percent,
        });
      } else {
        throw err;
      }
    }
  } else {
    // Já capturando essa aba — só atualiza o ganho no pipeline existente.
    chrome.runtime.sendMessage({
      scope: "gb-offscreen",
      action: "apply-boost",
      tabId,
      streamId: null,
      percent,
    });
  }

  const volumeState = await getSlice("volume");
  const perTab = { ...(volumeState.perTab || {}) };
  perTab[tabId] = { ...(perTab[tabId] || {}), boost: percent };
  await updateSlice("volume", { perTab });

  await addLog("info", `Volume da aba ${tabId} ajustado para ${percent}%.`, "volume");
}

/** Libera a captura de uma aba (stream + pipeline) e limpa o rastreio local */
async function releaseTabCapture(tabId) {
  if (!activeCaptures.has(tabId)) return;
  activeCaptures.delete(tabId);
  chrome.runtime.sendMessage({ scope: "gb-offscreen", action: "release", tabId });
}

// Limpa o rastreio quando a aba fecha (senão o Set cresce para sempre e,
// pior, um novo boost na mesma sessão do navegador nunca conseguiria
// recapturar caso o tabId seja reciclado).
chrome.tabs.onRemoved.addListener((tabId) => {
  releaseTabCapture(tabId);
});

// Quando a aba navega para outra página (novo documento), o MediaStream
// capturado antes deixa de ser válido para o novo conteúdo — soltamos a
// captura antiga para permitir uma nova limpa, sem erro de "active stream".
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "loading" && activeCaptures.has(tabId)) {
    releaseTabCapture(tabId);
  }
});

// ---------------------------------------------------------------------------
// Modo Escuro Universal — reaplica automaticamente em domínios marcados
// ---------------------------------------------------------------------------
async function maybeApplyDarkMode(tabId, url) {
  if (!url || url.startsWith("chrome://") || url.startsWith("chrome-extension://")) return;
  try {
    const darkModeState = await getSlice("darkMode");
    const alreadyEnabled = darkModeState.autoApplyDefault || (await shouldAutoApply(url));
    if (alreadyEnabled) {
      await applyDarkMode(tabId);
      return;
    }

    // v2.2.0: detecção automática de páginas claras. Só age se o recurso
    // estiver ligado E o usuário não tiver desligado manualmente este host
    // antes (ver darkmode.js:isExcludedFromAutoDetect).
    if (darkModeState.autoDetectLight && !(await isExcludedFromAutoDetect(url))) {
      const isLight = await detectPageIsLight(tabId);
      if (isLight) await applyDarkMode(tabId);
    }
  } catch {
    // Página pode não permitir injeção (ex.: chrome web store) — falha silenciosa é aceitável aqui.
  }
}

// BUGFIX (v2.2.0) — "correção da seleção do tema escuro para qualquer
// página": o listener original só reagia a chrome.tabs.onUpdated (status
// "complete"), o que não cobre navegações internas de SPAs (React/Vue/Next
// trocando de rota sem recarregar o documento). Adicionamos também
// webNavigation.onHistoryStateUpdated para cobrir esse caso — assim o Modo
// Escuro Universal continua ativo ao navegar dentro de sites SPA.
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete") return;
  await maybeApplyDarkMode(tabId, tab.url);
});

if (chrome.webNavigation?.onHistoryStateUpdated) {
  chrome.webNavigation.onHistoryStateUpdated.addListener(async (details) => {
    if (details.frameId !== 0) return; // só o frame principal
    await maybeApplyDarkMode(details.tabId, details.url);
  });
}

// ---------------------------------------------------------------------------
// Roteamento central de mensagens (popup/options/content -> background)
// ---------------------------------------------------------------------------
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.scope !== "gb-background") return false;

  (async () => {
    try {
      switch (message.action) {
        case "get-state": {
          sendResponse({ ok: true, data: await getState() });
          break;
        }
        case "set-tab-volume": {
          const tabId = message.tabId ?? sender?.tab?.id;
          if (!tabId) throw new Error("Não foi possível determinar a aba de origem.");
          await setTabVolume(tabId, message.percent);
          sendResponse({ ok: true });
          break;
        }
        case "adjust-tab-volume": {
          // Content scripts (ex.: o FAB de atalho) não têm acesso à API
          // chrome.tabs, então quando a mensagem não traz tabId explícito,
          // usamos a aba de origem da própria mensagem (sender.tab).
          const tabId = message.tabId ?? sender?.tab?.id;
          if (!tabId) throw new Error("Não foi possível determinar a aba de origem.");
          await adjustTabVolume(tabId, message.delta);
          sendResponse({ ok: true });
          break;
        }
        case "notify": {
          notify(message.title || "GBDev Extension", message.body || "");
          sendResponse({ ok: true });
          break;
        }
        case "log": {
          const entry = await addLog(message.level || "info", message.message, message.source);
          sendResponse({ ok: true, entry });
          break;
        }
        case "apply-action-behavior": {
          await applyActionClickBehavior();
          sendResponse({ ok: true });
          break;
        }
        case "check-updates-now": {
          // Checagem manual: ignora o toggle "autoCheckUpdates" (o usuário
          // pediu explicitamente), mas ainda exige uma URL de feed configurada.
          const settings = await getSlice("settings");
          if (!settings.updateFeedUrl) {
            sendResponse({ ok: false, error: "Configure a URL do feed de atualização em Configurações antes de verificar." });
            break;
          }
          const result = await runUpdateCheck();
          await applyUpdateIndicators();
          sendResponse({ ok: true, result, state: await getUpdateState() });
          break;
        }
        case "dismiss-update": {
          const updates = await getSlice("updates");
          await updateSlice("updates", { dismissedVersion: updates.latestVersion });
          await chrome.action.setBadgeText({ text: "" });
          sendResponse({ ok: true });
          break;
        }
        default:
          sendResponse({ ok: false, error: `Ação desconhecida: ${message.action}` });
      }
    } catch (err) {
      await addLog("error", String(err?.message || err), "background");
      sendResponse({ ok: false, error: String(err?.message || err) });
    }
  })();

  return true; // mantém o canal aberto para resposta assíncrona
});

// ---------------------------------------------------------------------------
// Alarme periódico leve (mantém o SW "vivo" de forma correta e permite
// futuras rotinas, ex.: checar atualizações de forma programada)
// ---------------------------------------------------------------------------
chrome.alarms.create("gb-heartbeat", { periodInMinutes: 30 });
chrome.alarms.create("gb-update-check", { periodInMinutes: 720 }); // a cada 12h

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "gb-heartbeat") {
    // Reservado para checagens periódicas leves (ex.: expiração de sessão VPN).
  }

  if (alarm.name === "gb-update-check") {
    await performAutomaticUpdateCheck();
  }
});
