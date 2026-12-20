# Stand van zaken

Laatst bijgewerkt: 20 december 2026.

## Wat het is
**Huisvoorraad** (vroeger "Koelkast en vriezer"): een gedeelde voorraad-app voor koelkast, vriezer en de rest van het huis, voor Rinse en zijn vrouw (allebei een Google Pixel). De app houdt bij wat erin gaat en eruit gaat, met zo min mogelijk gedoe.

- **Live:** https://koelkast-a378f.web.app (installeerbare web-app, via Chrome op Android)

## Functies
- **Koelkast, Vriezer en Overige.** Overige is voor alles daarbuiten (voorraadkast, drinken, schoonmaakspullen); daar kleurt niets op houdbaarheid. Elk item is *zelfgemaakt* of *product*.
  - Zelfgemaakt eten staat op volgorde, oudste eerst. In de koelkast kleurt het oranje op dag 2 en rood daarna; in de vriezer na 70 en na 90 dagen (vuistregel Voedingscentrum).
  - Producten met dezelfde naam op dezelfde plek tellen op tot één kaart.
  - −1, aanpassen, verplaatsen (naar elk van de twee andere plekken) en verwijderen; elke actie is 5 seconden ongedaan te maken.
- **Te halen (boodschappenlijst).** Min en max stel je alleen in op het tabblad *Beheer*, niet bij elke keer iets erin zetten. Max mag gelijk zijn aan min. Bij voorraad ≤ min komt (max − voorraad) op de lijst. Voorbeeld: min 2, max 4, nog 1 in huis → 3 halen.
  - *Gehaald* telt het aantal bij de voorraad op.
  - *Delen naar Keep* via het deelmenu van Android (een directe Keep-koppeling kan niet: de Keep-API is alleen voor Workspace-accounts).
- **Beheer.** Eigen tabblad met alle producten op een rij; min en max pas je direct in de regel aan met − en +. Bewust zonder voorraadaantallen: die zijn niet nodig voor het instellen.
- **API voor Home Assistant en AI** (versie 1.2.0): zie `docs/API.md`. Sleutels beheer je in de app onder Account > API-sleutels.
- **Live barcodescanner.** Camera via de BarcodeDetector van Chrome, met ZXing als terugval. Zoekt eerst in de eigen producten (werkt offline), daarna bij Open Food Facts. Onthoudt barcodes per product.

## Techniek en accounts
- **GitHub:** private repository `rmeenks/Koelkast`. `public/` is de app, `firestore.rules` is een kopie van de regels uit de console, `docs/API-PLAN.md` is het plan voor Home Assistant en AI.
- **Firebase-project `koelkast-a378f`:** Blaze-plan (sinds 20 december, volledig betaalaccount, uitgavelimiet €2 op Cloud Run Functions), Firestore in europe-west4, inloggen met Google.
  - Collecties: `items` (name, type, place, n, who, at), `products` (min, max, place, brand, barcodes), `names` (suggesties).
- **Toegang:** alleen de twee Google-accounts in `firestore.rules`.
- **Online zetten:** elke push naar `main` zet de app via een GitHub Action op Firebase Hosting (geheime sleutel `FIREBASE_SERVICE_ACCOUNT`).
- **Let op:** verhoog bij elke wijziging aan de app `VERSION` in `public/sw.js`, anders blijven telefoons de oude versie gebruiken.

## Getest
- Automatische testronde (38 controles) op Pixel-formaat met testgegevens via `?mock` op localhost, inclusief een nepcamera voor de live scanner en een nagebootste Open Food Facts.
- Live: de app laadt, zonder inloggen geeft de database "geen toegang" bij lezen en schrijven, niet-openbare bestanden zijn niet op te vragen, Open Food Facts werkt.
- Inloggen met Google werkt (20 december, na het toevoegen van de redirect-URI in Google Cloud).
- Op de Pixel van Rinse (20 december): toegevoegde producten blijven bewaard na uit- en weer inloggen, camera en scanner werken, installeren als app werkt, offline gebruik werkt, delen naar Keep werkt.
- Op beide Pixels (20 december): inloggen werkt bij allebei, en een wijziging op de ene telefoon verschijnt binnen een paar seconden op de andere.

Alles wat op de Pixel getest moest worden, werkt.
- Versie 1.1.0 (tabblad Overige, naam Huisvoorraad, tabblad Beheer met min/max, max = min toegestaan): automatisch getest op Pixel-formaat met `?mock` (60 controles). Nog niet op de echte Pixel bekeken.

## Open punten
- Item *Lotte taart, 3 stuks in de vriezer* uit de oude versie overzetten.
- Lege testtak `schrijftest` kan weg (Rinse, via *Branches* in GitHub).
- Blaze-plan staat aan. Het GitHub-account dat online zet heeft extra rechten nodig voor de API (zie PR).

## Afspraak
Elke wijziging vóór oplevering grondig testen, en duidelijk zeggen wat niet getest kon worden.
