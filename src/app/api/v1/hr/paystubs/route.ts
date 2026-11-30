import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { generatePaystubPdfBase64 } from '@/lib/pdf-generator';
import { CamercloudService } from '@/lib/camercloud';
import { assertModuleEnabled } from '@/lib/module-guard';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { period, cutoffRange, company, ruc, payroll, adminId } = body;

    if (!period || !Array.isArray(payroll) || payroll.length === 0) {
      return NextResponse.json(
        { error: 'No hay registros de planilla válidos para emitir boletas.' },
        { status: 400 }
      );
    }

    const companyRecord = await prisma.company.findFirst();
    if (!companyRecord) {
      return NextResponse.json({ error: 'Empresa no encontrada.' }, { status: 404 });
    }

    await assertModuleEnabled(companyRecord.id, 'DIGITAL_SIGNATURE');

    const userIds = payroll.map((p: any) => p.userId);
    const dbUsers = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, signatureBase64: true },
    });
    const sigByUser = new Map(dbUsers.map((u) => [u.id, u.signatureBase64]));

    let emittedCount = 0;

    for (const item of payroll) {
      if ((item.baseSalary || 0) <= 0 && (item.netSalary || 0) <= 0) continue;

      const rawPdfBase64 = await generatePaystubPdfBase64({
        companyName: company || companyRecord.name,
        ruc: ruc || companyRecord.ruc,
        period,
        cutoffStart: cutoffRange?.start,
        cutoffEnd: cutoffRange?.end,
        fullName: item.fullName,
        dni: item.dni,
        jobTitle: item.jobTitle,
        regimenName: item.regimenName || 'Régimen General 728',
        pensionSystem: item.pensionSystem || 'AFP',
        pensionRate: item.pensionRate ?? 13,
        baseSalary: item.baseSalary || 0,
        dailyRate: item.dailyRate || 0,
        workedDays: item.workedDays || 0,
        sundaysCount: item.sundaysCount || 0,
        computableDays: item.computableDays || 0,
        absenceDays: item.absenceDays || 0,
        earnedBaseSalary: item.earnedBaseSalary ?? item.baseSalary ?? 0,
        totalLateMinutes: item.totalLateMinutes || 0,
        unpaidLeaveMinutes: item.unpaidLeaveMinutes || 0,
        totalOvertime25Minutes: item.totalOvertime25Minutes || 0,
        totalOvertime35Minutes: item.totalOvertime35Minutes || 0,
        lateDiscount: item.lateDiscount || 0,
        unpaidLeaveDiscount: item.unpaidLeaveDiscount || 0,
        overtime25Pay: item.overtime25Pay || 0,
        overtime35Pay: item.overtime35Pay || 0,
        totalOvertimePay: item.totalOvertimePay || 0,
        grossSalary: item.grossSalary || 0,
        pensionDiscount: item.pensionDiscount || 0,
        netSalary: item.netSalary || 0,
        employeeSignatureBase64: sigByUser.get(item.userId) || null,
      });

      const cleanPeriodSlug = period.replace(/[^a-zA-Z0-9_-]/g, '_');
      const fileName = `Boleta_${item.dni}_${cleanPeriodSlug}.pdf`;

      const { signedPdfBase64 } = await CamercloudService.signPdfDocument(
        rawPdfBase64,
        fileName
      );

      const fileDataUrl = `data:application/pdf;base64,${signedPdfBase64}`;

      const existing = await prisma.digitalPaystub.findFirst({
        where: { userId: item.userId, period },
      });

      if (existing) {
        await prisma.digitalPaystub.update({
          where: { id: existing.id },
          data: {
            fileUrl: fileDataUrl,
            isEmployerSigned: true,
            signedAt: new Date(),
          },
        });
      } else {
        await prisma.digitalPaystub.create({
          data: {
            userId: item.userId,
            period,
            fileUrl: fileDataUrl,
            isEmployerSigned: true,
            isEmployeeSigned: false,
            signedAt: new Date(),
          },
        });
      }

      emittedCount++;
    }

    if (adminId && emittedCount > 0) {
      await prisma.auditLog.create({
        data: {
          performedById: adminId,
          entity: 'DIGITAL_PAYSTUB',
          entityId: period,
          action: 'EMIT_AND_SIGN_PAYSTUBS',
          newValue: `${emittedCount} boletas emitidas`,
          reason: `Emisión y firma digital PAdES-B de boletas de pago del periodo ${period}`,
        },
      });
    }

    return NextResponse.json({
      success: true,
      emittedCount,
    });
  } catch (error: any) {
    console.error('Error emitiendo boletas digitales:', error);
    return NextResponse.json(
      { error: error.message || 'Error al emitir y firmar boletas de pago' },
      { status: 500 }
    );
  }
}