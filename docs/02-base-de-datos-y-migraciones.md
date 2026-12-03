# 02. Base de Datos y Migraciones (Prisma)

## 1. Modelos Principales (`prisma/schema.prisma`)
- **`Company`**: Configuración corporativa, RUC, coordenadas de geocerca (`officeLat`, `officeLng`, `radiusM`), secreto QR (`qrSecret`, por defecto `HYPERION_QR_SECRET_KEY_2026`), ventanas de refrigerio (`lunchWindowStart`, `lunchWindowEnd`, `lunchDurationMinutes`) y horarios biométricos.
- **`User`**: Datos del trabajador (`dni`, `biometricCode`, `role`, `workStartTime`, `toleranceMinutes`, `isRemoteAllowed`, `homeOfficeQuota`, `signatureBase64`).
- **`AttendanceRecord`**: Registro diario único por usuario (`@@unique([userId, date])`) con `checkIn`, `lunchStart`, `lunchEnd`, `checkOut`, `type` (`PRESENTIAL_QR`, `PRESENTIAL_NFC`, `BIOMETRIC_FINGERPRINT`, `FACIAL_RECOGNITION`, `HOME_OFFICE`), tardanzas y horas extras (25% y 35%).
- **`HomeAddress`**: Coordenadas autorizadas para marcación remota (`HOME_OFFICE`).
- **`PayrollPeriod` & `PayrollPolicy`**: Control de cierre de planillas mensuales y cálculo de tasas de descuento/horas extras.
- **`PermissionRequest`**: Papeletas, descansos médicos y licencias con firma digital PAdES-B.
- **`AuditLog` & `AttendanceAuditLog`**: Trazabilidad forense de modificaciones manuales realizadas por RRHH.

## 2. Reglas de Migración
1. **Desarrollo local:** `npx prisma migrate dev --name nombre_del_cambio`
2. **Despliegue en Render (`staging` / `main`):** `npx prisma migrate deploy`
3. **Regenerar cliente:** `npx prisma generate`
4. **Inspección rápida:** `npx prisma studio`
