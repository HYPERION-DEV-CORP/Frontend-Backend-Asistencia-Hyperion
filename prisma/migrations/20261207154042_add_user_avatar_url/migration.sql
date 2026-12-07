-- 1. Crear tabla AuthorizedLocation si no existe en el entorno destino
CREATE TABLE IF NOT EXISTS "AuthorizedLocation" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "radiusM" DOUBLE PRECISION NOT NULL DEFAULT 50.0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AuthorizedLocation_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AuthorizedLocation_companyId_isActive_idx" ON "AuthorizedLocation"("companyId", "isActive");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'AuthorizedLocation_companyId_fkey'
    ) THEN
        ALTER TABLE "AuthorizedLocation"
        ADD CONSTRAINT "AuthorizedLocation_companyId_fkey"
        FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- 2. Actualizar AttendanceRecord si aún no tiene locationId
ALTER TABLE "AttendanceRecord" ADD COLUMN IF NOT EXISTS "locationId" TEXT;
CREATE INDEX IF NOT EXISTS "AttendanceRecord_locationId_idx" ON "AttendanceRecord"("locationId");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'AttendanceRecord_locationId_fkey'
    ) THEN
        ALTER TABLE "AttendanceRecord"
        ADD CONSTRAINT "AttendanceRecord_locationId_fkey"
        FOREIGN KEY ("locationId") REFERENCES "AuthorizedLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- 3. Actualizar Company si faltan columnas de horarios dinámicos
ALTER TABLE "Company"
    ADD COLUMN IF NOT EXISTS "biometricCheckInEnd" TEXT NOT NULL DEFAULT '11:59',
    ADD COLUMN IF NOT EXISTS "biometricCheckInStart" TEXT NOT NULL DEFAULT '06:00',
    ADD COLUMN IF NOT EXISTS "biometricCheckOutStart" TEXT NOT NULL DEFAULT '17:00',
    ADD COLUMN IF NOT EXISTS "lunchReturnEnd" TEXT NOT NULL DEFAULT '16:59';

ALTER TABLE "Company"
    ALTER COLUMN "officeLat" SET DEFAULT 0.0,
    ALTER COLUMN "officeLng" SET DEFAULT 0.0,
    ALTER COLUMN "radiusM" SET DEFAULT 50.0,
    ALTER COLUMN "updatedAt" DROP DEFAULT;

-- 4. Actualizar HomeAddress: permitir hasta 2 ubicaciones remotas por trabajador y fijar radio de 100m
DROP INDEX IF EXISTS "HomeAddress_userId_key";
ALTER TABLE "HomeAddress" DROP CONSTRAINT IF EXISTS "HomeAddress_userId_key";
ALTER TABLE "HomeAddress" ADD COLUMN IF NOT EXISTS "radiusM" DOUBLE PRECISION NOT NULL DEFAULT 100.0;
ALTER TABLE "HomeAddress" ALTER COLUMN "radiusM" SET DEFAULT 100.0;
CREATE INDEX IF NOT EXISTS "HomeAddress_userId_idx" ON "HomeAddress"("userId");

-- 5. Actualizar User: agregar avatarUrl, signatureUrl y campos de dispositivo remoto
ALTER TABLE "User"
    ADD COLUMN IF NOT EXISTS "avatarUrl" TEXT,
    ADD COLUMN IF NOT EXISTS "boundDeviceId" TEXT,
    ADD COLUMN IF NOT EXISTS "isRemoteAllowed" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "lastDeviceIp" TEXT,
    ADD COLUMN IF NOT EXISTS "signatureUrl" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "User_boundDeviceId_key" ON "User"("boundDeviceId");