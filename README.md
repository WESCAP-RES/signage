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

## Post approval

Posts by property managers and editors are checked before they reach the screens. Administrators' posts go live immediately.

- **approved**: every check clearly passed, so it is live. **denied**: clearly not OK. **review**: the system is unsure, so an admin decides (Review tab).
- Checks: text safety (profanity, threats, scams, Fair Housing wording, private info), image safety and text inside images, links/QR codes, wording and spelling, design readability (contrast, size, overflow), and an AI reading of tone and context.
- Emergency alerts and videos from managers always wait for an admin. If the AI is unavailable, nothing is auto-approved.

**Setup (once):**
1. Run `supabase/schema.sql` in the Supabase SQL Editor (adds post statuses and security rules; existing posts stay approved).
2. Add at least one reviewer key as a Supabase secret (Edge Functions → Secrets). Never put keys in the website or this repository.
   - `OPENAI_API_KEY`: **free** OpenAI moderation scanner for photos and wording (explicit, violent, hateful, self-harm). It cannot read text inside pictures or spot weapons/drugs/alcohol.
   - `ANTHROPIC_API_KEY`: paid Claude reviewer; stronger (reads text in images, tone, Fair Housing context). Can be used alongside the free scanner; the stricter result wins.
   - Neither: built-in rules still review text; every photo waits for an admin.
3. Deploy the function: Supabase → Edge Functions → *Deploy a new function* → name it `moderate` → paste the contents of `supabase/functions/moderate/index.ts` → Deploy. (Leave "Verify JWT" on.)
4. Open the dashboard → **Review** tab → *Review rules*. It shows whether the function and AI key are connected.

**Email alerts to admins (optional):** when a post lands in the queue, every administrator is emailed. This uses [Resend](https://resend.com) (free tier). Create an account and an API key, then add Supabase secrets `RESEND_API_KEY` and `EMAIL_FROM` (for example `Signage <signage@yourdomain.com>`). To send to people other than the Resend account owner, verify your domain in Resend first. Optional `SITE_URL` sets the link in the email (default: the GitHub Pages dashboard). Turn the emails off in Review → Review rules.

Optional secret `MODERATION_MODEL` changes the AI model (default `claude-haiku-5-5`).
`supabase/functions/moderate/index.ts` is generated: after editing `js/review.js` or `tools/moderate.handler.js`, run `node tools/build-moderate.mjs` and paste it again.
Try it without any setup at `/demo/review.html`.

Emoji artwork is Microsoft Fluent Emoji (MIT) and Twemoji (CC-BY 4.0).

## Notes

- The publishable key in `js/config.js` is meant to be public. Never commit the `service_role` key or database password.
- No build step: it is plain HTML/CSS/JS modules, so editing a file and pushing to `main` deploys it.
