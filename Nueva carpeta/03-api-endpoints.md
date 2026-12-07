# 03. Catálogo de Endpoints API (`/api/v1`)

## 1. Marcación y Asistencia
- **`POST /api/v1/attendance`**: Registra `CHECK_IN`, `LUNCH_START`, `LUNCH_END`, `CHECK_OUT` validando `qrSecret`, geocerca de oficina (`radiusM`) o domicilio (`HomeAddress`).
- **`GET /api/v1/attendance/today?userId=...`**: Estado de marcación del día y configuración de refrigerio.
- **`POST /api/v1/attendance/manual-note`**: Feriados no laborables u observaciones SUNAFIL.
- **`POST /api/v1/biometric/attendance-tracker`**: Sincronización masiva desde el reloj biométrico (`x-api-key`).
