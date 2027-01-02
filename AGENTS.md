# Инструкции для AI-агентов

Этот файл - точка входа для AI-работы в репозитории. Сначала прочитайте README, затем применимые общие стандарты и локальные документы.

## Общие стандарты

Recordbook наследует применимые правила [Project Standards](https://github.com/porugalsaskotom/project-standards). Общие правила остаются в исходном репозитории; не копируйте их сюда.

- [Инициализация и выбор стандартов](https://github.com/porugalsaskotom/project-standards/blob/main/project-setup/selection-guide.md) - выбрать только применимые документы и локальные инструкции.
- [Общение и совместная работа](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/communication.md) - решения, уточнения и отчёты пользователю.
- [Рабочий процесс разработки](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/development.md) - изменения, документация, проверки, Git и доставка.
- [Автономный режим](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/autonomous-mode.md) - когда пользователь поручил продолжающуюся работу.
- [Архитектура и данные](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/architecture.md) - границы модулей, расширение и совместимость данных.
- [Telegram-боты](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/telegram-bots.md) - Telegram updates, callback-кнопки и многошаговые сценарии.
- [Логирование и диагностика Telegram-ботов](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/telegram-bot-logging.md) - обязательный стандарт постоянных логов Cloudflare и диагностики агентом без специальных команд от владельца.
- [Стиль Telegram-кнопок](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/telegram-bot-interface.md) - обязательный документ для любого добавления, удаления или изменения кнопок, клавиатур, навигации и подписей действий. Читать автоматически, даже если пользователь не упоминает Project Standards.
- [Cloudflare Workers](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/cloudflare-workers.md) - настройки Workers, D1 и развёртывания.
- [Работа с текстами интерфейса](https://github.com/porugalsaskotom/project-standards/blob/main/writing-rules/workflow/interface-copy.md) - источник и проверка текста бота.
- [Типографика](https://github.com/porugalsaskotom/project-standards/blob/main/writing-rules/principles/typography.md) и [контекстный минимализм](https://github.com/porugalsaskotom/project-standards/blob/main/writing-rules/principles/interface-minimalism.md) - при создании или изменении пользовательского текста.

Перед работой по теме прочитайте общий документ и соответствующий локальный документ, если он существует. Отсутствие локального документа означает, что применяется общий стандарт напрямую.

## Подтверждённые решения Recordbook

- Первая версия предназначена одному пользователю.
- Категория имеет название и может содержать объекты и другие категории.
- Объект на текущем этапе имеет только название и не содержит вложенных данных.
- Количества и подсчёта количества категорий пока нет.
- Пользовательское поведение и границы первой версии описаны в [docs/BOT_BEHAVIOR.md](docs/BOT_BEHAVIOR.md). Перед изменением пользовательского поведения обязательно прочитайте этот документ.
- Разработка ведётся небольшими шагами: реализуйте согласованный минимум, проверьте его в работающем боте и только затем расширяйте функциональность после согласования.
- `/start` открывает главный экран Recordbook в личном чате владельца.
- Реализованы категории, вложенные категории, объекты, создание, переименование и подтверждаемое удаление.
- Размещение кнопки добавления и общая схема списков определяются [общим стандартом интерфейса Telegram-ботов](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/telegram-bot-interface.md). Не дублируйте его правила здесь; для Recordbook применяются перечисленные ниже локальные особенности экранов.
- Сообщение содержимого показывает название текущего экрана и текущий список элементов; пустое состояние не сопровождается отдельным текстом.
- Ввод названия после успешной обработки удаляется из чата, если Telegram позволяет удалить сообщение.
- Текстовые названия пользователь отправляет отдельным сообщением. Бот должен вести весь сценарий создания или редактирования в одном редактируемом сообщении интерфейса и сохранять в нём постоянную кнопку `←` для отмены всей операции. Общий порядок шагов и отмены определяется [стандартом интерфейса Telegram-ботов](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/telegram-bot-interface.md).

Не добавляйте другие команды, интерфейс или функции учёта без согласования.

## Локальные правила и структура

Отдельные локальные стандарты архитектуры и интерфейса пока не нужны. Добавляйте локальный документ только для подтверждённого правила или контракта Recordbook; в начале такого документа указывайте ссылку на общий источник, который он уточняет.

- `src/index.js` - webhook, обработка Telegram updates, состояние и навигация, сборка экранов
- `src/application/scenario-manager.js` - общий жизненный цикл сценариев: запуск, шаги, отмена, завершение и возврат к исходному экрану
- `src/application/recordbook-scenarios.js` - точка сборки и маршрутизации сценариев
- `src/application/project-scenarios.js`, `category-scenarios.js`, `object-scenarios.js`, `characteristic-scenarios.js` - предметные сценарии сущностей
- `src/application/scenario-text-input.js` - обработка текстовых ответов в сценариях
- `src/application/scenario-helpers.js` - общие вспомогательные операции сценариев
- `src/copy.js` - тексты пользовательского интерфейса
- `migrations/` - последовательные SQL-миграции D1
- `wrangler.toml` - настройки Worker и привязка production D1
- `.github/workflows/deploy-worker.yml` - проверка синтаксиса, применение ожидающих D1-миграций и деплой Worker
- `.github/workflows/apply-production-d1-migrations.yml` - ручное применение ожидающих production D1-миграций

D1 хранит таблицу `telegram_updates`, таблицы проектов, категорий, объектов и характеристик, а также `user_state` для идентификаторов сообщений интерфейса, текущего экрана и активного сценария. Сценарий сохраняет исходный контекст и ключ сообщения, в котором он начат. Схема расширяется последовательными миграциями.

## Безопасность и обработка Telegram

- Webhook доступен только методом POST по пути `/webhook` и требует `TELEGRAM_WEBHOOK_SECRET`.
- Обрабатывайте только сообщения и callback queries из личного чата с ID из `OWNER_TELEGRAM_ID`.
- Токен бота берётся из `TELEGRAM_BOT_TOKEN`.
- `TELEGRAM_BOT_TOKEN` и `TELEGRAM_WEBHOOK_SECRET` задаются как Cloudflare Worker secrets; `OWNER_TELEGRAM_ID` - как Cloudflare Worker variable. Для локальной разработки значения можно задать в игнорируемом `.dev.vars`. Не коммитьте их и не выводите секреты в логи.
- Webhook регистрируется отдельно при первоначальной настройке или изменении URL, секрета либо набора update types; не регистрируйте его при каждом деплое.
- Workflow не должен печатать токен, webhook-секрет или URL Telegram Bot API в логи.
- Claim Telegram update по `update_id` должен быть атомарным и иметь истекающую processing lease. Успешно обработанный update повторно не выполняется.
- Не обещайте exactly-once для Telegram API и D1: это не одна транзакция. Сохраняйте retry-путь и известное окно возможного повтора после сбоя.

## Cloudflare и Git

- Production Worker и D1: `recordbook-bot` и `recordbook-db`.
- Recordbook использует стандартную инфраструктуру [Telegram-ботов на Cloudflare Workers](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/telegram-bot-cloudflare.md). Подробная настройка GitHub, Cloudflare Builds, секретов, webhook и миграций описана в [руководстве Project Standards](https://github.com/porugalsaskotom/project-standards/blob/main/project-setup/telegram-bot-cloudflare-setup.md).
- Операционные логи включены в `wrangler.toml`: Workers Logs, invocation logs, persistent storage и sampling 100%. Для каждого принятого Telegram update код пишет структурированные события `telegram.update.started`, `telegram.update.completed`, `telegram.update.failed` или `telegram.update.deferred`. Для диагностики используй Cloudflare Workers Logs; не добавляй обычное логирование в D1. Не логируй payload и текст сообщений, callback data целиком, секреты или лишние пользовательские данные. Таблица `webhook_errors` - устаревшее хранилище прежней реализации; код больше в неё не записывает.
- GitHub Actions workflow `Deploy Recordbook Worker` автоматически проверяет синтаксис, применяет ожидающие D1-миграции и развёртывает коммиты `main`. Не запускайте ручной deploy при обычной разработке.
- Production D1 migrations автоматически применяются перед деплоем Worker в `deploy-worker.yml`; ручной workflow `Apply production D1 migrations` остаётся доступен для отдельного запуска. Оба используют GitHub secrets `CLOUDFLARE_API_TOKEN` и `CLOUDFLARE_ACCOUNT_ID`; токену нужны права на применение D1-миграций и деплой Worker.
- Не удаляйте и не пересоздавайте production D1 или данные в ходе обычных изменений.

## Начало задачи

1. Прочитайте README и соответствующие стандарты и локальные документы.
2. Осмотрите текущую структуру проекта и затронутые потоки.
3. Сделайте минимальное согласованное изменение; не добавляйте зависимости и архитектурные слои без ясной необходимости.
4. Объясните значимые архитектурные, безопасностные, стоимостные или эксплуатационные компромиссы до выбора.
5. Обновите документацию, если изменились поведение, настройка или структура.

Наследуйте общий Development workflow: по умолчанию не добавляйте и не запускайте тесты, сборки, линтеры или CI, если пользователь не попросил или проектное правило этого не требует.
