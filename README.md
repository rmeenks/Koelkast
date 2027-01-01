# Huisvoorraad (koelkast, vriezer en overige)

Gedeelde voorraad van koelkast, vriezer en overige spullen voor ons gezin, met boodschappenlijst (minimum/maximum per product) en barcodescanner.

- **App:** https://koelkast-a378f.web.app (installeren via Chrome: menu ⋮ > *App installeren* of *Toevoegen aan startscherm*)
- **Opslag:** Firebase Firestore, project `koelkast-a378f`. Alleen de Google-accounts in `firestore.rules` mogen lezen en schrijven.
- **Online zetten:** gaat vanzelf. Elke wijziging op `main` wordt door GitHub Actions (`.github/workflows/deploy.yml`) eerst getest en dan naar Firebase gezet (app én API). Daarvoor staat de geheime sleutel `FIREBASE_SERVICE_ACCOUNT` bij *Settings > Secrets and variables > Actions*.
- **Productinfo bij scannen:** eerst uit onze eigen producten, anders uit [Open Food Facts](https://world.openfoodfacts.org).

## Mappen
- `public/` — de app zelf (`index.html`, `style.css`, `app.js`, `sw.js` voor offline gebruik)
- `public/vendor/` — Firebase (gebundeld uit `tools/firebase-entry.js`, firebase@13.4.0) en ZXing 0.21.3 (barcodes lezen als de browser dat zelf niet kan)
- `docs/STATUS.md` — stand van zaken, `docs/API-PLAN.md` — plan voor Home Assistant en AI
- `functions/` — de API voor Home Assistant en AI (zie `docs/API.md`)
- `darts/` — losse dartsapp met eigen adres, zie `darts/README.md`
- `firestore.rules` — kopie van de beveiligingsregels uit de Firebase-console

## Testen zonder Firebase
Open `http://localhost:8080/?mock` met een lokale webserver in `public/`: dan draait de app met tijdelijke testgegevens.
