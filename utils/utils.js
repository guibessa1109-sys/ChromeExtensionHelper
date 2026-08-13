/**
 * GBDev Extension v2 — utils.js
 * Funções utilitárias compartilhadas entre popup, options e content scripts.
 * Sem dependências externas. Compatível com ES Modules.
 */

/** Atalho para document.querySelector */
export const $ = (sel, root = document) => root.querySelector(sel);

/** Atalho para document.querySelectorAll (retorna array) */
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** Cria um elemento DOM com atributos e filhos de forma declarativa */
export function h(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (key === "class") el.className = value;
    else if (key === "dataset") Object.assign(el.dataset, value);
    else if (key.startsWith("on") && typeof value === "function") {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value !== undefined && value !== null) {
      el.setAttribute(key, value);
    }
  }
  for (const child of [].concat(children)) {
    if (child === null || child === undefined) continue;
    el.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return el;
}

/** i18n: traduz uma chave usando chrome.i18n, com fallback opcional */
export function t(key, fallback = "") {
  try {
    const msg = chrome.i18n.getMessage(key);
    return msg || fallback || key;
  } catch {
    return fallback || key;
  }
}

/** Aplica i18n em todos os elementos com [data-i18n] dentro de um root */
export function applyI18n(root = document) {
  $$("[data-i18n]", root).forEach((el) => {
    el.textContent = t(el.dataset.i18n, el.textContent);
  });
  $$("[data-i18n-title]", root).forEach((el) => {
    el.title = t(el.dataset.i18nTitle, el.title);
  });
  $$("[data-i18n-placeholder]", root).forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder, el.placeholder);
  });
}

/** Debounce clássico */
export function debounce(fn, delay = 250) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

/** Throttle clássico (garante execução a cada `limit` ms) */
export function throttle(fn, limit = 250) {
  let waiting = false;
  let lastArgs = null;
  return (...args) => {
    if (waiting) { lastArgs = args; return; }
    fn(...args);
    waiting = true;
    setTimeout(() => {
      waiting = false;
      if (lastArgs) { fn(...lastArgs); lastArgs = null; }
    }, limit);
  };
}

/** Gera um ID curto e razoavelmente único (suficiente para itens de UI/fila) */
export function uid(prefix = "gb") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Formata bytes de forma legível */
export function formatBytes(bytes, decimals = 1) {
  if (!bytes) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(decimals))} ${sizes[i]}`;
}

/** Formata segundos como mm:ss ou hh:mm:ss */
export function formatDuration(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** Adiciona efeito ripple a um clique dentro de um botão .gb-ripple */
export function attachRipple(el) {
  el.classList.add("gb-ripple");
  el.addEventListener("click", (ev) => {
    const rect = el.getBoundingClientRect();
    const circle = document.createElement("span");
    const size = Math.max(rect.width, rect.height);
    circle.className = "gb-ripple-circle";
    circle.style.width = circle.style.height = `${size}px`;
    circle.style.left = `${ev.clientX - rect.left - size / 2}px`;
    circle.style.top = `${ev.clientY - rect.top - size / 2}px`;
    el.appendChild(circle);
    setTimeout(() => circle.remove(), 650);
  });
}

/** Aplica ripple a todos os .gb-btn de um root */
export function attachRippleAll(root = document) {
  $$(".gb-btn", root).forEach(attachRipple);
}

/** Sistema simples de toasts (notificações in-app, não confundir com chrome.notifications) */
export function toast(message, { type = "info", timeout = 3200 } = {}) {
  let wrap = $(".gb-toast-wrap");
  if (!wrap) {
    wrap = h("div", { class: "gb-toast-wrap" });
    document.body.appendChild(wrap);
  }
  const icons = { info: "ℹ️", success: "✅", warn: "⚠️", error: "⛔" };
  const el = h("div", { class: "gb-toast" }, [
    h("span", {}, icons[type] || icons.info),
    h("span", {}, message),
  ]);
  wrap.appendChild(el);
  setTimeout(() => {
    el.classList.add("gb-toast-out");
    setTimeout(() => el.remove(), 260);
  }, timeout);
  return el;
}

/** Sanitiza texto simples antes de inserir como HTML (defesa contra XSS) */
export function sanitizeText(str = "") {
  const div = document.createElement("div");
  div.textContent = String(str);
  return div.innerHTML;
}

/** Valida se uma string é uma URL http(s) bem formada */
export function isValidHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** Logger central — grava também no módulo de logs (via storage) quando disponível */
export const gbLog = {
  info: (...args) => console.info("[GBDev]", ...args),
  warn: (...args) => console.warn("[GBDev]", ...args),
  error: (...args) => console.error("[GBDev]", ...args),
};
