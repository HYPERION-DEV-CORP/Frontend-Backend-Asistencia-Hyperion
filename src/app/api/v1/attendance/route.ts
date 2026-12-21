// src/app/api/v1/attendance/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { calculateDistanceInMeters } from '@/lib/geo';
import { calculateLunchExcessMinutes } from '@/lib/sst-monitor';
import { assertPeriodIsOpen } from '@/lib/payroll-period';

function parseTimeHHMM(
  timeStr: string | null | undefined,
  fallbackH: number,
  fallbackM: number
): [number, number] {
  if (!timeStr || !timeStr.includes(':')) return [fallbackH, fallbackM];
  const [h, m] = timeStr.split(':').map(Number);
  return [isNaN(h) ? fallbackH : h, isNaN(m) ? fallbackM : m];
}

function toTotalMinutes(timeStr: string | null | undefined, fallbackMinutes: number): number {
  if (!timeStr || !timeStr.includes(':')) return fallbackMinutes;
  const [h, m] = timeStr.split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return fallbackMinutes;
  return h * 60 + m;
}

function getPeruParts(date: Date) {
  const peruDate = new Date(date.getTime() - 5 * 60 * 60 * 1000);
  const dayKey = peruDate.toISOString().slice(0, 10);
  const dayDate = new Date(`${dayKey}T00:00:00.000Z`);
  const dayOfWeek = peruDate.getUTCDay();
  const hour = peruDate.getUTCHours();
  const minute = peruDate.getUTCMinutes();
  const totalMinutes = hour * 60 + minute;
  return { dayKey, dayDate, dayOfWeek, hour, minute, totalMinutes };
}

function buildPeruDateTime(dayKey: string, hour: number, minute: number): Date {
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return new Date(`${dayKey}T${hh}:${mm}:00.000-05:00`);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      userId,
      type,
      actionType,
      lat,
      lng,
      signature,
      qrContent,
      deviceId,
      isStaging,
    } = body;

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lng);

    if (isNaN(latitude) || isNaN(longitude)) {
      return NextResponse.json(
        { error: 'Las coordenadas GPS son inválidas o no fueron recibidas.' },
        { status: 400 }
      );
    }

    const serverTimestamp = new Date();
    const { dayKey, dayDate: today, dayOfWeek, totalMinutes } = getPeruParts(serverTimestamp);

    console.log('[ATTENDANCE GPS]', {
      userId,
      type,
      actionType,
      latitude,
      longitude,
      dayKey,
    });

    // 1. BUSCAR TRABAJADOR, SEDES ACTIVAS Y CONFIGURACIÓN DINÁMICA DE SU EMPRESA
    const user = await prisma.user.findFirst({
      where: { OR: [{ id: userId }, { dni: userId }] },
      include: {
        company: {
          include: {
            authorizedLocations: { where: { isActive: true } },
          },
        },
        homeAddresses: {
          orderBy: { createdAt: 'asc' },
        },
        payrollPolicy: true,
      },
    });

    if (!user) {
      return NextResponse.json(
        { error: 'Usuario no encontrado en la base de datos' },
        { status: 404 }
      );
    }

    // 1.0 VALIDAR Y VINCULAR DISPOSITIVO EN PRODUCCIÓN
    if (isStaging === false) {
      if (!deviceId || typeof deviceId !== 'string' || deviceId.trim().length === 0) {
        return NextResponse.json(
          { error: 'No se recibió el identificador del dispositivo móvil.' },
          { status: 400 }
        );
      }

      const cleanDeviceId = deviceId.trim();

      if (user.boundDeviceId && user.boundDeviceId !== cleanDeviceId) {
        return NextResponse.json(
          { error: 'Dispositivo móvil no autorizado para marcar asistencia con esta cuenta.' },
          { status: 403 }
        );
      }

      // Si aún no tiene dispositivo vinculado en producción, lo vinculamos ahora
      if (!user.boundDeviceId) {
        await prisma.user.update({
          where: { id: user.id },
          data: { boundDeviceId: cleanDeviceId },
        });
      }
    }

    const clientIp =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip') ||
      null;

    if (clientIp && clientIp !== user.lastDeviceIp) {
      await prisma.user.update({
        where: { id: user.id },
        data: { lastDeviceIp: clientIp },
      });
    }

    const company = user.company;
    const checkInStartStr = company.biometricCheckInStart || '06:00';
    const checkInEndStr = company.biometricCheckInEnd || '11:59';
    const lunchWindowStartStr = company.lunchWindowStart || '13:00';
    const lunchWindowEndStr = company.lunchWindowEnd || '13:30';
    const lunchReturnEndStr = company.lunchReturnEnd || '16:59';
    const lunchDurationMinutes = company.lunchDurationMinutes ?? 60;
    const checkOutStartStr = company.biometricCheckOutStart || '17:00';
    const lunchDays = Array.isArray(company.lunchDays) ? company.lunchDays : [1, 2, 3, 4, 5];
    const saturdayWorkHours = company.saturdayWorkHours ?? 4.5;

    // 1.1. VERIFICAR QUE EL PERÍODO DE PLANILLA NO ESTÉ CERRADO
    await assertPeriodIsOpen(today, user.companyId);

    // ---------------------------------------------------------
    // 2. VALIDACIÓN DE GEOCERCAS MULTI-SEDE Y TRABAJO REMOTO (100M)
    // ---------------------------------------------------------
    let effectiveType = type || 'PRESENTIAL_QR';
    let homeOfficeRemaining = 0;
    let matchedLocationId: string | null = null;
    let matchedLocationName: string | null = null;

    const activeLocations = company.authorizedLocations || [];
    let closestLocation = activeLocations[0];
    let closestDistance = Infinity;

    for (const loc of activeLocations) {
      const dist = calculateDistanceInMeters(
        latitude,
        longitude,
        loc.latitude,
        loc.longitude
      );
      if (dist < closestDistance) {
        closestDistance = dist;
        closestLocation = loc;
      }
      if (dist <= loc.radiusM) {
        matchedLocationId = loc.id;
        matchedLocationName = loc.name;
        break;
      }
    }

    // Evaluar también los puntos remotos registrados por el trabajador (HomeAddress)
    let closestHome = user.homeAddresses[0];
    let closestHomeDist = Infinity;
    let matchedHome: (typeof user.homeAddresses)[0] | null = null;

    for (const addr of user.homeAddresses) {
      const allowedRadius = addr.radiusM || 100.0;
      const dist = calculateDistanceInMeters(
        latitude,
        longitude,
        addr.latitude,
        addr.longitude
      );
      if (dist < closestHomeDist) {
        closestHomeDist = dist;
        closestHome = addr;
      }
      if (dist <= allowedRadius) {
        matchedHome = addr;
        break;
      }
    }

    // Solo evaluar/permitir HOME_OFFICE cuando el trabajador eligió expresamente
    // modalidad remota (no convertir una marcación PRESENCIAL en HOME_OFFICE)
    const isPresentialRequested = [
      'PRESENTIAL_QR',
      'PRESENTIAL_NFC',
      'BIOMETRIC_FINGERPRINT',
      'FACIAL_RECOGNITION',
    ].includes(effectiveType);

    if (!isPresentialRequested && !matchedLocationName && matchedHome) {
      effectiveType = 'HOME_OFFICE';
    }

    if (effectiveType === 'PRESENTIAL_QR') {
      if (!qrContent || qrContent !== company.qrSecret) {
        return NextResponse.json(
          { error: 'Código QR de oficina inválido' },
          { status: 400 }
        );
      }
    }

    if (
      [
        'PRESENTIAL_QR',
        'PRESENTIAL_NFC',
        'BIOMETRIC_FINGERPRINT',
        'FACIAL_RECOGNITION',
      ].includes(effectiveType)
    ) {
      if (activeLocations.length === 0 && user.homeAddresses.length === 0) {
        return NextResponse.json(
          {
            error:
              'La empresa no tiene sedes activas configuradas para marcación presencial. Contacte a Recursos Humanos.',
          },
          { status: 403 }
        );
      }

      if (!matchedLocationName) {
        const remoteHint = closestHome
          ? ` | Punto remoto más cercano: "${closestHome.alias || 'Casa'}" a ${Math.round(closestHomeDist)}m (Límite: ${closestHome.radiusM || 100}m).`
          : '';
        const officeHint = closestLocation
          ? `Sede más cercana: "${closestLocation.name}" a ${Math.round(closestDistance)}m (Límite: ${closestLocation.radiusM}m).`
          : 'Sin sedes presenciales cercanas.';

        return NextResponse.json(
          {
            error: `Fuera de las instalaciones autorizadas. ${officeHint}${remoteHint}`,
          },
          { status: 403 }
        );
      }
    } else if (effectiveType === 'HOME_OFFICE') {
      if (!user.isRemoteAllowed && user.homeAddresses.length === 0) {
        return NextResponse.json(
          {
            error:
              'Su perfil no está autorizado para realizar trabajo remoto. Registre primero su ubicación remota o acuda a una sede.',
          },
          { status: 403 }
        );
      }

      if (user.homeAddresses.length === 0) {
        return NextResponse.json(
          {
            error:
              'Debe registrar primero al menos un punto GPS de trabajo remoto antes de marcar asistencia.',
          },
          { status: 403 }
        );
      }

      if (!matchedHome) {
        const allowedRadius = closestHome.radiusM || 100.0;
        return NextResponse.json(
          {
            error: `Fuera del rango permitido de su ubicación remota. Punto más cercano: "${closestHome.alias || 'Domicilio'}" a ${Math.round(closestHomeDist)}m (Límite: ${allowedRadius}m a la redonda).`,
          },
          { status: 403 }
        );
      }

      matchedLocationName = `Trabajo Remoto (${matchedHome.alias || 'Domicilio Verificado'})`;

      const startOfMonth = new Date(`${dayKey.slice(0, 7)}-01T00:00:00.000Z`);
      const endOfMonth = new Date(
        Date.UTC(Number(dayKey.slice(0, 4)), Number(dayKey.slice(5, 7)), 0, 23, 59, 59)
      );

      const homeOfficeCount = await prisma.attendanceRecord.count({
        where: {
          userId: user.id,
          type: 'HOME_OFFICE',
          status: { in: ['PRESENT', 'LATE'] },
          date: { gte: startOfMonth, lte: endOfMonth },
        },
      });

      if (
        homeOfficeCount >= user.homeOfficeQuota &&
        (actionType === 'CHECK_IN' || !actionType)
      ) {
        return NextResponse.json(
          {
            error: `Excedió su cuota mensual de Trabajo Remoto (${user.homeOfficeQuota} días).`,
          },
          { status: 403 }
        );
      }

      homeOfficeRemaining = user.homeOfficeQuota - (homeOfficeCount + 1);
    }

    // ---------------------------------------------------------
    // 3. REGISTRO SEGÚN EL CICLO CON CUMPLIMIENTO SUNAFIL
    // ---------------------------------------------------------
    let record = await prisma.attendanceRecord.findFirst({
      where: { userId: user.id, date: today },
    });

    const currentAction = actionType || 'CHECK_IN';

    // A) REGISTRO DE INGRESO (CHECK_IN)
    if (currentAction === 'CHECK_IN') {
      if (record) {
        return NextResponse.json(
          { error: 'Ya registró su entrada el día de hoy.' },
          { status: 400 }
        );
      }

      const checkInStartMin = toTotalMinutes(checkInStartStr, 6 * 60);
      const checkInEndMin = toTotalMinutes(checkInEndStr, 11 * 60 + 59);
      if (totalMinutes < checkInStartMin || totalMinutes > checkInEndMin) {
        return NextResponse.json(
          {
            error: `La marcación de entrada solo está habilitada entre ${checkInStartStr} y ${checkInEndStr}.`,
          },
          { status: 400 }
        );
      }

      const lastRecord = await prisma.attendanceRecord.findFirst({
        where: { userId: user.id, checkOut: { not: null } },
        orderBy: { checkOut: 'desc' },
      });

      if (lastRecord && lastRecord.checkOut) {
        const restMs = serverTimestamp.getTime() - lastRecord.checkOut.getTime();
        const restHours = restMs / (1000 * 60 * 60);
        if (restHours < 12) {
          const remainingMinutes = Math.ceil((12 - restHours) * 60);
          return NextResponse.json(
            {
              error: `Infracción a la Ley de Teletrabajo: Debe cumplir 12 horas continuas de desconexión digital. Le faltan ${remainingMinutes} minuto(s).`,
            },
            { status: 403 }
          );
        }
      }

      const [workHour, workMin] = parseTimeHHMM(user.workStartTime, 9, 0);
      const expectedTime = buildPeruDateTime(dayKey, workHour, workMin);
      const graceLimitTime = new Date(
        expectedTime.getTime() + user.toleranceMinutes * 60_000
      );

      let lateMinutes = 0;
      let status: 'PRESENT' | 'LATE' = 'PRESENT';

      if (serverTimestamp > graceLimitTime) {
        status = 'LATE';
        const diffMs = serverTimestamp.getTime() - expectedTime.getTime();
        const totalLateMinutes = Math.floor(diffMs / (1000 * 60));
        lateMinutes = Math.max(0, totalLateMinutes - user.toleranceMinutes);
      }

      record = await prisma.attendanceRecord.create({
        data: {
          userId: user.id,
          locationId: matchedLocationId,
          date: today,
          checkIn: serverTimestamp,
          type: effectiveType,
          status,
          lateMinutes,
          latitude,
          longitude,
          employeeSignature: signature || user.signatureBase64 || null,
          observations:
            effectiveType === 'HOME_OFFICE'
              ? matchedLocationName || 'Trabajo Remoto (Domicilio Verificado)'
              : matchedLocationName
                ? `Sede: ${matchedLocationName}`
                : null,
        },
      });

      return NextResponse.json({
        success: true,
        action: 'CHECK_IN',
        message: 'Entrada registrada con éxito',
        status: record.status,
        lateMinutes,
        locationName: matchedLocationName || 'Trabajo Remoto',
        homeOfficeRemaining:
          effectiveType === 'HOME_OFFICE' ? homeOfficeRemaining : undefined,
        record,
      });
    }

    // B) INICIO DE REFRIGERIO (LUNCH_START)
    else if (currentAction === 'LUNCH_START') {
      if (!record) {
        return NextResponse.json(
          { error: 'Debe marcar su entrada primero.' },
          { status: 400 }
        );
      }

      if (record.lunchStart) {
        return NextResponse.json(
          { error: 'Ya registró inicio de refrigerio el día de hoy.' },
          { status: 400 }
        );
      }

      if (dayOfWeek === 6 || !lunchDays.includes(dayOfWeek)) {
        return NextResponse.json(
          {
            error:
              'El día de hoy no contempla turno de refrigerio según la política de la empresa.',
          },
          { status: 400 }
        );
      }

      const lunchStartMin = toTotalMinutes(lunchWindowStartStr, 13 * 60);
      const lunchEndMin = toTotalMinutes(lunchWindowEndStr, 13 * 60 + 30);

      if (totalMinutes < lunchStartMin) {
        return NextResponse.json(
          {
            error: `El horario permitido para iniciar el refrigerio es a partir de las ${lunchWindowStartStr}.`,
          },
          { status: 400 }
        );
      }

      if (totalMinutes > lunchEndMin) {
        return NextResponse.json(
          {
            error: `Ha superado la hora límite para salir a refrigerio (Máximo ${lunchWindowEndStr}).`,
          },
          { status: 400 }
        );
      }

      record = await prisma.attendanceRecord.update({
        where: { id: record.id },
        data: { lunchStart: serverTimestamp },
      });

      return NextResponse.json({
        success: true,
        action: 'LUNCH_START',
        message: `Inicio de refrigerio registrado con éxito. Su tiempo de refrigerio es de ${lunchDurationMinutes} minutos.`,
        lunchDurationMinutes,
        record,
      });
    }

    // C) FIN DE REFRIGERIO (LUNCH_END)
    else if (currentAction === 'LUNCH_END') {
      if (!record || !record.lunchStart) {
        return NextResponse.json(
          { error: 'No ha registrado inicio de refrigerio previamente.' },
          { status: 400 }
        );
      }
      if (record.lunchEnd) {
        return NextResponse.json(
          { error: 'Ya registró fin de refrigerio el día de hoy.' },
          { status: 400 }
        );
      }

      const lunchReturnMaxMin = toTotalMinutes(lunchReturnEndStr, 16 * 60 + 59);
      if (totalMinutes > lunchReturnMaxMin) {
        return NextResponse.json(
          {
            error: `El plazo máximo para marcar fin de refrigerio era hasta las ${lunchReturnEndStr}.`,
          },
          { status: 400 }
        );
      }

      const requiredMinutes = lunchDurationMinutes;
      const { totalLunchMinutes, excessMinutes } = calculateLunchExcessMinutes(
        record.lunchStart,
        serverTimestamp,
        requiredMinutes
      );

      if (totalLunchMinutes < requiredMinutes) {
        const remaining = requiredMinutes - totalLunchMinutes;
        return NextResponse.json(
          {
            error: `Su tiempo de refrigerio obligatorio es de ${requiredMinutes} minutos. Le faltan ${remaining} minuto(s).`,
          },
          { status: 400 }
        );
      }

      const updatedLateMinutes = (record.lateMinutes || 0) + excessMinutes;
      const updatedStatus = excessMinutes > 0 ? 'LATE' : record.status;
      const lunchObservation =
        excessMinutes > 0
          ? `${record.observations ? record.observations + ' | ' : ''}Exceso refrigerio: ${totalLunchMinutes} min (+${excessMinutes} min añadidos a tardanza)`
          : record.observations;

      record = await prisma.attendanceRecord.update({
        where: { id: record.id },
        data: {
          lunchEnd: serverTimestamp,
          lateMinutes: updatedLateMinutes,
          status: updatedStatus,
          observations: lunchObservation,
        },
      });

      return NextResponse.json({
        success: true,
        action: 'LUNCH_END',
        message:
          excessMinutes > 0
            ? `Fin de refrigerio registrado con ${excessMinutes} min de exceso (sumados a tardanza).`
            : 'Fin de refrigerio registrado con éxito',
        excessMinutes,
        record,
      });
    }

    // D) REGISTRO DE SALIDA (CHECK_OUT)
    else if (currentAction === 'CHECK_OUT') {
      if (!record || !record.checkIn) {
        return NextResponse.json(
          { error: 'Debe marcar su entrada primero.' },
          { status: 400 }
        );
      }
      if (record.checkOut) {
        return NextResponse.json(
          { error: 'Ya registró su salida el día de hoy.' },
          { status: 400 }
        );
      }

      const isSaturday = dayOfWeek === 6;
      const [workHour, workMin] = parseTimeHHMM(user.workStartTime, 9, 0);
      const hasLunchToday = !isSaturday && lunchDays.includes(dayOfWeek);
      const userHoursPerDay = user.payrollPolicy?.hoursPerDay || 8.0;

      const effectiveDayHours = isSaturday ? saturdayWorkHours : userHoursPerDay;
      const lunchMinutesToday = hasLunchToday ? lunchDurationMinutes : 0;

      const expectedStart = buildPeruDateTime(dayKey, workHour, workMin);
      const officialCheckOut = new Date(
        expectedStart.getTime() +
          (Math.round(effectiveDayHours * 60) + lunchMinutesToday) * 60_000
      );

      const checkOutStartMin = toTotalMinutes(checkOutStartStr, 17 * 60);

      if (isSaturday) {
        // Jornada sabatina continua (4h 30m: ej. 09:00 a 13:30) sin refrigerio
        const satPeruDate = new Date(officialCheckOut.getTime() - 5 * 60 * 60 * 1000);
        const satOutLabel = `${String(satPeruDate.getUTCHours()).padStart(2, '0')}:${String(
          satPeruDate.getUTCMinutes()
        ).padStart(2, '0')}`;

        if (serverTimestamp < officialCheckOut) {
          const remainingSatMin = Math.ceil(
            (officialCheckOut.getTime() - serverTimestamp.getTime()) / 60_000
          );
          return NextResponse.json(
            {
              error: `Jornada sabatina (${effectiveDayHours}h): la salida se habilita a partir de las ${satOutLabel} (faltan ${remainingSatMin} min).`,
            },
            { status: 400 }
          );
        }
      } else {
        if (totalMinutes < checkOutStartMin) {
          return NextResponse.json(
            {
              error: `La marcación de salida está habilitada a partir de las ${checkOutStartStr}.`,
            },
            { status: 400 }
          );
        }
      }

      const [winStartH, winStartM] = parseTimeHHMM(lunchWindowStartStr, 13, 0);
      const defaultLunchStart = buildPeruDateTime(dayKey, winStartH, winStartM);
      const defaultLunchEnd = new Date(
        defaultLunchStart.getTime() + lunchDurationMinutes * 60_000
      );

      const shouldAutoAssignLunch =
        hasLunchToday &&
        !record.lunchStart &&
        !record.lunchEnd &&
        record.checkIn < defaultLunchStart &&
        serverTimestamp > defaultLunchEnd;

      const finalLunchStart = shouldAutoAssignLunch
        ? defaultLunchStart
        : record.lunchStart;
      const finalLunchEnd = shouldAutoAssignLunch
        ? defaultLunchEnd
        : record.lunchEnd;

      let totalOvertimeMinutes = 0;
      if (serverTimestamp > officialCheckOut) {
        const diffMs = serverTimestamp.getTime() - officialCheckOut.getTime();
        totalOvertimeMinutes = Math.floor(diffMs / (1000 * 60));
      }

      let overtime25Minutes = 0;
      let overtime35Minutes = 0;

      if (totalOvertimeMinutes > 0) {
        overtime25Minutes = Math.min(totalOvertimeMinutes, 120);
        overtime35Minutes = Math.max(0, totalOvertimeMinutes - 120);
      }

      record = await prisma.attendanceRecord.update({
        where: { id: record.id },
        data: {
          checkOut: serverTimestamp,
          lunchStart: finalLunchStart,
          lunchEnd: finalLunchEnd,
          overtimeMinutes: totalOvertimeMinutes,
          overtime25Minutes,
          overtime35Minutes,
          isOvertimeApproved: false,
        },
      });

      return NextResponse.json({
        success: true,
        action: 'CHECK_OUT',
        message: 'Salida registrada con éxito',
        overtimeMinutes: totalOvertimeMinutes,
        overtime25Minutes,
        overtime35Minutes,
        record,
      });
    }

    return NextResponse.json(
      { error: 'Acción de marcación no válida.' },
      { status: 400 }
    );
  } catch (error: any) {
    console.error('❌ Error interno en la API de Marcación:', error);
    return NextResponse.json(
      { error: error?.message || 'Error interno en la marcación' },
      { status: error?.message?.includes('cerrado') ? 409 : 500 }
    );
  }
}