# Recordbook

Личный Telegram-бот для записей о вещах и других объектах или понятиях, которые хочется учитывать.

## Согласованный объём

- Первая версия предназначена для одного пользователя.
- Есть два понятия: категория и объект.
- Категория имеет название и может содержать объекты и другие категории.
- Объект на первом этапе имеет только название.
- Категории могут быть вложенными; объект не содержит вложенных данных.
- Количества пока нет: бот не хранит и не вычисляет количество объектов или категорий.
- Подробное описание пользовательского поведения находится в [docs/BOT_BEHAVIOR.md](docs/BOT_BEHAVIOR.md).
- Разработка идёт небольшими шагами: сначала базовые сценарии, затем проверка в работающем боте и согласование следующих возможностей.

## Технологии

- JavaScript с ES modules
- Cloudflare Workers
- Cloudflare D1
- Wrangler для локальной разработки и конфигурации Worker

## Telegram-сценарий

Worker принимает Telegram webhook на пути `/webhook`. В личном чате владельца команда `/start` открывает главный экран Recordbook. Бот поддерживает проекты, создание категорий и объектов, вложенные категории и переименование. Главный экран показывает список проектов и кнопку `➕` в одном сообщении бота; добавление в остальных списках также запускается последней кнопкой `➕`.

Текстовые названия пользователь отправляет обычным сообщением. Бот ведёт создание и редактирование в одном сообщении интерфейса, из которого началось действие, а `←` отменяет весь сценарий и возвращает исходный экран. Сценарии вынесены в application-модули; `index.js` отвечает за webhook, навигацию и сборку экранов. Другие чаты и пользователи не обслуживаются.

Для защиты и обработки повторных доставок Telegram Worker использует секрет webhook, ограничение по Telegram ID владельца и таблицу `telegram_updates` в D1. Состояние интерфейса, категории и объекты хранятся в D1.

Не отправляйте Telegram-токен в чат и не добавляйте его в GitHub.

## Инфраструктура и настройка

Recordbook использует стандартную инфраструктуру Telegram-ботов из [Project Standards](https://github.com/porugalsaskotom/project-standards):
- GitHub `main` → Cloudflare Workers Builds → автоматический production deploy
- Telegram webhook → Cloudflare Worker
- Cloudflare D1 для хранения данных
- GitHub Actions проверяет синтаксис JavaScript, применяет ожидающие D1-миграции и затем развёртывает Worker

Worker: `recordbook-bot`  
Production D1: `recordbook-db`

Runtime-конфигурация Worker:
- `TELEGRAM_BOT_TOKEN` - Cloudflare Secret
- `TELEGRAM_WEBHOOK_SECRET` - Cloudflare Secret
- `OWNER_TELEGRAM_ID` - Cloudflare Variable

Не добавляйте Telegram credentials в GitHub Actions. Подробная инструкция по подключению GitHub App, Workers Builds, созданию ключей и прав, регистрации webhook и запуску миграций находится в [Telegram bot setup guide](https://github.com/porugalsaskotom/project-standards/blob/main/project-setup/telegram-bot-cloudflare-setup.md).

## Стандарты проекта

Проект наследует применимые правила [Project Standards](https://github.com/porugalsaskotom/project-standards). В частности, списки, одно-сообщенческие сценарии создания и редактирования и обязательная кнопка отмены регулируются [общим стандартом интерфейса Telegram-ботов](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/telegram-bot-interface.md). В этом репозитории хранятся только инструкции и решения, специфичные для Recordbook. Начните с [AGENTS.md](AGENTS.md).
