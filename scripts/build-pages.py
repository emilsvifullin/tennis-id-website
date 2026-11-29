#!/usr/bin/env python3
"""Собирает внутренние страницы с общей шапкой и подвалом: /support/, /delete-account/, /privacy/ (оболочка), 404.html.

Запуск: python3 scripts/build-pages.py && python3 scripts/build-privacy.py <PrivacyPolicy.md>
Текст политики вставляет build-privacy.py между метками policy:start / policy:end.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://emilsvifullin.github.io/tennis-id-website/"

SECTIONS = [("app", "Приложение"), ("school", "Школа"), ("coaches", "Тренеры"), ("prices", "Цены"), ("faq", "Вопросы")]
ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>'


def head(title, desc, path, base="../", robots=None, extra_head=""):
    links = "\n".join(f'        <a href="{base}#{k}">{v}</a>' for k, v in SECTIONS)
    mlinks = "\n".join(f'      <a href="{base}#{k}">{v}</a>' for k, v in SECTIONS + [("trial", "Записаться")])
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
  <link rel="stylesheet" href="{base}assets/site.css">
  <script>document.documentElement.classList.add("js")</script>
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
        <a class="btn btn--chalk btn--sm" href="{base}#trial">Пробное занятие</a>
        <button class="menu-btn" type="button" aria-expanded="false" aria-controls="menu" aria-label="Открыть меню"><span></span></button>
      </div>
    </div>
    <nav class="menu" id="menu" aria-label="Разделы сайта" hidden>
{mlinks}
    </nav>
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
          <p class="footer__lead" style="margin-top:14px">Теннисная школа и приложение — для детей и взрослых, с нуля и с опытом.</p>
        </div>
        <div class="footer__col">
          <span class="mono">Приложение</span>
          <a href="{base}#app">О приложении</a>
          <a href="#" data-soon>App Store — скоро</a>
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
    ("Как войти в приложение?", [
        "Войдите по почте и паролю, которые указали при регистрации. Если аккаунта ещё нет, на первом экране нажмите <b>«Создайте его»</b>: нужны почта, пароль, имя и фамилия, телефон — по желанию.",
        "После регистрации клуб добавит вас в группу, и в приложении появится расписание."]),
    ("Забыли пароль — что делать?", [
        "На экране входа нажмите <b>«Забыли пароль?»</b>, введите почту и код из письма, затем задайте новый пароль: не короче 8 символов, хотя бы одна буква и одна цифра."]),
    ("Код не пришёл на почту", [
        "Письмо обычно приходит за минуту. Проверьте папки «Спам» и «Рассылки» и убедитесь, что почта введена без опечаток.",
        "Если письма нет, нажмите <b>«Отправить код ещё раз»</b> — кнопка станет активной после короткого таймера. Вводите код из самого последнего письма. Не помогло — напишите на <a href=\"mailto:tennisid@yandex.ru\">tennisid@yandex.ru</a>."]),
    ("Как оплатить абонемент переводом?", [
        "Откройте вкладку <b>«Абонемент»</b> и нажмите <b>«Оплатить»</b>. Приложение покажет сумму и реквизиты клуба для перевода по СБП.",
        "Переведите деньги в своём банке, вернитесь в приложение и нажмите <b>«Я перевёл»</b>. Клуб проверит перевод и подтвердит оплату — абонемент появится сам.",
        "Абонемент оплачивается напрямую клубу, а не через App Store. Данные банковских карт приложение не получает."]),
    ("Как отменить тренировку?", [
        "Во вкладке <b>«Расписание»</b> выберите тренировку и нажмите <b>«Отменить запись»</b>.",
        "Если отменить заранее — до срока, который показан на карточке, — занятие сохранится в абонементе и его можно отработать. Если до начала меньше суток, занятие спишется из абонемента."]),
    ("Как записаться на отработку?", [
        "Когда у вас есть сохранённое занятие, в приложении появится пометка «Доступна отработка». Выберите удобную тренировку и нажмите <b>«Записать на отработку»</b> — она появится в вашем расписании."]),
    ("Не приходят уведомления", [
        "Tennis ID напоминает о тренировке за сутки и за 2 часа, а ещё присылает ответы клуба. Если уведомлений нет, откройте <b>Настройки iPhone → Уведомления → Tennis ID</b> и включите «Допуск уведомлений».",
        "Проверьте также, что не включены режим «Не беспокоить» или фокусирование."]),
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
      <span class="label mono">Поддержка приложения</span>
      <h1>Чем <span class="dim">помочь?</span></h1>
      <p>Ответы на частые вопросы о приложении Tennis ID — ниже. Не нашли свой — напишите нам.</p>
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
        <p>Какие данные собирает приложение — в <a href="../privacy/">политике конфиденциальности</a>. Как удалить аккаунт — на <a href="../delete-account/">отдельной странице</a>.</p>
      </div>
    </section>
  </main>
'''
    return (head("Поддержка приложения — Tennis ID", "Поддержка приложения Tennis ID: почта tennisid@yandex.ru и ответы на частые вопросы о входе, оплате, отмене тренировок и уведомлениях.", "support/")
            + body + foot(current="support"))


def delete_account():
    body = f'''  <main id="main" class="page wrap">
    <section class="page-hero reveal">
      <span class="label mono">Аккаунт</span>
      <h1>Как удалить <span class="dim">аккаунт</span></h1>
      <p>Аккаунт Tennis ID можно удалить в самом приложении за минуту или попросить нас по почте. Вместе с аккаунтом удаляются ваши данные.</p>
    </section>

    <div class="del-steps">
      <div class="del-step reveal"><h3>Откройте «Настройки»</h3><p>Войдите в Tennis ID и перейдите на вкладку «Настройки» внизу экрана.</p></div>
      <div class="del-step reveal" style="--d:.06s"><h3>Выберите «Конфиденциальность»</h3><p>В этом разделе собраны настройки данных и аккаунта.</p></div>
      <div class="del-step reveal" style="--d:.12s"><h3>Нажмите «Удалить аккаунт»</h3><p>Подтвердите удаление. Аккаунт и данные удалятся с сервера, приложение выйдет из аккаунта.</p></div>
    </div>
    <p class="path reveal">Настройки <span aria-hidden="true">→</span> Конфиденциальность <span aria-hidden="true">→</span> Удалить аккаунт</p>

    <section class="block" aria-labelledby="mail-title">
      <h2 id="mail-title" class="reveal">Нет доступа к приложению?</h2>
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
        <p>Сведения, которые закон обязывает хранить дольше, хранятся только в течение установленного срока.</p>
      </div>
      <div class="info reveal">
        <h3>Важно знать</h3>
        <p>Удаление нельзя отменить. Оставшиеся занятия по абонементу обсудите с клубом заранее.</p>
        <p>Если вы единственный администратор клуба, сначала назначьте другого администратора — потом аккаунт можно будет удалить.</p>
      </div>
    </section>
  </main>
'''
    return (head("Удаление аккаунта — Tennis ID", "Как удалить аккаунт Tennis ID: в приложении (Настройки → Конфиденциальность → Удалить аккаунт) или письмом на tennisid@yandex.ru.", "delete-account/")
            + body + foot(current="delete"))


def privacy():
    body = '''  <main id="main" class="page wrap">
    <section class="page-hero reveal">
      <span class="label mono">Документ</span>
      <h1>Политика <span class="dim">конфиденциальности</span></h1>
      <p>Какие данные собирают приложение Tennis ID и этот сайт, зачем и как вы можете ими управлять.</p>
    </section>

    <article class="doc">
<!-- policy:start -->
<!-- policy:end -->
    </article>
  </main>
'''
    return (head("Политика конфиденциальности — Tennis ID", "Политика конфиденциальности приложения и сайта Tennis ID: какие данные собираются, зачем и как ими управлять.", "privacy/")
            + body + foot(current="privacy"))


def not_found():
    # 404 отдаётся по любому адресу, поэтому базовый путь вычисляем на лету
    base_script = ('  <script>(function(){var p=location.pathname,b=p.indexOf("/tennis-id-website/")===0?"/tennis-id-website/":"/";'
                   'document.write(\'<base href="\'+b+\'">\')})()</script>\n')
    body = '''  <main id="main" class="nf">
    <div>
      <div class="code" aria-hidden="true">404</div>
      <h1>Такой страницы нет</h1>
      <p>Возможно, ссылка устарела или в адресе опечатка.</p>
      <div class="btns">
        <a class="btn btn--chalk" href="./">На главную</a>
        <a class="btn btn--line" href="./#trial">Записаться на пробное</a>
      </div>
    </div>
  </main>
'''
    return (head("Страница не найдена — Tennis ID", "Страница не найдена. Вернитесь на главную Tennis ID.", None, base="", robots="noindex", extra_head=base_script)
            + body + foot(base=""))


(ROOT / "support").mkdir(exist_ok=True)
(ROOT / "delete-account").mkdir(exist_ok=True)
(ROOT / "privacy").mkdir(exist_ok=True)
(ROOT / "support" / "index.html").write_text(support(), encoding="utf-8")
(ROOT / "delete-account" / "index.html").write_text(delete_account(), encoding="utf-8")
(ROOT / "privacy" / "index.html").write_text(privacy(), encoding="utf-8")
(ROOT / "404.html").write_text(not_found(), encoding="utf-8")
print("Готово: support, delete-account, privacy (оболочка), 404")
