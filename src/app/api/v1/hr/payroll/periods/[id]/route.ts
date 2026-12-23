// src/app/api/v1/hr/payroll/periods/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await params;
    const periodId = resolvedParams?.id;

    if (!periodId) {
      return NextResponse.json({ error: 'ID de periodo no recibido.' }, { status: 400 });
    }

    const period = await prisma.payrollPeriod.findUnique({
      where: { id: periodId },
    });

    if (!period) {
      return NextResponse.json({ error: 'Periodo no encontrado.' }, { status: 404 });
    }

    if (period.status === 'CLOSED') {
      return NextResponse.json(
        { error: 'No se puede eliminar un periodo CERRADO por auditoría SUNAFIL.' },
        { status: 409 }
      );
    }

    // Eliminar el periodo (solo si está OPEN o IN_REVIEW)
    await prisma.payrollPeriod.delete({
      where: { id: periodId },
    });

    return NextResponse.json({
      success: true,
      message: `Periodo "${period.name}" eliminado correctamente.`,
    });
  } catch (error: any) {
    console.error('❌ Error eliminando periodo:', error);
    return NextResponse.json(
      { error: error?.message || 'No se pudo eliminar el periodo (puede tener registros asociados).' },
      { status: 500 }
    );
  }
}