// src/lib/pdf-generator.ts
import fs from 'fs';
import path from 'path';
import { PDFDocument, rgb, StandardFonts, PDFFont } from 'pdf-lib';

export interface PermissionData {
  id: string;
  userName: string;
  userDni: string;
  area?: string | null;
  type: string;
  reason: string;
  permitReasonCategory?: string | null;
  overtimeCompensation?: string | null;
  permitPayType?: string | null;
  recoveryDates?: string | null;
  actualOvertimeStart?: string | null;
  actualOvertimeEnd?: string | null;
  actualOvertimeSummary?: string | null;
  metadata?: Record<string, any> | null;
  startDate: string;
  endDate: string;
  createdAt?: string;
  approvedBy?: string | null;
  employeeSignatureBase64?: string | null;
  directBossSignatureBase64?: string | null;
  hrManagerSignatureBase64?: string | null;
}

function calcHoursAndMinutes(startHHMM?: string | null, endHHMM?: string | null): string | null {
  if (!startHHMM || !endHHMM) return null;
  const [sh, sm] = startHHMM.split(':').map(Number);
  const [eh, em] = endHHMM.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => isNaN(n))) return null;
  const diff = eh * 60 + em - (sh * 60 + sm);
  if (diff <= 0) return null;
  return `${Math.floor(diff / 60)} hora(s) con ${diff % 60} minuto(s)`;
}

function wrapText(text: string, maxCharsPerLine: number): string[] {
  const words = (text || '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length <= maxCharsPerLine) {
      current = (current + ' ' + w).trim();
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function generatePermissionPdfBase64(data: PermissionData): Promise<string> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // Formato A4 vertical
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const black = rgb(0.08, 0.08, 0.08);
  const slate = rgb(0.32, 0.35, 0.4);
  const borderGray = rgb(0.45, 0.48, 0.52);
  const accentBlue = rgb(0.0, 0.37, 0.53);
  const greenApprove = rgb(0.04, 0.47, 0.32);

  // Cargar logo de la empresa (public/images/Logo2.png o respaldo Logo_Transparente.png)
  let embeddedLogo: any = null;
  for (const relPath of ['images/Logo2.png', 'Logo_Transparente.png']) {
    try {
      const fullPath = path.join(process.cwd(), 'public', relPath);
      if (fs.existsSync(fullPath)) {
        const bytes = fs.readFileSync(fullPath);
        embeddedLogo = await pdfDoc.embedPng(bytes);
        break;
      }
    } catch {
      // Continuar con el siguiente archivo de respaldo
    }
  }

  // Helper para incrustar firmas PNG/JPG en Base64 (con o sin prefijo data:image)
  const embedOptionalImage = async (raw?: string | null) => {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'BIOMETRIC_FINGERPRINT_VERIFIED') return null;
    try {
      const isJpg = trimmed.startsWith('data:image/jpeg') || trimmed.startsWith('data:image/jpg');
      const clean = (trimmed.includes('base64,') ? trimmed.split('base64,')[1] : trimmed)
        .replace(/[\r\n\t ]/g, '');
      if (clean.length < 60) return null;
      const buf = Buffer.from(clean, 'base64');
      return isJpg ? await pdfDoc.embedJpg(buf) : await pdfDoc.embedPng(buf);
    } catch {
      return null;
    }
  };

  // Configurar metadatos SGC según formato seleccionado
  const docMeta =
    data.type === 'OVERTIME_AUTH'
      ? {
          headerTitle: 'Formato - Papeleta de autorización horas extras',
          docTitle: 'Papeleta de autorización de horas extras',
          code: 'SGC-7.5.R04',
          vigencia: '15/01/2026',
          version: '001',
          emision: '05/01/2026',
        }
      : data.type === 'PERSONAL_PERMIT_DAYS'
      ? {
          headerTitle: 'Formato - Papeleta de permiso personal',
          docTitle: 'Papeleta de Permiso Personal',
          code: 'SGC-7.5.R03',
          vigencia: '01/12/2025',
          version: '001',
          emision: '15/11/2025',
        }
      : {
          headerTitle: 'Formato - Papeleta de permiso personal',
          docTitle: 'Papeleta de Permiso Personal',
          code: 'SGC-7.5.R02',
          vigencia: '01/12/2025',
          version: '001',
          emision: '15/11/2025',
        };

  // =========================================================================
  // 1. TABLA DE ENCABEZADO SISTEMA DE GESTIÓN DE CALIDAD (SGC)
  // =========================================================================
  const marginX = 50;
  const tableW = 495.28;
  const tableTop = 795;
  const tableH = 66;
  const logoColW = 122;
  const rightColW = 105;
  const midColW = tableW - logoColW - rightColW;
  const subColW = midColW / 3;

  page.drawRectangle({
    x: marginX,
    y: tableTop - tableH,
    width: tableW,
    height: tableH,
    borderColor: borderGray,
    borderWidth: 0.9,
  });

  page.drawLine({
    start: { x: marginX + logoColW, y: tableTop },
    end: { x: marginX + logoColW, y: tableTop - tableH },
    thickness: 0.8,
    color: borderGray,
  });
  page.drawLine({
    start: { x: marginX + logoColW + midColW, y: tableTop },
    end: { x: marginX + logoColW + midColW, y: tableTop - tableH },
    thickness: 0.8,
    color: borderGray,
  });

  const row1Y = tableTop - 22;
  const row2Y = tableTop - 40;
  page.drawLine({
    start: { x: marginX + logoColW, y: row1Y },
    end: { x: marginX + tableW, y: row1Y },
    thickness: 0.8,
    color: borderGray,
  });
  page.drawLine({
    start: { x: marginX + logoColW, y: row2Y },
    end: { x: marginX + tableW, y: row2Y },
    thickness: 0.8,
    color: borderGray,
  });

  page.drawLine({
    start: { x: marginX + logoColW + subColW, y: row2Y },
    end: { x: marginX + logoColW + subColW, y: tableTop - tableH },
    thickness: 0.8,
    color: borderGray,
  });
  page.drawLine({
    start: { x: marginX + logoColW + subColW * 2, y: row2Y },
    end: { x: marginX + logoColW + subColW * 2, y: tableTop - tableH },
    thickness: 0.8,
    color: borderGray,
  });

  const drawCentered = (
    txt: string,
    cellX: number,
    cellW: number,
    textY: number,
    size: number,
    f: PDFFont,
    color = slate
  ) => {
    const tw = f.widthOfTextAtSize(txt, size);
    page.drawText(txt, {
      x: cellX + Math.max(2, (cellW - tw) / 2),
      y: textY,
      size,
      font: f,
      color,
    });
  };

  if (embeddedLogo) {
    const dims = embeddedLogo.scale(1);
    const maxW = logoColW - 16;
    const maxH = tableH - 14;
    const scale = Math.min(maxW / dims.width, maxH / dims.height);
    const drawW = dims.width * scale;
    const drawH = dims.height * scale;
    page.drawImage(embeddedLogo, {
      x: marginX + (logoColW - drawW) / 2,
      y: tableTop - tableH + (tableH - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  } else {
    drawCentered('HYPERION', marginX, logoColW, tableTop - 32, 11, fontBold, accentBlue);
    drawCentered('DIGITAL SECURITY', marginX, logoColW, tableTop - 44, 6.5, font, slate);
  }

  drawCentered(docMeta.headerTitle, marginX + logoColW, midColW, tableTop - 15, 10, fontBold, slate);
  drawCentered('Sistema de Gestión de Calidad', marginX + logoColW, midColW, tableTop - 34, 8.5, fontBold, slate);

  const rightX = marginX + logoColW + midColW;
  drawCentered('Código', rightX, rightColW, tableTop - 10, 7.5, font, slate);
  drawCentered(docMeta.code, rightX, rightColW, tableTop - 19, 8, fontBold, slate);
  drawCentered('USO INTERNO', rightX, rightColW, tableTop - 34, 8, fontBold, slate);

  drawCentered('Fecha de Vigencia', marginX + logoColW, subColW, row2Y - 10, 7.2, font, slate);
  drawCentered(docMeta.vigencia, marginX + logoColW, subColW, row2Y - 21, 7.5, font, slate);

  drawCentered('N° Versión', marginX + logoColW + subColW, subColW, row2Y - 10, 7.2, font, slate);
  drawCentered(docMeta.version, marginX + logoColW + subColW, subColW, row2Y - 21, 7.5, font, slate);

  drawCentered('Fecha de Emisión', marginX + logoColW + subColW * 2, subColW, row2Y - 10, 7.2, font, slate);
  drawCentered(docMeta.emision, marginX + logoColW + subColW * 2, subColW, row2Y - 21, 7.5, font, slate);

  drawCentered('Página', rightX, rightColW, row2Y - 10, 7.2, font, slate);
  drawCentered('1 / 1', rightX, rightColW, row2Y - 21, 7.5, font, slate);

  // =========================================================================
  // 2. TÍTULO DEL DOCUMENTO Y FECHA
  // =========================================================================
  let y = 695;
  drawCentered(docMeta.docTitle, marginX, tableW, y, 14, fontBold, black);

  const startDt = new Date(data.startDate);
  const endDt = new Date(data.endDate);
  const createdDt = data.createdAt ? new Date(data.createdAt) : startDt;

  const fmtParts = (d: Date) => ({
    dd: d.toLocaleDateString('es-PE', { day: '2-digit', timeZone: 'America/Lima' }),
    mm: d.toLocaleDateString('es-PE', { month: '2-digit', timeZone: 'America/Lima' }),
    yyyy: d.toLocaleDateString('es-PE', { year: 'numeric', timeZone: 'America/Lima' }),
  });

  const fmtTime = (d: Date) =>
    d.toLocaleTimeString('es-PE', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'America/Lima',
    });

  const createdParts = fmtParts(createdDt);
  const startParts = fmtParts(startDt);
  const endParts = fmtParts(endDt);

  const drawUnderlinedField = (
    label: string,
    value: string,
    xStart: number,
    lineY: number,
    lineWidth: number,
    boldLabel = true
  ) => {
    const lblFont = boldLabel ? fontBold : font;
    page.drawText(label, { x: xStart, y: lineY, size: 10.5, font: lblFont, color: black });
    const lw = lblFont.widthOfTextAtSize(label, 10.5);
    const valX = xStart + lw + 4;
    page.drawText(value, { x: valX + 3, y: lineY + 1, size: 10.5, font, color: black });
    page.drawLine({
      start: { x: valX, y: lineY - 2 },
      end: { x: valX + lineWidth, y: lineY - 2 },
      thickness: 0.8,
      color: black,
    });
  };

  y -= 32;
  drawUnderlinedField(
    'Fecha:',
    `${createdParts.dd}   /   ${createdParts.mm}   /   ${createdParts.yyyy}`,
    marginX,
    y,
    130
  );

  // =========================================================================
  // 3. DATOS DEL TRABAJADOR / COLABORADOR
  // =========================================================================
  y -= 28;
  page.drawText(
    data.type === 'OVERTIME_AUTH' ? 'DATOS DEL TRABAJADOR:' : 'DATOS DEL COLABORADOR',
    { x: marginX, y, size: 10.5, font: fontBold, color: black }
  );

  y -= 18;
  const bulletPrefix = data.type === 'OVERTIME_AUTH' ? '' : '•  ';
  drawUnderlinedField(
    `${bulletPrefix}Nombre:`,
    data.userName,
    marginX + (data.type === 'OVERTIME_AUTH' ? 0 : 12),
    y,
    360
  );

  y -= 18;
  const rowX = marginX + (data.type === 'OVERTIME_AUTH' ? 0 : 12);
  drawUnderlinedField(`${bulletPrefix}DNI:`, data.userDni, rowX, y, 125);
  drawUnderlinedField('Área:', data.area || '', rowX + 185, y, 210);

  const cleanReason = (data.reason || '')
    .replace(/^\[[^\]]+\]\s*/, '')
    .replace(
      /\s*\((CON GOCE DE HABER|SIN GOCE DE HABER|SUJETO A RECUPERACIÓN[^)]*|PAGADAS EN DINERO|COMPENSADAS CON DESCANSO)\)\s*$/i,
      ''
    )
    .trim();

  const checkMark = (active: boolean) => (active ? '[ X ]' : '[   ]');

  // =========================================================================
  // 4. CUERPO ESPECÍFICO SEGÚN FORMATO
  // =========================================================================
  if (data.type === 'OVERTIME_AUTH') {
    // --- FORMATO HORAS EXTRAS (SGC-7.5.R04) ---
    y -= 28;
    page.drawText('PROGRAMACIÓN DEL SOBRETIEMPO:', {
      x: marginX,
      y,
      size: 10.5,
      font: fontBold,
      color: black,
    });

    const progStart = data.metadata?.startTimeStr || fmtTime(startDt);
    const progEnd = data.metadata?.endTimeStr || fmtTime(endDt);
    const progDuration =
      data.metadata?.durationText || calcHoursAndMinutes(progStart, progEnd) || '';

    y -= 18;
    drawUnderlinedField(
      '•  Fecha del sobretiempo:',
      `${startParts.dd}   /   ${startParts.mm}   /   ${startParts.yyyy}`,
      marginX + 12,
      y,
      125
    );
    y -= 17;
    drawUnderlinedField('•  Hora de Inicio:', progStart, marginX + 12, y, 120);
    y -= 17;
    drawUnderlinedField(
      '•  Hora de Término:',
      progDuration ? `${progEnd}   (${progDuration})` : progEnd,
      marginX + 12,
      y,
      255
    );

    // JUSTIFICACIÓN DEL TRABAJO
    y -= 28;
    page.drawText('JUSTIFICACIÓN DEL TRABAJO:', {
      x: marginX,
      y,
      size: 10.5,
      font: fontBold,
      color: black,
    });
    y -= 16;
    page.drawText('Motivo/Tarea a realizar:', {
      x: marginX,
      y,
      size: 10.5,
      font: fontBold,
      color: black,
    });

    const reasonLines = wrapText(cleanReason, 82);
    y -= 17;
    page.drawText(reasonLines[0] || '', { x: marginX + 4, y: y + 1, size: 10, font, color: black });
    page.drawLine({
      start: { x: marginX, y: y - 2 },
      end: { x: marginX + tableW, y: y - 2 },
      thickness: 0.8,
      color: black,
    });

    y -= 17;
    page.drawText(reasonLines[1] || '', { x: marginX + 4, y: y + 1, size: 10, font, color: black });
    page.drawLine({
      start: { x: marginX, y: y - 2 },
      end: { x: marginX + tableW, y: y - 2 },
      thickness: 0.8,
      color: black,
    });

    // DESTINO DEL SOBRETIEMPO
    y -= 26;
    page.drawText('DESTINO DEL SOBRETIEMPO (Marcar con una X)', {
      x: marginX,
      y,
      size: 10.5,
      font: fontBold,
      color: black,
    });

    const isRest = data.overtimeCompensation === 'COMPENSATED_REST';
    y -= 17;
    page.drawText(`•  ${checkMark(!isRest)} Serán pagadas en dinero`, {
      x: marginX + 12,
      y,
      size: 10.5,
      font: fontBold,
      color: black,
    });
    y -= 17;
    page.drawText(`•  ${checkMark(isRest)} Serán compensadas con descanso`, {
      x: marginX + 12,
      y,
      size: 10.5,
      font: fontBold,
      color: black,
    });

    // CONTROL DE EJECUCIÓN
    y -= 28;
    page.drawText('CONTROL DE EJECUCIÓN (Llenar al finalizar la jornada)', {
      x: marginX,
      y,
      size: 10.5,
      font: fontBold,
      color: black,
    });

    const realStart = data.actualOvertimeStart || '';
    const realEnd = data.actualOvertimeEnd || '';
    const rawSummary =
      data.actualOvertimeSummary || calcHoursAndMinutes(realStart, realEnd) || '';

    let pdfRealHours = '';
    let pdfRealMins = '';
    const matchHM = rawSummary.match(/(\d+)\s*hora.*?(\d+)\s*minuto/i);
    if (matchHM) {
      pdfRealHours = matchHM[1];
      pdfRealMins = matchHM[2];
    } else if (realStart && realEnd) {
      const [sh, sm] = realStart.split(':').map(Number);
      const [eh, em] = realEnd.split(':').map(Number);
      if (![sh, sm, eh, em].some(isNaN)) {
        const diff = eh * 60 + em - (sh * 60 + sm);
        if (diff > 0) {
          pdfRealHours = String(Math.floor(diff / 60));
          pdfRealMins = String(diff % 60);
        }
      }
    }

    y -= 18;
    drawUnderlinedField('•  Hora real de ingreso al sobretiempo:', realStart, marginX + 12, y, 130);
    y -= 17;
    drawUnderlinedField('•  Hora real de salida del sobretiempo:', realEnd, marginX + 12, y, 130);
    y -= 17;

    // TOTAL HORAS REALIZADAS: ______ horas con ______ minutos.
    const totalLbl = '•  TOTAL HORAS REALIZADAS:';
    page.drawText(totalLbl, { x: marginX + 12, y, size: 10.5, font: fontBold, color: black });
    let curX = marginX + 12 + fontBold.widthOfTextAtSize(totalLbl, 10.5) + 6;

    const hLineW = 48;
    if (pdfRealHours) {
      drawCentered(pdfRealHours, curX, hLineW, y + 1, 10.5, fontBold, black);
    }
    page.drawLine({
      start: { x: curX, y: y - 2 },
      end: { x: curX + hLineW, y: y - 2 },
      thickness: 0.8,
      color: black,
    });
    curX += hLineW + 5;

    const midTxt = 'horas con';
    page.drawText(midTxt, { x: curX, y, size: 10.5, font, color: black });
    curX += font.widthOfTextAtSize(midTxt, 10.5) + 5;

    const mLineW = 48;
    if (pdfRealMins) {
      drawCentered(pdfRealMins, curX, mLineW, y + 1, 10.5, fontBold, black);
    }
    page.drawLine({
      start: { x: curX, y: y - 2 },
      end: { x: curX + mLineW, y: y - 2 },
      thickness: 0.8,
      color: black,
    });
    curX += mLineW + 5;

    page.drawText('minutos.', { x: curX, y, size: 10.5, font, color: black });
  } else {
    // --- FORMATO PERMISO PERSONAL POR DÍAS (R03) O POR HORAS (R02) ---
    y -= 28;
    page.drawText('DETALLE DEL PERMISO', {
      x: marginX,
      y,
      size: 10.5,
      font: fontBold,
      color: black,
    });

    const diffMs = Math.max(0, endDt.getTime() - startDt.getTime());
    const diffDays = Math.max(1, Math.round(diffMs / (1000 * 60 * 60 * 24)));
    const diffTotalMin = Math.round(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffTotalMin / 60);
    const diffMins = diffTotalMin % 60;

    if (data.type === 'PERSONAL_PERMIT_DAYS') {
      y -= 18;
      drawUnderlinedField(
        '•  Fecha que inicia permiso:',
        `${startParts.dd}   /   ${startParts.mm}   /   ${startParts.yyyy}`,
        marginX + 12,
        y,
        125
      );
      y -= 17;
      drawUnderlinedField(
        '•  Fecha que finaliza permiso:',
        `${endParts.dd}   /   ${endParts.mm}   /   ${endParts.yyyy}`,
        marginX + 12,
        y,
        125
      );
      y -= 17;
      drawUnderlinedField(
        '•  Total de días:',
        `${data.metadata?.totalDays ?? diffDays} día(s)`,
        marginX + 12,
        y,
        160
      );
    } else {
      const exitStr = data.metadata?.exitTimeStr || fmtTime(startDt);
      const returnStr = data.metadata?.returnTimeStr || fmtTime(endDt);
      const durStr =
        data.metadata?.durationText || `${diffHours} hora(s) con ${diffMins} minuto(s)`;

      y -= 18;
      drawUnderlinedField(
        '•  Fecha del permiso:',
        `${startParts.dd}   /   ${startParts.mm}   /   ${startParts.yyyy}`,
        marginX + 12,
        y,
        125
      );
      y -= 17;
      drawUnderlinedField('•  Hora de salida:', exitStr, marginX + 12, y, 100);
      drawUnderlinedField('Hora de retorno:', returnStr, marginX + 235, y, 100);
      y -= 17;
      drawUnderlinedField('•  Total horas/minutos:', durStr, marginX + 12, y, 210);
    }

    // MOTIVO DEL PERMISO
    y -= 28;
    page.drawText('MOTIVO DEL PERMISO', {
      x: marginX,
      y,
      size: 10.5,
      font: fontBold,
      color: black,
    });

    const cat = data.permitReasonCategory;
    const isOther = cat === 'OTHER' || !cat;

    y -= 17;
    page.drawText(`${checkMark(cat === 'HEALTH')} Salud (Cita médica/Emergencia)`, {
      x: marginX,
      y,
      size: 10.5,
      font,
      color: black,
    });
    y -= 16;
    page.drawText(`${checkMark(cat === 'PERSONAL_JUDICIAL')} Trámites Personales / Judiciales`, {
      x: marginX,
      y,
      size: 10.5,
      font,
      color: black,
    });
    y -= 16;
    page.drawText(`${checkMark(cat === 'FAMILY')} Temas Familiares`, {
      x: marginX,
      y,
      size: 10.5,
      font,
      color: black,
    });
    y -= 17;
    drawUnderlinedField(
      `${checkMark(isOther)} Otros:`,
      isOther ? cleanReason : '',
      marginX,
      y,
      365,
      false
    );

    // TIPO DE PERMISO (A MARCAR POR RR.HH./JEFE)
    y -= 28;
    page.drawText('TIPO DE PERMISO (A marcar por RR.HH./Jefe)', {
      x: marginX,
      y,
      size: 10.5,
      font: fontBold,
      color: black,
    });

    const payType = data.permitPayType;
    y -= 17;
    page.drawText(`${checkMark(payType === 'WITH_PAY')} Con goce de haber (Pagado / Licencia legal)`, {
      x: marginX,
      y,
      size: 10.5,
      font,
      color: black,
    });
    y -= 16;
    page.drawText(`${checkMark(payType === 'WITHOUT_PAY')} Sin goce de haber (Sujeto a descuento)`, {
      x: marginX,
      y,
      size: 10.5,
      font,
      color: black,
    });
    y -= 17;
    drawUnderlinedField(
      `${checkMark(payType === 'SUBJECT_TO_RECOVERY')} Sujeto a recuperación (Se recuperan las horas el/los días:`,
      data.recoveryDates || '',
      marginX,
      y,
      145,
      false
    );
  }

  // =========================================================================
  // 5. BLOQUE DE FIRMAS (EMPLEADO AL CENTRO; JEFE DIRECTO IZQ; RRHH QR CAMERCLOUD DER)
  // =========================================================================
  const empLineY = 175;
  const empCenterX = 595.28 / 2;

  const empSigImg = await embedOptionalImage(data.employeeSignatureBase64);
  if (empSigImg) {
    page.drawImage(empSigImg, {
      x: empCenterX - 65,
      y: empLineY + 4,
      width: 130,
      height: 55,
    });
  } else if (data.employeeSignatureBase64 === 'BIOMETRIC_FINGERPRINT_VERIFIED') {
    drawCentered(
      'FIRMADO DIGITALMENTE POR EL TRABAJADOR',
      empCenterX - 95,
      190,
      empLineY + 12,
      7.5,
      fontBold,
      accentBlue
    );
  }

  page.drawLine({
    start: { x: empCenterX - 95, y: empLineY },
    end: { x: empCenterX + 95, y: empLineY },
    thickness: 0.9,
    color: black,
  });
  drawCentered('Firma del Empleado', empCenterX - 95, 190, empLineY - 14, 10.5, fontBold, black);

  // Fila inferior: Firma del Jefe Directo (izq) y Firma de RRHH (der - centrada bajo sello Camercloud x:310)
  const bottomLineY = 85;
  const leftLineX = 65;
  const leftLineW = 165;
  const rightLineX = 315;
  const rightLineW = 225;

  const bossSigImg = await embedOptionalImage(data.directBossSignatureBase64);

  if (bossSigImg) {
    page.drawImage(bossSigImg, {
      x: leftLineX + (leftLineW - 115) / 2,
      y: bottomLineY + 4,
      width: 115,
      height: 45,
    });
  } else if (data.approvedBy) {
    drawCentered(
      `APROBADO: ${data.approvedBy.slice(0, 24)}`,
      leftLineX,
      leftLineW,
      bottomLineY + 8,
      7.5,
      fontBold,
      greenApprove
    );
  }

  page.drawLine({
    start: { x: leftLineX, y: bottomLineY },
    end: { x: leftLineX + leftLineW, y: bottomLineY },
    thickness: 0.9,
    color: black,
  });
  drawCentered('Firma del Jefe Directo', leftLineX, leftLineW, bottomLineY - 14, 10.5, fontBold, black);

  page.drawLine({
    start: { x: rightLineX, y: bottomLineY },
    end: { x: rightLineX + rightLineW, y: bottomLineY },
    thickness: 0.9,
    color: black,
  });
  drawCentered('Firma de RRHH', rightLineX, rightLineW, bottomLineY - 14, 10.5, fontBold, black);

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes).toString('base64');
}

export interface PaystubPdfData {
  companyName: string;
  ruc: string;
  period: string;
  cutoffStart?: string;
  cutoffEnd?: string;
  fullName: string;
  dni: string;
  jobTitle: string;
  regimenName: string;
  pensionSystem: string;
  pensionRate: number;
  baseSalary: number;
  dailyRate: number;
  workedDays: number;
  sundaysCount: number;
  computableDays: number;
  absenceDays: number;
  earnedBaseSalary: number;
  totalLateMinutes: number;
  unpaidLeaveMinutes: number;
  totalOvertime25Minutes: number;
  totalOvertime35Minutes: number;
  lateDiscount: number;
  unpaidLeaveDiscount: number;
  overtime25Pay: number;
  overtime35Pay: number;
  totalOvertimePay: number;
  grossSalary: number;
  pensionDiscount: number;
  netSalary: number;
  employeeSignatureBase64?: string | null;
}

export async function generatePaystubPdfBase64(data: PaystubPdfData): Promise<string> {
  const pdfDoc = await PDFDocument.create();
  // Hoja A4 Horizontal (Landscape) para doble cuerpo: Empleador / Trabajador
  const page = pdfDoc.addPage([841.89, 595.28]);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const primary = rgb(0.0, 0.37, 0.53);
  const teal = rgb(0.0, 0.75, 0.65);
  const dark = rgb(0.1, 0.12, 0.15);
  const muted = rgb(0.4, 0.43, 0.48);
  const border = rgb(0.75, 0.78, 0.82);
  const bgHeader = rgb(0.93, 0.96, 0.98);

  // Cargar logo de la empresa desde public/Logo_Transparente.png
  let embeddedLogo: any = null;
  try {
    const logoPath = path.join(process.cwd(), 'public', 'Logo_Transparente.png');
    if (fs.existsSync(logoPath)) {
      const logoBytes = fs.readFileSync(logoPath);
      embeddedLogo = await pdfDoc.embedPng(logoBytes);
    }
  } catch (e) {
    console.error('No se pudo cargar Logo_Transparente.png:', e);
  }

  // Cargar firma digital del trabajador si existe
  let embeddedSig: any = null;
  if (data.employeeSignatureBase64 && data.employeeSignatureBase64.includes('base64,')) {
    try {
      const cleanB64 = data.employeeSignatureBase64.split('base64,')[1].replace(/[\r\n\t ]/g, '');
      embeddedSig = await pdfDoc.embedPng(Buffer.from(cleanB64, 'base64'));
    } catch {
      embeddedSig = null;
    }
  }

  const fmt = (n: number) => `S/ ${(n || 0).toFixed(2)}`;

  const drawCopy = (offsetX: number, copyLabel: string) => {
    const w = 385;
    let y = 558;

    // 1. Encabezado con Logo + Marca + Título + Etiqueta Copia
    let textStartX = offsetX;
    if (embeddedLogo) {
      page.drawImage(embeddedLogo, {
        x: offsetX,
        y: y - 13,
        width: 22,
        height: 24,
      });
      textStartX = offsetX + 27;
    }

    page.drawText('HYPERION', {
      x: textStartX,
      y: y + 1,
      size: 11,
      font: fontBold,
      color: primary,
    });
    page.drawText('DIGITAL SECURITY S.A.C.', {
      x: textStartX,
      y: y - 7,
      size: 5.5,
      font: fontBold,
      color: teal,
    });

    page.drawText('BOLETA DE PAGO DE REMUNERACIONES', {
      x: offsetX + 122,
      y: y + 1,
      size: 8.8,
      font: fontBold,
      color: dark,
    });
    page.drawText(`D.S. N° 001-98-TR  |  PERIODO: ${data.period}`, {
      x: offsetX + 132,
      y: y - 8,
      size: 6.5,
      font,
      color: muted,
    });
    page.drawText(copyLabel, {
      x: offsetX + w - 56,
      y: y + 2,
      size: 6.2,
      font: fontBold,
      color: primary,
    });

    y -= 23;
    page.drawText(`RUC ${data.ruc} - ${data.companyName.toUpperCase()}`, {
      x: offsetX,
      y,
      size: 7,
      font: fontBold,
      color: dark,
    });

    // 2. Cuadro de Datos del Trabajador
    y -= 7;
    const boxTop = y;
    const rowH = 22;
    page.drawRectangle({
      x: offsetX,
      y: boxTop - rowH * 3,
      width: w,
      height: rowH * 3,
      borderColor: border,
      borderWidth: 0.7,
    });
    page.drawLine({
      start: { x: offsetX, y: boxTop - rowH },
      end: { x: offsetX + w, y: boxTop - rowH },
      thickness: 0.5,
      color: border,
    });
    page.drawLine({
      start: { x: offsetX, y: boxTop - rowH * 2 },
      end: { x: offsetX + w, y: boxTop - rowH * 2 },
      thickness: 0.5,
      color: border,
    });

    // Fila 1: DNI | Apellidos y Nombres | Cargo
    page.drawText('DNI / Código', { x: offsetX + 4, y: boxTop - 8, size: 6, font: fontBold, color: muted });
    page.drawText(data.dni, { x: offsetX + 4, y: boxTop - 18, size: 7.4, font: fontBold, color: dark });

    page.drawText('Apellidos y Nombres', { x: offsetX + 64, y: boxTop - 8, size: 6, font: fontBold, color: muted });
    page.drawText(data.fullName.toUpperCase().slice(0, 30), {
      x: offsetX + 64,
      y: boxTop - 18,
      size: 7.3,
      font: fontBold,
      color: dark,
    });

    page.drawText('Cargo / Puesto', { x: offsetX + 242, y: boxTop - 8, size: 6, font: fontBold, color: muted });
    page.drawText((data.jobTitle || 'Colaborador').slice(0, 26), {
      x: offsetX + 242,
      y: boxTop - 18,
      size: 6.9,
      font,
      color: dark,
    });

    // Fila 2: Régimen | AFP/ONP | Haber Básico | Jornal Diario
    const r2 = boxTop - rowH;
    page.drawText('Régimen Laboral', { x: offsetX + 4, y: r2 - 8, size: 6, font: fontBold, color: muted });
    page.drawText(data.regimenName.slice(0, 22), { x: offsetX + 4, y: r2 - 18, size: 7, font, color: dark });

    page.drawText('Sist. Pensiones', { x: offsetX + 125, y: r2 - 8, size: 6, font: fontBold, color: muted });
    page.drawText(`${data.pensionSystem} (${data.pensionRate}%)`, {
      x: offsetX + 125,
      y: r2 - 18,
      size: 7.2,
      font: fontBold,
      color: dark,
    });

    page.drawText('Sueldo Básico', { x: offsetX + 215, y: r2 - 8, size: 6, font: fontBold, color: muted });
    page.drawText(fmt(data.baseSalary), { x: offsetX + 215, y: r2 - 18, size: 7.2, font: fontBold, color: dark });

    page.drawText('Jornal Diario', { x: offsetX + 305, y: r2 - 8, size: 6, font: fontBold, color: muted });
    page.drawText(fmt(data.dailyRate), { x: offsetX + 305, y: r2 - 18, size: 7.2, font, color: dark });

    // Fila 3: Días Trabajados | Domingos | Días Computables | Faltas
    const r3 = boxTop - rowH * 2;
    page.drawText('Días Laborados', { x: offsetX + 4, y: r3 - 8, size: 6, font: fontBold, color: muted });
    page.drawText(`${data.workedDays} días`, { x: offsetX + 4, y: r3 - 18, size: 7.2, font, color: dark });

    page.drawText('Descanso Sem. (Dom)', { x: offsetX + 95, y: r3 - 8, size: 6, font: fontBold, color: muted });
    page.drawText(`${data.sundaysCount} días`, { x: offsetX + 95, y: r3 - 18, size: 7.2, font, color: dark });

    page.drawText('Días Computables', { x: offsetX + 195, y: r3 - 8, size: 6, font: fontBold, color: muted });
    page.drawText(`${data.computableDays} días`, {
      x: offsetX + 195,
      y: r3 - 18,
      size: 7.2,
      font: fontBold,
      color: primary,
    });

    page.drawText('Inasistencias', { x: offsetX + 305, y: r3 - 8, size: 6, font: fontBold, color: muted });
    page.drawText(`${data.absenceDays} días`, { x: offsetX + 305, y: r3 - 18, size: 7.2, font, color: dark });

    // 3. Tabla de 3 Columnas: INGRESOS | DESCUENTOS | APORTES EMPLEADOR
    y = boxTop - rowH * 3 - 10;
    const colW = w / 3;
    const bodyH = 195;

    page.drawRectangle({
      x: offsetX,
      y: y - 16,
      width: w,
      height: 16,
      color: bgHeader,
      borderColor: border,
      borderWidth: 0.7,
    });
    page.drawText('INGRESOS TRABAJADOR', { x: offsetX + 10, y: y - 11, size: 6.1, font: fontBold, color: primary });
    page.drawText('DESCUENTOS TRABAJADOR', {
      x: offsetX + colW + 4,
      y: y - 11,
      size: 6.0,
      font: fontBold,
      color: primary,
    });
    page.drawText('APORTES EMPLEADOR', {
      x: offsetX + colW * 2 + 12,
      y: y - 11,
      size: 6.1,
      font: fontBold,
      color: primary,
    });

    page.drawRectangle({
      x: offsetX,
      y: y - 16 - bodyH,
      width: w,
      height: bodyH,
      borderColor: border,
      borderWidth: 0.7,
    });
    page.drawLine({
      start: { x: offsetX + colW, y },
      end: { x: offsetX + colW, y: y - 16 - bodyH },
      thickness: 0.6,
      color: border,
    });
    page.drawLine({
      start: { x: offsetX + colW * 2, y },
      end: { x: offsetX + colW * 2, y: y - 16 - bodyH },
      thickness: 0.6,
      color: border,
    });

    let iy = y - 30;
    const drawLineItem = (colIdx: number, label: string, val: string, rowY: number) => {
      const cx = offsetX + colW * colIdx;
      page.drawText(label, { x: cx + 5, y: rowY, size: 6.6, font, color: dark });
      page.drawText(val, { x: cx + colW - 44, y: rowY, size: 6.6, font: fontBold, color: dark });
    };

    drawLineItem(0, `Básico (${data.computableDays}d)`, fmt(data.earnedBaseSalary), iy);
    if (data.overtime25Pay > 0) {
      iy -= 15;
      drawLineItem(0, `H. Ext. 25% (${data.totalOvertime25Minutes}m)`, fmt(data.overtime25Pay), iy);
    }
    if (data.overtime35Pay > 0) {
      iy -= 15;
      drawLineItem(0, `H. Ext. 35% (${data.totalOvertime35Minutes}m)`, fmt(data.overtime35Pay), iy);
    }

    let dy = y - 30;
    drawLineItem(1, `${data.pensionSystem} (${data.pensionRate}%)`, fmt(data.pensionDiscount), dy);
    if (data.lateDiscount > 0) {
      dy -= 15;
      drawLineItem(1, `Tardanzas (${data.totalLateMinutes}m)`, fmt(data.lateDiscount), dy);
    }
    if (data.unpaidLeaveDiscount > 0) {
      dy -= 15;
      drawLineItem(1, `Perm. S/Goce (${data.unpaidLeaveMinutes}m)`, fmt(data.unpaidLeaveDiscount), dy);
    }

    const essalud = Math.round(data.grossSalary * 0.09 * 100) / 100;
    drawLineItem(2, 'EsSalud (9.00%)', fmt(essalud), y - 30);

    // 4. Fila de Totales (Suma visual exacta de ingresos)
    const totY = y - 16 - bodyH - 18;
    const totalIncome =
      Math.round((data.earnedBaseSalary + data.overtime25Pay + data.overtime35Pay) * 100) / 100;
    const totalDiscounts =
      Math.round((data.pensionDiscount + data.lateDiscount + data.unpaidLeaveDiscount) * 100) / 100;

    page.drawRectangle({
      x: offsetX,
      y: totY,
      width: w,
      height: 18,
      color: bgHeader,
      borderColor: border,
      borderWidth: 0.7,
    });
    page.drawText(`TOTAL ING: ${fmt(totalIncome)}`, {
      x: offsetX + 5,
      y: totY + 6,
      size: 6.4,
      font: fontBold,
      color: dark,
    });
    page.drawText(`TOTAL DESC: ${fmt(totalDiscounts)}`, {
      x: offsetX + colW + 5,
      y: totY + 6,
      size: 6.4,
      font: fontBold,
      color: dark,
    });
    page.drawText(`TOTAL APORT: ${fmt(essalud)}`, {
      x: offsetX + colW * 2 + 5,
      y: totY + 6,
      size: 6.4,
      font: fontBold,
      color: dark,
    });

    // 5. Neto a Pagar
    const netY = totY - 22;
    page.drawRectangle({
      x: offsetX,
      y: netY,
      width: 215,
      height: 18,
      borderColor: primary,
      borderWidth: 0.9,
    });
    page.drawText(`NETO A PAGAR (Ingresos - Descuentos):  ${fmt(data.netSalary)}`, {
      x: offsetX + 8,
      y: netY + 6,
      size: 7.2,
      font: fontBold,
      color: primary,
    });

    // 6. Bloque de Firmas
    const sigY = 62;
    page.drawText('Documento firmado digitalmente por el Empleador', {
      x: offsetX + 6,
      y: sigY + 28,
      size: 6,
      font: fontBold,
      color: primary,
    });
    page.drawText('Ley N° 27269 — Certificado Digital Camercloud', {
      x: offsetX + 6,
      y: sigY + 19,
      size: 5.8,
      font,
      color: muted,
    });
    page.drawLine({
      start: { x: offsetX + 6, y: sigY },
      end: { x: offsetX + 175, y: sigY },
      thickness: 0.7,
      color: dark,
    });
    page.drawText('FIRMA DIGITAL DEL EMPLEADOR', {
      x: offsetX + 32,
      y: sigY - 9,
      size: 6.3,
      font: fontBold,
      color: dark,
    });

    if (embeddedSig) {
      page.drawImage(embeddedSig, {
        x: offsetX + 240,
        y: sigY + 3,
        width: 95,
        height: 40,
      });
    }
    page.drawLine({
      start: { x: offsetX + 210, y: sigY },
      end: { x: offsetX + 375, y: sigY },
      thickness: 0.7,
      color: dark,
    });
    page.drawText('FIRMA / CONFORMIDAD DEL TRABAJADOR', {
      x: offsetX + 224,
      y: sigY - 9,
      size: 6.3,
      font: fontBold,
      color: dark,
    });

    const cutoffText =
      data.cutoffStart && data.cutoffEnd
        ? `Corte de tardanzas/HE: ${data.cutoffStart} al ${data.cutoffEnd}. `
        : '';
    page.drawText(
      `* ${cutoffText}Para consultas comuníquese con RRHH de ${data.companyName}.`,
      { x: offsetX, y: 32, size: 5.8, font, color: muted }
    );
  };

  drawCopy(22, 'COPIA EMPLEADOR');
  page.drawLine({
    start: { x: 420.94, y: 25 },
    end: { x: 420.94, y: 570 },
    thickness: 0.6,
    dashArray: [3, 3],
    color: border,
  });
  drawCopy(435, 'COPIA TRABAJADOR');

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes).toString('base64');
}