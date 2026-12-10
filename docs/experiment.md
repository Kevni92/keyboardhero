# P0/P1 – Testprotokoll

## Start
GitHub Pages: Settings → Pages → Source: GitHub Actions. Workflow "Deploy static site" manuell starten, falls nötig.
Lokal: im Repository `python -m http.server 8000`, dann http://localhost:8000. Kein Backend für die App.

## Manuelle Prüfschritte
1. Testbeat starten: 110 BPM, Pegel und Spektrum sichtbar; nach kurzer Vorlaufzeit Noten.
2. F/J (Snare), D/K (Hi-Hat), Space (Kick), S/L (Becken) ausprobieren; keine Wiederholung beim Halten. Gleichzeitige Eingaben prüfen.
3. Schwierigkeitsgrade wechseln, Trefferfenster und Notendichte vergleichen. Offset korrigiert die Bewertung, nicht die Audioaufnahme.
4. Eine eigene/lizenzierte Audiodatei öffnen. Abspielen, Pause, Seek, Trennen prüfen.
5. In Chrome/Edge in einem anderen Tab eine zulässige Audioquelle abspielen. Tab-/Systemaudio verbinden, Audio im Dialog aktivieren. Kein Audio ohne Freigabe; Abbruch und Freigabeende müssen sauber zurücksetzen.
6. Optional erlaubtes Systemaudio prüfen. Browser-/OS-Kompatibilität und DRM beachten; keine Umgehung.
7. Verschiedene Genres, wechselndes Tempo, Stille und sehr leise Quellen prüfen. BPM-Fehler, Drift, Fehltrigger, Zeit bis zur Schätzung protokollieren.

## Grenzen
FFT/Transientenheuristik auf Animationstakt, kein AudioWorklet und keine Essentia.js-Integration. Live-Noten basieren auf generischen Mustern, nicht auf tatsächlich transkribierten Drums. Tempo kann halbiert/verdoppelt oder instabil sein; Taktphase wird nicht zuverlässig erkannt. Die synthetische Demo hat bekanntes Tempo. Keine offiziellen Streamingdienst-APIs, keine Audioaufzeichnung; Audio bleibt lokal. Manuelle Browser- und Audioquellenprüfung ausstehend.
