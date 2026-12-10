# KeyboardHero

Experimentelles Desktop-First-Rhythmusspiel für Tastatur und lokale Audioanalyse.

## Ziele
- Browser-Tab-/Systemaudio über explizite Browserfreigabe, ohne Streamingdienst-API.
- Lokale Audiodateien sowie ein synthetischer Testbeat.
- Live-Signaldiagnose, Tempo- und Transientenschätzung; darauf aufbauende vorausschauende Rhythmus-Challenge.
- Freestyle, mehrere Schwierigkeitsgrade, Tastaturbelegung und Timing-Kalibrierung.

Keine Aufzeichnung, kein Upload, kein Backend. Nur Audio verwenden, für dessen Analyse die erforderlichen Rechte bestehen. Keine Umgehung von DRM; Spotify-/YouTube-Kompatibilität ist nicht zugesichert. Die Spotify-Entwicklerrichtlinien erlauben keine Spiele oder Analyse von Spotify-Inhalten über die Plattform.

Der erste Prototyp verwendet native Browser-APIs ohne externe Abhängigkeiten, um die Audioannahmen unabhängig von einem Framework zu testen. Live-Noten sind rhythmische Schätzungen, keine verifizierte Drum-Transkription.

## 0.2
Live-Noten stammen aus bandabhängiger Transientenerkennung und Wiederholungsvorhersage; feste Muster nur im Testbeat. Lokale Dateien: 1,7 s verzögerte Ausgabe. OCR optional (Tesseract.js 6.0.1, einstellbarer Ausschnitt, zwei konsistente Messungen für Songwechsel). Chart-Import .chart (vereinfachte Vier-Spur-Abbildung) oder JSON [{time: Sekunden, lane: kick|snare|hat|cymbal}]. Suche öffnet Chorus Encore; kein automatischer Download. Manuelle Chart-Synchronisation über aktuelle Songposition. Stille: 2 s Pause, einstellbare längere Stille beendet. Instrumentenerkennung, OCR und Vorhersage bleiben experimentell; keine Originaltranskription, kein Fingerprinting.

## 0.3
Visual calibration with saved normalized crop rectangles, Spotify screenshot-derived preset, local crop previews and separate time OCR. OCR samples use capture time, not completion time, to estimate playback position. Imported charts use the clock when available; gradual phase correction and confirmed large position jumps. Displayed seconds are coarse; exact drum timing requires a finer audio-based alignment. OCR remains opt-in and third-party model assets are fetched on demand.

## 0.3.1 – OCR deployment fix
Build via `bash scripts/build-site.sh` and serve `site/`. Pinned OCR JavaScript, WASM and English data are hosted with the site, without runtime CDN access. Progress/error reporting includes the initialization phase. The Pages workflow verifies actual browser OCR on a synthetic frame before publishing. No user screenshots are committed or sent to external services.
