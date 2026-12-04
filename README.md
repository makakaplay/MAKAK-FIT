# MAKAK FIT 4.1 · Exercise Studio

[Изменения и оценка рабочей сборки для 5.0.0](TRAINING_5_WORKING.md).

[Библиотека и 3D-демонстрации версии 4.1](EXERCISE_STUDIO_4.1.md).

[Изменения и проверка версии 4.0](TRAINING_PRO_4.0.md).

[Signature Edition: release criteria and outstanding verification](SIGNATURE_3.0.md).

[Premium Experience: changes and verification](PREMIUM_2.9.md).

[Encrypted shared-folder snapshots and release signing](SECURITY_2.8.md).

[Wearable Ecosystem: supported workflows and limitations](WEARABLE_2.7.md).

[Body & Progress: behavior and limitations](PROGRESS_2.6.md).

[Nutrition Experience: behavior, sources and limitations](NUTRITION_2.5.md).

[Smart Coach cycles: behavior and limitations](COACH_2.4.md).

[LIVE Experience: behavior and limitations](LIVE_2.3.md).

[Motion design: behavior and QA](MOTION_2.2.md).

[Exercise Animation: coverage and limitations](MOTION_2.1.md).

Итоговый объём и контроль качества: [ULTIMATE_2.0.md](ULTIMATE_2.0.md).

Защищённый перенос и ограничения: [ECOSYSTEM_1.9.md](ECOSYSTEM_1.9.md).

Методика статистики и отчётов: [ANALYTICS_1.8.md](ANALYTICS_1.8.md).

Расширенный локальный импорт и ограничения: [WEARABLE_1.7.md](WEARABLE_1.7.md).

Методика и ограничения: [SLEEP_1.6.md](SLEEP_1.6.md).

Питание, источники и ограничения: [NUTRITION_1.5.md](NUTRITION_1.5.md).

Локальный помощник и правила: [COACH_1.4.md](COACH_1.4.md).

Новые тренировочные инструменты: [WORKOUT_1.3.md](WORKOUT_1.3.md).

Визуальные изменения и ограничения: [DESIGN_1.2.md](DESIGN_1.2.md).

Изменения 1.1 и сценарии проверки: [STABILITY_1.1.md](STABILITY_1.1.md).

Русскоязычный дневник тренировок, питания, сна и восстановления с локальным профилем. Основные записи доступны офлайн. Интернет нужен для первой загрузки PWA, обновлений и установки зависимостей при сборке.

- LIVE-тренировки с таймерами, шаблонами, историей и рекордами.
- Дневники питания, воды, сна, самочувствия и замеров тела.
- Календарь, графики прогресса и локальные рекомендации на основе записей.
- Двенадцать тем, два персонажа, настраиваемая главная и резервные копии ZIP.
- Нативные проекты Android и iOS и устанавливаемая веб-версия для совместимых браузеров, включая Windows.

## Запуск из исходников

Node.js 22.12 или новее. Используйте npm и зафиксированный package-lock.json.

    npm ci
    npm run dev

Для проверки сборки и офлайн-режима выполните npm run build, затем npm run preview. Откройте показанный локальный адрес. На другом устройстве PWA должна обслуживаться через HTTPS.

- [Установка и обновление](BUILD.md)
- [Архитектура](ARCHITECTURE.md)
- [Интеграции](INTEGRATIONS.md)
- [Конфиденциальность](PRIVACY.md)
- [Безопасность](SECURITY.md)
- [Результаты проверок и ограничения](TEST_REPORT.md)
- [Сторонние материалы](THIRD_PARTY_NOTICES.md)
