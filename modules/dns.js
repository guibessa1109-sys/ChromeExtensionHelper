/**
 * GBDev Extension v2 — modules/dns.js
 *
 * TRANSPARÊNCIA IMPORTANTE:
 * A API de extensões do Chrome não expõe nenhum método para alterar o
 * DNS do sistema operacional ou do navegador. O DNS-over-HTTPS (DoH) do
 * Chrome só pode ser configurado pelo próprio usuário em
 * chrome://settings/security. Este módulo, portanto, funciona como um
 * painel de apoio: testa a latência de resposta de provedores conhecidos
 * (via fetch a endpoints públicos de cada um) e leva o usuário direto à
 * tela nativa de configuração — sem prometer algo que a extensão não
 * pode tecnicamente cumprir.
 */

import { updateSlice } from "../utils/storage.js";

export const DNS_PROVIDERS = [
  { id: "cloudflare", name: "Cloudflare (1.1.1.1)", testUrl: "https://cloudflare-dns.com/dns-query?name=example.com&type=A", accept: "application/dns-json" },
  { id: "google", name: "Google Public DNS", testUrl: "https://dns.google/resolve?name=example.com&type=A" },
  { id: "quad9", name: "Quad9", testUrl: "https://dns.quad9.net:5053/dns-query?name=example.com&type=A", accept: "application/dns-json" },
  { id: "opendns", name: "OpenDNS", testUrl: "https://doh.opendns.com/dns-query?name=example.com&type=A", accept: "application/dns-json" },
  { id: "nextdns", name: "NextDNS", testUrl: "https://dns.nextdns.io/dns-query?name=example.com&type=A", accept: "application/dns-json" },
];

/** Mede a latência aproximada (round-trip) de uma requisição DoH ao provedor */
export async function testProviderLatency(provider) {
  const start = performance.now();
  try {
    await fetch(provider.testUrl, {
      headers: provider.accept ? { Accept: provider.accept } : {},
      cache: "no-store",
    });
    const latencyMs = Math.round(performance.now() - start);
    await recordResult(provider.id, latencyMs);
    return { ok: true, latencyMs };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

export async function testAllProviders() {
  const results = {};
  for (const provider of DNS_PROVIDERS) {
    results[provider.id] = await testProviderLatency(provider);
  }
  return results;
}

async function recordResult(providerId, latencyMs) {
  await updateSlice("dns", {
    lastTestedProvider: providerId,
    lastResults: { [providerId]: { latencyMs, testedAt: new Date().toISOString() } },
  });
}

/** Abre a tela nativa do Chrome onde o DNS-over-HTTPS é de fato configurado */
export function openNativeDnsSettings() {
  chrome.tabs.create({ url: "chrome://settings/security" });
}
