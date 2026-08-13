/**
 * GBDev Extension v2 — modules/localUpdateFile.js
 * NOVO (v2.2.0): verificação de atualização a partir de um arquivo
 * update.json LOCAL no dispositivo (ex.: um `update.json` que você mesmo
 * gera e guarda em Downloads, num pen drive, numa pasta sincronizada etc.),
 * como alternativa/complemento ao feed por URL que já existia.
 *
 * TRANSPARÊNCIA TÉCNICA IMPORTANTE (leia antes de usar):
 * Não existe, em nenhuma extensão de Chrome, uma API que dê acesso "livre"
 * e silencioso a qualquer caminho do sistema de arquivos (tipo
 * `C:/Users/Fulano/update.json` digitado à mão, ou uma pasta do Android).
 * Isso é bloqueado por design de segurança do próprio navegador — nenhuma
 * extensão, de nenhum fabricante, consegue contornar isso.
 *
 * O que EXISTE e É REAL é a File System Access API:
 *  - O usuário escolhe explicitamente um arquivo num seletor nativo do SO
 *    (chrome.showOpenFilePicker), uma única vez.
 *  - A extensão guarda essa referência (um FileSystemFileHandle) no
 *    IndexedDB da própria extensão.
 *  - A permissão concedida é PERSISTENTE (não pede de novo a cada consulta,
 *    diferente de uma página web comum) — então dá pra checar esse arquivo
 *    de novo mais tarde sem novo diálogo, enquanto a permissão não for
 *    revogada em chrome://settings/content/all ou o arquivo for movido.
 *  - Isso só funciona em contexto de PÁGINA da extensão (Dashboard/Popup),
 *    nunca dentro do Service Worker isolado — por isso a checagem "local"
 *    roda quando você abre o Dashboard, não em background 24/7.
 *
 * Sobre Android: extensões de Chrome (Manifest V3) simplesmente NÃO RODAM
 * no Chrome para Android — o Google não oferece essa API na versão mobile
 * do navegador. Um caminho como "/storage/emulated/0/Downloads/update.json"
 * não é alcançável por esta extensão em nenhuma circunstância, porque a
 * extensão nunca chega a existir nesse ambiente. Isso não é uma limitação
 * de implementação — é a plataforma.
 */

const DB_NAME = "gbdev-update-file";
const STORE_NAME = "handles";
const HANDLE_KEY = "updateJsonHandle";

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE_NAME);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** true se o navegador suporta a File System Access API (Chrome 99+ em páginas de extensão) */
export function isLocalFileApiSupported() {
  return typeof window !== "undefined" && "showOpenFilePicker" in window;
}

/**
 * Abre o seletor nativo para o usuário escolher o arquivo update.json.
 * Precisa ser chamado a partir de um clique de botão (gesto do usuário) —
 * é uma exigência de segurança do navegador, não desta extensão.
 */
export async function pickUpdateJsonFile() {
  if (!isLocalFileApiSupported()) {
    throw new Error(
      "Este navegador/contexto não suporta a File System Access API. Atualize o Chrome para a versão mais recente."
    );
  }
  const [handle] = await window.showOpenFilePicker({
    types: [{ description: "Arquivo de atualização", accept: { "application/json": [".json"] } }],
    excludeAcceptAllOption: false,
    multiple: false,
  });
  await idbSet(HANDLE_KEY, handle);
  return handle;
}

/** Recupera o handle salvo anteriormente (ou null se o usuário nunca escolheu um arquivo) */
export async function getStoredHandle() {
  return idbGet(HANDLE_KEY);
}

/** Remove a referência ao arquivo local configurado */
export async function clearStoredHandle() {
  await idbSet(HANDLE_KEY, null);
}

/**
 * Garante que a extensão tem permissão de leitura para o handle salvo.
 * Se a permissão já foi concedida antes, isso resolve sem nenhum diálogo
 * (permissão persistente de extensão). Se nunca foi concedida ou foi
 * revogada, PRECISA ser chamado a partir de um gesto do usuário (clique),
 * pois vai abrir um prompt de confirmação do navegador.
 */
async function ensureReadPermission(handle) {
  const opts = { mode: "read" };
  if ((await handle.queryPermission(opts)) === "granted") return true;
  const result = await handle.requestPermission(opts);
  return result === "granted";
}

/**
 * Lê e valida o update.json local salvo, retornando o mesmo formato usado
 * pelo feed por URL: { available, latest, notes, url }.
 */
export async function checkLocalUpdateFile() {
  const handle = await getStoredHandle();
  if (!handle) {
    throw new Error("Nenhum arquivo local de atualização foi selecionado ainda.");
  }

  const hasPermission = await ensureReadPermission(handle);
  if (!hasPermission) {
    throw new Error("Permissão de leitura negada para o arquivo selecionado.");
  }

  const file = await handle.getFile();
  const text = await file.text();

  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("O arquivo selecionado não é um JSON válido.");
  }

  if (!json.version) {
    throw new Error('O arquivo precisa conter pelo menos o campo "version".');
  }

  const currentVersion = chrome.runtime.getManifest().version;
  const available = compareVersions(json.version, currentVersion) > 0;

  return {
    available,
    latest: json.version,
    notes: json.notes || "",
    url: json.url || "",
    source: "local-file",
    fileName: file.name,
    checkedAt: new Date().toISOString(),
  };
}

/** Compara duas versões semver simples (a > b => 1, a < b => -1, iguais => 0) */
function compareVersions(a, b) {
  const pa = String(a).split(".").map(Number);
  const pb = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na !== nb) return na > nb ? 1 : -1;
  }
  return 0;
}

/**
 * Gera a estrutura completa de um update.json a partir dos dados
 * informados na UI e devolve como string formatada (pretty-print).
 */
export function buildUpdateJson({ version, notes, url, minChromeVersion }) {
  const payload = {
    version,
    notes: notes || "",
    url: url || "",
    minChromeVersion: minChromeVersion || "116",
    generatedAt: new Date().toISOString(),
    generatedBy: "GBDev Extension v2 — Dashboard > Atualizações",
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Abre o seletor "Salvar como" para o usuário escolher onde gravar o
 * update.json gerado (ex.: dentro de Downloads, num pen drive, na pasta
 * do projeto etc.) — é o equivalente real e seguro de "escrever no
 * dispositivo do usuário": ele escolhe o destino, nós escrevemos o
 * conteúdo, sem acesso oculto a mais nada além daquele arquivo.
 */
export async function saveUpdateJsonFile(jsonString, suggestedName = "update.json") {
  if (!("showSaveFilePicker" in window)) {
    // Fallback universal (inclui navegadores sem suporte à API nova):
    // baixa o arquivo via <a download>, que cai na pasta padrão de
    // Downloads do usuário.
    const blob = new Blob([jsonString], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = suggestedName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return { method: "download" };
  }

  const handle = await window.showSaveFilePicker({
    suggestedName,
    types: [{ description: "Arquivo de atualização", accept: { "application/json": [".json"] } }],
  });
  const writable = await handle.createWritable();
  await writable.write(jsonString);
  await writable.close();
  return { method: "file-system-access", handle };
}
