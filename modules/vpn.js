/**
 * GBDev Extension v2 — modules/vpn.js
 *
 * TRANSPARÊNCIA IMPORTANTE:
 * Não existe uma "VPN universal" que uma extensão de navegador possa ligar
 * sozinha — isso sempre depende de um provedor real (com servidores,
 * autenticação e, normalmente, assinatura paga) expondo uma API ou SDK
 * oficial. Este módulo é a camada de integração pronta para ser conectada
 * a esse provedor; até lá, ele opera em modo "não configurado" e deixa
 * isso explícito na interface, em vez de simular uma conexão falsa.
 *
 * Para ativar de verdade:
 *   1. Contrate/obtenha credenciais de um provedor com API pública
 *      (ex.: um serviço de VPN business-to-business com REST API).
 *   2. Implemente as 4 funções abaixo chamando os endpoints reais desse
 *      provedor (proxy config via chrome.proxy, ou app companion nativo
 *      via Native Messaging, dependendo do que o provedor oferecer).
 *   3. Marque providerConfigured/providerName em Configurações.
 */

import { getSlice, updateSlice } from "../utils/storage.js";

export async function getVpnStatus() {
  return getSlice("vpn");
}

export async function configureProvider(providerName, credentials) {
  // `credentials` nunca deve ser gravado em texto puro em produção real;
  // aqui apenas fica marcado que existe uma configuração pendente de
  // implementação real de rede (fora do escopo possível de uma extensão
  // isolada, sem SDK oficial do provedor).
  await updateSlice("vpn", { providerConfigured: true, providerName });
  return getSlice("vpn");
}

export async function connect() {
  const vpn = await getSlice("vpn");
  if (!vpn.providerConfigured) {
    throw new Error(
      "Nenhum provedor de VPN configurado. Configure um provedor compatível em Configurações antes de conectar."
    );
  }
  // Ponto de extensão: chamar aqui o SDK/API real do provedor configurado.
  throw new Error(
    "Integração de rede com o provedor ainda não implementada. Este módulo está pronto para receber o SDK/API oficial do provedor escolhido."
  );
}

export async function disconnect() {
  await updateSlice("vpn", { connected: false, lastServer: null });
  return getSlice("vpn");
}

/** Lista de "capacidades" exibidas na UI — todas dependem do provedor real */
export const VPN_UI_FIELDS = [
  "ip", "latency", "speed", "connectedSince", "dataUsage",
  "favorites", "serverSearch", "status", "autoReconnect",
];
