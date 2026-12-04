# Сборка, установка и обновление

## PWA и Windows

Выполните npm ci и npm run build. Публикуйте содержимое dist по HTTPS. Для GitHub Pages выберите GitHub Actions в Settings → Pages и запустите workflow CI. Ссылки на ресурсы относительные, поэтому подходит и подпапка репозитория.

Для установки откройте сайт в Chrome или Edge и выберите установку приложения в меню браузера. На iPhone или iPad откройте сайт в Safari и добавьте его на экран «Домой» через меню «Поделиться». При первой загрузке откройте приложение онлайн и дождитесь установки service worker. Для локальной проверки используйте npm run preview.

Сохраняйте тот же домен и путь при обновлениях. Когда новая версия готова, приложение покажет «Обновить». Кнопка ждёт окончания активной тренировки. Данные находятся в профиле браузера. При смене адреса сайта перенесите данные через ZIP.

## Android и Huawei

Для сборки нужны JDK 21, Android SDK 36 и Build Tools 36.0.0. Приложение использует Android WebView и локальные уведомления. Основной интерфейс и записи работают без Google Mobile Services. Для работы интерфейса нужен актуальный Android System WebView.

1. Выполните npm ci и npm run native:sync.
2. Установите ANDROID_HOME и JAVA_HOME. В каталоге android запустите gradlew.bat :app:assembleDebug на Windows или ./gradlew :app:assembleDebug на macOS/Linux.
3. Установите подписанный отладочным ключом файл android/app/build/outputs/apk/debug/app-debug.apk. Если Android спросит разрешение на установку из выбранного источника, подтвердите его для этого источника.

Для релиза создайте собственный ключ, подпишите сборку через Android Studio и храните ключ за пределами репозитория. Сохраняйте applicationId fit.makak.app и тот же ключ подписи для обновлений. Повышайте versionCode. При переходе между разными ключами сначала экспортируйте ZIP, затем удалите старую сборку, установите новую и восстановите данные.

## iOS и iPadOS

На macOS установите Xcode, выполните npm ci и npm run native:sync. Откройте ios/App/App.xcodeproj в Xcode. Выберите команду разработчика и включите capability HealthKit для App ID. Разрешите подписание и запустите продукт App на своём устройстве. Для TestFlight создайте Archive и отправьте его через Organizer. Для обновлений сохраняйте bundle ID и увеличивайте номер сборки.

## Автоматические проверки

npm run typecheck, npm run lint, npm test, npm run build, затем npx playwright install chromium и npm run test:e2e.
