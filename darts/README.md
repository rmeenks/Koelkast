# Darts

Scorebord voor 1 tot 6 spelers. Staat los van Huisvoorraad: eigen adres, geen account, geen database. Na het eerste bezoek werkt alles offline; spelers en uitslagen staan alleen op het toestel (`localStorage`).

- **Spellen:** 501/301/701, cricket, rondje klok, Shanghai, halveren, Bob's 27, uitgooitraining en hoogste score.
- **Adres:** https://koelkast-a378f-darts.web.app (bestaat vanaf de eerste keer online zetten vanaf `main`). Een eigen adres is nodig omdat Chrome twee apps op hetzelfde adres niet goed naast elkaar installeert.
- **Online zetten:** de taak `darts` in `.github/workflows/deploy.yml`. Gaat die mis, dan heeft Huisvoorraad daar geen last van.
- **Let op:** verhoog bij elke wijziging `VERSION` in `public/sw.js`.

## Bestanden
- `public/engine.js`: spelregels, zonder scherm. De stand wordt altijd nagespeeld uit de lijst met worpen.
- `public/app.js`, `public/style.css`: het scherm.
- `public/barlow-condensed-600.woff2`: lettertype (SIL Open Font License, zie `barlow-LICENSE.txt`).

## Testen
- Spelregels: `node --test test/engine.test.js`
- Hele app in een browser, ook offline (Playwright nodig): `node test/browser.js`
