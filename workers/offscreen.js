/**
 * GBDev Extension v2 — workers/offscreen.js
 * Roda dentro do Offscreen Document. Recebe um streamId de uma aba
 * (via chrome.tabCapture) e monta um pipeline de Web Audio API:
 *
 *   MediaStreamSource -> GainNode (boost) -> BiquadFilters (bass/treble)
 *      -> DynamicsCompressor (limiter opcional) -> destination (alto-falantes)
 *
 * Um AudioContext por aba é mantido em memória (Map) para permitir
 * ajustes em tempo real sem recriar o pipeline inteiro a cada mudança.
 */

/** @type {Map<number, { ctx: AudioContext, gain: GainNode, bass: BiquadFilterNode, treble: BiquadFilterNode, limiter: DynamicsCompressorNode, stream: MediaStream }>} */
const pipelines = new Map();

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.scope !== "gb-offscreen") return false;

  (async () => {
    try {
      if (message.action === "apply-boost") {
        await applyBoost(message.tabId, message.streamId, message.percent);
        sendResponse({ ok: true });
      } else if (message.action === "update-eq") {
        updateEq(message.tabId, message.bass, message.treble, message.limiterEnabled);
        sendResponse({ ok: true });
      } else if (message.action === "release") {
        releasePipeline(message.tabId);
        sendResponse({ ok: true });
      }
    } catch (err) {
      sendResponse({ ok: false, error: String(err?.message || err) });
    }
  })();

  return true;
});

async function applyBoost(tabId, streamId, percent) {
  let pipeline = pipelines.get(tabId);

  // streamId === null significa "já existe pipeline para essa aba, só
  // ajuste o ganho" (ver BUGFIX v2.2.0 em background/service-worker.js).
  // Se por algum motivo o pipeline não existir mais mas streamId vier
  // null (ex.: offscreen document foi recriado), não há como recuperar o
  // stream sem um novo streamId — ignoramos silenciosamente em vez de
  // travar, e o próximo clique do usuário vai gerar um streamId novo.
  if (!pipeline && streamId === null) return;

  if (!pipeline) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        mandatory: {
          chromeMediaSource: "tab",
          chromeMediaSourceId: streamId,
        },
      },
      video: false,
    });

    const ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(stream);

    const gain = ctx.createGain();
    const bass = ctx.createBiquadFilter();
    bass.type = "lowshelf";
    bass.frequency.value = 200;

    const treble = ctx.createBiquadFilter();
    treble.type = "highshelf";
    treble.frequency.value = 3000;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 12;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;

    source.connect(gain);
    gain.connect(bass);
    bass.connect(treble);
    treble.connect(limiter);
    limiter.connect(ctx.destination);

    pipeline = { ctx, gain, bass, treble, limiter, stream };
    pipelines.set(tabId, pipeline);
  }

  // 100% = ganho 1.0 (sem alteração). O range vai de 0% a 300%.
  pipeline.gain.gain.setTargetAtTime(percent / 100, pipeline.ctx.currentTime, 0.05);
}

function updateEq(tabId, bassDb = 0, trebleDb = 0, limiterEnabled = true) {
  const pipeline = pipelines.get(tabId);
  if (!pipeline) return;
  pipeline.bass.gain.setTargetAtTime(bassDb, pipeline.ctx.currentTime, 0.05);
  pipeline.treble.gain.setTargetAtTime(trebleDb, pipeline.ctx.currentTime, 0.05);
  pipeline.limiter.ratio.setTargetAtTime(limiterEnabled ? 12 : 1, pipeline.ctx.currentTime, 0.05);
}

function releasePipeline(tabId) {
  const pipeline = pipelines.get(tabId);
  if (!pipeline) return;
  pipeline.stream.getTracks().forEach((tr) => tr.stop());
  pipeline.ctx.close();
  pipelines.delete(tabId);
}
