# Журнал изменений

Формат следует [Keep a Changelog](https://keepachangelog.com/ru/1.1.0/), версии — [Semantic Versioning](https://semver.org/lang/ru/).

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
