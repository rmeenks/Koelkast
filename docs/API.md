# API van Huisvoorraad

Voor Home Assistant en AI-assistenten. Adres: `https://koelkast-a378f.web.app/api`
De volledige beschrijving voor machines staat op `/api/openapi.json`.

## Sleutel
Maak in de app een sleutel aan: **Account** (rondje rechtsboven) > **API-sleutels** > naam invullen > **Maak**. Kopieer hem meteen, hij wordt maar één keer getoond. Elke koppeling (Home Assistant, Claude, …) krijgt een eigen sleutel; intrekken kan op dezelfde plek.

Meesturen als header: `Authorization: Bearer hv_…` (of `X-API-Key: hv_…`).

## Wat kan er
| Wat | Hoe | Voorbeeld-antwoord (`zin`) |
|---|---|---|
| Hele voorraad | `GET /voorraad` | lijst met per product totaal, per plek, min, max, halen |
| Eén product | `GET /voorraad?naam=melk` | "Halfvolle melk: nog 3 in huis." |
| Boodschappenlijst | `GET /lijst` | "Op de boodschappenlijst: 3 halfvolle melk." |
| Iets eruit / erbij | `POST /aanpassen` `{"naam":"melkpak","aantal":-1}` | "Halfvolle melk: nog 3 in huis, 3 op de boodschappenlijst." |
| Boodschap gehaald | `POST /gehaald` `{"naam":"melk"}` | "3 halfvolle melk erbij bij overige. Nu 6 in huis." |

- **Namen mogen vrij:** "melk", "melkpak", "halfvolle melk" en kleine tikfouten worden herkend. Passen er meerdere producten, dan komt status 409 met `kandidaten` en de zin "Bedoel je … of …?".
- **Plek** (`plek`: `koelkast`, `vriezer`, `overig`) is optioneel. Zonder plek haalt −1 eerst uit de koelkast, dan overige, dan de vriezer. +1 gaat naar de plek na Gehaald.
- **Nooit onder 0.** Een onbekend product met een positief aantal wordt aangemaakt.
- **Niet dubbel tellen:** stuur een uniek `requestId` mee; een herhaald verzoek geeft hetzelfde antwoord zonder nog eens te tellen.
- **Logboek:** elke wijziging komt in de collectie `log`, met welke sleutel het deed.

## Voorbeeld Home Assistant (nog niet getest in Home Assistant)
```yaml
# configuration.yaml
rest_command:
  voorraad_aanpassen:
    url: https://koelkast-a378f.web.app/api/aanpassen
    method: POST
    headers:
      Authorization: !secret huisvoorraad_sleutel   # in secrets.yaml: huisvoorraad_sleutel: "Bearer hv_..."
    content_type: application/json
    payload: '{"naam": "{{ naam }}", "aantal": {{ aantal }}, "requestId": "{{ now().timestamp() }}"}'
```
Het antwoord bevat `zin`, die Home Assistant Assist kan uitspreken (via `response_variable`). De spraakzinnen ("melkpak leeg") werken we uit zodra Home Assistant draait.

## Kosten en veiligheid
- Draait als Cloud Function in europe-west4, maximaal 2 tegelijk. Uitgavelimiet €2 per maand op Cloud Run Functions; bij die grens pauzeert Google de API tot de volgende maand.
- Sleutels worden alleen als vingerafdruk (SHA-256) opgeslagen in `apiKeys`.

## Testen
In `functions/`: `npm test` (rekenregels) en `npm run test:emulator` (hele API met de Firebase-emulator, Java nodig). GitHub draait beide bij elke wijziging, en zet alleen online als ze slagen.
