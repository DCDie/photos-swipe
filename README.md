<div align="center">

<a href="https://dcdie.github.io/photos-swipe/"><img src="site/img/banner.png" width="100%" alt="Swipoteka: разбор Google Фото свайпами"></a>

<h3>Разберите Google Фото свайпами: влево — в корзину, вправо — оставить.</h3>

<a href="https://github.com/DCDie/photos-swipe/releases/latest/download/swipoteka.apk"><img src="site/img/download.svg" width="320" alt="Скачать APK"></a>

<a href="https://dcdie.github.io/photos-swipe/"><b>Попробовать демо в браузере</b></a>

Раньше приложение называлось Photos Swipe: установленное обновляется поверх, данные сохраняются. Есть и <a href="https://github.com/DCDie/swipoteka">версия для iPhone</a>.

[![Релиз](https://img.shields.io/github/v/release/DCDie/photos-swipe?label=%D1%80%D0%B5%D0%BB%D0%B8%D0%B7)](https://github.com/DCDie/photos-swipe/releases/latest)
[![Сборка](https://github.com/DCDie/photos-swipe/actions/workflows/build.yml/badge.svg)](https://github.com/DCDie/photos-swipe/actions/workflows/build.yml)
![Android 7.0+](https://img.shields.io/badge/Android-7.0%2B-3DDC84?logo=android&logoColor=white)
![APK около 70 КБ](https://img.shields.io/badge/APK-~70%20%D0%9A%D0%91-34d399)

*An unofficial Android app for sorting Google Photos by swiping. The interface is in Russian.*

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

## Почему это удобно

- Не нужно выделять фото в сетке: смотрите на одно и решаете.
- Свайпайте или нажимайте кнопки «Удалить» и «Оставить».
- Нажмите на фото, чтобы открыть его на весь экран и приблизить. Видео тоже открываются.
- Приложение только перемещает в корзину и само ничего не удаляет безвозвратно.
- Корзина открывается прямо в приложении: можно посмотреть и вернуть фото.
- Список оставленных фото: откройте любое и, если передумали, отправьте в корзину.
- Прогресс сохраняется на телефоне — можно прерваться и продолжить позже.

## Установка

1. [Скачайте APK](https://github.com/DCDie/photos-swipe/releases/latest/download/swipoteka.apk) на телефон с Android 7.0 или новее.
2. Откройте файл. Если Android попросит, разрешите установку из этого источника.
3. Play Protect может предупредить о приложении не из Google Play. Если доверяете источнику, нажмите «Подробнее» → «Всё равно установить».
4. Откройте Swipoteka и войдите в аккаунт на странице Google. Нужен интернет.

## Вопросы

<details>
<summary><b>Это безопасно?</b></summary>

Вход выполняется на странице самого Google. У приложения нет своих серверов и аналитики, а исходный код лежит здесь, на GitHub, — можно посмотреть, что оно делает.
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

## Для разработчиков

<details>
<summary><b>Как это работает, структура, сборка и ограничения</b></summary>

Нативный Android APK: WebView на `photos.google.com` и JS-оверлей поверх ленты.

### Как работает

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

### Структура

```
photos-swipe/
├── src/MainActivity.java      # WebView, заставка, вырез камеры, клавиатура, «назад», выход
├── res/raw/swipe.js           # весь интерфейс и логика
├── res/mipmap-*/              # иконки
├── res/values*/, drawable/    # тема и системный сплэш
├── scripts/build.sh           # сборка APK
├── scripts/site.sh            # страница скачивания
├── scripts/shots.mjs          # картинки для README и сайта
├── scripts/check_swipe.mjs    # самопроверка чистых функций (node)
├── site/                      # шаблон страницы на GitHub Pages, картинки в img/
├── .github/workflows/         # сборка, релиз и публикация
└── AndroidManifest.xml        # версия, minSdk 24, targetSdk 34
```

### Сборка (без Gradle, вручную через SDK)

```bash
bash scripts/build.sh          # результат: out/App.apk
DEBUG=1 bash scripts/build.sh  # отлаживаемая сборка (chrome://inspect, scripts/cdp_eval.mjs)
```

Нужны JDK 17+, Node и Android SDK (`platforms;android-34`, `build-tools;34.0.0`; путь берётся из `ANDROID_HOME`).

Ключ подписи `ks.jks` в репо не хранится: локально он создаётся при первой сборке (пароль `android`), другой путь и пароль — через `KEYSTORE` и `KEYSTORE_PASS`. GitHub Actions берёт ключ из секретов `KEYSTORE_B64` и `KEYSTORE_PASS`, публикует APK из `main` на GitHub Pages и, если для `versionName` ещё нет тега, создаёт релиз.

### Честный разбор

**Сильно:** удаление подтверждается по факту, а не по клику; интерфейс не зависит от того, что делает страница Google под ним; один файл без зависимостей.

**Слабо:** всё держится на разметке Google и русских подписях («В корзину», «Только текущее фото», «Восстановить»), после их изменений удаление перестанет проходить (фото вернутся в очередь, лишнего не удалится). Самопроверка покрывает только чистые функции, воркер и скан проверяются на телефоне.

---

Личный проект: сделан агентом Hermes за один вечер (15–16.12.2026), рефактор и GitHub-упаковка — 17.12.2026.

</details>

---

Код открыт по лицензии [MIT](LICENSE).

<sub>Неофициальное приложение: не связано с Google и не одобрено им. Google Фото — товарный знак Google.</sub>
