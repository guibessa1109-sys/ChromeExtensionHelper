/**
 * GBDev Extension v2 — modules/ai.js
 * NOVO (v2.0.0): Assistente IA integrado ao Dashboard.
 *
 * Orquestra a configuração do provedor (armazenada em storage) e expõe
 * ações de alto nível para a UI: enviar mensagem no chat, resumir a
 * página atual, e limpar/gerenciar o histórico de conversa.
 */

import { getSlice, updateSlice } from "../utils/storage.js";
import { sendPrompt, AI_PROVIDERS } from "../api/ai-providers.js";
import { uid } from "../utils/utils.js";

export { AI_PROVIDERS };

export async function getAiConfig() {
  return getSlice("ai");
}

export async function saveAiConfig(partial) {
  return updateSlice("ai", partial);
}

/**
 * NOVO (v2.2.0) — "Modelo de IA predefinido".
 *
 * Transparência técnica: não é possível embutir um modelo de IA real e
 * funcional dentro de uma extensão de navegador sem alguma chave de API —
 * não existe LLM útil o bastante para tarefas escolares/complexas que rode
 * 100% local no navegador com qualidade aceitável (os modelos que rodam via
 * WebGPU/WASM hoje são muito menores e bem mais fracos que os de nuvem).
 * Também não é seguro embutir uma chave paga fixa no código-fonte da
 * extensão: qualquer pessoa pode abrir o pacote e extrair a chave.
 *
 * O caminho real e honesto: pré-configurar o provedor com a melhor opção
 * gratuita disponível (OpenRouter tem modelos com camada 100% grátis) e
 * deixar só a chave (gratuita, gerada pelo próprio usuário em ~1 minuto)
 * por conta do usuário. Esta função aplica esse preset de um clique.
 */
export async function applyFreeDefaultPreset() {
  const FREE_MODEL = "meta-llama/llama-3.1-8b-instruct:free";
  await updateSlice("ai", {
    providerId: "openrouter",
    model: FREE_MODEL,
    temperature: 0.6,
    maxTokens: 1024,
    systemPromptPreset: "study", // ver DEFAULT_SYSTEM_PROMPTS abaixo
  });
  return { providerId: "openrouter", model: FREE_MODEL };
}

/** Prompts de sistema pré-definidos — o padrão agora é voltado a estudos e resolução de problemas */
export const DEFAULT_SYSTEM_PROMPTS = {
  general:
    "Você é um assistente útil integrado a uma extensão de navegador chamada GBDev Extension. Responda em português do Brasil, de forma objetiva e amigável.",
  study:
    "Você é um assistente de estudos e resolução de problemas integrado à GBDev Extension, pensado para o dia a dia escolar/acadêmico e para problemas mais complexos (exercícios, dúvidas de programação, redação, organização de estudo). " +
    "Responda sempre em português do Brasil. Seja direto e objetivo, mas explique o raciocínio passo a passo quando o problema for complexo — o objetivo é ajudar a pessoa a entender e aprender, não só entregar a resposta pronta. " +
    "Quando fizer sentido, aponte fontes de estudo, analogias e formas de verificar se a resposta está certa.",
};

/** Envia uma mensagem do usuário, mantendo o histórico da conversa atual como contexto */
export async function sendChatMessage(userText) {
  const ai = await getSlice("ai");
  if (!ai.providerId) throw new Error("Escolha um provedor de IA nas Configurações de IA antes de conversar.");

  const history = ai.history || [];
  const systemPrompt = DEFAULT_SYSTEM_PROMPTS[ai.systemPromptPreset || "study"] || DEFAULT_SYSTEM_PROMPTS.study;
  const messages = [
    { role: "system", content: systemPrompt },
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: userText },
  ];

  const userEntry = { id: uid("msg"), role: "user", content: userText, ts: Date.now() };
  const updatedHistory = [...history, userEntry];
  await updateSlice("ai", { history: updatedHistory.slice(-40) });

  const replyText = await sendPrompt({
    providerId: ai.providerId,
    apiKey: ai.apiKey,
    model: ai.model,
    customEndpoint: ai.customEndpoint,
    messages,
    options: { temperature: ai.temperature ?? 0.7, maxTokens: ai.maxTokens ?? 1024 },
  });

  const assistantEntry = { id: uid("msg"), role: "assistant", content: replyText, ts: Date.now() };
  const finalHistory = [...updatedHistory, assistantEntry].slice(-40);
  await updateSlice("ai", { history: finalHistory });

  return assistantEntry;
}

/** Pede à IA para resumir o texto visível da aba ativa (via content script) */
export async function summarizeActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("Nenhuma aba ativa encontrada.");
  if (!tab.url || tab.url.startsWith("chrome://") || tab.url.startsWith("chrome-extension://")) {
    throw new Error("Não é possível ler o conteúdo de páginas internas do navegador.");
  }

  const [{ result: pageText } = {}] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => document.body?.innerText?.slice(0, 12000) || "",
  });

  if (!pageText || pageText.trim().length < 40) {
    throw new Error("Não foi possível extrair texto suficiente desta página para resumir.");
  }

  const prompt = `Resuma o conteúdo a seguir em português, em até 6 tópicos objetivos:\n\n${pageText}`;
  return sendChatMessage(prompt);
}

export async function clearAiHistory() {
  await updateSlice("ai", { history: [] });
}
