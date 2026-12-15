# Pangea Video Studio — Script de empaquetado para Windows (.exe NSIS)
# Requisitos en Windows 10/11: Node.js 20+, Rust (rustup) y Build Tools de Visual Studio (C++).
$ErrorActionPreference = "Stop"

Write-Host "1/4 Instalando dependencias de Node..." -ForegroundColor Cyan
npm ci

Write-Host "2/4 Sincronizando runtime ONNX WASM y verificando modelo Real-ESRGAN local..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path "public\ort", "public\models" | Out-Null
Copy-Item "node_modules\onnxruntime-web\dist\ort-wasm-simd-threaded.asyncify.wasm" "public\ort\" -Force

if (-not (Test-Path "public\models\realesr-general-x4v3.onnx")) {
  Write-Host "Descargando modelo Real-ESRGAN x4 (4.6 MB)..." -ForegroundColor Yellow
  Invoke-WebRequest `
    -Uri "https://huggingface.co/CoderViking/realesr-general-x4v3-onnx/resolve/main/realesr-general-x4v3.onnx" `
    -OutFile "public\models\realesr-general-x4v3.onnx"
}

Write-Host "3/4 Ejecutando pruebas..." -ForegroundColor Cyan
npm test
npm run test:smoke

Write-Host "4/4 Generando instalador Windows (.exe NSIS)..." -ForegroundColor Green
npm run desktop:build:win

Write-Host "Instalador generado en: src-tauri\target\release\bundle\nsis\" -ForegroundColor Green
