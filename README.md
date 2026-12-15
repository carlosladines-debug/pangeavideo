# Pangea Video Studio

Editor de video local-first construido con **ES Modules + WebGL2 + Vite 6 + Tauri 2 + FFmpeg**. Procesa y exporta localmente sin subir archivos a ningún servidor.

## Novedades de la versión 0.2.0

- **Fuente única de verdad (ES Modules)**: eliminados los archivos duplicados en `public/`; Vite empaqueta directamente desde `src/`.
- **Motor GPU WebGL2 (con fallback Canvas 2D)**:
  - Balance de blancos RGB real (sin lavar negros), exposición, contraste, saturación, sombras/luces, viñeta y nitidez adaptativa consciente de bordes con reducción de ruido en un único shader GPU.
  - Lentes ópticas reales en shader: gran angular con proyección de barril, ojo de pez a 60 FPS, anamórfico con flare, bokeh radial con desenfoque de profundidad y vidrio vintage con aberración cromática + halación.
  - Renderizado bajo demanda cuando el video está pausado (0% uso innecesario de CPU/GPU en reposo) y corrección del parpadeo a 30 Hz.
- **Exportación nativa con FFmpeg en Tauri**:
  - Comandos Rust (`begin_export_session`, `append_export_chunk`, `transcode_export_session`, `cancel_export_session`) para exportar **MP4 (H.264 + AAC)**, **MOV**, **WebM (VP9 + Opus)** y **GIF animado con paleta Lanczos** directamente a la carpeta de Descargas.
  - Resolución automática de FFmpeg en `PATH`, `/opt/homebrew/bin`, `/usr/local/bin`, variable `PANGEA_FFMPEG_PATH` o sidecar junto al binario.
  - Respaldo seguro en navegador con `MediaRecorder`, bloqueo de doble exportación, barra de progreso y limpieza de `ObjectURL`.
- **UI completa y seguridad**:
  - Gestión real de **Mis proyectos** en `localStorage`, título editable, menú contextual (`⋯`), modal de **Ayuda y atajos** y atajos de teclado (`Espacio`, `←/→`, `M`, `R`, `E`, `?`).
  - CSP estricta habilitada en `src-tauri/tauri.conf.json`.

## Comandos

```bash
npm install
npm run dev            # Servidor de desarrollo Vite
npm run build          # Compilar frontend en dist/
npm test               # Pruebas unitarias (Node test runner)
npm run test:smoke     # Smoke test de estructura y seguridad
cargo test --manifest-path src-tauri/Cargo.toml
npm run desktop:dev    # App de escritorio Tauri en desarrollo
npm run desktop:build  # Empaquetado de escritorio (DMG / NSIS)
```

## Punto de extensión IA (ONNX)

La carpeta `models/` queda reservada para modelos ONNX locales (por ejemplo Real-ESRGAN x4). `src/enhancer.js` conserva la interfaz desacoplada para conectar un runtime ONNX local desde Rust/Tauri sin modificar el editor.
