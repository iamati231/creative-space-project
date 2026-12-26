# Runbook: Umstieg von den Settings auf die Seiten (Epic #24, Issue #33)

Dieses Runbook beschreibt, wie die Website-Inhalte von den Settings (`content.*`, `seo.*`) auf die neuen Seiten
(`pages`, `page_revisions`) umgestellt werden, wie man das absichert und wie man zurückgeht. Entwurf und Begründung:
`docs/superpowers/specs/2026-12-09-epic24-33-data-migration-design.md`.

## Die drei Phasen

| Phase | Wer ist die Wahrheit? | Was passiert mit den Seiten-Tabellen? |
|---|---|---|
| **Vor dem Umstieg** | die Settings | Die Seiten sind eine abgeleitete Kopie; beim Start und auf Anforderung wird die Kopie neu aufgebaut. Die Website liest sie nicht. Eine Spiegelseite, die im neuen CMS bearbeitet wurde, wird **nie** ohne ausdrückliche Freigabe (`discardEdits=true`) überschrieben. Die Spiegelseite eines zurückgezogenen oder gelöschten Beitrags liefern `/api/pages/{slug}` und `/{slug}` schon vor dem nächsten Lauf nicht mehr aus (404); erkannt wird der Beitrag am Titel (Stand des letzten Laufs, Änderungen an der Seite im CMS ändern daran nichts), nach einer Umbenennung im Blog-Manager ist der alte Slug deshalb ebenfalls 404. |
| **Umstieg** | – | Schreibsperre auf den Settings, letzter Abgleich, Prüfung, dann schaltet 24.3.1 das Frontend um und setzt `system.pages.cutover = true`. Der Schalter lässt sich nur setzen, solange `cutoverBlockers` leer ist (Tor, Abschnitt 2). **Bis das Ticket für den tatsächlichen Umstieg (24.3.1) die Sperre `TRANSLATION_PARITY_NOT_READY` aufhebt, ist die Liste nie leer: der Umstieg ist gesperrt.** |
| **Nach dem Umstieg** | die Seiten | Die Seiten sind die **einzige** Kopie der Inhalte. Die Migration baut nichts mehr neu auf (409). Inhalte, die im neuen CMS entstehen, gibt es nirgends sonst. |

## Voraussetzungen

- Ein Admin-Zugang. Token holen (der Login ist auf 5 Versuche pro Minute begrenzt):

  ```bash
  BASE=https://deine-domain.example
  TOKEN=$(curl -s -X POST "$BASE/api/auth/login" -H 'Content-Type: application/json' \
            -d '{"username":"admin","password":"…"}' | jq -r '.data.token')
  ```

  Alle Befehle unten senden `-H "Authorization: Bearer $TOKEN"`.
- **Vor jedem Schritt ein Datenbank-Backup** (siehe `docs/DATABASE.md`):
  `docker compose exec -T postgres pg_dump -U csuser creativespace > backup-$(date +%F).sql`
- Das Frontend-Proxy-Limit für Request-Bodies ist 50 MB (`frontend/nginx.conf`); ein Export mit sehr vielen großen Seiten
  muss darunter bleiben, sonst direkt gegen das Backend importieren.

## 1. Vor dem Umstieg: die Kopie prüfen

```bash
curl -s -H "Authorization: Bearer $TOKEN" "$BASE/api/admin/pages/migration/verify" | jq .
```

- `data.deviations` muss **leer** sein. Eine Abweichung heißt: die Kopie ist veraltet (die Settings haben sich geändert) oder
  beschädigt. Abhilfe: `POST …/migration/run` (baut die Kopie neu auf, wenn sich etwas geändert hat; `?force=true` erzwingt es).
- `data.editedPages` nennt Spiegelseiten, die im neuen CMS bearbeitet oder importiert wurden. Ihr Inhalt weicht **absichtlich** von
  den Settings ab und wird nicht verglichen; dass eine Seite aus den Settings gar nicht mehr erzeugt wird (der Beitrag wurde
  gelöscht), bleibt dagegen eine Abweichung. Solange es bearbeitete Seiten gibt, **verweigert** jeder Neuaufbau mit `409` und nennt die Seiten;
  es wird nichts geändert. Erst exportieren (Abschnitt 3), dann entscheiden:
  - *Änderungen behalten:* nicht neu aufbauen. Haben sich die Settings inzwischen geändert, bleibt die Kopie veraltet und der
    Umstieg bleibt gesperrt (`cutoverBlockers`), bis neu aufgebaut oder die Änderung zurückgenommen wurde.
  - *Änderungen verwerfen:* `POST …/migration/run?force=true&discardEdits=true`. Der Audit-Eintrag `PAGES_LEGACY_MIGRATION` nennt
    die verworfenen Seiten.

  Der automatische Lauf beim Start verwirft nie etwas: er schreibt eine WARN-Zeile (`Legacy pages migration not run: …`) und lässt
  die Kopie, wie sie ist; der nächste Start fragt erneut.
- `data.cutoverBlockers` ist die Liste dessen, woran der Umstieg jetzt scheitern würde (Abschnitt 2, Schritt 5). Alles, was ein
  Operator beheben kann, muss behoben sein; dann steht nur noch `TRANSLATION_PARITY_NOT_READY` darin (die Sperre ohne Ausweg, siehe
  Abschnitt 2, Schritt 5). Leer ist die Liste erst, wenn 24.3.1 diese Sperre im Code aufgehoben hat.
- `data.report` ist die Liste dessen, was die Migration nicht exakt abbilden konnte (z. B. Übersetzungen, deren Struktur vom
  deutschen Original abweicht). Sie ist **vor dem Umstieg zu lesen** und zu bewerten; sie wird nicht migriert, nur gemeldet.
  Vier Arten von Hinweisen haben Folgen:
  - `TRANSLATION_TEXT_NOT_CARRIED`: ein übersetzter Text, den die Website heute zeigt und den die Seiten nicht abbilden können
    (die ganze Übersetzungszeile hat mehr Einträge als das deutsche Original). Er **blockiert den Umstieg**: kein Umstieg mit nicht
    migrierten Übersetzungen. Abhilfe: die Zeile korrigieren oder löschen (die Schreibsperre dazu kurz aufheben), dann erneut
    ausführen. Die übrigen nicht abgebildeten Zeilen (`report.translations.<sprache>.unmapped`) zeigt die Website heute nicht;
    sie sind eine Bestandsliste und blockieren nicht.
  - `SCHEMA_VIOLATION` und `URL_VIOLATION` (Teil von `report.findings`, in `run` und `verify`): eine gespeicherte Revision, auf die eine
    Seite zeigt (Entwurf oder Veröffentlichung), verletzt das Schema der Abschnitte (#34, z. B. `delay` als Text statt als Zahl) oder
    enthält eine URL, die nicht verwendet werden darf (#83: `javascript:`, `data:`, Steuerzeichen, ungültiger Host, ...; die Regeln
    stehen im Runbook `url-safety.md`). Die Migration kopiert, was in den Einstellungen steht, und bricht deshalb nicht ab, und die
    Seiten der Redakteure können Revisionen aus der Zeit vor den Regeln halten. Der Bericht prüft **jede** Seite nach dem, was sie
    enthält, die Spiegelseite (`legacyRef`) wie die Seite aus dem Editor, ohne Ausnahme: Abschnitte, SEO-Felder und
    Übersetzungs-Snapshot. `subject` nennt die Seite (bei abweichendem Entwurf mit „(Entwurf)“ oder „(veröffentlicht)“, eine Seite aus
    dem Editor als `Seite <id> (<slug>)`), `message` die Stelle (`/2/content/items/0/delay: …` bzw.
    `'content' bei /0/content/buttons/primary/href: …`, höchstens drei je Revision). Beide **blockieren den Umstieg**: kein Umstieg
    mit Seiten, die der Editor und der Import nicht annehmen würden. Abhilfe: die Einstellung korrigieren (die Schreibsperre dazu
    kurz aufheben) und erneut ausführen, oder die Seite im Editor korrigieren, den Entwurf speichern und veröffentlichen. Ein Entwurf,
    der das Schema oder die URL-Regeln verletzt, lässt sich im Editor **nicht veröffentlichen**: `POST …/{id}/publish` antwortet `400`
    und nennt die Stelle, die Seite bleibt unverändert (Version, Zeiger, Veröffentlichung); erst den Entwurf korrigieren und
    speichern (auch das prüft), dann veröffentlichen. Das gilt für jede Seite und für Entwürfe, die vor den Regeln entstanden sind.
    Nur die Migration selbst veröffentlicht ihre Kopien unverändert. Das Backend schreibt beide bei **jedem Start** als Warnung ins
    Log, bis sie behoben sind, solange die Migration beim Start läuft: die Warnung kommt aus ihrem Lauf
    (`LegacyPagesMigrationRunner`) und fehlt an einem Start ohne Lauf, also bei `app.pages.legacy-migration.enabled=false`, nach dem
    Umstieg, bei einem abgelehnten Lauf (die Settings haben sich geändert und Spiegelseiten wurden bearbeitet) und bei einem
    fehlgeschlagenen. Der Bericht (`GET …/migration/verify`, auch nach dem Umstieg) bleibt dann der Weg. **Folgeverbesserung für den
    späteren Umstieg** (nicht Teil dieser Änderung): den Audit beim Start unabhängig von der Migration laufen lassen (eigener Runner,
    der die aktuellen Verstöße meldet), damit die Warnung auch nach dem Umstieg bleibt.
  - `SCHEMA_VIOLATION_IN_HISTORY` und `URL_VIOLATION_IN_HISTORY`: dieselben Verstöße in einer Revision, auf die keine Seite mehr zeigt (der
    Verlauf), eine Meldung je Seite und Regel mit `Revision <id>: <Stelle>` (höchstens drei Revisionen). Sie **blockieren nicht**: der
    Verlauf wird nie ausgeliefert und nie verändert oder gelöscht, und „Wiederherstellen“ prüft die Revision erneut und lehnt sie mit
    `400` ab. Was der Import als Verlauf unverändert aufgenommen hat, steht so im Bericht. Zeigt eine Seite auf die Revision (etwa
    nach dem Einspielen eines Auszugs), ist sie aktuell und blockiert.
  - `SLUG_COLLISION` und `SLUG_TRUNCATED`: siehe „Slugs und Weiterleitungen“ unten.
- `data.cutover` ist `false`, solange nicht umgestellt wurde.

### Slugs und Weiterleitungen

Die öffentliche Website kennt zwei Routen, `/` und `/blog/:slug`. Eine Seite hat genau einen Slug; die URL eines Beitrags wird
heute zur Laufzeit aus dem Titel gebildet (in der Sprache des Besuchers) und öffnet den **ersten** passenden Beitrag. Aus dem
`report` ergibt sich die Weiterleitungsliste für den Umstieg (die Weiterleitungen selbst gehören zu 24.3.2):

| Fall | Hinweis im `report` | Weiterleitung nötig? |
|---|---|---|
| Eindeutiger Titel, Slug bis 100 Zeichen | – | nein: gleicher Slug |
| Titel schon von einem früheren Beitrag verwendet | `SLUG_COLLISION` (`-2`, `-3`, …) | nein: der erste behält die URL, die späteren hatten nie eine eigene |
| Titel ergibt `home` oder `blog` (reserviert) | `SLUG_COLLISION` | **ja**, je Beitrag: `/blog/blog` → `/blog/blog-2` |
| Slug länger als 100 Zeichen | `SLUG_TRUNCATED` | **ja**: voller Slug → gekürzter Slug |
| Besucher in anderer Sprache | – | **ja**, wo solche Links existieren (Lesezeichen, geteilte Links): je Beitrag und Sprache, ableitbar aus den Titeln in `translationsSnapshot` |
| Titel nach der Migration geändert | – | nein; die alte Titel-URL geht in beiden Modellen verloren |

Bis zum Umstieg leitet jeder Neuaufbau die Slugs neu ab: Umsortieren oder ein geänderter Titel kann ein `-2` zwischen zwei
Beiträgen verschieben. Nach dem Umstieg ändert sich der Slug einer Seite nie von selbst.

## 2. Der Umstieg (Endabgleich unter Schreibsperre)

1. **Schreibsperre setzen.** Ab jetzt antworten `PUT /api/admin/settings/{key}`, `…/bulk`, `…/draft`, `…/publish` und die
   Übersetzungs-Endpunkte für Schlüssel mit `content.` oder `seo.` mit **423**. Der Blog-Manager kann die alten Inhalte damit nicht
   mehr ändern; die Sperre selbst bleibt änderbar (der Weg zurück):

   ```bash
   curl -s -X PUT -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
        -d '{"value":"true"}' "$BASE/api/admin/settings/system.pages.legacyWriteLock"
   ```

   Die Zeile `system.pages.legacyWriteLock` legt die Datenbankmigration V14 an (Kategorie `MIGRATION`, `false`). Das Setzen
   **wartet auf Schreibvorgänge, die gerade laufen** (Millisekunden; bei einer Auto-Übersetzung nur auf das Speichern, nicht auf
   DeepL). Danach kommt kein Schreibvorgang mehr durch: auch einer, der vorher begonnen hat und erst jetzt schreiben will, wird mit
   423 abgewiesen. `content.header.*` und `content.footer.*` bleiben bearbeitbar (keine Seite enthält sie).
2. **Letzter Abgleich:** `curl -s -X POST -H "Authorization: Bearer $TOKEN" "$BASE/api/admin/pages/migration/run?force=true"`.
   `outcome` ist `REBUILT` (oder `CREATED`); `pages`/`published`/`drafts` müssen zu den Erwartungen passen. `422` heißt: eine Seite
   lässt sich nicht speichern (die Meldung nennt sie, z. B. zu groß); es wurde nichts geändert. `409` heißt: es gibt bearbeitete
   Spiegelseiten (die Meldung nennt sie; Abschnitt 1) oder der Umstieg ist schon erfolgt.
3. **Prüfen:** `verify` muss `deviations: []`, `sourceHashMatches: true` und in `cutoverBlockers` nur noch
   `TRANSLATION_PARITY_NOT_READY` zeigen (nach der Aufhebung durch 24.3.1: `[]`).
4. **Export als Sicherung** (Abschnitt 3), bevor das Frontend umgestellt wird.
5. **Umschalten** (Issue 24.3.1): Frontend liest die Seiten, `system.pages.cutover = true`. Das Setzen
   (`PUT /api/admin/settings/system.pages.cutover`, ebenso `…/bulk` und `…/publish`) läuft durch das **Tor**: solange
   `cutoverBlockers` nicht leer ist, antwortet die API mit **409** und der Liste der Gründe in `data`; es wird nichts geschrieben.
   Gründe: die Schreibsperre ist nicht gesetzt; die Settings haben sich seit dem letzten Lauf geändert (oder er lief nie); die Seiten
   weichen von den Settings ab; übersetzte Texte haben keinen Platz in den Seiten; **`TRANSLATION_PARITY_NOT_READY`** (immer der letzte
   Eintrag). Bearbeitete Spiegelseiten sind kein Grund (der Umstieg behält sie). Zurück auf `false` und ein erneutes `true` bei schon
   gesetztem Schalter gehen immer durch. Ab hier antwortet `POST …/migration/run` mit **409**, auch mit `force` und `discardEdits`.

   **`TRANSLATION_PARITY_NOT_READY`:** Die Seiten geben die übersetzten Texte noch nicht in allen unterstützten Sprachen so wieder wie
   die Website heute (der Renderer zeigt nur Deutsch). Diese Sperre ist **die einzige, die kein Operator aufheben kann**: kein
   Schalter und kein Parameter (`force`, `discardEdits`) umgeht sie, und kein Schreibweg kommt vorbei (Einzel-, Bulk- und
   Publish-Update, Seeder, Dienst: der Settings-Dienst selbst verweigert das Einschalten). Sie steht als Konstante im Code
   (`CutoverGate.TRANSLATION_PARITY_READY`) und wird erst im Ticket für den tatsächlichen Umstieg (24.3.1) aufgehoben, in derselben
   Änderung, die die vollständige DOM- und Pixel-Parität für **alle** unterstützten Sprachen nachweist. Die `test.fail()`-Wächter der
   E2E-Suite bleiben bis dahin und sind **kein** Nachweis der Parität. Bis zur Aufhebung gibt es keinen Stand „nach dem Umstieg“.

Zurück **vor** Schritt 5: Sperre wieder auf `false` setzen. Es ist nichts umgestellt, die Settings sind weiter die Wahrheit.

## 3. Export (Sicherung der Seiten)

```bash
curl -s -H "Authorization: Bearer $TOKEN" -o pages-export-$(date +%F).json "$BASE/api/admin/pages/export"
```

Ein JSON-Dokument (`formatVersion: 1`) mit **allen** Seiten (Ids, Zeiger auf Entwurf/Veröffentlichung, `legacyRef`, Version,
Zeitstempel) und **allen** Revisionen (auch der Verlauf). Es wird aus einem einheitlichen Datenbank-Stand gelesen. Nicht enthalten:
Settings, Übersetzungen, Medien. **Vor jedem Rollback ist der Export Pflicht**, denn Inhalte aus dem neuen CMS gibt es sonst nirgends.

Ein Export ist erst eine Sicherung, wenn er sich einspielen lässt: der Import prüft **jede** Revision, auch den Verlauf (Abschnitt 4).
Deshalb nach dem Export einmal in eine Wegwerf-Datenbank (Staging) importieren und **zusätzlich** den `pg_dump`-Auszug der
Seiten-Tabellen ziehen (Abschnitt 5): er ist der Notfall-Weg, wenn der Import den Export ablehnt (Abschnitt 4, „Notfall“).

## 4. Import (Wiederherstellung)

```bash
# leere Seiten-Tabellen (z. B. frische Datenbank):
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
     --data-binary @pages-export-2026-12-09.json "$BASE/api/admin/pages/import"
# vorhandene Seiten werden ersetzt (alles, was jetzt in den Tabellen steht, geht verloren):
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
     --data-binary @pages-export-2026-12-09.json "$BASE/api/admin/pages/import?mode=REPLACE"
```

| Antwort | Bedeutung |
|---|---|
| `200` | importiert; `data` nennt Seiten- und Revisionszahl. Ids bleiben erhalten (Verlinkungen und Zeiger bleiben gültig), die Id-Zähler laufen hinter der höchsten Id weiter. |
| `409` | Die Tabellen sind nicht leer und `mode=REPLACE` fehlt. Es wurde nichts geändert. |
| `422` | Das Dokument ist kein stimmiger Export; die Meldung nennt die Stelle (z. B. `pages[3].activeSlug: …`). Es wurde nichts geändert. |
| `400` | Kein gültiges JSON (Syntaxfehler, doppelter Schlüssel, Inhalt nach dem Dokument), unbekannter `mode` oder leerer Body. |

Der Import prüft das ganze Dokument, bevor er etwas schreibt (dieselben Regeln wie beim Speichern einer Seite, siehe unten; dazu die
Zeiger-Regeln der Tabellen), sperrt dann beide Tabellen für Schreibzugriffe (Leser, also die öffentliche Seite, werden nicht
blockiert; ein gleichzeitiges Speichern eines Redakteurs wird abgewartet) und läuft in **einer** Transaktion: bei jedem Fehler ist
der alte Stand unverändert. Er schreibt einen Audit-Eintrag `PAGES_IMPORT`.

**Aktuelle Revisionen und Verlauf.** Die beiden Regeln darüber, was die Abschnitte sagen, gelten für die Revisionen, auf die eine Seite
zeigt (Entwurf und Veröffentlichung), wie beim Speichern: das Schema der Abschnitte (ein Abschnitt mit unbekanntem Typ, unbekannter
Variante, falsch getyptem Inhalt oder doppelter `id` lehnt den Import ab) und die URL-Regeln aus `url-safety.md`. Die Meldung nennt die
Revision und die Stelle, z. B. `/2/content/items/0/delay`. Eine Revision, auf die keine Seite zeigt (der Verlauf), nimmt der Import
unverändert auf: sie kann älter sein als das Schema und die URL-Regeln, und ein Backup darf nicht später abgelehnt werden, als es
geschrieben wurde; der Export danach ist wieder dasselbe Dokument. Die Ausnahme gilt nur für diese beiden Regeln und nur für den Verlauf:

- Ob eine Revision Verlauf ist, entscheiden allein die Zeiger im Dokument (`draftRevisionId`, `publishedRevisionId`), nie ein
  `legacyRef`. Zeigt eine Seite auf die Revision, ist sie aktuell und wird geprüft (`422`), auch wenn dieselbe Revision als Verlauf
  durchgegangen wäre.
- Alles andere prüft der Import für **jede** Revision, auch im Verlauf: gültiges JSON, die Größe (je Dokument höchstens 1.000.000
  Zeichen), Zeichen, die die Datenbank nicht speichern kann, die Form (Slug, Titel, Seitentyp, Navigation, SEO-Schlüssel, Arrays und
  Objekte, unbekannte oder fehlende Felder), eine eindeutige `id`, die Seite der Revision (`pageId` gibt es im Dokument) und dass die
  Zeiger einer Seite auf Revisionen derselben Seite zeigen.
- „Wiederherstellen“ prüft eine Revision aus dem Verlauf erneut gegen das aktuelle Schema und die URL-Regeln, bevor sie zum Entwurf
  wird; eine abgelehnte (`400`) ändert nichts: Version, Zeiger und Veröffentlichung bleiben, es entsteht keine Revision. Eine gültige
  Revision bleibt wiederherstellbar.
- Der Bericht der Migration nennt den Verlauf (`SCHEMA_VIOLATION_IN_HISTORY`, `URL_VIOLATION_IN_HISTORY`), ohne den Umstieg zu blockieren.

**Marker und Import.** Der Export enthält Seiten, nicht die Settings, also auch nicht die Migrations-Marker
(`system.pages.migration.sourceHash`, `system.pages.migration.mirrorState`, `system.pages.cutover`, `system.pages.legacyWriteLock`).

- Import in **dieselbe** Datenbank: Ids und Versionen bleiben erhalten, die Marker passen weiter; `verify` zeigt dieselben
  `editedPages` wie vor dem Export.
- Import in eine **frische oder ältere** Datenbank: dort fehlt, was die letzte Migration angelegt hat. Jede importierte Spiegelseite
  gilt als bearbeitet (`editedPages`), kein Lauf überschreibt sie ohne `discardEdits=true`, und das Tor lässt den Umstieg dort nicht
  zu (die Settings passen zu keinem Lauf). Den Stand „nach dem Umstieg“ stellt man deshalb **von Hand in SQL** her (Notfall-Weg,
  nur für diesen Fall; die beiden Zeilen legt V14 beim Start einer frischen Datenbank an). Das gilt nur für einen Stand, den es
  wirklich gab: solange `TRANSLATION_PARITY_NOT_READY` besteht, hat keine Datenbank umgestellt, und diese Anweisung ist **kein Weg am
  Tor vorbei**:

  ```bash
  docker compose exec -T postgres psql -U csuser -d creativespace -v ON_ERROR_STOP=1 -c \
      "UPDATE settings SET setting_value = 'true' WHERE setting_key IN ('system.pages.cutover', 'system.pages.legacyWriteLock')"
  ```

  Danach mit `GET …/migration/verify` prüfen: `cutover` ist `true`.

### Notfall: der Import lehnt einen Export ab, weil eine aktuelle Revision das Schema oder die URL-Regeln verletzt

Der Import wendet auf die Revisionen, auf die eine Seite zeigt (Entwurf und Veröffentlichung), dieselbe Schema- und URL-Prüfung an wie
das Speichern und meldet die erste abgelehnte Revision: `422`, `revisions[7]: 'content' verletzt das Schema der Abschnitte:
/2/content/items/0/delay: …` oder `revisions[7]: Ungültige URL in 'content' bei /0/content/buttons/primary/href: …` (`7` ist der
Index im Array `revisions`, die Stelle ein JSON-Pointer in dem genannten Dokument, beim Schema höchstens zehn Stellen). Das kann auch
bei einem Export aus einem gesunden System passieren, solange noch nichts behoben ist:

- Die Migration übernimmt, was in den Settings steht, auch wenn es das Schema oder die URL-Regeln verletzt (`SCHEMA_VIOLATION`,
  `URL_VIOLATION`). Das ist Absicht: die Kopie bleibt vollständig, und der Umstieg bleibt gesperrt, bis es behoben ist. Der Import
  verhält sich dazu wie der Bericht: beide prüfen die aktuellen Revisionen.
- Der Verlauf ist kein Grund mehr: eine alte Revision, die das Schema oder die URL-Regeln verletzt, steht im Export und wird
  unverändert importiert (`verify` meldet sie als `SCHEMA_VIOLATION_IN_HISTORY` bzw. `URL_VIOLATION_IN_HISTORY`, ohne Folge für den
  Umstieg).

Wege, in dieser Reihenfolge:

1. **Den Auszug der Seiten-Tabellen einspielen** (Abschnitt 5). Er enthält Seiten und alle Revisionen unverändert und geht am Import
   vorbei, also auch an dessen Prüfung; er braucht keine laufende Anwendung. Danach `GET …/migration/verify`: Verletzungen der
   aktuellen Revisionen stehen wieder als `SCHEMA_VIOLATION` bzw. `URL_VIOLATION` im Bericht und blockieren weiter den Umstieg; nichts
   wurde stillschweigend verändert. Voraussetzung: der Auszug wurde zusammen mit dem Export gezogen (Abschnitt 3).
2. **Das Dokument korrigieren und regulär importieren.** Die Meldung nennt Revision, Dokument und Stelle: den Wert in der JSON-Datei durch
   einen gültigen ersetzen und erneut importieren, bis keine Revision mehr abgelehnt wird (jede Antwort nennt nur die erste). Beispiele
   für `revisions[7]`, Stelle `/2/content/items/0/delay` im Schema bzw. `/0/content/buttons/primary/href` in `content`:

   ```bash
   jq '.revisions[7].content[2].content.items[0].delay = 0' pages-export.json > pages-export-fixed.json
   jq '.revisions[7].content[0].content.buttons.primary.href = "/"' pages-export.json > pages-export-fixed.json
   ```

   Das ändert den Inhalt einer aktuellen Revision (der abgelehnte Wert geht verloren): im Ticket festhalten, welche Revision und
   welcher Wert. Der Import bleibt, was er ist; er prüft die korrigierte Datei wie jede andere.
3. **Nur vor dem Umstieg und nur für Spiegelseiten:** Sind ausschließlich Spiegelseiten betroffen und gibt es keine Änderungen, die man
   behalten will, braucht es den Import nicht. Die Settings sind noch die Wahrheit; `POST …/migration/run?force=true&discardEdits=true`
   baut die Kopie neu auf (Abschnitt 1).

Es gibt **bewusst keinen** Schalter, Parameter oder keine Einstellung, die die Prüfung der aktuellen Revisionen im Import abschwächt
oder umgeht (auch `mode=REPLACE` nicht). Ein Import, der annimmt, was der Editor ablehnen würde, gäbe die Garantie des Schemas und der
URL-Regeln gerade für das auf, was die Website ausliefert oder ein Redakteur öffnet. Der Verlauf ist davon ausgenommen, weil er nie
ausgeliefert wird und „Wiederherstellen“ ihn prüft; der Notfall ist mit dem Auszug (Weg 1) abgedeckt, ohne die Prüfung anzutasten.

## 5. Alternative: `pg_dump` nur der Seiten-Tabellen

Geht ohne laufende Anwendung und auch, wenn sie nicht startet. Getestet gegen PostgreSQL 16.

```bash
# Sichern (die Warnung zu zirkulären Fremdschlüsseln ist erwartet; die Sequenzen sind im Dump enthalten)
docker compose exec -T postgres pg_dump -U csuser -d creativespace --data-only -t pages -t page_revisions > pages-dump.sql

# Wiederherstellen: ZWINGEND als eine Transaktion. Die Zeiger der Seiten auf ihre Revisionen sind aufgeschobene
# Fremdschlüssel, die erst beim Commit geprüft werden; ohne --single-transaction scheitert der Import an pages_draft_fk.
docker compose exec -T postgres psql -U csuser -d creativespace -v ON_ERROR_STOP=1 --single-transaction \
    -c "TRUNCATE pages, page_revisions" -f - < pages-dump.sql
```

## 6. Rollback nach dem Umstieg

1. **Export** (Abschnitt 3) und zusätzlich ein Datenbank-Backup.
2. **Vorherige Version deployen.** Sie liest die eingefrorenen Settings; die Seiten-Tabellen bleiben unberührt in der Datenbank
   (die Migrationen V11–V14 werden nicht zurückgenommen).
3. Nach dem Fix die neue Version wieder deployen. `system.pages.cutover` steht noch auf `true`, der Start-Lauf der Migration
   überspringt (Logzeile INFO); die Seiten sind unverändert da. Die Schreibsperre darf in der Zwischenzeit ausgeschaltet werden
   (die alte Version liest die Settings); der Neuaufbau bleibt gesperrt, solange der Schalter auf `true` steht. Was in dieser Zeit
   in den Settings geändert wurde, übernimmt die Migration nicht: nach dem Fix in den Seiten nachziehen.
4. Wurde die **Datenbank** auf einen Stand vor dem Umstieg zurückgesetzt, den Export einspielen (Abschnitt 4, `mode=REPLACE`) und
   die Marker prüfen (siehe oben).

## Staging-Checkliste (menschlicher Schritt)

**Status: offen.** Dieser Nachweis ist eine Abnahmebedingung von #33 und noch nicht erbracht.

Die Wiederherstellung ist automatisiert gegen PostgreSQL getestet (Export → Löschen → Import → Export ist identisch, Zustände und
öffentliche Seiten gleich). Ein Lauf auf einer **echten Staging-Instanz** bleibt ein Schritt für Menschen:

- [ ] Backup der Staging-Datenbank erstellt und eine Wiederherstellung davon geübt.
- [ ] `verify` zeigt `deviations: []`; der `report` wurde gelesen und bewertet; die Slug-Hinweise sind als Weiterleitungsliste an
      24.3.2 übergeben.
- [ ] Schutz bearbeiteter Seiten: eine Spiegelseite im Editor ändern, dann liefert `run?force=true` **409** mit dem Seitennamen und
      `verify.editedPages` nennt sie; erst `discardEdits=true` baut neu auf.
- [ ] Tor: `PUT …/system.pages.cutover` mit `true` **vor** der Schreibsperre liefert **409** mit Begründung (die Schreibsperre fehlt,
      `TRANSLATION_PARITY_NOT_READY`) und ändert nichts.
- [ ] Schreibsperre gesetzt: Speichern im Blog-Manager liefert 423 und eine verständliche Meldung.
- [ ] Letzter Abgleich (`run?force=true`) und erneutes `verify` sauber (`cutoverBlockers` nennt nur noch
      `TRANSLATION_PARITY_NOT_READY`).
- [ ] Mit gesetzter Schreibsperre und sauberem `verify`: Einzel-, Bulk- (`…/bulk`) und Publish-Update (`…/publish`) von
      `system.pages.cutover` liefern weiter **409** `TRANSLATION_PARITY_NOT_READY`, auch mit `?force=true`; der Schalter bleibt `false`
      (danach die Schreibsperre wieder auf `false`).
- [ ] Export gezogen, Staging-Seiten-Tabellen mit `mode=REPLACE` aus dem Export wiederhergestellt, `verify` und die öffentliche Seite
      (Startseite, ein Beitrag, die Blog-Übersicht) unverändert.
- [ ] Der Export lässt sich in eine Wegwerf-Datenbank importieren, und der Notfall-Weg ist geübt: Auszug der Seiten-Tabellen
      (Abschnitt 5) eingespielt, `verify` danach unverändert.
- [ ] Rollback einmal durchgespielt (Abschnitt 6) und die Website danach geprüft.
- [ ] Der öffentliche Quelltext enthält keine Texte unveröffentlichter Beiträge (`/api/public/content`,
      `/api/public/translations/{lang}`).
