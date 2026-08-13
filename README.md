# GBDev Extension v2.2.0

Extensão multifuncional para Google Chrome (e demais navegadores Chromium),
construída em **Manifest V3**, com conversor local de mídia (+ conversão a
partir de link direto de arquivo), amplificador de volume, Modo Escuro
Universal (com detecção automática de páginas claras), Captura de Tela,
Assistente IA (com sua própria chave de API — e um preset gratuito de um
clique), sistema de verificação de atualizações (feed por URL + arquivo
`update.json` local via File System Access API), painel de DNS seguro,
camada de integração VPN e sistema de temas premium (8 temas: GitHub Dark,
VS Code "1984", Dracula, Nord, Solarized Dark, Synthwave, Slate Mono e
Claro — todos com Glassmorphism).

---

## Changelog

### v2.2.0 — Temas, IA gratuita, update.json local, correções de bugs

**🐛 Correção crítica: Volume Booster — "Cannot capture a tab with an active
stream".** A causa raiz era o service worker pedir um `streamId` novo de
`chrome.tabCapture` a cada ajuste de volume, mesmo quando a aba já estava
sendo capturada — o Chrome recusa capturar a mesma aba duas vezes. Agora o
service worker rastreia quais abas já têm captura ativa e reaproveita o
pipeline de áudio existente no offscreen document, só pedindo um `streamId`
novo na primeira vez (ou depois que a aba fecha/navega para outra página).

**🎨 5 temas novos no Dashboard:** Dracula, Nord, Solarized Dark, Synthwave
e Slate Mono, somando-se aos 3 já existentes (GitHub Dark, VS Code 1984,
Claro) — 8 no total, todos com Glassmorphism e alternáveis pelo botão
rápido 🎨 ou pela lista completa em Configurações.

**🌙 Modo Escuro Universal — correções e detecção automática:**
- Corrigida a reaplicação em sites de página única (SPA/React/Vue/Next):
  antes só reagia a recarregamentos completos de página; agora também
  escuta mudanças de rota internas (`webNavigation.onHistoryStateUpdated`),
  então o modo escuro se mantém ativo ao navegar dentro do site.
- Nova opção **"Detectar automaticamente páginas com tema claro"**: quando
  ligada, a extensão amostra a cor de fundo da página (luminância WCAG) e
  liga o Modo Escuro Universal sozinha em páginas claras — respeitando
  sempre que o usuário desligar manualmente para um site específico.

**🤖 Modelo de IA predefinido (preset gratuito de 1 clique):** novo botão
"Usar modelo gratuito padrão" na aba Assistente IA, que pré-configura o
provedor OpenRouter com um modelo gratuito (`llama-3.1-8b-instruct:free`) —
falta só colar uma chave gratuita (gerada em ~1 min). O prompt de sistema
padrão também foi reescrito com foco em **estudos e resolução de problemas
complexos**, explicando o raciocínio passo a passo em vez de só entregar a
resposta pronta.
> Nota de transparência: não é possível embutir um modelo de IA real e
> funcional sem alguma chave de API — não existe LLM local no navegador com
> qualidade suficiente para tarefas escolares, e embutir uma chave paga
> fixa no código da extensão não é seguro (seria extraível por qualquer
> pessoa). O preset gratuito é o caminho real e honesto disponível.

**⬆️ Sistema de atualização — suporte a `update.json` LOCAL:** além do
feed por URL que já existia, agora dá para apontar para um `update.json`
salvo no seu computador (Downloads, pen drive, pasta sincronizada) usando a
File System Access API — você escolhe o arquivo uma vez num seletor nativo
e a permissão fica salva (não pede de novo a cada verificação). Também tem
um gerador de `update.json`: preenche versão/notas/link e salva o arquivo
pronto no seu dispositivo.
> Nota de transparência: não existe, em nenhuma extensão de Chrome, uma API
> que dê acesso livre e silencioso a um caminho digitado à mão (tipo
> `C:/Users/Fulano/update.json`) — isso é bloqueado por segurança do
> próprio navegador, não é uma limitação desta extensão. A File System
> Access API (seletor de arquivo + permissão persistente) é o mecanismo
> real mais próximo disso que existe. Também vale registrar: extensões de
> Chrome não rodam no Chrome para Android — um caminho do tipo
> `/storage/emulated/0/Downloads/update.json` nunca será alcançável por
> esta extensão nesse ambiente, porque a extensão simplesmente não existe
> lá.

**🎬 Conversor — conversão a partir de link direto de arquivo:** agora dá
para colar a URL direta de um arquivo de mídia (hospedagem própria, CDN
etc.) e a extensão baixa e converte usando o mesmo pipeline FFmpeg local.
Continua **fora de escopo, de propósito**: extração de vídeo/áudio de
páginas de plataformas de streaming/redes sociais (YouTube, Instagram,
TikTok, Facebook, Twitter/X, Vimeo, Dailymotion, SoundCloud, Twitch,
Spotify) — esses domínios são bloqueados explicitamente na validação,
porque essa extração violaria Termos de Uso e, com frequência, direitos
autorais das plataformas e de quem publica o conteúdo.

---

### v2.1.1 — Sistema de atualizações reformulado + rebranding para v2

**📦 Pasta do projeto renomeada:** de `GBDev-Extension-v1/` para
`GBDev-Extension-v2/`, acompanhando o nome do produto (`manifest.json`,
título das telas, splash) que também passou de "GBDev Extension v1" para
**"GBDev Extension v2"**, para não ficar inconsistente com a versão 2.x
que a extensão já estava usando desde a v2.0.0.

**✨ Aba "Atualizações" totalmente reformulada.** Agora mostra, em uma
tela só: versão instalada, data/hora da última verificação, status atual
(atualizado / nova versão disponível / sem feed configurado), controle de
verificação automática, campo da URL do feed (que antes ficava perdido em
Configurações — agora vive aqui, onde faz sentido), um card destacado com
as notas da nova versão quando existe uma, botão de download direto, e um
passo a passo de como aplicar a atualização manualmente.

**✨ Verificação automática + aviso ativo ao usuário:** a extensão agora
verifica o feed de atualização sozinha ao iniciar o navegador, ao ser
instalada/atualizada, e periodicamente a cada 12h (antes só verificava se
o usuário clicasse no botão). Quando encontra uma versão mais nova:
- Dispara uma **notificação do sistema** (uma vez por versão nova — não
  fica repetindo a cada checagem periódica), que ao ser clicada abre o
  Dashboard direto na aba Atualizações;
- Acende um **selo azul no ícone da extensão** (badge), que fica visível
  até o usuário atualizar ou dispensar o aviso;
- Mostra uma **bolinha de destaque** no item "Atualizações" do menu
  lateral do Dashboard;
- Mostra um **banner no popup rápido** com um botão "Ver".

**✨ Atualização manual, com tudo que há de novo incluído:** o botão
"Baixar pasta atualizada" abre a URL informada pelo feed de atualização
(campo `url` do JSON), que deve apontar para a pasta/arquivo mais recente
da extensão — com todos os módulos, correções e funções novas já
incluídos. O passo a passo dentro da própria aba explica como extrair e
recarregar em `chrome://extensions`.

**📖 Transparência técnica importante:** o Chrome **não tem nenhuma API
pública que permita a uma extensão carregada como pasta descompactada
("Carregar sem compactação") se atualizar sozinha, silenciosamente**.
Esse tipo de atualização automática e transparente só existe para
extensões instaladas pela Chrome Web Store (ou via política empresarial
com pacote `.crx` assinado) — é uma decisão de segurança do próprio
Chrome, não uma limitação desta extensão. Por isso o sistema implementado
aqui faz o que é tecnicamente possível e honesto: detecta a nova versão e
avisa **ativamente** o usuário por múltiplos canais (notificação, selo,
banner), e guia o processo de atualização manual — mas o passo final de
extrair e recarregar a pasta continua sendo do usuário. Isso está descrito
também na própria aba "Atualizações" do Dashboard, não só aqui.

**✅ Verificação realizada nesta rodada:** toda a bateria de testes das
versões anteriores, mais checagem específica de chaves de tradução
duplicadas em `_locales/*/messages.json` (encontrada e corrigida uma
duplicata de `updatesTitle` introduzida durante a reformulação), e
conferência de que toda API `chrome.*` nova (`action.setBadgeText`,
`action.setBadgeBackgroundColor`, `notifications.onClicked`,
`runtime.onStartup`, `tabs.onUpdated`) está coberta pelas permissões
já declaradas no manifesto.

### v2.0.0 — Assistente IA, mais configurações, menus reorganizados, correções

**🐛 Corrigido — bug do seletor de formato reabrindo a janela de arquivos:**
no Conversor, o clique para abrir o seletor de arquivos estava registrado
no card inteiro (`#dropZone`), que continha dentro dele o `<select>` de
formato de saída. Como cliques em elementos filhos "borbulham" (event
bubbling) até o elemento pai, trocar o formato de saída também disparava
a abertura da janela de seleção de arquivos toda vez. Corrigido: a área
clicável (`#dropZone`) agora é só o ícone + texto de "arraste ou clique";
os seletores de formato e bitrate são elementos irmãos, fora dessa área,
e nunca mais reabrem o seletor de arquivos. De quebra, o Conversor agora
também lembra o último formato/bitrate escolhidos entre sessões.

**✨ Novo módulo: Assistente IA** (`modules/ai.js` + `api/ai-providers.js`)
— modelo **BYOK** (Bring Your Own Key): você conecta sua própria chave de
API de um provedor à sua escolha:
- **OpenRouter** (agrega vários modelos, incluindo opções com tag `:free`)
- **Google Gemini** (tem camada gratuita na própria Google AI Studio)
- **OpenAI (ChatGPT)**
- **Anthropic Claude**
- **Moonshot Kimi** (compatível com formato OpenAI)
- **Endpoint personalizado** (qualquer serviço compatível com a API de
  chat completions da OpenAI — self-hosted, Groq, Together, etc.)

Sua chave fica salva **apenas localmente** (`chrome.storage.local`) e é
usada só para chamar diretamente a API do provedor escolhido — nunca
passa por nenhum servidor da GBDev. O módulo oferece um chat livre e um
atalho de "Resumir esta página" (extrai o texto visível via
`chrome.scripting` e pede um resumo objetivo). Também dá para clicar com
o botão direito num trecho selecionado de qualquer página → **"Perguntar
à IA sobre..."**, que já leva a pergunta pronta para o chat.

**✨ Mais configurações** (seção Configurações → Comportamento geral):
- Abrir o Dashboard completo ao clicar no ícone, em vez do popup rápido
  (implementado via `chrome.action.setPopup` dinâmico + `onClicked`)
- Pedir confirmação antes de restaurar os padrões de fábrica (liga/desliga)
- Sugerir Modo Escuro automaticamente em novos sites visitados (antes só
  era possível ativar site a site)
- Verificação automática de atualizações (liga/desliga) com URL de feed
  configurável pelo próprio usuário — antes era fixo em `null`
- Bitrate de conversão configurável na própria tela do Conversor (128 a
  320 kbps), com o valor lembrado entre sessões

**✨ Menus aprimorados:**
- Sidebar do Dashboard reorganizada em grupos ("Ferramentas", "Rede",
  "Sistema") para não virar uma lista longa e confusa conforme a
  extensão cresce
- Popup rápido trocou a lista empilhada de botões por uma grade de
  ícones 3×2, cabendo mais atalhos sem aumentar a altura
- Menu de contexto (botão direito) ganhou "Alternar Modo Escuro nesta
  página" e "Perguntar à IA sobre: [seleção]"

**✅ Verificação realizada nesta rodada:** toda a bateria de testes das
versões anteriores (sintaxe JS, JSON, IDs cruzados HTML↔JS, IDs
duplicados, permissões vs APIs usadas) **mais**: parser real de HTML
para confirmar balanceamento de tags (não só regex), checagem de que
toda chave `data-i18n` usada nos HTMLs existe nos dois arquivos de
idioma, e checagem heurística de chamadas de função sem declaração
correspondente.

### v1.0.2 — correção crítica de carregamento + Modo Escuro Universal

**🐛 Corrigido — causa raiz de "Default locale was specified, but
_locales subtree is missing. Não foi possível carregar o manifesto.":**
o Chrome exige, por especificação, que a pasta de traduções se chame
**exatamente** `_locales` (com underscore no início) quando o manifesto
declara `"default_locale"`. A pasta estava nomeada `locales/` (sem o
underscore) — por isso o Chrome nunca a encontrava e recusava carregar a
extensão inteira. Corrigido: renomeada para `_locales/`, no mesmo nível
do `manifest.json`.

**✨ Novo módulo: Modo Escuro Universal** (`modules/darkmode.js`) — força
tema escuro em qualquer site (mesmo sem dark mode nativo) via injeção de
CSS com a técnica de "smart invert". Intensidade ajustável, memória por
domínio, atalho no popup e no Dashboard.

### v1.0.1 — correções + Captura de Tela

**🐛 Corrigido:** o bundle oficial do `@ffmpeg/ffmpeg` cria, em tempo de
execução, um Worker interno (`814.ffmpeg.js`) calculando o caminho **com
base na localização do arquivo que fez `importScripts`**
(`workers/ffmpeg-worker.js` → pasta `workers/`), e não da subpasta
`ffmpeg-vendor/` onde esse chunk estava — causando 404. Corrigido: o
arquivo agora vive em `workers/814.ffmpeg.js`. **Não mova esse arquivo**
sem também ajustar a referência (há um comentário de aviso em
`workers/ffmpeg-worker.js`).

**🐛 Corrigido:** o botão flutuante (FAB) de volume, injetado pelo content
script, enviava `tabId: null` ao background — quebrando o ajuste de
volume ao clicar nele em qualquer página. Corrigido: o background resolve
a aba automaticamente a partir de `sender.tab.id`.

**✨ Novo módulo: Captura de Tela** (`modules/screenshot.js`) — captura a
área visível da aba atual via `chrome.tabs.captureVisibleTab`, 100% local,
com download automático, cópia para a área de transferência e histórico
com miniaturas.

---

## Como instalar (modo desenvolvedor)

1. Abra `chrome://extensions`.
2. Ative o **Modo do desenvolvedor** (canto superior direito).
3. Clique em **Carregar sem compactação** e selecione a pasta
   `GBDev-Extension-v1/`.
4. O ícone aparecerá na barra de extensões. Clique nele para o popup
   rápido, ou clique com o botão direito → **Opções** (ou o atalho
   `Ctrl+Shift+G`) para abrir o Dashboard completo.

## Como configurar a verificação de atualizações

1. Abra o Dashboard → **Atualizações**.
2. Ative "Verificar atualizações automaticamente" e informe a URL de um
   feed JSON público que você (ou quem distribui a extensão) controla,
   no formato:
   ```json
   { "version": "2.2.0", "notes": "O que mudou nesta versão...", "url": "https://.../GBDev-Extension-v2.zip" }
   ```
   Um jeito simples de hospedar isso gratuitamente é um arquivo `raw` no
   GitHub (repositório público) apontando para uma Release com o `.zip`
   da pasta atualizada.
3. Pronto — a partir daí a extensão verifica sozinha ao abrir o navegador
   e a cada 12h, avisando por notificação, selo no ícone e banner no
   popup quando encontrar algo mais novo. Você também pode clicar em
   "Verificar agora" a qualquer momento.

## Como configurar o Assistente IA

1. Abra o Dashboard → **Assistente IA**.
2. Escolha um provedor na lista. O link "Onde consigo uma chave?" leva
   direto à página oficial de cada um.
3. Cole sua chave de API (fica só no seu navegador) e, se quiser, informe
   um modelo específico — deixando em branco, cada provedor usa um
   modelo padrão razoável (definidos em `api/ai-providers.js`).
4. Clique em **Salvar configuração** e comece a conversar, ou use
   **"Resumir esta página"**.

**Nota sobre camadas gratuitas:** o Google Gemini e o OpenRouter costumam
oferecer cotas gratuitas por conta própria — consulte a página de cada
provedor para as condições atuais, pois elas mudam com frequência e não
são controladas pela GBDev Extension.

## O que foi implementado — e o que foi deliberadamente limitado

Esta extensão foi desenhada para ser genuinamente funcional dentro do que
uma extensão de navegador consegue fazer de forma honesta. Três pontos do
pedido original de escopo exigiram ajuste, explicados abaixo.

### ✅ Conversor Universal — implementado, mas **apenas para arquivos locais**
Usa o **FFmpeg compilado para WebAssembly** (`@ffmpeg/core` +
`@ffmpeg/ffmpeg`, vendorizados em `workers/ffmpeg-vendor/`), rodando em um
**Web Worker** dedicado (`workers/ffmpeg-worker.js`). Conversão 100%
offline — nenhum arquivo do usuário sai do computador. Bitrate
configurável na própria tela do Conversor.

**Removido do escopo:** conversão a partir de URLs de sites de terceiros e
extração de mídia tocando em páginas de terceiros. Na prática, essa
funcionalidade é o mesmo mecanismo técnico usado por conversores tipo
"YouTube para MP3", que violam os Termos de Serviço da maioria das
plataformas de streaming e podem infringir direitos autorais.

### ⚠️ DNS Seguro — painel informativo, não uma troca de DNS real
O Chrome **não expõe nenhuma API de extensão** para alterar o DNS do
sistema ou do navegador. O painel testa a latência de resposta (via
DNS-over-HTTPS) dos provedores listados e leva o usuário direto para
`chrome://settings/security`.

### ⚠️ VPN — camada de integração pronta, sem provedor "de fábrica"
Não existe SDK universal de VPN. `modules/vpn.js` implementa toda a
interface e o ponto de extensão exato onde plugar a API/SDK oficial de um
provedor real. Enquanto isso, mostra claramente "não configurado".

## O que está 100% funcional

- **Volume Booster** — 0% a 300% real via Web Audio API, com equalizador
  e limiter, por aba ou globalmente.
- **Modo Escuro Universal** — força tema escuro em qualquer site, com
  intensidade ajustável e memória por domínio (ou modo "sempre sugerir em
  sites novos", configurável).
- **Captura de Tela** — print da aba atual, download, cópia para a área
  de transferência e histórico com miniaturas.
- **Assistente IA** — chat com múltiplos provedores (BYOK) e resumo de
  página com um clique.
- **Temas**: GitHub Dark e "VS Code 1984" (Glassmorphism, ripple, splash,
  cores customizáveis, alto contraste), alternáveis em tempo real.
- **Dashboard completo**, agora com menu lateral agrupado por categoria:
  Início · Conversor · Volume Booster · Captura de Tela · Modo Escuro ·
  Assistente IA · VPN · DNS · Configurações · Logs · Atualizações · Sobre.
- **Configurações**: idioma, tema, comportamento do ícone (popup vs
  dashboard), confirmação de reset, sugestão automática de modo escuro,
  verificação automática de atualizações com feed configurável, backup e
  restauração em JSON, limpeza de cache/histórico, reset de fábrica.
- **Logs persistentes**, atalhos de teclado, menu de contexto ampliado,
  i18n pt-BR/en, ARIA básico e alto contraste.

## Estrutura do projeto

```
GBDev-Extension-v1/
├── manifest.json
├── background/service-worker.js       # núcleo MV3, offscreen doc, mensagens,
│                                       # comportamento do ícone, checagem de updates
├── popup/                             # popup rápido (volume, modo escuro, atalhos)
├── options/                           # dashboard completo (SPA, menu agrupado)
├── modules/                           # converter.js, volume.js, vpn.js, dns.js,
│                                       # screenshot.js, darkmode.js, ai.js, updater.js
├── api/
│   ├── api.js                         # verificação de atualizações
│   └── ai-providers.js                # adaptadores multi-provedor de IA (BYOK)
├── workers/
│   ├── offscreen.js + offscreen.html  # pipeline Web Audio API
│   ├── ffmpeg-worker.js               # Web Worker do FFmpeg.wasm
│   ├── 814.ffmpeg.js                  # chunk interno do ffmpeg.js — NÃO MOVER
│   └── ffmpeg-vendor/                 # binários oficiais @ffmpeg/* (offline)
├── utils/                             # utils.js, storage.js, theme.js
├── scripts/content.js                 # content script leve (FAB de volume)
├── styles/                            # variables.css (tokens), base.css
├── _locales/{pt_BR,en}/messages.json  # nome da pasta é fixo por especificação do Chrome
└── icons/                             # icon16/32/48/128.png
```

## Permissões usadas (e por quê)

| Permissão | Motivo |
|---|---|
| `storage` / `unlimitedStorage` | Configurações, histórico, logs, chave de IA |
| `tabs` / `activeTab` | Saber qual aba ajustar volume, título, capturar tela |
| `scripting` | Injeção de CSS do Modo Escuro e extração de texto para a IA |
| `offscreen` + `tabCapture` | Pipeline de Web Audio API do Volume Booster |
| `notifications` | Avisos de sistema (instalação, atualização disponível) |
| `contextMenus` | Atalhos no menu de botão direito |
| `alarms` | Heartbeat leve + checagem periódica de atualizações |
| `clipboardWrite` | Copiar capturas de tela para a área de transferência |
| `host_permissions: <all_urls>` | Volume Booster/Modo Escuro em qualquer aba; permite que o `fetch` às APIs de IA não seja bloqueado por CORS |

Nenhuma permissão é usada para enviar dados do usuário a servidores da
GBDev. Os únicos usos de rede são: (a) chamadas diretas às APIs de IA
configuradas pelo próprio usuário, com a chave dele; (b) teste de latência
DNS; (c) verificação opcional de atualização, com feed configurável pelo
usuário (vazio por padrão).

## Segurança

- Manifest V3, CSP restritiva (`script-src 'self' 'wasm-unsafe-eval'`).
- Sem `eval()`, sem bibliotecas de terceiros carregadas via CDN em runtime.
- Chave de API de IA fica só em `chrome.storage.local` — nunca é enviada
  a nenhum servidor além do provedor de IA escolhido pelo próprio usuário.
- O backup exportado (Configurações → Exportar backup) inclui a chave de
  IA em texto simples, se configurada — a interface avisa isso
  explicitamente antes de exportar.
- Todo o FFmpeg.wasm roda localmente (arquivos vendorizados), nunca via CDN.

## Compatibilidade

Testado estruturalmente para Chrome, Edge, Brave, Opera e Vivaldi (todos
Chromium/MV3). Requer Chrome 116+ (declarado em `minimum_chrome_version`)
por causa da API `offscreen`.

## Notas de implementação (para continuar o desenvolvimento)

- **`814.ffmpeg.js`**: fica em `workers/814.ffmpeg.js` — não mova esse
  arquivo (ver Changelog v1.0.1 acima para o motivo técnico).
- **VPN real**: para ativar de verdade, implemente as chamadas de rede em
  `modules/vpn.js` usando o SDK/API oficial do provedor escolhido.
- **Novos provedores de IA**: para adicionar um provedor além dos já
  incluídos, basta acrescentar uma entrada em `AI_PROVIDERS` dentro de
  `api/ai-providers.js` com `buildRequest()`/`parseResponse()` — a UI em
  `options.js` já lista qualquer provedor presente nesse objeto
  automaticamente.
- **Ícones**: os PNGs em `icons/` são placeholders gerados
  proceduralmente na paleta do tema. Substitua por uma identidade visual
  definitiva antes de publicar na Chrome Web Store.
