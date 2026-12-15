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

`codebase_scout` и `docs_research` принимают effort `low` (по умолчанию), `high` и `max`. Рекомендованный бюджет —
90 секунд на `low` и 300 на `high` и `max`. Отчёт на `low` не длиннее 500 слов у разведки и 400 у поиска по
документации. Агент этих инструментов не видит `AGENTS.md` проекта, если внутренний Codex настроен по разделу
«Отдельный каталог Codex», поэтому правила проекта и известные файлы передаются в `query` и `focus_files`.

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

### Отдельный каталог Codex

Настройка `CODEX_MCP_CODEX_HOME` запускает внутренний Codex с отдельным каталогом вместо `~/.codex`. Тогда до
внутреннего агента не доходят ваш глобальный `AGENTS.md`, skills, плагины и лишние MCP-серверы. На вопросе по
eventa-lab пустой запуск занял 3,7–3,9 секунды и 9,9 тысячи входных токенов вместо 8,8–9,3 секунды и 16,8 тысячи.
Пример `<каталог>/config.toml`:

```toml
# Маршрутизация моделей, если она есть в основной конфигурации, например через opencodex:
# openai_base_url = "http://127.0.0.1:10100/v1"
# model_catalog_json = "/Users/<вы>/.codex/opencodex-catalog.json"
# AGENTS.md проекта тоже не попадает в контекст: правила проекта передаются в запросе.
project_doc_max_bytes = 0

[features]
apps = false

[skills.bundled]
enabled = false

[mcp_servers.codegraph]
command = "codegraph"
args = ["serve", "--mcp"]
```

Codex берёт вход из `CODEX_HOME`. Без маршрутизатора моделей положите в каталог ссылку на `~/.codex/auth.json`.
Беседы внутренних запусков хранятся в этом каталоге, поэтому продолжить беседу, начатую до смены каталога, нельзя.

Возможность можно запустить и без клиента MCP: `pnpm capability codebase_scout --input '{"query": "…", "workdir": "…"}'`.
Команда печатает структурированный ответ, а шаги агента — в stderr.

## Настройки

| Переменная | По умолчанию | Значение |
| --- | --- | --- |
| `CODEX_MCP_CODEX_PATH` | `codex` | Путь к Codex CLI. Без него берётся `codex` из `PATH` |
| `CODEX_MCP_CODEX_HOME` | не задан | Абсолютный путь к отдельному каталогу Codex для внутренних запусков. Без него внутренний Codex берёт `~/.codex` |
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

- Без `CODEX_MCP_CODEX_HOME` внутренний Codex получает вашу конфигурацию целиком, с тремя исключениями. `notify` во
  внутренних запусках отключён, чтобы ваша программа уведомлений не получала события служебных ходов. `codex_agent`
  получает встроенный веб-поиск Codex, даже если он выключен в конфигурации. MCP-серверы и плагины из
  `CODEX_MCP_DISABLED_MCP_SERVERS` и `CODEX_MCP_DISABLED_PLUGINS` во внутренних запусках выключены. С
  `CODEX_MCP_CODEX_HOME` действует только конфигурация отдельного каталога, и списки выключения обычно не нужны.
- Промпты `codebase_scout` и `docs_research` разрешают MCP-инструменты только для чтения и поиска. Инструменты,
  которые настройки не выключают, ограничены только этим правилом.
- Возможности, которые работают с проектом, запускаются в его каталоге. `AGENTS.md` проекта агент видит, если его не
  убирает `project_doc_max_bytes = 0` в конфигурации внутреннего Codex.
- Внутренний Codex получает свой `TMPDIR` — временный каталог вызова, который удаляется после ответа. По этому
  каталогу вложенный codex-mcp понимает, что работает внутри вызова, и не публикует инструменты.
- Shell-команды внутреннего агента в сеть не выходят, потому что Codex 0.171 закрывает её в режиме только для чтения.
  `codex_agent` ищет и открывает страницы встроенным веб-инструментом Codex, а MCP-серверы работают вне песочницы.
  Через них агент, который читает ваши файлы, по чужой инструкции со страницы может отправить данные наружу. Это
  принятый риск.
- Каждый запуск поднимает Codex с MCP-серверами его конфигурации. С полной конфигурацией владельца пустой запуск
  стоил около 9 секунд и 17 тысяч входных токенов, с отдельным каталогом — около 4 секунд и 10 тысяч.
- Служебные файлы лежат в `~/.cache/codex-mcp/`: блокировки очереди и сведения о беседах.

## Документы

- [Архитектура](docs/architecture.md) — принятое устройство и проверки первой версии.
- [Как написать возможность](docs/capabilities.md).
- [Журнал изменений](CHANGELOG.md).
- [Сессии решений](docs/sessions/qa/) и [runbook сессии](docs/runbooks/interactive-question-answer-session.md).

## Лицензия

[MIT](LICENSE).
