# Runbook: URL-Sicherheit der gespeicherten Inhalte (Stored XSS)

Die Website schreibt Werte aus den Settings und den Übersetzungen in `href`, `src` und CSS `url()`. Ein dort gespeicherter
`javascript:`-Link lief beim Klick im Ursprung der Website; ein `"` und `)` in einer Hintergrund-URL ließ den Browser eine
zweite, vom Angreifer gewählte Adresse laden. Dieses Runbook beschreibt die Regeln, die das verhindern, und den Umgang mit
Werten, die schon vor den Regeln gespeichert wurden.

## Was erlaubt ist

| Verwendung | Felder (Beispiele) | Erlaubt |
|---|---|---|
| **Link** | `href`, `link`, `url`, `uri`, `canonicalUrl`, `site.url` | relativ (`/impressum`, `seite`), `#anker`, `http`, `https`, `mailto`, `tel` |
| **Bild** | `src`, `image`, `bg`, `logoUrl`, `faviconUrl`, `ogImage`, `url` in einem Logo oder Bild | relativ, `http`, `https` |

`http` bleibt aus Kompatibilitätsgründen erlaubt (bestehende Inhalte, `http://localhost` im Seed); `https` ist die bevorzugte
Form. Eine Umstellung auf „nur https“ wäre eine eigene Entscheidung.

Alles andere ist verboten: `javascript:`, `data:`, `vbscript:`, `file:`, `blob:` und jedes weitere Schema, Steuerzeichen,
Backslash, unsichtbare Zeichen und Adressen über 2048 Zeichen. Der Browser ignoriert einen Tab in `java<TAB>script:` und führt
das Skript trotzdem aus, darum wird so ein Wert nicht „gesäubert“, sondern abgelehnt. Ein leerer Wert ist erlaubt: die Website
zeigt dann nichts an.

### Reihenfolge der Prüfung (Backend und Frontend gleich)

1. Der **ganze Wert** wird auf Steuerzeichen, Backslash und unsichtbare Zeichen geprüft, bevor etwas entfernt wird. Ein solches
   Zeichen ist auch vor oder hinter der Adresse ein Fehler: ein Zeilenumbruch am Ende ist kein Leerzeichen, das man entfernen
   darf. Die Zeichen stehen als Bereiche in `shared/url-safety-vectors.json` (`forbiddenCodePointRanges`): C0- und
   C1-Steuerzeichen, Backslash, geschützte und weitere Leerzeichen (U+00A0, U+2000 bis U+200F, U+2028 bis U+202F, U+205F bis
   U+206F, U+3000, ...), Soft Hyphen, Zero-Width- und Richtungszeichen, Variation Selectors, BOM, Tag-Zeichen.
2. Danach werden **nur normale Leerzeichen** (U+0020) am Anfang und Ende entfernt. Bleibt nichts übrig, gibt es nichts
   anzuzeigen (erlaubt). Über 2048 Zeichen: abgelehnt.
3. Das **Schema** (`name:`) muss zur Verwendung passen; ohne Schema ist der Wert relativ.
4. Bei `http`, `https` und `//host/...` wird die **Adresse** geprüft:
   - Host: Namen aus Buchstaben, Ziffern, `-`, `_` und beliebigen Nicht-ASCII-Zeichen, keine leeren Teile (`a..b`), ein
     abschließender Punkt ist erlaubt. Der Host wird vorher Unicode-normalisiert (NFKC): ein Fullwidth-Schrägstrich oder
     -`@` kann so keinen anderen Host vortäuschen.
   - IPv4: genau vier Zahlen bis 255 ohne führende Null. `2130706433`, `0x7f.0.0.1` und `1.2.3` sind keine Adresse.
   - IPv6 in eckigen Klammern: acht Gruppen oder höchstens ein `::`, optional mit IPv4 am Ende, ohne Zone-ID.
   - Port: leer oder eine Zahl bis 65535.

   Ein Fehler heißt „die Adresse hat keinen Host“, „der Host ist ungültig“ oder „der Port ist ungültig“. Das Frontend
   prüft zusätzlich mit dem URL-Parser des Browsers, auf was ein Klick navigieren würde.

### Eine Liste der Testfälle für beide Seiten

`shared/url-safety-vectors.json` ist die einzige Liste der Fälle: `UrlSafetyTest` (Backend) und `safeUrl.test.ts` (Frontend)
lesen sie, und je ein Test prüft die Zeichen an den Rändern der Bereiche (genau dann abgelehnt, wenn die Datei sie nennt). Ein
neuer Fall kommt in diese Datei, nicht in einen der Tests; so können Frontend und Backend nicht auseinanderlaufen.

## Welche Felder URLs sind

Ob ein Wert eine URL ist, entscheidet der **Feldname** (die Inhalte sind freies JSON). Bei einer Übersetzung ist das letzte
Segment des Schlüssels das Feld (`content.hero.buttons.primary.href`). Freitext (Titel, Absätze) ist keine URL und wird nicht
geprüft; React maskiert ihn beim Rendern.

| Wo | Feld | Wofür | Verwendung |
|---|---|---|---|
| Setting | `site.url` | `og:url` und `canonical`-Link der Website | Link |
| Setting | `seo.canonicalUrl` | SEO-Vorschau im Admin; bei der Migration die kanonische URL der Seite | Link |
| Setting | `seo.ogImage` | Open-Graph-Bild | Bild |
| Setting | `branding.logoUrl`, `branding.faviconUrl` | Logo, Favicon | Bild |
| JSON-Wert | `href` | Navigation, Footer, Social-Links, Buttons, eigene Sections | Link |
| JSON-Wert | `src` | Bild im About-Bereich (`{src, alt}`) | Bild |
| JSON-Wert | `bg` | Hintergrund der Portfolio-Slides | Bild |
| JSON-Wert | `image` | Beitragsbilder, Karten in eigenen Sections | Bild |
| JSON-Wert | `url` in `logo` | Logo aus dem Theme | Bild |

Ein allgemeines `url` oder `uri` gehört zu dem, was es enthält: der nächste Name davor entscheidet (`logo`, `image`, `gallery`,
`favicon`, ... sind Bilder; `link`, `button`, `cta`, ... sind Links; sonst Link). So ist `logo.url` ein Bild und
`buttons.primary.url` ein Link. `icon` ist eine Font-Awesome-Klasse, keine URL.

Zwei Tests sorgen dafür, dass kein Feld unbemerkt fehlt: der **Schema-Test** (`UrlSafetyTest`) schlägt fehl, wenn eine Property
des Section-Schemas (`sections/section-schema.json`) wie eine URL heißt und nicht geprüft wird, und der **Seed-Test**
(`UrlSafetySeedCoverageIntegrationTest`), wenn ein geseedeter Wert wie eine URL aussieht und in einem ungeprüften Feld steht.
Bekommt ein Seed oder eine Section ein neues URL-Feld, lernt `UrlSafety.contextOfField` seinen Namen.

## Wo es greift

1. **Frontend, beim Rendern** (`frontend/src/utils/safeUrl.ts`): jede URL aus den Inhalten läuft durch `safeHref`, `safeMediaSrc`,
   `safeCssUrl` oder `safeMailto`. Ein unerlaubter Wert ergibt einen Link ohne `href` bzw. ein Bild ohne `src`. Das gilt für die
   Website, die Live-Vorschau im Admin-Bereich und für Werte aus Übersetzungen. `frontend/src/utils/urlSinks.test.ts` lässt den
   Build scheitern, wenn eine Komponente eine URL ungeprüft in `href`, `src`, CSS oder eine Weiterleitung setzt.
2. **Backend, beim Schreiben** (`common/UrlSafety`): `PUT /api/admin/settings/{key}`, die Sammel-Aktualisierung, `POST
   /{key}/draft`, `POST /{key}/publish` (ein Entwurf kann älter sein als die Prüfung) und `POST /api/admin/translations` (auch die
   automatische Übersetzung) antworten mit **400** und speichern nichts:

   ```
   Ungültige URL in 'content.hero.buttons' bei /primary/href: das Schema 'javascript:' ist hier nicht erlaubt (erlaubt: http, https, mailto, tel oder ein relativer Link)
   ```

   `bei /primary/href` ist der JSON-Pointer in den gespeicherten Wert.
3. **Backend, Seiten-API** (`pages/PageUrls`): jeder Schreibweg, der eine Revision zur aktuellen macht, prüft deren drei Dokumente
   mit denselben Regeln: die Abschnitte (`content`), die SEO-Felder (`seo`: `ogImage` ist ein Bild, `canonicalUrl` ein Link) und den
   Übersetzungs-Snapshot (`translationsSnapshot`; ein Schlüssel mit Punkten ist ein Pfad, sein letzter Teil nennt das Feld:
   `section.hero.logo.url` ist ein Bild). Das sind `POST /api/admin/pages` (Anlegen), `PUT …/{id}/draft` (Entwurf speichern),
   `POST …/{id}/publish` (ein Entwurf kann älter sein als die Prüfung), `POST …/{id}/revisions/{revisionId}/restore` (eine alte
   Revision kommt nicht ungeprüft zurück) und `POST …/import`. Die Antwort ist **400** (beim Import **422** mit der Revision), die Seite
   bleibt unverändert:

   ```
   Ungültige URL in 'content' bei /0/content/buttons/primary/href: das Schema 'javascript:' ist hier nicht erlaubt (erlaubt: http, https, mailto, tel oder ein relativer Link)
   ```

   Zwei Wege schreiben ohne diese Prüfung, mit Absicht: die **Migration** aus den Settings kopiert, was dort steht, und meldet es
   (siehe unten), und der **Import** nimmt eine Revision, auf die keine Seite zeigt (den Verlauf), unverändert auf. Ein Backup darf
   nicht später abgelehnt werden, als es geschrieben wurde; eine solche Revision kommt über „Wiederherstellen“ nur zurück, wenn sie
   die Prüfung besteht. Was eine Seite als Entwurf oder Veröffentlichung hat, prüft der Import wie jedes Speichern; ob eine Revision
   Verlauf ist, entscheiden allein die Zeiger im Dokument, nie ein `legacyRef`. Alles andere (Fremdschlüssel, Größe, speicherbare
   Zeichen, Form) prüft er für jede Revision.
4. **Bericht über Bestandswerte** (`settings/UrlSafetyAudit` für Settings und Übersetzungen, `pages/PageContentAudit` für Seiten, dort
   zusammen mit dem Schema der Abschnitte): siehe unten. Es wird nichts gelöscht oder umgeschrieben.

## Bestandswerte finden

Werte, die vor diesen Regeln gespeichert wurden, bleiben in der Datenbank. Die Website lässt sie beim Rendern aus; wo sie
stehen, zeigt der Bericht (Admin-Token wie im Runbook `pages-cutover.md`):

```bash
curl -s "$BASE/api/admin/settings/url-audit" -H "Authorization: Bearer $TOKEN" | jq '.data[]'
```

Jeder Eintrag hat `source` (`SETTING` oder `TRANSLATION`), `key`, `langCode` (nur bei Übersetzungen), `pointer`, `context`
(`LINK` oder `MEDIA`), `reason` und einen gekürzten, druckbaren `value`. Ein Entwurf steht unter `<key>.draft`. Beim Start
schreibt das Backend, wenn es Funde gibt, eine Warnung ins Log (höchstens 50 Zeilen, dazu die Gesamtzahl).

Der Bericht nutzt dieselben Regeln wie das Schreiben, also finden sich dort auch Werte, die erst seit der Prüfung der
Adresse und der Zeichen vor dem Entfernen von Leerzeichen auffallen: ein Zeilenumbruch oder geschütztes Leerzeichen am Ende,
ein Host wie `https://[::1` oder ein Port über 65535, und eine `seo.canonicalUrl` mit unerlaubtem Schema. Die Website rendert
solche Werte nicht mehr.

**Beheben:** den Wert im Admin-Bereich korrigieren (Inhalte bzw. Übersetzungen) oder per `PUT` mit einer erlaubten Adresse
ersetzen. Ein Wert, den ein Redakteur bewusst braucht (z. B. ein `ftp:`-Link), ist mit diesen Regeln nicht speicherbar: auf
`https` ausweichen. Eine Datenbank-Bereinigung per SQL ist nicht vorgesehen; vor einem solchen Eingriff gilt das Backup aus
`docs/DATABASE.md`.

### Bestandswerte in Seiten

Der Bericht der Migration (`GET /api/admin/pages/migration/verify`, auch die Antwort von `POST …/migration/run`) liest **jede**
gespeicherte Revision, die Spiegelseiten der Migration wie die Seiten der Redakteure, einzeln aus der Datenbank (der Speicher
wächst nicht mit dem Verlauf) und prüft Abschnitte, SEO und Übersetzungs-Snapshot mit denselben Regeln. In `report.findings`:

| Code | Wo | Folge |
|---|---|---|
| `URL_VIOLATION` | eine Revision, auf die eine Seite zeigt (Entwurf oder Veröffentlichung) | **blockiert den Umstieg** (`cutoverBlockers`); die Website lässt die URL beim Rendern aus |
| `URL_VIOLATION_IN_HISTORY` | eine Revision, auf die keine Seite mehr zeigt, eine Meldung je Seite | meldet nur; der Verlauf wird nie verändert oder gelöscht, und „Wiederherstellen“ lehnt die Revision mit `400` ab |

`subject` ist die Spiegelseite (`home`, `blog-post:3`, bei abweichendem Entwurf mit „(Entwurf)“ oder „(veröffentlicht)“) oder
`Seite <id> (<slug>)` für eine Seite aus dem Editor; `message` nennt Dokument und Stelle (höchstens drei Stellen je Revision, drei
Revisionen je Seite im Verlauf). Dieselbe Prüfung meldet auch Abschnitte, die das Schema verletzen (`SCHEMA_VIOLATION`,
`SCHEMA_VIOLATION_IN_HISTORY`, siehe `pages-cutover.md`). Beim Start schreibt das Backend jeden `URL_VIOLATION` und jeden
`SCHEMA_VIOLATION` als Warnung ins Log, **bei jedem Start**, bis er behoben ist; die übrigen Hinweise nur, wenn ein Lauf etwas
geändert hat. Die Warnung kommt aus dem Lauf der Migration beim Start: wann sie fehlt und was als Folgeverbesserung für den
späteren Umstieg vorgemerkt ist, steht in `pages-cutover.md`.

**Beheben:** eine Spiegelseite durch Korrektur der Einstellung und erneuten Lauf (`POST …/migration/run?force=true`, die
Schreibsperre dazu kurz aufheben, siehe `pages-cutover.md`), eine Seite aus dem Editor durch Korrigieren und Speichern des Entwurfs, bei
einer unsicheren Veröffentlichung auch durch Veröffentlichen: die neue, saubere Revision wird zur aktuellen, und die alte bleibt im
Verlauf (`URL_VIOLATION_IN_HISTORY`, ohne Folge für den Umstieg). Eine Datenbank-Bereinigung per SQL ist auch hier nicht vorgesehen.

## Nicht Teil dieser Änderung

- **Die Renderer der Seiten-API** (34b, 34c): im Frontend gibt es noch keinen Verbraucher der Seiten-API. Sie kommen mit ihren
  eigenen Änderungen und müssen `safeHref`, `safeMediaSrc`, `safeCssUrl` und `safeMailto` benutzen; `urlSinks.test.ts` lässt den
  Build sonst scheitern. Die Frontend-Sicherheit hängt damit nicht allein an der Backend-Prüfung: auch ein Bestandswert oder eine
  Revision aus dem Verlauf wird beim Rendern geprüft.
- **Rich Text mit HTML** gibt es heute nicht. Kommt es mit den Section-Typen aus #35–#40, braucht es eine eigene
  Bereinigung (Allowlist für Tags und Attribute); Text wird bis dahin nur maskiert ausgegeben.
- **Content-Security-Policy:** der nginx des Frontends setzt keine. Eine CSP wäre eine zusätzliche Verteidigungslinie, ist aber
  ein eigener, auf Schriftarten, CDN-Bilder und Inline-Styles abzustimmender Schritt (zuerst Report-Only), siehe das
  eigenständige Security-Issue.
- **Uploads:** SVG ist als Upload bereits ausgeschlossen (`AssetsService`: nur `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.ico`).
