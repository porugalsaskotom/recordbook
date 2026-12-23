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

Worker принимает Telegram webhook на пути `/webhook`. В личном чате владельца команда `/start` открывает главный экран Recordbook. Бот поддерживает создание категорий и объектов, вложенные категории и переименование. Навигация выполняется через inline-кнопки, а основной экран обновляется редактированием одного сообщения бота.

Текстовые названия пользователь отправляет обычным сообщением. Бот использует это сообщение как ввод и обновляет основной экран, не отправляя отдельное сообщение-подсказку. Другие чаты и пользователи не обслуживаются.

Для защиты и обработки повторных доставок Telegram Worker использует секрет webhook, ограничение по Telegram ID владельца и таблицу `telegram_updates` в D1. Состояние интерфейса, категории и объекты хранятся в D1.

Не отправляйте Telegram-токен в чат и не добавляйте его в GitHub.

## Cloudflare

- Worker: `recordbook-bot`
- Production D1: `recordbook-db`
- GitHub-репозиторий подключён к Workers Builds для автоматического развёртывания коммитов в `main`
- Секреты Worker: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `OWNER_TELEGRAM_ID`

Перед проверкой добавьте в Cloudflare Worker secrets значения:
- `TELEGRAM_BOT_TOKEN` - токен из BotFather
- `TELEGRAM_WEBHOOK_SECRET` - случайная строка из букв, цифр, `_` и `-`; сохраните её, она понадобится при регистрации webhook
- `OWNER_TELEGRAM_ID` - ваш числовой Telegram ID; его можно узнать у `@userinfobot`

Для регистрации webhook без локальной копии репозитория используйте GitHub Actions:

1. Откройте [секреты Actions](https://github.com/porugalsaskotom/recordbook/settings/secrets/actions) и нажмите **New repository secret**.
2. Добавьте `TELEGRAM_BOT_TOKEN` со значением токена BotFather и `TELEGRAM_WEBHOOK_SECRET` с тем же значением, которое сохранено в Cloudflare Worker. Эти секреты нужны GitHub Actions только для вызова Telegram `setWebhook`. `OWNER_TELEGRAM_ID` в GitHub добавлять не нужно.
3. Откройте вкладку [Actions](https://github.com/porugalsaskotom/recordbook/actions), выберите **Register Telegram webhook**, нажмите **Run workflow**, затем ещё раз **Run workflow**.
4. Убедитесь, что запуск завершился зелёной отметкой и сообщением `Telegram webhook registered successfully.`. После этого отправьте боту `/start` в личном чате.

Workflow использует только секреты репозитория, не записывает их в файлы и не печатает токен в лог. Токен не добавляйте в исходники, README или другие коммиты.

## Локальная разработка

Установите зависимости командой `npm install`. Локальные секреты при необходимости задаются в игнорируемом Git файле `.dev.vars`; используйте имена из раздела Cloudflare и не коммитьте этот файл.

- `npm run dev` - запустить локальный Worker
- `npm run d1:migrate:local` - применить миграции к локальной D1

Production-миграции выполняются отдельно от развёртывания Worker. Для этого добавлен отдельный ручной workflow **Apply production D1 migrations** в GitHub Actions.

Перед первым запуском добавьте в GitHub Actions repository secrets:
- `CLOUDFLARE_API_TOKEN` - Cloudflare API token с правом редактирования D1 для нужного аккаунта
- `CLOUDFLARE_ACCOUNT_ID` - ID Cloudflare-аккаунта, в котором находится `recordbook-db`

После этого откройте [Actions](https://github.com/porugalsaskotom/recordbook/actions), выберите **Apply production D1 migrations** и нажмите **Run workflow**. Workflow применит только ещё не применённые миграции из каталога `migrations/`. Повторный запуск безопасен: уже применённые миграции Wrangler пропускает.

Запускайте workflow после добавления новой SQL-миграции и до проверки функциональности, которая от неё зависит. Обычные изменения кода не требуют ручного запуска этого workflow. Production-миграции намеренно не запускаются автоматически при каждом deploy.

## Стандарты проекта

Проект наследует применимые правила [Project Standards](https://github.com/porugalsaskotom/project-standards). В этом репозитории хранятся только инструкции и решения, специфичные для Recordbook. Начните с [AGENTS.md](AGENTS.md).
