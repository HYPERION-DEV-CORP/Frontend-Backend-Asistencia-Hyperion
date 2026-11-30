// src/lib/pdf-generator.ts
import fs from 'fs';
import path from 'path';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

interface PermissionData {
  id: string;
  userName: string;
  userDni: string;
  type: string;
  reason: string;
  startDate: string;
  endDate: string;
  employeeSignatureBase64?: string | null;
}

export async function generatePermissionPdfBase64(data: PermissionData): Promise<string> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // Formato A4
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const typeMap: Record<string, string> = {
    MEDICAL_LEAVE: 'Descanso Médico (ESSALUD)',
    PERSONAL_PERMIT: 'Papeleta de Salida Particular',
    VACATION: 'Solicitud de Vacaciones',
    OFFICIAL_COMMISSION: 'Comisión de Servicio / Licencia',
  };

  const readableType = typeMap[data.type] || data.type;

  page.drawText('PAPELETA DE PERMISO Y LICENCIA DIGITAL', {
    x: 100,
    y: 780,
    size: 16,
    font: fontBold,
    color: rgb(0, 0.37, 0.53),
  });

  page.drawText('Cumplimiento Normativo SUNAFIL / D.S. N° 004-2006-TR', {
    x: 130,
    y: 760,
    size: 9,
    font,
    color: rgb(0.4, 0.4, 0.4),
  });

  let y = 700;
  page.drawText(`Código de Solicitud: ${data.id}`, { x: 50, y, size: 10, font: fontBold });
  y -= 25;
  page.drawText(`Colaborador: ${data.userName}`, { x: 50, y, size: 11, font });
  page.drawText(`DNI: ${data.userDni}`, { x: 350, y, size: 11, font });
  y -= 25;
  page.drawText(`Tipo de Permiso: ${readableType}`, { x: 50, y, size: 11, font: fontBold });
  y -= 25;
  page.drawText(`Desde: ${new Date(data.startDate).toLocaleString('es-PE')}`, { x: 50, y, size: 10, font });
  page.drawText(`Hasta: ${new Date(data.endDate).toLocaleString('es-PE')}`, { x: 300, y, size: 10, font });
  y -= 35;

  page.drawText('Motivo Justificado:', { x: 50, y, size: 11, font: fontBold });
  y -= 20;
  page.drawText(data.reason || 'Sin motivo detallado', {
    x: 50,
    y,
    size: 10,
    font,
    color: rgb(0.2, 0.2, 0.2),
  });
  y -= 80;

  if (data.employeeSignatureBase64 && data.employeeSignatureBase64.includes('base64,')) {
    try {
      const base64Data = data.employeeSignatureBase64.split('base64,')[1].replace(/[\r\n\t ]/g, '');
      const pngImageBytes = Buffer.from(base64Data, 'base64');
      const pngImage = await pdfDoc.embedPng(pngImageBytes);

      page.drawText('Firma Táctil del Colaborador:', { x: 50, y: y + 10, size: 9, font: fontBold });
      page.drawImage(pngImage, {
        x: 50,
        y: y - 70,
        width: 150,
        height: 70,
      });
    } catch (e) {
      console.error('Error al incrustar firma PNG en PDF:', e);
    }
  }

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