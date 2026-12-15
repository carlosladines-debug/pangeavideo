# Modelos locales

Esta carpeta está reservada para modelos ONNX de superresolución, por ejemplo Real-ESRGAN x4.

El editor actual utiliza nitidez adaptativa consciente de bordes y reducción de ruido en GPU (`src/renderer.js`) con fallback determinista en CPU (`src/enhancer.js`). La integración neuronal queda preparada para cargar un `.onnx` local desde Tauri sin subir videos a internet.
