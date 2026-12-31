<div align="center">

<a href="https://dcdie.github.io/photos-swipe/"><img src="site/img/banner.png" width="100%" alt="Swipoteka: sort Google Photos by swiping"></a>

<h3>Sort Google Photos by swiping: left to trash, right to keep.</h3>

<a href="https://github.com/DCDie/photos-swipe/releases/latest/download/swipoteka.apk"><b>Download the APK</b></a> · <a href="https://dcdie.github.io/photos-swipe/"><b>Try the demo in your browser</b></a> · <a href="#swipoteka-по-русски"><b>По-русски</b></a>

The app was previously called Photos Swipe: an installed copy updates in place and keeps its data. There is also an <a href="https://github.com/DCDie/swipoteka">iPhone version</a>.

[![Release](https://img.shields.io/github/v/release/DCDie/photos-swipe)](https://github.com/DCDie/photos-swipe/releases/latest)
[![Build](https://github.com/DCDie/photos-swipe/actions/workflows/build.yml/badge.svg)](https://github.com/DCDie/photos-swipe/actions/workflows/build.yml)
![Android 7.0+](https://img.shields.io/badge/Android-7.0%2B-3DDC84?logo=android&logoColor=white)
![APK about 80 KB](https://img.shields.io/badge/APK-~80%20KB-34d399)

*An unofficial Android app for sorting Google Photos by swiping. Interface in English and Russian.*

</div>

<table align="center">
<tr>
<td width="300"><img src="site/img/demo.gif" width="280" alt="Photos being swiped left and right"></td>
<td>

**One photo, one decision.** Swipe left and it goes to the trash, swipe right and it stays.

**Mistakes are fine.** You can restore a photo from the trash for 30 days.

**Free, no ads.** A tiny APK for Android 7.0 and later.

</td>
</tr>
</table>

<table align="center">
<tr>
<td align="center"><img src="site/img/shot-delete-en.webp" width="200" alt="Swipe left: DELETE stamp"><br><sub>Left: to trash</sub></td>
<td align="center"><img src="site/img/shot-keep-en.webp" width="200" alt="Swipe right: KEEP stamp"><br><sub>Right: keep</sub></td>
<td align="center"><img src="site/img/shot-video-en.webp" width="200" alt="Video card"><br><sub>Videos play in the app</sub></td>
<td align="center"><img src="site/img/shot-trash-en.webp" width="200" alt="Trash screen"><br><sub>Trash with restore</sub></td>
</tr>
</table>

## What it does

- Shows one photo or video at a time: swipe, or tap Delete and Keep.
- Tap a photo to open it full screen and zoom; videos play too.
- Only moves photos to the Google Photos trash, never deletes permanently. Open the trash in the app to view and restore.
- Keeps a list of the photos you kept, so you can still send one to the trash.
- Saves progress on the phone, so you can continue later.
- Finds and downloads new versions from GitHub releases; you install them with one tap.
- English or Russian, following the phone language (Android 13+ also lets you pick it per app in system settings).

## Install

1. [Download the APK](https://github.com/DCDie/photos-swipe/releases/latest/download/swipoteka.apk) on a phone with Android 7.0 or later.
2. Open the file. If Android asks, allow installs from this source.
3. Play Protect may warn about an app from outside Google Play. If you trust the source, tap More details → Install anyway.
4. Open Swipoteka and sign in on Google's page. Internet is required.

## Privacy

You sign in on Google's own page inside the app. The app has no servers or analytics of its own, and the source code is here. It opens Google Photos inside itself and presses the same buttons you would, so to Google it is your usual sign-in and your own actions. Besides Google, it only contacts GitHub to check for a newer version and download it.

## FAQ

**What if I deleted by mistake?** Open the trash from the app menu and restore the photo. It stays there for 30 days, then Google deletes it for good.

**Why isn't it on Google Play?** It is an unofficial personal project distributed as an APK file.

**Can it break if Google changes something?** Yes. It relies on the Google Photos page layout and button labels. If they change, deleting may stop working until the app is updated (photos go back to the queue; nothing extra is deleted).

## Build

A native Android app without Gradle: a WebView on `photos.google.com` with a JavaScript overlay (`res/raw/swipe.js`). Needs JDK 17+, Node and the Android SDK (`platforms;android-34`, `build-tools;34.0.0`, found through `ANDROID_HOME`).

```bash
bash scripts/build.sh          # result: out/App.apk
DEBUG=1 bash scripts/build.sh  # debuggable build (chrome://inspect)
```

The signing key `ks.jks` is not in the repo: it is created on the first local build (password `android`); override with `KEYSTORE` and `KEYSTORE_PASS`. The project structure and internals are described in the Russian section below.

Open source under the [MIT](LICENSE) license.

<sub>Unofficial app: not affiliated with or endorsed by Google. Google Photos is a trademark of Google.</sub>

## Swipoteka по-русски

<div align="center">

<h3>Разберите Google Фото свайпами: влево — в корзину, вправо — оставить.</h3>

<a href="https://github.com/DCDie/photos-swipe/releases/latest/download/swipoteka.apk"><img src="site/img/download.svg" width="320" alt="Скачать APK"></a>

<a href="https://dcdie.github.io/photos-swipe/"><b>Попробовать демо в браузере</b></a>

Раньше приложение называлось Photos Swipe: установленное обновляется поверх, данные сохраняются. Есть и <a href="https://github.com/DCDie/swipoteka">версия для iPhone</a>.

[![Релиз](https://img.shields.io/github/v/release/DCDie/photos-swipe?label=%D1%80%D0%B5%D0%BB%D0%B8%D0%B7)](https://github.com/DCDie/photos-swipe/releases/latest)
[![Сборка](https://github.com/DCDie/photos-swipe/actions/workflows/build.yml/badge.svg)](https://github.com/DCDie/photos-swipe/actions/workflows/build.yml)
![Android 7.0+](https://img.shields.io/badge/Android-7.0%2B-3DDC84?logo=android&logoColor=white)
![APK около 80 КБ](https://img.shields.io/badge/APK-~80%20%D0%9A%D0%91-34d399)

*Неофициальное Android-приложение. Интерфейс на русском и английском.*

</div>

<table align="center">
<tr>
<td width="300"><img src="site/img/demo.gif" width="280" alt="Фото смахивают влево и вправо"></td>
<td>

**Одно фото — одно решение.** Смахнули влево — снимок уходит в корзину, вправо — остаётся.

**Ошибиться не страшно.** Из корзины фото можно вернуть в течение 30 дней.

**Бесплатно и без рекламы.** Маленький APK для Android 7.0 и новее.

</td>
</tr>
</table>

<table align="center">
<tr>
<td align="center"><img src="site/img/shot-delete.webp" width="200" alt="Свайп влево: штамп «Удалить»"><br><sub>Влево — в корзину</sub></td>
<td align="center"><img src="site/img/shot-keep.webp" width="200" alt="Свайп вправо: штамп «Оставить»"><br><sub>Вправо — оставить</sub></td>
<td align="center"><img src="site/img/shot-video.webp" width="200" alt="Карточка с видео"><br><sub>Видео прямо в приложении</sub></td>
<td align="center"><img src="site/img/shot-trash.webp" width="200" alt="Экран корзины"><br><sub>Корзина с восстановлением</sub></td>
</tr>
</table>

### Почему это удобно

- Не нужно выделять фото в сетке: смотрите на одно и решаете.
- Свайпайте или нажимайте кнопки «Удалить» и «Оставить».
- Нажмите на фото, чтобы открыть его на весь экран и приблизить. Видео тоже открываются.
- Приложение только перемещает в корзину и само ничего не удаляет безвозвратно.
- Корзина открывается прямо в приложении: можно посмотреть и вернуть фото.
- Список оставленных фото: откройте любое и, если передумали, отправьте в корзину.
- Прогресс сохраняется на телефоне — можно прерваться и продолжить позже.
- Само находит и скачивает новые версии из релизов на GitHub; установка — в одно нажатие.

### Установка

1. [Скачайте APK](https://github.com/DCDie/photos-swipe/releases/latest/download/swipoteka.apk) на телефон с Android 7.0 или новее.
2. Откройте файл. Если Android попросит, разрешите установку из этого источника.
3. Play Protect может предупредить о приложении не из Google Play. Если доверяете источнику, нажмите «Подробнее» → «Всё равно установить».
4. Откройте Swipoteka и войдите в аккаунт на странице Google. Нужен интернет.

### Вопросы

<details>
<summary><b>Это безопасно?</b></summary>

Вход выполняется на странице самого Google. У приложения нет своих серверов и аналитики, а исходный код лежит здесь, на GitHub, — можно посмотреть, что оно делает. Кроме Google, оно обращается только к GitHub: проверить и скачать новую версию.
</details>

<details>
<summary><b>Что видит Google?</b></summary>

Приложение открывает Google Фото внутри себя и нажимает те же кнопки, что и вы. Для Google это ваш обычный вход и ваши действия в аккаунте.
</details>

<details>
<summary><b>Что, если я удалил по ошибке?</b></summary>

Откройте корзину в меню приложения и верните фото. Оно лежит там 30 дней, потом Google удаляет его окончательно.
</details>

<details>
<summary><b>Почему приложения нет в Google Play?</b></summary>

Это неофициальный личный проект. Он распространяется APK-файлом, поэтому Android и Play Protect могут показать предупреждение.
</details>

<details>
<summary><b>Может ли оно сломаться, если Google что-то поменяет?</b></summary>

Да. Приложение опирается на разметку и подписи кнопок Google Фото. Если они изменятся, удаление может перестать проходить, пока приложение не обновят.
</details>

### Для разработчиков

<details>
<summary><b>Как это работает, структура, сборка и ограничения</b></summary>

Нативный Android APK: WebView на `photos.google.com` и JS-оверлей поверх ленты.

#### Как работает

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

#### Структура

```
photos-swipe/
├── src/MainActivity.java      # WebView, заставка, вырез камеры, клавиатура, «назад», выход
├── src/Updater.java           # обновление из релизов GitHub
├── res/raw/swipe.js           # весь интерфейс и логика
├── res/mipmap-*/              # иконки
├── res/values*/, drawable/    # тема, системный сплэш и строки (values — английские, values-ru — русские)
├── res/xml/locales_config.xml # языки для выбора в настройках Android 13+
├── scripts/build.sh           # сборка APK
├── scripts/site.sh            # страница скачивания
├── scripts/shots.mjs          # картинки для README и сайта
├── scripts/check_swipe.mjs    # самопроверка чистых функций (node)
├── site/                      # шаблон страницы на GitHub Pages (EN/RU), картинки в img/
├── .github/workflows/         # сборка, релиз и публикация
└── AndroidManifest.xml        # версия, minSdk 24, targetSdk 35
```

#### Сборка (без Gradle, вручную через SDK)

```bash
bash scripts/build.sh          # результат: out/App.apk
DEBUG=1 bash scripts/build.sh  # отлаживаемая сборка (chrome://inspect, scripts/cdp_eval.mjs)
```

Нужны JDK 17+, Node и Android SDK (`platforms;android-34`, `build-tools;34.0.0`; путь берётся из `ANDROID_HOME`).

Ключ подписи `ks.jks` в репо не хранится: локально он создаётся при первой сборке (пароль `android`), другой путь и пароль — через `KEYSTORE` и `KEYSTORE_PASS`. GitHub Actions берёт ключ из секретов `KEYSTORE_B64` и `KEYSTORE_PASS`, публикует APK из `main` на GitHub Pages и, если для `versionName` ещё нет тега, создаёт релиз.

#### Честный разбор

**Сильно:** удаление подтверждается по факту, а не по клику; интерфейс (английский и русский) не зависит от того, что делает страница Google под ним; один файл без зависимостей.

**Слабо:** всё держится на разметке Google и русских подписях (скрытые фреймы при любом языке открываются с `hl=ru`) («В корзину», «Только текущее фото», «Восстановить»), после их изменений удаление перестанет проходить (фото вернутся в очередь, лишнего не удалится). Самопроверка покрывает только чистые функции, воркер и скан проверяются на телефоне.

---

Личный проект: сделан агентом Hermes за один вечер (15–16.12.2026), рефактор и GitHub-упаковка — 17.12.2026.

</details>

---

Код открыт по лицензии [MIT](LICENSE).

<sub>Неофициальное приложение: не связано с Google и не одобрено им. Google Фото — товарный знак Google.</sub>
