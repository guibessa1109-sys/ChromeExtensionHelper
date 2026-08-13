/**
 * GBDev Extension v2 — api/ai-providers.js
 * NOVO (v2.0.0): camada de adaptadores para múltiplos provedores de IA.
 *
 * Modelo "BYOK" (Bring Your Own Key): o usuário informa sua própria chave
 * de API de um provedor com camada gratuita/testável (OpenRouter, Google
 * Gemini, OpenAI, Anthropic Claude, Moonshot Kimi, ou qualquer endpoint
 * compatível com o formato OpenAI). A extensão NUNCA envia essa chave
 * para nenhum servidor da GBDev — ela fica salva apenas localmente
 * (chrome.storage.local) e é usada exclusivamente para chamar, direto do
 * seu navegador, a API oficial do provedor escolhido.
 *
 * Cada provedor implementa a mesma interface:
 *   buildRequest(apiKey, model, messages, options) -> { url, init }
 *   parseResponse(json) -> string (texto da resposta)
 */

function openAiCompatible(baseUrl, extraHeaders = {}) {
  return {
    buildRequest(apiKey, model, messages, options = {}) {
      return {
        url: baseUrl,
        init: {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
            ...extraHeaders,
          },
          body: JSON.stringify({
            model,
            messages,
            temperature: options.temperature ?? 0.7,
            max_tokens: options.maxTokens ?? 1024,
          }),
        },
      };
    },
    parseResponse(json) {
      const text = json?.choices?.[0]?.message?.content;
      if (!text) throw new Error(json?.error?.message || "Resposta vazia ou inesperada do provedor.");
      return text;
    },
  };
}

export const AI_PROVIDERS = {
  openrouter: {
    label: "OpenRouter (vários modelos, opções gratuitas)",
    defaultModel: "meta-llama/llama-3.1-8b-instruct:free",
    helpUrl: "https://openrouter.ai/keys",
    ...openAiCompatible("https://openrouter.ai/api/v1/chat/completions", {
      "HTTP-Referer": "https://gbdev.extension",
      "X-Title": "GBDev Extension v2",
    }),
  },

  openai: {
    label: "OpenAI (ChatGPT)",
    defaultModel: "gpt-4o-mini",
    helpUrl: "https://platform.openai.com/api-keys",
    ...openAiCompatible("https://api.openai.com/v1/chat/completions"),
  },

  kimi: {
    label: "Moonshot Kimi (compatível com OpenAI)",
    defaultModel: "moonshot-v1-8k",
    helpUrl: "https://platform.moonshot.cn/console/api-keys",
    ...openAiCompatible("https://api.moonshot.cn/v1/chat/completions"),
  },

  gemini: {
    label: "Google Gemini",
    defaultModel: "gemini-1.5-flash",
    helpUrl: "https://aistudio.google.com/app/apikey",
    buildRequest(apiKey, model, messages) {
      // A API do Gemini não usa o formato "messages" da OpenAI — precisa
      // converter para "contents", concatenando mensagens de sistema ao
      // início da primeira mensagem do usuário (Gemini não tem role
      // "system" nativo neste endpoint simples).
      const systemMsgs = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
      const turns = messages.filter((m) => m.role !== "system");
      const contents = turns.map((m, i) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: i === 0 && systemMsgs ? `${systemMsgs}\n\n${m.content}` : m.content }],
      }));
      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        init: {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents }),
        },
      };
    },
    parseResponse(json) {
      const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("");
      if (!text) throw new Error(json?.error?.message || "Resposta vazia ou inesperada do Gemini.");
      return text;
    },
  },

  anthropic: {
    label: "Anthropic Claude",
    defaultModel: "claude-haiku-4-5-20251001",
    helpUrl: "https://console.anthropic.com/settings/keys",
    buildRequest(apiKey, model, messages, options = {}) {
      const systemMsgs = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
      const turns = messages.filter((m) => m.role !== "system");
      return {
        url: "https://api.anthropic.com/v1/messages",
        init: {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
            // Necessário para permitir a chamada direta a partir do navegador
            // (o SDK oficial roda em servidor por padrão; aqui é BYOK client-side).
            "anthropic-dangerous-direct-browser-access": "true",
          },
          body: JSON.stringify({
            model,
            max_tokens: options.maxTokens ?? 1024,
            system: systemMsgs || undefined,
            messages: turns.map((m) => ({ role: m.role, content: m.content })),
          }),
        },
      };
    },
    parseResponse(json) {
      const text = json?.content?.map((b) => b.text).join("");
      if (!text) throw new Error(json?.error?.message || "Resposta vazia ou inesperada da Anthropic.");
      return text;
    },
  },

  custom: {
    label: "Endpoint personalizado (compatível com OpenAI)",
    defaultModel: "",
    helpUrl: null,
    // A URL real é montada dinamicamente em sendPrompt() a partir do
    // campo "Endpoint" configurado pelo usuário nas Configurações de IA.
    ...openAiCompatible("__CUSTOM__"),
  },
};

/**
 * Envia um prompt/histórico de mensagens para o provedor configurado.
 * `messages` segue o formato [{ role: "system"|"user"|"assistant", content }]
 */
export async function sendPrompt({ providerId, apiKey, model, messages, options = {}, customEndpoint }) {
  const provider = AI_PROVIDERS[providerId];
  if (!provider) throw new Error(`Provedor desconhecido: ${providerId}`);
  if (!apiKey) throw new Error("Nenhuma chave de API configurada para este provedor.");

  const resolvedModel = model || provider.defaultModel;
  let { url, init } = provider.buildRequest(apiKey, resolvedModel, messages, options);

  if (providerId === "custom") {
    if (!customEndpoint) throw new Error("Configure a URL do endpoint personalizado nas Configurações de IA.");
    url = customEndpoint;
  }

  let res;
  try {
    res = await fetch(url, init);
  } catch (err) {
    throw new Error(`Falha de rede ao contatar o provedor: ${String(err?.message || err)}`);
  }

  let json;
  try {
    json = await res.json();
  } catch {
    throw new Error(`Resposta inválida do provedor (HTTP ${res.status}).`);
  }

  if (!res.ok) {
    const providerMsg = json?.error?.message || json?.message || JSON.stringify(json).slice(0, 200);
    throw new Error(`Erro do provedor (HTTP ${res.status}): ${providerMsg}`);
  }

  return provider.parseResponse(json);
}
