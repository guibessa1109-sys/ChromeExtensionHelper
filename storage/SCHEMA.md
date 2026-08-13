# Schema de armazenamento — GBDev Extension v2

Toda a extensão lê/grava estado exclusivamente através de `utils/storage.js`
(chrome.storage.local), nunca diretamente. Isso mantém um único ponto de
verdade para o formato dos dados, facilita backup/restauração e futuras
migrações de schema (`_schemaVersion`).

Consulte `utils/storage.js` → `DEFAULT_STATE` para a fonte da verdade atual.

Fatias (slices) do estado:

- `settings`  → tema, idioma, alto contraste, notificações, cores customizadas
- `volume`    → boost global, boost por aba, equalização, limiter
- `converter` → formato/bitrate padrão, histórico, favoritos
- `vpn`       → status de configuração/conexão do provedor
- `dns`       → últimos resultados de teste de latência por provedor
- `logs`      → log persistente (até 500 entradas, FIFO)
