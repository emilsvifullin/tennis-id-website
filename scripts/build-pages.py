#!/usr/bin/env python3
"""Собирает внутренние страницы с общей шапкой и подвалом: /support/, /delete-account/, /privacy/ и /consent/ (оболочки), 404.html.

Запуск: python3 scripts/build-pages.py, затем typograph.py и bump-assets.py.
Тексты политики и согласия вставляет build-privacy.py между метками policy:start / policy:end; уже вставленный текст
этот скрипт сохраняет, обновляя только шапку и подвал.
Шапка и подвал повторяют главную (index.html): меняете одно — поменяйте и другое.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://tennis-id.ru/"

SECTIONS = [("app", "Кабинет"), ("school", "Школа"), ("coaches", "Тренеры"), ("prices", "Цены"), ("faq", "Вопросы")]
PERSON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"{aria}><circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c1.4-3 4-4.5 7-4.5s5.6 1.5 7 4.5"/></svg>'
ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>'


def head(title, desc, path, base="../", robots=None, extra_head=""):
    links = "\n".join(f'        <a href="{base}#{k}">{v}</a>' for k, v in SECTIONS)
    mlinks = "\n".join(f'          <a href="{base}#{k}">{v}</a>' for k, v in SECTIONS[:4] + [("bases", "Площадки"), ("faq", "Вопросы"), ("trial", "Записаться")])
    canon = f'  <link rel="canonical" href="{SITE}{path}">\n' if path is not None else ""
    rob = f'  <meta name="robots" content="{robots}">\n' if robots else ""
    return f'''<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
{extra_head}  <title>{title}</title>
  <meta name="description" content="{desc}">
{canon}{rob}  <meta name="theme-color" content="#080808">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Tennis ID">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{desc}">
  <meta property="og:image" content="{SITE}assets/og.jpg">
  <meta property="og:locale" content="ru_RU">
  <link rel="icon" href="{base}favicon.png" type="image/png">
  <link rel="apple-touch-icon" href="{base}assets/img/apple-touch-icon.png">
  <link rel="preload" href="{base}assets/fonts/intertight-cyrillic.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="{base}assets/fonts/intertight-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="{base}assets/site.css">
  <script>document.documentElement.classList.add("js");try{{localStorage.getItem("tennis-id-auth")&&document.documentElement.classList.add("signed-in")}}catch(e){{}}</script>
</head>
<body>
  <a class="skip" href="#main">Перейти к содержимому</a>

  <header class="nav is-scrolled" id="nav">
    <div class="wrap nav__bar">
      <a class="brand" href="{base}" aria-label="Tennis ID — на главную"><b>Tennis ID<i>.</i></b></a>
      <nav class="nav__links" aria-label="Разделы">
{links}
      </nav>
      <div class="nav__right">
        <a class="nav__login" href="{base}cabinet/">{PERSON.format(aria=' aria-hidden="true"')}<span class="if-out">Войти</span><span class="if-in">Кабинет</span></a>
        <a class="btn btn--chalk btn--sm nav__trial" href="{base}#trial">Пробное занятие</a>
        <button class="menu-btn" type="button" aria-expanded="false" aria-controls="menu" aria-label="Открыть меню"><span></span></button>
      </div>
    </div>
    <div class="menu" id="menu" hidden>
      <div class="menu__in">
        <nav class="menu__links" aria-label="Разделы сайта">
{mlinks}
        </nav>
        <div class="menu__foot">
          <a class="menu__cabinet" href="{base}cabinet/">
            <span class="menu__cabinet-icon" aria-hidden="true">{PERSON.format(aria="")}</span>
            <span><b>Личный кабинет</b><small>Расписание, абонемент и чат с клубом</small></span>
            <svg class="menu__arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>
          </a>
          <div class="menu__contacts">
            <span class="mono">Связаться с клубом</span>
            <a class="menu__phone" href="tel:+79099438888">+7 (909) 943-88-88</a>
            <div class="menu__row">
              <a href="https://t.me/tennis_matchpoint" target="_blank" rel="noopener">Telegram</a>
              <a href="mailto:tennis@tennismp.ru">tennis@tennismp.ru</a>
            </div>
          </div>
        </div>
      </div>
    </div>
  </header>

'''


def foot(base="../", current=None):
    def a(href, text, key):
        cur = ' aria-current="page"' if key == current else ""
        return f'<a href="{base}{href}"{cur}>{text}</a>'
    return f'''
  <footer class="footer">
    <div class="wrap">
      <div class="footer__top">
        <div class="footer__col">
          <a class="brand" href="{base}" aria-label="Tennis ID — на главную"><b>Tennis ID<i>.</i></b></a>
          <p class="footer__lead" style="margin-top:14px">Теннисная школа в Москве — для детей и взрослых, с нуля и с опытом.</p>
        </div>
        <div class="footer__col">
          <span class="mono">Личный кабинет</span>
          <a href="{base}cabinet/"><span class="if-out">Войти</span><span class="if-in">Кабинет</span></a>
          <a href="{base}#app">О кабинете</a>
          {a("support/", "Поддержка", "support")}
          {a("delete-account/", "Удаление аккаунта", "delete")}
        </div>
        <div class="footer__col">
          <span class="mono">Школа</span>
          <a href="{base}#school">Программы</a>
          <a href="{base}#coaches">Тренеры</a>
          <a href="{base}#prices">Цены</a>
          <a href="{base}#bases">Площадки</a>
        </div>
        <div class="footer__col">
          <span class="mono">Контакты</span>
          <a class="nowrap" href="tel:+79099438888">+7 (909) 943-88-88</a>
          <a href="https://t.me/tennis_matchpoint" target="_blank" rel="noopener">Telegram</a>
          <a href="mailto:tennis@tennismp.ru">tennis@tennismp.ru</a>
        </div>
      </div>
      <div class="footer__bottom mono">
        <span>© 2026 Tennis ID</span>
        {a("privacy/", "Политика конфиденциальности", "privacy")}
      </div>
    </div>
  </footer>

  <script src="{base}assets/config.js" defer></script>
  <script src="{base}assets/site.js" defer></script>
</body>
</html>
'''


PLUS = '<span class="plus" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span>'
MAIL_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3.5"/><path d="m4 7 8 6 8-6"/></svg>'

FAQ = [
    ("Как войти в личный кабинет?", [
        "Откройте <a href=\"../cabinet/\">личный кабинет</a> в любом браузере — на телефоне или компьютере — и войдите по почте и паролю. Если аккаунта ещё нет, нажмите <b>«Создайте его»</b>: нужны почта, пароль, имя и фамилия, телефон — по желанию.",
        "После регистрации клуб добавит вас в группу, и в кабинете появится расписание."]),
    ("Как добавить кабинет на экран «Домой»?", [
        "<b>iPhone и iPad:</b> откройте кабинет в Safari, нажмите <b>«Поделиться»</b> и выберите <b>«На экран „Домой“»</b>.",
        "<b>Android:</b> откройте кабинет в Chrome, в меню браузера выберите <b>«Добавить на главный экран»</b> или <b>«Установить приложение»</b>.",
        "Кабинет появится с иконкой Tennis ID и будет открываться как обычное приложение — без адресной строки."]),
    ("Забыли пароль — что делать?", [
        "На экране входа нажмите <b>«Забыли пароль?»</b> и введите почту — придёт письмо с шестизначным кодом. Введите код на экране входа и задайте новый пароль — не короче 8 символов, хотя бы одна буква и одна цифра."]),
    ("Письмо не пришло", [
        "Письмо обычно приходит за минуту. Проверьте папки «Спам» и «Рассылки» и убедитесь, что почта введена без опечаток.",
        "Если письма нет, запросите его ещё раз — кнопка станет активной после короткого таймера. Вводите код из самого последнего письма. Не помогло — напишите на <a href=\"mailto:tennisid@yandex.ru\">tennisid@yandex.ru</a>."]),
    ("Как оплатить абонемент переводом?", [
        "Откройте раздел <b>«Абонемент»</b> и нажмите <b>«Оплатить»</b>. Кабинет покажет сумму и реквизиты клуба для перевода по СБП.",
        "Переведите деньги в своём банке, вернитесь в кабинет и нажмите <b>«Перевод отправлен»</b>. Клуб проверит перевод и подтвердит оплату — абонемент появится сам.",
        "Абонемент оплачивается напрямую клубу. Данные банковских карт кабинет не получает."]),
    ("Как отменить тренировку?", [
        "В разделе <b>«Расписание»</b> выберите тренировку и нажмите <b>«Отменить запись»</b>.",
        "Если отменить заранее — до срока, который показан на карточке, — занятие сохранится в абонементе и его можно отработать. Если до начала меньше суток, занятие спишется из абонемента."]),
    ("Как записаться на отработку?", [
        "Когда у вас есть сохранённое занятие, в кабинете появится пометка «Доступна отработка». Выберите удобную тренировку и нажмите <b>«Записать на отработку»</b> — она появится в вашем расписании."]),
    ("Кабинет не открывается или работает странно", [
        "Обновите страницу. Подойдёт любой современный браузер: Safari, Chrome, Яндекс Браузер, Firefox или Edge. Если кабинет добавлен на экран «Домой», закройте его и откройте снова.",
        "Не помогло — напишите нам: укажите почту аккаунта, телефон или компьютер и браузер. Скриншот поможет разобраться быстрее."]),
]


def support():
    items = "".join(
        f'''        <details class="reveal">
          <summary>{q}{PLUS}</summary>
          <div class="answer">{"".join(f"<p>{x}</p>" for x in ans)}</div>
        </details>
''' for q, ans in FAQ)
    body = f'''  <main id="main" class="page wrap">
    <section class="page-hero reveal">
      <span class="label mono">Поддержка</span>
      <h1>Чем <span class="dim">помочь?</span></h1>
      <p>Ответы на частые вопросы о личном кабинете Tennis ID — ниже. Не нашли свой — напишите нам.</p>
    </section>

    <div class="mail-card reveal">
      <div>
        <div class="label mono">Почта поддержки</div>
        <div class="addr">tennisid@yandex.ru</div>
        <div class="hint">Укажите почту аккаунта и опишите, что случилось. Скриншот поможет разобраться быстрее.</div>
      </div>
      <a class="btn" href="mailto:tennisid@yandex.ru?subject=Tennis%20ID%3A%20%D0%B2%D0%BE%D0%BF%D1%80%D0%BE%D1%81">{MAIL_SVG}Написать</a>
    </div>

    <section class="block" aria-labelledby="faq-title">
      <h2 id="faq-title" class="reveal">Частые вопросы</h2>
      <div class="faq">
{items}      </div>
    </section>

    <section class="block info-grid" aria-label="Ещё по теме">
      <div class="info reveal">
        <h3>Вопросы о тренировках</h3>
        <p>Расписание групп, площадки и пробное занятие — к администратору: <a class="nowrap" href="tel:+79099438888">+7 (909) 943-88-88</a> или <a href="https://t.me/tennis_matchpoint" target="_blank" rel="noopener">Telegram</a>.</p>
      </div>
      <div class="info reveal">
        <h3>Ваши данные и аккаунт</h3>
        <p>Какие данные собирает Tennis ID — в <a href="../privacy/">политике конфиденциальности</a>. Как удалить аккаунт — на <a href="../delete-account/">отдельной странице</a>.</p>
      </div>
    </section>
  </main>
'''
    return (head("Поддержка — Tennis ID", "Поддержка личного кабинета Tennis ID: почта tennisid@yandex.ru и ответы на частые вопросы о входе, оплате и отмене тренировок.", "support/")
            + body + foot(current="support"))


def delete_account():
    body = f'''  <main id="main" class="page wrap">
    <section class="page-hero reveal">
      <span class="label mono">Аккаунт</span>
      <h1>Как удалить <span class="dim">аккаунт</span></h1>
      <p>Аккаунт Tennis ID можно удалить в личном кабинете за минуту или попросить нас по почте. Вместе с аккаунтом удаляются ваши данные.</p>
    </section>

    <div class="del-steps">
      <div class="del-step reveal"><h2>Откройте «Настройки»</h2><p>Войдите в <a href="../cabinet/">личный кабинет</a> и откройте раздел «Настройки».</p></div>
      <div class="del-step reveal" style="--d:.06s"><h2>Выберите «Конфиденциальность»</h2><p>В этом разделе собраны настройки данных и аккаунта.</p></div>
      <div class="del-step reveal" style="--d:.12s"><h2>Нажмите «Удалить аккаунт»</h2><p>Подтвердите удаление. Аккаунт и данные удалятся с сервера, кабинет выйдет из аккаунта.</p></div>
    </div>
    <p class="path reveal">Настройки <span aria-hidden="true">→</span> Конфиденциальность <span aria-hidden="true">→</span> Удалить аккаунт</p>

    <section class="block" aria-labelledby="mail-title">
      <h2 id="mail-title" class="reveal">Нет доступа к кабинету?</h2>
      <div class="mail-card reveal">
        <div>
          <div class="label mono">С почты аккаунта</div>
          <div class="addr">tennisid@yandex.ru</div>
          <div class="hint">Тема — «Удаление аккаунта». Мы удалим аккаунт и сообщим об этом в ответном письме.</div>
        </div>
        <a class="btn" href="mailto:tennisid@yandex.ru?subject=%D0%A3%D0%B4%D0%B0%D0%BB%D0%B5%D0%BD%D0%B8%D0%B5%20%D0%B0%D0%BA%D0%BA%D0%B0%D1%83%D0%BD%D1%82%D0%B0">{MAIL_SVG}Написать письмо</a>
      </div>
    </section>

    <section class="block info-grid" aria-label="Подробности">
      <div class="info reveal">
        <h3>Что удаляется</h3>
        <p>Профиль (почта, имя, фамилия, телефон), сообщения, фото и файлы в чате, запись на тренировки, история посещений и отработок.</p>
        <p>Сведения, которые закон обязывает хранить дольше, хранятся только в течение установленного срока. Например, в журнале уничтожения 3 года хранятся имя, перечень удалённых данных и дата удаления — это требование Роскомнадзора.</p>
      </div>
      <div class="info reveal">
        <h3>Важно знать</h3>
        <p>Удаление нельзя отменить. Оставшиеся занятия по абонементу обсудите с клубом заранее.</p>
        <p>Если вы единственный администратор клуба, сначала назначьте другого администратора — потом аккаунт можно будет удалить.</p>
      </div>
    </section>
  </main>
'''
    return (head("Удаление аккаунта — Tennis ID", "Как удалить аккаунт Tennis ID: в личном кабинете (Настройки → Конфиденциальность → Удалить аккаунт) или письмом на tennisid@yandex.ru.", "delete-account/")
            + body + foot(current="delete"))


def privacy():
    body = '''  <main id="main" class="page wrap">
    <section class="page-hero reveal">
      <span class="label mono">Документ</span>
      <h1>Политика <span class="dim">конфиденциальности</span></h1>
      <p>Как ООО «Матч-Поинт» обрабатывает и защищает персональные данные на сайте, в личном кабинете и в приложении Tennis ID.</p>
    </section>

    <article class="doc">
<!-- policy:start -->
<!-- policy:end -->
    </article>
  </main>
'''
    return (head("Политика конфиденциальности — Tennis ID", "Политика конфиденциальности Tennis ID: как ООО «Матч-Поинт» обрабатывает и защищает персональные данные на сайте, в личном кабинете и в приложении.", "privacy/")
            + body + foot(current="privacy"))


def consent():
    body = '''  <main id="main" class="page wrap">
    <section class="page-hero reveal">
      <span class="label mono">Документ</span>
      <h1>Согласие <span class="dim">на обработку данных</span></h1>
      <p>Его вы даёте, когда отправляете заявку на пробное занятие. Как мы обрабатываем данные в целом, описано в <a href="../privacy/">политике конфиденциальности</a>.</p>
    </section>

    <article class="doc">
<!-- policy:start -->
<!-- policy:end -->
    </article>
  </main>
'''
    return (head("Согласие на обработку персональных данных — Tennis ID", "Согласие на обработку персональных данных при записи на пробное занятие в теннисной школе Tennis ID.", "consent/")
            + body + foot())


def keep_text(page, path):
    """Переносит уже вставленный текст документа (между метками) в новую оболочку."""
    if path.exists():
        cur = path.read_text(encoding="utf-8")
        if "<!-- policy:start -->" in cur and "<!-- policy:end -->" in cur:
            body = cur.split("<!-- policy:start -->", 1)[1].split("<!-- policy:end -->", 1)[0]
            page = page.replace("<!-- policy:start -->\n<!-- policy:end -->", "<!-- policy:start -->" + body + "<!-- policy:end -->")
    path.write_text(page, encoding="utf-8")


def not_found():
    # 404 отдаётся по любому адресу, поэтому все пути — от корня сайта («/assets/…»): браузер не запрашивает стили
    # и шрифты относительно несуществующей папки. Без <base>, чтобы ссылка «#main» вела на эту же страницу.
    body = '''  <main id="main" class="nf">
    <div>
      <div class="code" aria-hidden="true">404</div>
      <h1>Такой страницы нет</h1>
      <p>Возможно, ссылка устарела или в адресе опечатка.</p>
      <div class="btns">
        <a class="btn btn--chalk" href="/">На главную</a>
        <a class="btn btn--line" href="/#trial">Записаться на пробное</a>
      </div>
    </div>
  </main>
'''
    return (head("Страница не найдена — Tennis ID", "Страница не найдена. Вернитесь на главную Tennis ID.", None, base="/", robots="noindex")
            + body + foot(base="/"))


(ROOT / "support").mkdir(exist_ok=True)
(ROOT / "delete-account").mkdir(exist_ok=True)
(ROOT / "privacy").mkdir(exist_ok=True)
(ROOT / "consent").mkdir(exist_ok=True)
(ROOT / "support" / "index.html").write_text(support(), encoding="utf-8")
(ROOT / "delete-account" / "index.html").write_text(delete_account(), encoding="utf-8")
# Уже вставленные политику и согласие не теряем
keep_text(privacy(), ROOT / "privacy" / "index.html")
keep_text(consent(), ROOT / "consent" / "index.html")
(ROOT / "404.html").write_text(not_found(), encoding="utf-8")
print("Готово: support, delete-account, privacy и consent (оболочки), 404")
