# Pangea Video Studio · Cinema Flow v2.0.0

Editor de video local-first construido con **ES Modules + WebGL2 + WebCodecs + Vite 6 + Tauri 2 + FFmpeg**. Procesa, anima y exporta videos directamente en tu equipo sin subir archivos a ningún servidor.

## Novedades de Cinema Flow v2.0.0

- **Línea de tiempo multipista (`V1/V2…`, `A1/A2…`, `T1`)**:
  - Selección de arrastre (incluyendo clips vinculados video + audio), corte con cuchilla, ajuste de duración, duplicado rápido (`Ctrl/Cmd + D`) y deshacer/rehacer granular.
  - **Keyframes independientes por propiedad** (`Escala`, `Posición X/Y`, `Rotación`, `Volumen`) con vista dedicada **`◆ Keyframes`**, puntos **A, B, C…**, presets (**Lineal**, **Ease In**, **Ease Out**, **Ease In-Out**, **Suave Pro**) y editor visual interactivo de curvas **cubic-bezier** por cada punto.
- **Motor GPU WebGL2 & Efectos Visuales**:
  - 27 transiciones con vista previa animada al pasar el cursor, filtros cinematográficos, LUTs `.cube` 3D, 25 efectos GPU y estabilización de tomas (**Perspectiva**, **Semejanza**, **Traslación**).
  - Control de velocidad sutil con flujo óptico (Optical Flow) y ajuste automático de duración del clip.
- **Subtítulos dinámicos, Textos Pangea y Sonidos (SFX)**:
  - Subtítulos palabra por palabra con lectura de tipografías del sistema y 16 estilos personalizables.
  - Textos dinámicos de 3 niveles y modo **Pangea Contador** arrastrables a canales de video.
  - Biblioteca de **20 efectos de sonido (SFX)** 100% locales sin copyright integrados en la pestaña **Sonidos**.
- **Motores IA locales**:
  - Cortes automáticos por silencio/voz, reencuadre por sujeto, reductor de ruido **RNNoise IA** y superresolución neuronal.
- **Exportación rápida y peso estimado**:
  - Exportación acelerada con **WebCodecs (`mp4-muxer`)** en navegador y **FFmpeg nativo** en Tauri (**MP4**, **MOV**, **WebM**, **GIF**), con estimación de tamaño en tiempo real y renderizado por lotes.
- **Aplicación de escritorio (macOS y Windows)**:
  - Barra de menú superior nativa (**Archivo**, **Edición**, **Línea de tiempo**, **Vista**, **Ayuda**) con atajos de teclado y soporte de proyectos `.pangea`.

## Comandos

```bash
npm install
npm run dev                      # Servidor de desarrollo Vite
npm run build                    # Compilar frontend en dist/
npm test                         # Pruebas unitarias (Node test runner)
npm run test:smoke               # Smoke test de estructura y seguridad
cargo test --manifest-path src-tauri/Cargo.toml
npm run desktop:dev              # App de escritorio Tauri en desarrollo
npm run desktop:build:mac        # Empaquetado macOS (.app / .dmg)
npm run desktop:build:win:from-mac # Empaquetado Windows desde macOS (.exe / NSIS)
```
