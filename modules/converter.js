/**
 * GBDev Extension v2 — modules/converter.js
 * Gerencia a fila de conversão de arquivos locais e de links diretos de
 * arquivo, delegando o trabalho pesado para workers/ffmpeg-worker.js
 * (Web Worker + FFmpeg WebAssembly).
 *
 * IMPORTANTE (transparência): suporta arquivos locais do usuário E links
 * DIRETOS de arquivo de mídia (ver enqueueFromUrl). Extração de vídeo/áudio
 * a partir de páginas de plataformas de streaming (YouTube, Instagram,
 * TikTok etc.) continua bloqueada de propósito — consulte o README para
 * entender os motivos (direitos autorais e Termos de Uso das plataformas).
 */

import { uid, formatBytes } from "../utils/utils.js";
import { getSlice, updateSlice } from "../utils/storage.js";

/** Mapas de conversão suportados: extensão de entrada -> formatos de saída aceitos */
export const SUPPORTED_CONVERSIONS = {
  mp4: ["mp3", "webm", "avi", "mov"],
  avi: ["mp4", "mp3"],
  mkv: ["mp4", "mp3"],
  mov: ["mp4", "mp3"],
  webm: ["mp4", "mp3"],
  flv: ["mp4", "mp3"],
  aac: ["mp3", "wav"],
  wav: ["mp3", "flac"],
  ogg: ["mp3", "wav"],
  flac: ["mp3", "wav"],
  m4a: ["mp3", "wav"],
};

/** @typedef {{ id: string, file: File, from: string, to: string, status: "queued"|"converting"|"done"|"error"|"canceled"|"paused", progress: number, resultBlob?: Blob, error?: string }} ConversionJob */

/** @type {ConversionJob[]} */
let queue = [];
let worker = null;
let activeJobId = null;
const listeners = new Set();

function emit() {
  listeners.forEach((fn) => fn([...queue]));
}

export function onQueueChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("../workers/ffmpeg-worker.js", import.meta.url), { type: "classic" });
    worker.onmessage = handleWorkerMessage;
    worker.postMessage({ type: "init" });
  }
  return worker;
}

function handleWorkerMessage(event) {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === "progress") {
    const job = queue.find((j) => j.id === activeJobId);
    if (job) {
      job.progress = Math.min(100, Math.round((msg.progress || 0) * 100));
      emit();
    }
  }

  if (msg.type === "done") {
    const job = queue.find((j) => j.id === msg.jobId);
    if (job) {
      job.status = "done";
      job.progress = 100;
      job.resultBlob = new Blob([msg.data], { type: mimeForExt(job.to) });
      emit();
      recordHistory(job);
    }
    activeJobId = null;
    processNext();
  }

  if (msg.type === "error") {
    const job = queue.find((j) => j.id === msg.jobId);
    if (job) {
      job.status = "error";
      job.error = msg.error;
      emit();
    }
    activeJobId = null;
    processNext();
  }
}

function mimeForExt(ext) {
  const map = {
    mp3: "audio/mpeg", wav: "audio/wav", flac: "audio/flac", aac: "audio/aac",
    mp4: "video/mp4", webm: "video/webm", avi: "video/x-msvideo", mov: "video/quicktime",
  };
  return map[ext] || "application/octet-stream";
}

function buildFfmpegArgs(inputName, outputName, ext, bitrate = 192) {
  // Argumentos básicos e seguros por tipo de saída, usando o bitrate
  // escolhido pelo usuário na UI (Configurações de conversão).
  if (["mp3", "wav", "flac", "aac"].includes(ext)) {
    return ["-i", inputName, "-vn", "-b:a", `${bitrate}k`, outputName];
  }
  return ["-i", inputName, "-c:v", "libx264", "-preset", "fast", "-c:a", "aac", "-b:a", `${bitrate}k`, outputName];
}

/**
 * NOVO (v2.2.0) — conversão a partir de um LINK DIRETO de arquivo.
 *
 * Escopo deliberadamente limitado (e não é negociável): isto baixa um
 * arquivo que o servidor já entrega como arquivo de mídia bruto (Content-
 * -Type de vídeo/áudio, extensão reconhecida na URL) e joga no MESMO
 * pipeline local de conversão. Isto NÃO é um extrator de vídeos de
 * plataformas de streaming (YouTube, Instagram, TikTok, Facebook, Twitter/X,
 * Vimeo, Dailymotion, SoundCloud etc.) — essas exigem extração da URL real
 * da mídia a partir de players/JS ofuscado, o que é exatamente a técnica
 * usada por ferramentas para baixar conteúdo protegido dessas plataformas
 * violando os Termos de Uso e, em muitos casos, direitos autorais. Por
 * isso os domínios dessas plataformas são bloqueados explicitamente aqui,
 * mesmo que a extensão técnica pareça compatível.
 */
const BLOCKED_STREAMING_HOSTS = [
  "youtube.com", "youtu.be", "music.youtube.com",
  "instagram.com", "tiktok.com", "facebook.com", "fb.watch",
  "twitter.com", "x.com", "vimeo.com", "dailymotion.com",
  "soundcloud.com", "twitch.tv", "netflix.com", "spotify.com",
];

function isBlockedStreamingUrl(urlStr) {
  try {
    const host = new URL(urlStr).hostname.replace(/^www\./, "");
    return BLOCKED_STREAMING_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
  } catch {
    return true; // URL inválida — trata como bloqueada por segurança
  }
}

function extFromUrl(urlStr) {
  try {
    const pathname = new URL(urlStr).pathname;
    const match = pathname.match(/\.([a-z0-9]+)$/i);
    return match ? match[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * Baixa um arquivo a partir de um link direto e o enfileira para conversão.
 * Valida: (1) não é domínio de plataforma de streaming bloqueada; (2) a URL
 * termina numa extensão suportada; (3) o Content-Type devolvido pelo
 * servidor é de mídia (vídeo/áudio), não HTML — isso pega o caso comum de
 * alguém colar o link de uma PÁGINA em vez do arquivo de fato.
 */
export async function enqueueFromUrl(urlStr, targetFormat, bitrate = 192) {
  if (!urlStr || !/^https?:\/\//i.test(urlStr)) {
    throw new Error("Informe uma URL http(s) válida.");
  }
  if (isBlockedStreamingUrl(urlStr)) {
    throw new Error(
      "Este domínio é de uma plataforma de streaming/rede social e não é suportado — apenas links diretos de arquivo de mídia (hospedagem própria, CDN etc.) funcionam aqui."
    );
  }

  const ext = extFromUrl(urlStr);
  if (!ext || !SUPPORTED_CONVERSIONS[ext]) {
    throw new Error(`A URL precisa terminar em um formato suportado (${Object.keys(SUPPORTED_CONVERSIONS).join(", ")}).`);
  }

  let res;
  try {
    res = await fetch(urlStr);
  } catch (err) {
    throw new Error(`Falha ao baixar o arquivo: ${String(err?.message || err)}`);
  }
  if (!res.ok) throw new Error(`O servidor respondeu com erro HTTP ${res.status}.`);

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("text/html")) {
    throw new Error("O link aponta para uma página HTML, não para um arquivo de mídia direto.");
  }

  const blob = await res.blob();
  const fileName = decodeURIComponent(urlStr.split("/").pop().split("?")[0]) || `download.${ext}`;
  const file = new File([blob], fileName, { type: contentType || undefined });

  return enqueueFiles([file], targetFormat, bitrate);
}

/** Adiciona um ou mais arquivos (File objects, de input[type=file] ou drag&drop) à fila */
export function enqueueFiles(files, targetFormat, bitrate = 192) {
  const jobs = Array.from(files).map((file) => {
    const ext = file.name.split(".").pop().toLowerCase();
    return {
      id: uid("job"),
      file,
      from: ext,
      to: targetFormat,
      bitrate,
      status: "queued",
      progress: 0,
    };
  });
  queue.push(...jobs);
  emit();
  processNext();
  return jobs;
}

async function processNext() {
  if (activeJobId) return; // já processando um job (fila serial — simples e previsível)
  const next = queue.find((j) => j.status === "queued");
  if (!next) return;

  activeJobId = next.id;
  next.status = "converting";
  emit();

  const buffer = await next.file.arrayBuffer();
  const inputName = `input.${next.from}`;
  const outputName = `output.${next.to}`;
  const args = buildFfmpegArgs(inputName, outputName, next.to, next.bitrate);

  getWorker().postMessage(
    {
      type: "convert",
      jobId: next.id,
      fileName: inputName,
      outputName,
      fileBuffer: buffer,
      args,
    },
    [buffer]
  );
}

export function pauseJob(jobId) {
  const job = queue.find((j) => j.id === jobId);
  if (job && job.status === "queued") {
    job.status = "paused";
    emit();
  }
}

export function resumeJob(jobId) {
  const job = queue.find((j) => j.id === jobId);
  if (job && job.status === "paused") {
    job.status = "queued";
    emit();
    processNext();
  }
}

export function cancelJob(jobId) {
  const job = queue.find((j) => j.id === jobId);
  if (!job) return;
  if (job.status === "converting" && worker) {
    worker.postMessage({ type: "cancel", jobId });
  }
  job.status = "canceled";
  emit();
  if (activeJobId === jobId) {
    activeJobId = null;
    processNext();
  }
}

export function clearFinished() {
  queue = queue.filter((j) => !["done", "canceled", "error"].includes(j.status));
  emit();
}

export function getQueueSnapshot() {
  return [...queue];
}

export function downloadResult(job) {
  if (!job.resultBlob) return;
  const url = URL.createObjectURL(job.resultBlob);
  const a = document.createElement("a");
  a.href = url;
  a.download = job.file.name.replace(/\.[^.]+$/, `.${job.to}`);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function recordHistory(job) {
  const converter = await getSlice("converter");
  const entry = {
    id: job.id,
    fileName: job.file.name,
    from: job.from,
    to: job.to,
    date: new Date().toISOString(),
    sizeBefore: formatBytes(job.file.size),
    sizeAfter: job.resultBlob ? formatBytes(job.resultBlob.size) : "—",
  };
  const history = [entry, ...(converter.history || [])].slice(0, 200);
  await updateSlice("converter", { history });
}
