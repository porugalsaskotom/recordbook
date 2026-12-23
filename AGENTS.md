# Инструкции для AI-агентов

## Проект

Recordbook — личный Telegram-бот на TypeScript, Cloudflare Workers и Cloudflare D1. Первая версия предназначена для одного пользователя. Реализуйте только сценарии, которые согласованы с пользователем; не добавляйте функции или обобщённые механизмы на предположениях о будущем.

## Общие стандарты

Перед изменениями прочитайте применимые документы Project Standards:

- [Рабочий процесс разработки](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/development.md) — обязательный источник правил по изменениям, проверкам, Git и доставке.
- [Общение и совместная работа](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/communication.md) — решения, уточнения и отчёты пользователю.
- [Архитектура и работа с данными](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/architecture.md) — границы модулей, расширяемость и совместимость хранимых данных.
- [Telegram-боты](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/telegram-bots.md) — если изменяется обработка Telegram updates, callback-кнопки или многошаговые сценарии.
- [Cloudflare Workers](https://github.com/porugalsaskotom/project-standards/blob/main/project-workflow/cloudflare-workers.md) — если изменяются развёртывание, настройки Workers или ресурсы Cloudflare.
- [Тексты интерфейса](https://github.com/porugalsaskotom/project-standards/blob/main/writing-rules/workflow/interface-copy.md), [типографика](https://github.com/porugalsaskotom/project-standards/blob/main/writing-rules/principles/typography.md) и [минимализм интерфейса](https://github.com/porugalsaskotom/project-standards/blob/main/writing-rules/principles/interface-minimalism.md) — при изменении текста бота.

У проекта пока нет локальных стандартов. Если позже появятся локальные документы, сначала прочитайте их и соответствующие общие источники.

## Ограничения и безопасность

- Не добавляйте Telegram-токен, Cloudflare-токены, webhook secrets или другие секреты в Git.
- Не сохраняйте реальные пользовательские данные в исходниках, примерах или документации.
- Перед добавлением зависимости, внешнего сервиса или существенного архитектурного решения объясните его назначение и компромиссы пользователю.
- Сначала согласуйте поведение продукта; не расширяйте объём самостоятельно.

## Текущее состояние

Сначала требуется определить и согласовать первые пользовательские сценарии. Не предполагайте, что команды, кнопки или схема данных уже выбраны.
