/**
 * GBDev Extension v2 — api/api.js
 * Camada fina para chamadas de rede externas (hoje: apenas verificação
 * de versão/atualizações). Mantida isolada para que qualquer chamada de
 * rede da extensão passe por um único ponto auditável.
 */

/**
 * Verifica se há uma versão mais nova publicada, comparando com a
 * versão atual do manifest. `updateFeedUrl` deve apontar para um JSON
 * público controlado pelo desenvolvedor, no formato:
 *   { "version": "1.1.0", "notes": "...", "url": "https://..." }
 */
export async function checkForUpdates(updateFeedUrl) {
  if (!updateFeedUrl) {
    return { available: false, reason: "Nenhuma URL de feed de atualização configurada." };
  }
  try {
    const res = await fetch(updateFeedUrl, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const current = chrome.runtime.getManifest().version;
    const available = compareSemver(data.version, current) > 0;
    return { available, latest: data.version, current, notes: data.notes, url: data.url };
  } catch (err) {
    return { available: false, error: String(err?.message || err) };
  }
}

/** Comparação semver simples: retorna 1 se a > b, -1 se a < b, 0 se igual */
function compareSemver(a, b) {
  const pa = String(a).split(".").map(Number);
  const pb = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}
