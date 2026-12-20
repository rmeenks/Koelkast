# Plan: API voor Home Assistant en AI-assistenten (later)

Status (20 december 2026): **stap 1 gebouwd**, zie `docs/API.md`. Gedaan: punt 1 (deels: voorraad, aanpassen, lijst, gehaald), 3 (API-sleutels per koppeling), 4 (vrije namen, aliassen in het datamodel, kandidaten bij twijfel), 5 (korte zinnen), 8 (requestId, nooit onder 0, logboek), 9 (OpenAPI). Nog te doen: aliassen bewerken in de app, de app zelf via de API laten rekenen (punt 2), boodschappenlijst als opgeslagen collectie (7), undo via de API, webhook (10).

## Wensen (uit project Slim Huis)
De app wordt straks vooral bediend door Home Assistant (spraak: "melkpak leeg") en door AI-assistenten, niet alleen via de app zelf.

1. **API-first:** alle acties via HTTPS-endpoints (Firebase Cloud Functions): items ophalen, `adjust` (+/- aantal), `set` (aantal zetten), item toevoegen/wijzigen, boodschappenlijst ophalen/afvinken. De app gebruikt dezelfde logica, geen dubbele code.
2. **Logica op de server:** min/max-controle en het toevoegen aan de boodschappenlijst gebeuren in de backend (bijv. een Firestore-trigger), niet in de app. Dan werkt het ook bij wijzigingen uit Home Assistant.
3. **Machine-authenticatie:** naast inloggen met Google een aparte API-sleutel of service-account per koppeling (Home Assistant, AI), met eigen rechten, intrekbaar en gelogd.
4. **Uitspreekbare namen:** per item een unieke `slug` en een lijst `aliassen` ("melk", "melkpak", "halfvolle melk"). Een endpoint dat een vrije naam omzet naar een item (fuzzy match) en bij twijfel kandidaten teruggeeft in plaats van te gokken.
5. **Korte antwoorden:** elk endpoint geeft JSON met de nieuwe stand en een korte zin ("Melk staat op 1, op de boodschappenlijst gezet") die Home Assistant kan uitspreken.
6. **Stabiel datamodel:** vaste velden per item: `id`, `naam`, `aliassen`, `locatie` (koelkast/vriezer/voorraadkast), `aantal`, `eenheid`, `min`, `max`, `categorie`, optioneel `houdbaarheid`. Ruimte voor huishoudartikelen buiten de koelkast.
7. **Boodschappenlijst als eigen collectie** met status (open/gekocht). Bij "gekocht" wordt de voorraad automatisch opgehoogd. Simpel endpoint, zodat Home Assistant er een to-do-lijst van kan maken of kan synchroniseren met bijv. Bring!.
8. **Idempotent en veilig:** acties tellen niet dubbel bij een herhaald verzoek (request-id). Aantal nooit onder 0. Logboek met wie/wat de wijziging deed (app/HA/AI) en undo van de laatste actie.
9. **Klaar voor AI:** korte OpenAPI-beschrijving. Later eenvoudig om te zetten naar een MCP-server, zodat Claude of een andere AI de voorraad direct kan beheren.
10. **Realtime/webhooks:** optioneel een webhook bij "onder minimum", zodat Home Assistant een melding kan sturen.

## Huidige stand van het datamodel (20 december 2026, versie 1.1.0)
Waar de API straks op voortbouwt:
- `items`: wat er ligt. Velden `name`, `type` (`maaltijd` = zelfgemaakt, `product`), `place` (`koelkast`, `vriezer`, `overig`), `n` (aantal), `who` (*voor* wie, niet *door* wie), `at` (tijdstip erin gezet).
- `products`: één document per product, met als sleutel de `slug` van de naam (bijv. `halfvolle-melk`). Velden `name`, `min`, `max` (0 = niet op de lijst), `place` (waar het na *Gehaald* komt te liggen), `brand`, `barcodes`.
- `names`: suggesties bij het typen.
- Voorraad van een product = de som van `n` over alle `items` met dezelfde slug, op alle plekken.
- De boodschappenlijst wordt nu in de app *berekend* (voorraad ≤ min → max − voorraad), niet opgeslagen.

Wat er nog moet gebeuren voor automatisering en AI (zie de punten hierboven):
- Rekenregels (voorraad, lijst) naar de server, zodat elke koppeling hetzelfde antwoord krijgt (punt 2).
- Aliassen, want koppeling gaat nu op exacte naam: "melk" en "halfvolle melk" zijn twee producten (punt 4).
- Boodschappenlijst als opgeslagen collectie, zodat Home Assistant hem als to-do-lijst kan tonen (punt 7).
- Logboek met *door wie* (app, Home Assistant, AI) en undo op de server (punt 8).
- `overig` dekt de voorraadkast uit punt 6; de veldnamen blijven Engelstalig, de labels in de app Nederlands.

## Wat ervoor nodig is
- **Firebase Blaze-plan** (betalen naar gebruik, creditcard koppelen): Cloud Functions werkt niet op het gratis Spark-plan.
- **Verwachte kosten:** gebruik (aanroepen, rekentijd, database) blijft ruim binnen de gratis hoeveelheden. Alleen de opslag van de functie-pakketjes in Artifact Registry kan kosten geven: eerste 0,5 GB gratis, daarboven $0,10 per GB per maand. Met een opruimregel voor oude pakketjes naar verwachting €0 tot een paar cent per maand.
- **Vangnet:** budgetmelding instellen (bijv. €2).

## Aanpak (voorstel)
1. Server-deel bouwen volgens de punten hierboven; de app gaat dezelfde API gebruiken.
2. Bestaande gegevens automatisch overzetten naar het nieuwe datamodel (inclusief voorraadkast).
3. Testen met de Firebase Local Emulator Suite (functies, database en beveiligingsregels lokaal). Wat daar niet na te bootsen is (echte Home Assistant-koppeling), apart melden.
4. Online zetten via dezelfde GitHub Action, uitgebreid met het publiceren van functies.
