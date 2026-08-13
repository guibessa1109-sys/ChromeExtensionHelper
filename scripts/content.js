/**
 * GBDev Extension v2 — scripts/content.js
 * Content script leve e não intrusivo, injetado em todas as páginas.
 *
 * Responsabilidades:
 *  - Detectar presença de elementos <audio>/<video> na página, para que o
 *    menu de contexto e o painel do Volume Booster tenham contexto correto.
 *  - Exibir um pequeno FAB (botão flutuante) opcional para acesso rápido
 *    ao Volume Booster quando há mídia tocando (pode ser desativado nas
 *    Configurações).
 *
 * NÃO faz: download, extração ou gravação do conteúdo de áudio/vídeo da
 * página. A extração de mídia de terceiros foi deliberadamente removida
 * do escopo do produto (ver README) por questões de direitos autorais e
 * de Termos de Uso das plataformas — este arquivo só observa a presença
 * de mídia para fins de UI, nunca captura ou transmite o conteúdo dela.
 */

(function () {
  "use strict";

  let fab = null;
  let fabEnabled = true;

  function hasPlayableMedia() {
    return document.querySelectorAll("audio, video").length > 0;
  }

  function createFab() {
    if (fab || !fabEnabled) return;
    fab = document.createElement("div");
    fab.setAttribute("id", "gbdev-fab");
    fab.setAttribute("role", "button");
    fab.setAttribute("aria-label", "Abrir Volume Booster da GBDev Extension");
    fab.style.cssText = `
      position: fixed; bottom: 20px; right: 20px; z-index: 2147483647;
      width: 44px; height: 44px; border-radius: 50%;
      background: linear-gradient(135deg, #58a6ff, #bc8cff 55%, #ff7ad1);
      box-shadow: 0 6px 20px rgba(0,0,0,0.35);
      display: flex; align-items: center; justify-content: center;
      cursor: pointer; transition: transform 160ms ease;
      font-family: system-ui, sans-serif; font-size: 18px;
    `;
    fab.textContent = "🔊";
    fab.addEventListener("mouseenter", () => (fab.style.transform = "scale(1.08)"));
    fab.addEventListener("mouseleave", () => (fab.style.transform = "scale(1)"));
    fab.addEventListener("click", () => {
      // Sem tabId: o background resolve a aba de origem via sender.tab.
      chrome.runtime.sendMessage({ scope: "gb-background", action: "adjust-tab-volume", delta: 25 })
        .catch(() => {});
      fab.animate(
        [{ transform: "scale(1)" }, { transform: "scale(0.9)" }, { transform: "scale(1)" }],
        { duration: 220 }
      );
    });
    document.documentElement.appendChild(fab);
  }

  function removeFab() {
    if (fab) {
      fab.remove();
      fab = null;
    }
  }

  function evaluate() {
    if (hasPlayableMedia() && fabEnabled) createFab();
    else removeFab();
  }

  // Observa mudanças no DOM (players carregados dinamicamente por SPAs)
  const observer = new MutationObserver(() => evaluate());
  observer.observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener("DOMContentLoaded", evaluate);
  evaluate();

  // Permite que popup/options consultem se a página atual tem mídia
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.scope === "gb-content" && message.action === "has-media") {
      sendResponse({ hasMedia: hasPlayableMedia() });
    }
    if (message?.scope === "gb-content" && message.action === "toggle-fab") {
      fabEnabled = !!message.enabled;
      evaluate();
    }
  });
})();
