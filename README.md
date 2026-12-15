# codex-mcp

MCP-сервер, который даёт MCP-клиенту локальный Codex в роли агента для поиска и исследования. Поверх общего агента
сервер публикует возможности — готовые сценарии исследования, каждый отдельным MCP-инструментом.

> Статус: первая версия 0.1.0 опубликована на GitHub.

## Что это

- Внутренний агент только читает: файлы не меняет, задачи с записью оставляет нативному субагенту Codex.
- Каждый вызов запускает `codex exec` с вашей конфигурацией Codex: моделями, MCP-серверами, `AGENTS.md` и skills.
- Возможность — модуль на TypeScript в `src/capabilities/`. Сервер подключает их при старте сам.
- Ответ приходит структурой со статусом, текстом и ID беседы и текстом с маркерами `PARTIAL` и
  `FALLBACK_REQUIRED`.

## Инструменты

| Инструмент | Заголовок | Что делает |
| --- | --- | --- |
| `codex_agent` | Codex agent | Свободная исследовательская задача, в сети ищет встроенным поиском Codex: `task`, необязательные `workdir`, `model`, `effort`, `timeout` |
| `codex_continue` | Continue Codex session | Уточнение в беседе любого вызова: `session_id`, `message` |
| `codebase_scout` | Codebase scout | Разведка кода проекта: `query`, `workdir`, `focus_files` |
| `docs_research` | Docs research | Поиск по документации проекта: `query`, `workdir`, `focus_files`, `scope` |

Каждый инструмент принимает необязательные `model`, `effort` и `timeout` (рекомендованный бюджет в секундах).
`effort` принимает значения `low`, `medium`, `high`, `xhigh` и `max`. Отдельные инструменты grounded search и
чтения URL появятся позже, а пока в сети ищет `codex_agent`.

`codebase_scout` и `docs_research` по умолчанию работают на `opencode-go/deepseek-v4.1-flash`. Эта модель доступна
только через маршрутизацию моделей opencodex. Если запуск на ней не вернул ответа, сервер повторяет вызов на
`gpt-6-luna`, а поле `model` ответа называет модель, которая ответила. `codex_agent` работает на модели сервера,
по умолчанию `gpt-6.2-sol`.

## Ответ

```json
{
  "status": "partial",
  "content": "eventa-streams переподключается в nats/src/connection.ts:142 …",
  "error": "time limit 900s reached",
  "session_id": "01a2139f-…",
  "capability": "codebase_scout",
  "model": "gpt-6.2-sol",
  "duration_seconds": 900,
  "steps": ["shell · rg reconnect ×4", "codegraph · find_callers ×2"],
  "data": { "locations": [{ "path": "nats/src/connection.ts", "line": 142 }] }
}
```

Текстовый блок ответа начинается с `PARTIAL (<причина>):` при неполном ответе и с `FALLBACK_REQUIRED:` при неудаче
без текста. В конце текста стоят строки `Шаги: …` и `session_id: …`. Поле `data` есть только у возможностей, которые
его объявляют.

## Требования

- Node.js 24. Для разработки нужен ещё `pnpm`.
- Codex CLI с выполненным входом, который знает выбранные модели. С учётной записью ChatGPT модели `gpt-6-luna` и
  `gpt-6.2-sol` на Codex 0.154.0 получали ошибку `model_not_found`, а на Codex 0.171.0-alpha.13.2 из приложения ChatGPT
  работают. Если `codex` в `PATH` старее, укажите путь к нужному бинарнику в `CODEX_MCP_CODEX_PATH`.

## Установка и подключение

Сервер запускается через `npx`, и сборка выполняется при установке. Пример для `~/.codex/config.toml`:

```toml
[mcp_servers.codex-mcp]
command = "npx"
args = ["-y", "github:berish-ceo/codex-mcp"]
startup_timeout_sec = 180
tool_timeout_sec = 960
supports_parallel_tool_calls = true

[mcp_servers.codex-mcp.env]
CODEX_MCP_DEFAULT_MODEL = "gpt-6.2-sol"
CODEX_MCP_ALLOWED_MODELS = "gpt-6-luna,gpt-6.2-sol,opencode-go/deepseek-v4.1-flash"
# Нужен, если codex в PATH не знает этих моделей. Путь к Codex из приложения ChatGPT на macOS:
# CODEX_MCP_CODEX_PATH = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex"
# Выключить во внутренних запусках выполнение кода и управление браузером из приложения ChatGPT:
# CODEX_MCP_DISABLED_MCP_SERVERS = "node_repl,computer-use"
# CODEX_MCP_DISABLED_PLUGINS = "browser@openai-bundled,chrome@openai-bundled,computer-use@openai-bundled,unified-computer-use@openai-bundled"
```

Первый запуск после обновления на GitHub ставит зависимости и собирает пакет. В проверке это заняло 113 секунд, а
повторный запуск из кэша — 4,7 секунды. Стандартный тайм-аут запуска MCP-сервера в Codex — 10 секунд, поэтому в примере
стоит `startup_timeout_sec = 180`.

Локальная копия стартует быстрее и без сети. Соберите её командой `pnpm install` и укажите в подключении
`command = "node"` и `args = ["<путь к codex-mcp>/dist/index.js"]`.

`tool_timeout_sec` должен быть больше жёсткого предела сервера, по умолчанию 900 секунд, иначе клиент перестанет
ждать раньше сервера. После изменения настроек или возможностей перезапустите подключение MCP.

Возможность можно запустить и без клиента MCP: `pnpm capability codebase_scout --input '{"query": "…", "workdir": "…"}'`.
Команда печатает структурированный ответ, а шаги агента — в stderr.

## Настройки

| Переменная | По умолчанию | Значение |
| --- | --- | --- |
| `CODEX_MCP_CODEX_PATH` | `codex` | Путь к Codex CLI. Без него берётся `codex` из `PATH` |
| `CODEX_MCP_DEFAULT_MODEL` | `gpt-6.2-sol` | Модель по умолчанию |
| `CODEX_MCP_DEFAULT_EFFORT` | `medium` | Effort по умолчанию |
| `CODEX_MCP_ALLOWED_MODELS` | не задан | Разрешённые модели через запятую. Без списка проходит любая модель, которую знает Codex |
| `CODEX_MCP_DISABLED_MCP_SERVERS` | не задан | MCP-серверы вашей конфигурации Codex, которые внутренние запуски выключают, через запятую. Сервер при старте отбрасывает имена, которых Codex не знает |
| `CODEX_MCP_DISABLED_PLUGINS` | не задан | Плагины в виде `имя@маркетплейс`, которые внутренние запуски выключают, через запятую |
| `CODEX_MCP_HARD_LIMIT_SECONDS` | `900` | Жёсткий предел одного вызова, включая ожидание в очереди |
| `CODEX_MCP_MAX_CONCURRENT` | `4` | Общий лимит одновременных запусков для всех экземпляров сервера |
| `CODEX_MCP_SESSION_RETENTION_DAYS` | `7` | Сколько дней можно продолжать беседу через `codex_continue` |
| `CODEX_MCP_PROGRESS` | `0` | Уведомления о прогрессе по ходу работы. Приложение Codex 0.171 их получает, но не показывает |

## Что важно знать

- Внутренний Codex получает вашу конфигурацию целиком, с тремя исключениями. `notify` во внутренних запусках
  отключён, чтобы ваша программа уведомлений не получала события служебных ходов. `codex_agent` получает встроенный
  веб-поиск Codex, даже если он выключен в конфигурации. MCP-серверы и плагины из `CODEX_MCP_DISABLED_MCP_SERVERS` и
  `CODEX_MCP_DISABLED_PLUGINS` во внутренних запусках выключены.
- Промпты `codebase_scout` и `docs_research` разрешают MCP-инструменты только для чтения и поиска. Инструменты,
  которые настройки не выключают, ограничены только этим правилом.
- Возможности, которые работают с проектом, запускаются в его каталоге и видят его `AGENTS.md`, настройки, skills и
  hooks.
- Внутренний Codex получает свой `TMPDIR` — временный каталог вызова, который удаляется после ответа. По этому
  каталогу вложенный codex-mcp понимает, что работает внутри вызова, и не публикует инструменты.
- Shell-команды внутреннего агента в сеть не выходят, потому что Codex 0.171 закрывает её в режиме только для чтения.
  `codex_agent` ищет и открывает страницы встроенным веб-инструментом Codex, а MCP-серверы работают вне песочницы.
  Через них агент, который читает ваши файлы, по чужой инструкции со страницы может отправить данные наружу. Это
  принятый риск.
- Каждый запуск поднимает Codex с вашими MCP-серверами. С конфигурацией владельца пустой запуск стоил около 22 секунд
  и 38 тысяч входных токенов.
- Служебные файлы лежат в `~/.cache/codex-mcp/`: блокировки очереди и сведения о беседах.

## Документы

- [Архитектура](docs/architecture.md) — принятое устройство и проверки первой версии.
- [Как написать возможность](docs/capabilities.md).
- [Журнал изменений](CHANGELOG.md).
- [Сессии решений](docs/sessions/qa/) и [runbook сессии](docs/runbooks/interactive-question-answer-session.md).

## Лицензия

[MIT](LICENSE).
