/**
 * GBDev Extension v2 — workers/ffmpeg-worker.js
 * Web Worker dedicado à conversão de mídia local via FFmpeg (WebAssembly).
 * Rodar em um Worker mantém a UI (popup/dashboard) fluida durante conversões
 * pesadas — sem travar a thread principal.
 *
 * Os arquivos ffmpeg-core.js / ffmpeg-core.wasm / ffmpeg.js foram
 * vendorizados localmente em workers/ffmpeg-vendor/ (pacotes oficiais
 * @ffmpeg/core e @ffmpeg/ffmpeg), garantindo conversão 100% offline —
 * nenhum arquivo do usuário é enviado para qualquer servidor.
 */

/* global importScripts, FFmpegWASM */
// Observação: o chunk "814.ffmpeg.js" (worker interno criado pelo próprio
// ffmpeg.js) fica em workers/814.ffmpeg.js (e não em ffmpeg-vendor/),
// porque o bundle calcula esse caminho com base na localização deste
// arquivo (workers/ffmpeg-worker.js), e não da pasta onde foi importado.
// Não mover esse arquivo sem também ajustar essa referência.
importScripts("./ffmpeg-vendor/ffmpeg.js");

let ffmpeg = null;
let loaded = false;

async function ensureLoaded() {
  if (loaded) return;
  ffmpeg = new FFmpegWASM.FFmpeg();

  ffmpeg.on("log", ({ message }) => {
    postMessage({ type: "log", message });
  });

  ffmpeg.on("progress", ({ progress, time }) => {
    postMessage({ type: "progress", progress, time });
  });

  const coreURL = new URL("./ffmpeg-vendor/ffmpeg-core.js", location.href).toString();
  const wasmURL = new URL("./ffmpeg-vendor/ffmpeg-core.wasm", location.href).toString();

  await ffmpeg.load({ coreURL, wasmURL });
  loaded = true;
  postMessage({ type: "ready" });
}

/**
 * Executa uma conversão. Mensagem esperada:
 * { type: "convert", jobId, fileName, outputName, fileBuffer, args }
 * `args` são os argumentos de linha de comando do FFmpeg (sem o binário),
 * ex.: ["-i", "input.mp4", "-vn", "-b:a", "192k", "output.mp3"]
 */
self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg) return;

  try {
    if (msg.type === "init") {
      await ensureLoaded();
      return;
    }

    if (msg.type === "convert") {
      await ensureLoaded();
      const { jobId, fileName, outputName, fileBuffer, args } = msg;

      await ffmpeg.writeFile(fileName, new Uint8Array(fileBuffer));
      await ffmpeg.exec(args);
      const data = await ffmpeg.readFile(outputName);

      // Limpeza do filesystem virtual do FFmpeg para não acumular memória
      try { await ffmpeg.deleteFile(fileName); } catch { /* noop */ }
      try { await ffmpeg.deleteFile(outputName); } catch { /* noop */ }

      postMessage(
        { type: "done", jobId, outputName, data: data.buffer },
        [data.buffer]
      );
    }

    if (msg.type === "cancel") {
      // ffmpeg.wasm (single-thread core) não suporta abortar um exec() em
      // andamento com segurança; sinalizamos ao chamador para tratamento na UI.
      postMessage({ type: "cancel-ack", jobId: msg.jobId });
    }
  } catch (err) {
    postMessage({ type: "error", jobId: msg.jobId, error: String(err?.message || err) });
  }
};
