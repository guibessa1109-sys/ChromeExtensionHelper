/**
 * GBDev Extension v2 — storage.js
 * Camada única de acesso ao chrome.storage.local, com schema padrão,
 * versionamento simples para migrações futuras e helpers de log/backup.
 *
 * Toda a extensão deve ler/gravar estado através deste módulo,
 * nunca chamando chrome.storage diretamente — isso mantém o formato
 * dos dados consistente e facilita backup/restauração/migração.
 */

export const STORAGE_VERSION = 1;

export const DEFAULT_STATE = {
  _schemaVersion: STORAGE_VERSION,

  settings: {
    theme: "githubDark",       // "githubDark" | "vscode1984" | "light"
    language: "pt_BR",          // "pt_BR" | "en"
    highContrast: false,
    notificationsEnabled: true,
    telemetryEnabled: false,
    openDashboardOnClick: false, // se true, clicar no ícone abre o Dashboard em vez do popup
    autoCheckUpdates: false,     // verificação periódica de atualização (requer updateFeedUrl)
    updateFeedUrl: "",           // URL de um JSON público { version, notes, url } — vazio = desativado
    confirmBeforeReset: true,    // pedir confirmação antes de restaurar padrões de fábrica
  },

  volume: {
    globalBoost: 100,           // 0–300 (%)
    perTab: {},                 // { [tabId]: { boost, bass, treble, limiter } }
    limiterEnabled: true,
  },

  converter: {
    defaultFormat: "mp3",
    defaultBitrate: 192,
    outputFolderHint: "Downloads/GBDev",
    history: [],                // { id, fileName, from, to, date, sizeBefore, sizeAfter }
    favorites: [],
  },

  vpn: {
    providerConfigured: false,
    providerName: null,
    connected: false,
    lastServer: null,
  },

  dns: {
    lastTestedProvider: null,
    lastResults: {},            // { [providerId]: { latencyMs, testedAt } }
  },

  screenshots: {
    history: [],                // { id, title, url, date, thumbnail }
    defaultFormat: "png",       // "png" | "jpeg"
  },

  darkMode: {
    enabledOrigins: [],         // hostnames onde o modo escuro deve ser reaplicado automaticamente
    brightness: 90,             // 60–100 (%)
    contrast: 100,              // 80–120 (%)
    autoApplyDefault: false,    // se true, novas abas já começam com modo escuro (opt-in explícito)
    autoDetectLight: false,     // v2.2.0: detecta páginas com tema claro e liga o Modo Escuro Universal sozinho
    autoDetectExcluded: [],     // hostnames onde o usuário desligou manualmente (não reaplicar via autoDetectLight)
  },

  ai: {
    providerId: "",             // "openrouter" | "openai" | "gemini" | "anthropic" | "kimi" | "custom"
    apiKey: "",                 // fica salva apenas localmente — nunca sai daqui, exceto para o provedor
    model: "",                  // vazio = usa o modelo padrão do provedor escolhido
    customEndpoint: "",         // usado apenas quando providerId === "custom"
    temperature: 0.7,
    maxTokens: 1024,
    systemPromptPreset: "study", // v2.2.0: "study" (foco em estudos/problemas complexos) | "general"
    history: [],                // { id, role, content, ts } — até 40 mensagens recentes
  },

  updates: {
    lastCheckedAt: null,        // ISO string da última verificação (manual ou automática)
    available: false,           // true quando lastLatestVersion > versão instalada
    latestVersion: null,
    notes: "",
    downloadUrl: "",
    dismissedVersion: null,     // versão para a qual o usuário já dispensou o banner/badge
    notifiedVersion: null,      // versão para a qual já foi enviada uma notificação do sistema (evita repetir a cada checagem periódica)
  },

  logs: [],                     // { id, level, message, source, timestamp }
};

/** Faz merge raso + profundo de 1 nível (suficiente para nosso schema) */
function deepMerge(base, override) {
  const out = { ...base };
  for (const key of Object.keys(override || {})) {
    if (
      typeof override[key] === "object" &&
      override[key] !== null &&
      !Array.isArray(override[key]) &&
      typeof base[key] === "object"
    ) {
      out[key] = deepMerge(base[key], override[key]);
    } else {
      out[key] = override[key];
    }
  }
  return out;
}

/** Lê o estado completo, aplicando defaults para chaves ausentes (migração leve) */
export async function getState() {
  const data = await chrome.storage.local.get(null);
  if (!data || Object.keys(data).length === 0) {
    await chrome.storage.local.set(DEFAULT_STATE);
    return structuredClone(DEFAULT_STATE);
  }
  return deepMerge(DEFAULT_STATE, data);
}

/** Lê apenas uma "fatia" nomeada do estado (ex: getSlice('settings')) */
export async function getSlice(sliceName) {
  const state = await getState();
  return state[sliceName];
}

/** Atualiza uma fatia do estado fazendo merge com o valor atual */
export async function updateSlice(sliceName, partialValue) {
  const state = await getState();
  const merged = deepMerge({ [sliceName]: state[sliceName] }, { [sliceName]: partialValue })[sliceName];
  await chrome.storage.local.set({ [sliceName]: merged });
  return merged;
}

/** Sobrescreve totalmente uma fatia (uso cuidadoso — ex: restaurar backup) */
export async function setSlice(sliceName, value) {
  await chrome.storage.local.set({ [sliceName]: value });
  return value;
}

/** Restaura tudo para os valores padrão de fábrica */
export async function resetAll() {
  await chrome.storage.local.clear();
  await chrome.storage.local.set(DEFAULT_STATE);
  return structuredClone(DEFAULT_STATE);
}

/** Exporta todo o estado como JSON (para backup) */
export async function exportBackup() {
  const state = await getState();
  return JSON.stringify(state, null, 2);
}

/** Importa um backup JSON previamente exportado, validando a versão do schema */
export async function importBackup(jsonString) {
  let parsed;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    throw new Error("Arquivo de backup inválido: JSON malformado.");
  }
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("Arquivo de backup inválido: estrutura inesperada.");
  }
  const merged = deepMerge(DEFAULT_STATE, parsed);
  merged._schemaVersion = STORAGE_VERSION;
  await chrome.storage.local.clear();
  await chrome.storage.local.set(merged);
  return merged;
}

/** Adiciona uma entrada de log persistente (usada pelo módulo "Logs") */
export async function addLog(level, message, source = "geral") {
  const logs = (await getSlice("logs")) || [];
  const entry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    level,               // "info" | "warn" | "error"
    message,
    source,
    timestamp: new Date().toISOString(),
  };
  const updated = [entry, ...logs].slice(0, 500); // limite para não crescer indefinidamente
  await setSlice("logs", updated);
  return entry;
}

export async function clearLogs() {
  await setSlice("logs", []);
}
