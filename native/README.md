# Integración nativa

La versión de escritorio Tauri (`src-tauri/src/lib.rs`) detecta automáticamente FFmpeg en `PANGEA_FFMPEG_PATH`, junto al ejecutable (sidecar), en `PATH` o en rutas estándar (`/opt/homebrew/bin/ffmpeg`, `/usr/local/bin/ffmpeg`, `C:\ffmpeg\bin\ffmpeg.exe`) para exportar MP4 (H.264), MOV, WebM (VP9) y GIF animado con paleta Lanczos. El modo navegador mantiene `MediaRecorder` con WebM como fallback seguro.
