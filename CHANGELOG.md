# Журнал изменений

Формат следует [Keep a Changelog](https://keepachangelog.com/ru/1.1.0/), версии — [Semantic Versioning](https://semver.org/lang/ru/).

## [Не выпущено]

Веб-поиск и выключенные интеграции — по решениям 7 и 8 сессии eventa-lab
`docs/tracker/process/2026-12-08-research-tools-codex-mcp.md`. Модели и effort — по просьбе владельца.

### Добавлено

- `codex_agent` ищет в сети встроенным поиском Codex: его запуски и продолжения его бесед получают
  `-c web_search="live"`. Возможность включает поиск полем `webSearch`.
- Настройки `CODEX_MCP_DISABLED_MCP_SERVERS` и `CODEX_MCP_DISABLED_PLUGINS`: внутренние запуски выключают
  перечисленные MCP-серверы и плагины. Незнакомые Codex MCP-серверы сервер при старте отбрасывает.
- Поле возможности `defaults.fallbackModel`: если запуск на модели по умолчанию не вернул ответа, сервер повторяет
  вызов на запасной модели в пределах того же жёсткого лимита.

### Изменено

- Промпты `codebase_scout` и `docs_research` разрешают MCP-инструменты только для чтения и поиска.
- `codebase_scout` и `docs_research` по умолчанию работают на `opencode-go/deepseek-v4.1-flash` с запасной моделью
  `gpt-6-luna`.
- `effort` принимает `low`, `medium`, `high`, `xhigh` и `max`. Значения `none` и `minimal` убраны: модели
  `gpt-6.2-sol` и `gpt-6-luna` их не поддерживают.

### Исправлено

- Шаг веб-поиска в сводке шагов показывает запрос вместо пустой строки.

## [0.1.0] - 2026-11-26

### Добавлено

- Первая версия сервера: общие инструменты `codex_agent` и `codex_continue`, возможности `codebase_scout` и
  `docs_research` с картой документов, общая очередь, сведения о беседах, сводка шагов и уведомления о прогрессе,
  выключенные по умолчанию.
- Прямой запуск возможности без клиента MCP: `pnpm capability <имя> --input '<json>'`.
- Настройка `CODEX_MCP_CODEX_PATH` с путём к Codex CLI.
- Документы основы проекта по сессии
  [2026-11-25-codex-mcp-foundation](docs/sessions/qa/2026-11-25-codex-mcp-foundation.md): README, `AGENTS.md`,
  архитектура, руководство автора возможности, копия runbook сессии «вопрос-ответ», лицензия MIT.
