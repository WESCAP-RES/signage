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

## Notes

- The publishable key in `js/config.js` is meant to be public. Never commit the `service_role` key or database password.
- No build step: it is plain HTML/CSS/JS modules, so editing a file and pushing to `main` deploys it.
