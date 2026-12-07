# 04. Manual Operativo: Despliegue, Biométrico y QR de Oficina

## 1. Sincronización Biométrica (`HyperionLogServer`)
- Ubicación en PC: `C:\HyperionLogServer\server.js` (puerto TCP `7005`, tarea programada `HyperionLogServer` bajo `SYSTEM`).
- Zona horaria obligatoria en Windows y reloj biométrico: `UTC-5 (America/Lima)`.

## 2. Generación del Código QR de Oficina
- Texto exacto: `HYPERION_QR_SECRET_KEY_2026` (o el valor vigente en `Company.qrSecret`).
- Comando: `npx qrcode -o "qr-oficina.png" "HYPERION_QR_SECRET_KEY_2026"`
