# Content Security Policy — Runbook

## Aktueller Status

**Report-Only** (`Content-Security-Policy-Report-Only`).  
Verstöße werden geloggt, aber nicht blockiert.  
Enforcement-Schritt ist im Issue #84 beschrieben und erfolgt nach Verifikation im Staging.

## Quellen und Direktiven

| Quelle | Direktive | Grund |
|---|---|---|
| Eigene Skripte (CRA-Build via nginx) | `script-src 'self'` | SPA-Chunk aus `/build/static/js/` |
| Eigene Styles | `style-src 'self'` | CSS aus `/build/static/css/` |
| Google Fonts CSS | `style-src https://fonts.googleapis.com` | `@import` in `App.css` / `index.css` |
| Google Fonts Dateien | `font-src https://fonts.gstatic.com` | Von Fonts-CSS nachgeladen |
| Font Awesome CSS + Webfonts | `style-src https://cdnjs.cloudflare.com`, `font-src https://cdnjs.cloudflare.com` | `@import` in `index.css` |
| Unsplash-Bilder | `img-src https://images.unsplash.com` | Hero-Hintergrund + Portfolio/About-Seed |
| Eigene Assets | `img-src 'self'` | `/api/public/assets/…` |
| API-Requests | `connect-src 'self'` | `REACT_APP_BACKEND_URL` = `/api` (nginx-Proxy) |
| Admin Live-Preview (`<iframe src="/">`) | `frame-src 'self'`, `frame-ancestors 'self'` | Gleiche Herkunft, kein Cross-Origin-Frame |
| Inline `style={…}` Attribute (42 Stellen) | `style-src-attr 'unsafe-inline'` | React-Komponenten; Schritt-für-Schritt ablösbar durch CSS-Klassen (s.u.) |
| Formulare | `form-action 'self'` | Kein Cross-Origin-Submit |
| Objekte / Plugins | `object-src 'none'` | Kein Flash, kein PDF-Plugin |
| Base-Tag | `base-uri 'self'` | Verhindert Base-Tag-Injektion |
| Alles Weitere | `default-src 'none'` | Allowlist-Prinzip |

**Warum `INLINE_RUNTIME_CHUNK=false`?**  
CRA bettet den Webpack-Runtime-Chunk standardmäßig als Inline-Skript in `index.html` ein.  
Das würde `'unsafe-inline'` in `script-src` erfordern. Mit `INLINE_RUNTIME_CHUNK=false` wird das Runtime-Chunk als separates JS ausgeliefert und ist durch `'self'` abgedeckt.

## Neue Quelle freigeben

1. Prüfen, ob die Quelle wirklich nötig ist (Hosting selbst, CDN-Pfad etc.).
2. Direktive in `frontend/nginx.conf` ergänzen (Variable `$csp`).
3. Playwright-Test `frontend/e2e/csp.spec.ts` lokal durchlaufen und prüfen, dass kein Verstoß auftritt.
4. PR öffnen, CI abwarten, Reviewer-Freigabe einholen.
5. Im Staging-Log (`/api/csp-report`) kontrollieren, dass keine unerwarteten Verstöße mehr ankommen.

## Report-Endpunkt

`POST /api/csp-report` — öffentlich, durch den bestehenden `RateLimitFilter` erfasst.  
Logs: `WARN de.creativespace.backend.csp.CspReportController — CSP violation [<IP>]: <Body>`  
Keine Persistenz von Nutzerdaten; Body ist auf 400 Zeichen gekürzt und von Steuerzeichen bereinigt (Log-Forging-Schutz).

## `style-src-attr 'unsafe-inline'` ablösen

42 Stellen mit `style={…}` in 16 Dateien. Schritt für Schritt durch CSS-Klassen oder CSS-Custom-Properties (z. B. `--dynamic-bg`) ersetzen. Nach jeder Runde `style-src-attr` entfernen und CI-Test durchlaufen.  
Vollständige Ablösung ist kein Blocking-Criterium für Enforcement, da `style-src-attr` nur Inline-Style-Attribute betrifft, nicht Stylesheet-Elemente.

## Enforcement

Nach erfolgreicher Report-Only-Phase im Staging:

1. In `frontend/nginx.conf` Headerbezeichnung von  
   `Content-Security-Policy-Report-Only` auf `Content-Security-Policy` ändern (alle drei `add_header`-Zeilen).
2. Parallel `Content-Security-Policy-Report-Only` mit der gleichen Policy für eine Übergangszeit behalten — um neue Verstöße frühzeitig zu erkennen.
3. PR + Review + Deployment.
4. Mindestens eine Woche Staging-Logs beobachten; bei Verstößen sofort Rollback (s.u.).

## Rollback

Header wieder auf `Content-Security-Policy-Report-Only` setzen — gleiche drei Stellen in `nginx.conf`.  
Kein Datenverlust, kein Downtime-Risiko.

## Verwandte Dokumente

- [url-safety.md](url-safety.md) — Stored-XSS-Absicherung (Issue #83), die erste Verteidigungslinie
- Issue #84 (GitHub) — vollständige Anforderungen, Akzeptanzkriterien, Enforcement-Checkliste
