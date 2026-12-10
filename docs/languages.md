# Languages

Trainly speaks **English**, **Czech** (čeština) and **Russian** (русский).

## How the language is chosen

1. If the person picked a language with the switcher, that one.
2. Otherwise the phone's own language (Safari sends it with every page).
   Anything other than Czech or Russian gets English.

The switcher (English / Čeština / Русский) is on the sign-in page, the invite
page, the trainer's **Settings** and the client's **Profile**. The choice is
kept on the phone (a cookie) and in the person's profile
(`profiles.locale`), so it follows them when they sign in on another phone.
A new account saves the language it was created in.

Dates and times follow the language too ("Tue 15 Dec", "út 15. 12.",
"вт, 15 дек."), always in 24-hour time and in the trainer's timezone.

## Where the text lives

| File | Language |
| --- | --- |
| `src/lib/i18n/en.ts` | English, the reference |
| `src/lib/i18n/cs.ts` | Czech |
| `src/lib/i18n/ru.ts` | Russian |

All three have the same shape; the build fails if a text is missing in one of
them. Messages raised by the database functions are in English in SQL and are
translated in the `db` section of each file.

## Supabase's own emails

The sign-up confirmation email (and password reset, magic link) is sent by
Supabase, not by the app, so it stays in English until its template is changed
in the Supabase dashboard: **Authentication → Emails → Templates → Confirm
signup**. The app stores the language of new accounts in the user's metadata
as `locale`, so one template can speak all three languages. Subject:

```
{{ if eq .Data.locale "cs" }}Potvrďte svůj účet Trainly{{ else if eq .Data.locale "ru" }}Подтвердите аккаунт Trainly{{ else }}Confirm your Trainly account{{ end }}
```

Body:

```html
{{ if eq .Data.locale "cs" }}
<h2>Vítejte v Trainly</h2>
<p>Klepněte na odkaz a potvrďte svůj e-mail:</p>
<p><a href="{{ .ConfirmationURL }}">Potvrdit e-mail</a></p>
{{ else if eq .Data.locale "ru" }}
<h2>Добро пожаловать в Trainly</h2>
<p>Нажмите на ссылку, чтобы подтвердить почту:</p>
<p><a href="{{ .ConfirmationURL }}">Подтвердить почту</a></p>
{{ else }}
<h2>Welcome to Trainly</h2>
<p>Tap the link to confirm your email:</p>
<p><a href="{{ .ConfirmationURL }}">Confirm email</a></p>
{{ end }}
```

Accounts created before this change have no `locale` in their metadata and get
the English part.
