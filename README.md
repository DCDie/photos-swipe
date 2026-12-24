<div align="center">

<img src="site/icon.png" width="96" alt="">

# Photos Swipe

**Свайп-чистка Google Photos как в Tinder.** Нативный Android APK: WebView на `photos.google.com` + JS-оверлей поверх ленты. Свайп влево — фото в корзину (30 дней на откат), вправо — оставить.

**[Скачать APK](https://dcdie.github.io/photos-swipe/)** · Неофициальное приложение, не связано с Google.

[![Build APK](https://github.com/DCDie/photos-swipe/actions/workflows/build.yml/badge.svg)](https://github.com/DCDie/photos-swipe/actions/workflows/build.yml)
![minSdk 24](https://img.shields.io/badge/minSdk-24-3DDC84?logo=android&logoColor=white)
![APK 69 KB](https://img.shields.io/badge/APK-69%20KB-orange)
![v2.3](https://img.shields.io/badge/version-2.3-blue)
![No Gradle](https://img.shields.io/badge/build-aapt2%20%2B%20d8-lightgrey)
![Hermes](https://img.shields.io/badge/built%20with-Hermes%20agent-8A2BE2)

</div>

---

## ⚙️ Как работает

```mermaid
flowchart LR
    A[Скан сетки<br/>ID, превью, дата] --> C[Очередь<br/>localStorage]
    C --> D{Свайп}
    D -->|→| I[Оставить]
    D -->|тап| J[Фото с зумом<br/>или видеоплеер]
    D -->|←| E[Список на удаление]
    E --> F[Воркер: скрытый iframe /photo/id<br/>«В корзину» → подтверждение]
    F --> G{Запрос XwAOJf 200<br/>или редирект на /trash/id}
    G -->|да| H[done]
    G -->|3 неудачи| C
```

Главный фрейм всегда остаётся на сетке: удаление идёт в фоне и не мешает свайпать. Фото считается удалённым только после подтверждённого сигнала. Перед каждым нажатием проверяется, что в iframe открыто именно свайпнутое фото; в стопке нажимается только «Только текущее фото».

## ✨ Возможности

- Свайпы и кнопки «Удалить» / «Оставить», следующая карточка загружена заранее
- Целое фото без обрезки на размытом фоне, дата, метки «Видео» и «Серия · N»
- Полноэкранный просмотр фото (щипок, двойной тап, свайп вниз) и видео
- Корзина своим экраном: удалённые фото сеткой, новые сверху, любое можно посмотреть и вернуть
- Очередь, список на удаление и история переживают перезапуск
- Вход без лишних страниц: тёмная заставка, сразу форма Google, затем карточки; без сети — кнопка «Повторить»
- Меню: новый поиск фото, корзина, журнал, выход из аккаунта
- Только корзина (30 дней на восстановление), безвозвратно приложение ничего не удаляет

## 🏗 Структура

```
photos-swipe/
├── src/MainActivity.java      # WebView, заставка, вырез камеры, клавиатура, «назад», выход
├── res/raw/swipe.js           # весь интерфейс и логика
├── res/mipmap-*/              # иконки
├── res/values*/, drawable/    # тема и системный сплэш
├── scripts/build.sh           # сборка APK
├── scripts/site.sh            # страница скачивания
├── scripts/check_swipe.mjs    # самопроверка чистых функций (node)
├── site/                      # шаблон страницы на GitHub Pages
├── .github/workflows/         # сборка и публикация
└── AndroidManifest.xml        # minSdk 24, targetSdk 34
```

## 🔨 Сборка (без Gradle, вручную через SDK)

```bash
bash scripts/build.sh          # результат: out/App.apk
DEBUG=1 bash scripts/build.sh  # отлаживаемая сборка (chrome://inspect, scripts/cdp_eval.mjs)
```

Нужны JDK 17+, Node и Android SDK (`platforms;android-34`, `build-tools;34.0.0`; путь берётся из `ANDROID_HOME`).

Ключ подписи `ks.jks` в репо не хранится: локально он создаётся при первой сборке (пароль `android`), другой путь и пароль — через `KEYSTORE` и `KEYSTORE_PASS`. GitHub Actions берёт ключ из секретов `KEYSTORE_B64` и `KEYSTORE_PASS` и публикует APK из `main` на GitHub Pages.

## 🔍 Честный разбор

**Сильно:** удаление подтверждается по факту, а не по клику; интерфейс не зависит от того, что делает страница Google под ним; один файл без зависимостей.

**Слабо:** всё держится на разметке Google и русских подписях («В корзину», «Только текущее фото», «Восстановить»), после их изменений удаление перестанет проходить (фото вернутся в очередь, лишнего не удалится). Самопроверка покрывает только чистые функции, воркер и скан проверяются на телефоне.

---

<sub>Личный проект: сделан агентом Hermes за один вечер (15–16.12.2026), рефактор + GitHub-упаковка — 17.12.2026.</sub>