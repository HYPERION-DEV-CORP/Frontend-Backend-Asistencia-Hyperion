# 01. Arquitectura del Sistema y Entornos — Hyperion Asistencia

## 1. Visión General
El ecosistema **Hyperion Asistencia** está compuesto por tres módulos integrados sobre una base de datos central PostgreSQL:
1. **Portal Web y API REST (`hyperion-attendance-web`):** Next.js (App Router) + Prisma ORM alojado en Render. Gestiona administración RRHH, planillas, permisos, geocercas, auditoría ISO 27001 / SUNAFIL y endpoints `/api/v1/*`.
2. **Aplicación Móvil (`marcador_asistencia`):** Flutter (Android). Permite marcaciones presenciales mediante **QR de oficina** (`mobile_scanner`) y **Reconocimiento Facial con prueba de vida** (`google_mlkit_face_detection`), además de firmas digitales y notificaciones de refrigerio.
3. **Servidor Biométrico Local (`HyperionLogServer`):** Servicio TCP en Node.js ejecutado en segundo plano en Windows (`puerto 7005`) que recibe marcaciones de huella/RFID del reloj biométrico físico y las sincroniza hacia `/api/v1/biometric/attendance-tracker`.

## 2. Entornos y Ramas Git
| Entorno | Rama Git | URL Base | Uso |
| :--- | :--- | :--- | :--- |
| **Producción** | `main` | `https://frontend-backend-asistencia-hyperion.onrender.com` | Operación real en producción (`ApiConfig.isStaging = false`). |
| **Staging (Pruebas)** | `staging` | `https://frontend-backend-asistencia-hyperion-uvn7.onrender.com` | Validación previa de cambios web y APK (`ApiConfig.isStaging = true`). |
