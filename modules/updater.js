/**
 * GBDev Extension v2 — modules/updater.js
 * NOVO (v2.1.1): orquestração central do sistema de verificação de
 * atualizações. Usado tanto pelo background (checagem automática +
 * notificação + badge no ícone) quanto pelo Dashboard (checagem manual
 * e exibição do status).
 *
 * IMPORTANTE — limite técnico honesto: o Chrome só faz atualização
 * *silenciosa e automática* de extensões instaladas pela Chrome Web
 * Store (ou via política empresarial com pacote .crx assinado). Uma
 * extensão carregada como pasta descompactada ("Carregar sem
 * compactação") NUNCA é atualizada sozinha pelo navegador — não existe
 * API pública para isso, por design de segurança do próprio Chrome.
 *
 * O que este módulo faz, então, é o que é tecnicamente possível e
 * honesto: verifica um feed JSON público (controlado por quem distribui
 * a extensão), compara a versão, e — se houver uma mais nova — avisa
 * ativamente o usuário (notificação do sistema + selo no ícone + banner
 * no Dashboard/popup) com um link direto para baixar a pasta atualizada
 * e instruções de como substituí-la em "chrome://extensions".
 */

import { getSlice, updateSlice } from "../utils/storage.js";
import { checkForUpdates } from "../api/api.js";
import { checkLocalUpdateFile } from "./localUpdateFile.js";

/** Executa a checagem contra o feed configurado e persiste o resultado */
export async function runUpdateCheck() {
  const settings = await getSlice("settings");
  const feedUrl = settings.updateFeedUrl;

  if (!feedUrl) {
    await updateSlice("updates", { lastCheckedAt: new Date().toISOString() });
    return { available: false, reason: "Nenhuma URL de feed de atualização configurada." };
  }

  const result = await checkForUpdates(feedUrl);

  await updateSlice("updates", {
    lastCheckedAt: new Date().toISOString(),
    available: !!result.available,
    latestVersion: result.latest || null,
    notes: result.notes || "",
    downloadUrl: result.url || "",
  });

  return result;
}

/**
 * NOVO (v2.2.0) — Executa a checagem contra o arquivo update.json LOCAL
 * previamente selecionado pelo usuário (ver modules/localUpdateFile.js).
 * Só funciona a partir de uma página da extensão (Dashboard/Popup), nunca
 * do service worker, porque a File System Access API depende de contexto
 * de documento + gesto do usuário para permissões.
 */
export async function runLocalUpdateCheck() {
  const result = await checkLocalUpdateFile();

  await updateSlice("updates", {
    lastCheckedAt: result.checkedAt,
    available: !!result.available,
    latestVersion: result.latest || null,
    notes: result.notes || "",
    downloadUrl: result.url || "",
    lastSource: "local-file",
  });

  return result;
}

/** Retorna o estado de atualização já salvo (sem fazer nova requisição de rede) */
export async function getUpdateState() {
  return getSlice("updates");
}

/** Marca a versão atualmente disponível como "dispensada" (não notifica de novo até sair uma versão mais nova ainda) */
export async function dismissCurrentUpdate() {
  const updates = await getSlice("updates");
  await updateSlice("updates", { dismissedVersion: updates.latestVersion });
}

/** true se existe atualização disponível E o usuário ainda não dispensou essa versão específica */
export async function shouldNotifyUser() {
  const updates = await getSlice("updates");
  if (!updates.available || !updates.latestVersion) return false;
  return updates.dismissedVersion !== updates.latestVersion;
}
