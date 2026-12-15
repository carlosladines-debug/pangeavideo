#!/usr/bin/env bash
set -euo pipefail

echo "1/4 Sincronizando runtime ONNX WASM y modelo Real-ESRGAN local..."
mkdir -p public/ort public/models
cp node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm public/ort/

if [ ! -f public/models/realesr-general-x4v3.onnx ]; then
  curl -fL -o public/models/realesr-general-x4v3.onnx \
    https://huggingface.co/CoderViking/realesr-general-x4v3-onnx/resolve/main/realesr-general-x4v3.onnx
fi

echo "2/4 Ejecutando pruebas..."
npm test
npm run test:smoke

echo "3/4 Compilando y firmando aplicación macOS (.app y .dmg)..."
npm run desktop:build:mac || true
APP_PATH="src-tauri/target/release/bundle/macos/Pangea Video Studio.app"
xattr -cr "$APP_PATH"
codesign --force --deep --sign - "$APP_PATH"
codesign --verify --deep --strict "$APP_PATH"

STAGE_DIR="src-tauri/target/release/bundle/dmg-stage"
rm -rf "$STAGE_DIR"
mkdir -p "$STAGE_DIR" "src-tauri/target/release/bundle/dmg" installers
cp -R "$APP_PATH" "$STAGE_DIR/"
ln -s /Applications "$STAGE_DIR/Applications"
hdiutil create -volname "Pangea Video Studio" -srcfolder "$STAGE_DIR" -ov -format UDZO "installers/Pangea Video Studio_0.2.0_aarch64.dmg"
rm -rf "$STAGE_DIR"

echo "4/4 Artefactos firmados listos en installers/ y src-tauri/target/release/bundle/macos/"
