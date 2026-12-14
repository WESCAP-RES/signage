# Signage

Web-based digital signage for properties and offices. Hosted on GitHub Pages, with Supabase for accounts, data and file storage.

- `/admin/` – dashboard (sign in, properties, slides, banners, screens, team)
- `/player/` – the page you open on a TV or display; pairs with a code
- `supabase/schema.sql` – database tables, security rules and player functions

## One-time setup

1. **Database** – in Supabase open *SQL Editor → New query*, paste all of `supabase/schema.sql`, click *Run*.
2. **Auth URLs** – Supabase *Authentication → URL Configuration*: set *Site URL* to your GitHub Pages address
   (e.g. `https://<user>.github.io/signage/`) and add it under *Redirect URLs*.
3. **First account** – open `/admin/` and create an account. The *first* account becomes the administrator.
4. Create a property, then add a screen under *Screens* and enter its code at `/player/` on the display.

## Features

- **Slide maker** – drag-and-drop canvas with templates (rent/inspection/box-flattening reminders, events, Wi-Fi, notices…),
  text, shapes, photos, QR codes and live widgets (clock, date, weather). Text supports tokens:
  `{property}` `{city}` `{date}` `{time}` `{weekday}` `{month}` `{year}` `{days_until:2026-12-25}`.
- **Holidays tab** – per-property control of which holidays show, their wording, colors, emoji and falling effects
  (effects render behind slide content). Add your own custom events.
- **Emoji** are drawn from bundled vector images (`assets/emoji`, Twemoji, CC-BY 4.0) instead of the device's emoji
  font, so they are sharp on every TV browser.

## Notes

- The publishable key in `js/config.js` is meant to be public. Never commit the `service_role` key or database password.
- No build step: it is plain HTML/CSS/JS modules, so editing a file and pushing to `main` deploys it.
