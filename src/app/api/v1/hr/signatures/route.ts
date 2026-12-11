// src/app/api/v1/hr/signatures/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(req: NextRequest) {
  try {
    const authUserId = req.headers.get('x-auth-user-id');
    const authCompanyId = req.headers.get('x-auth-company-id');

    const company = authCompanyId
      ? await prisma.company.findUnique({ where: { id: authCompanyId } })
      : await prisma.company.findFirst();

    if (!company) {
      return NextResponse.json({ error: 'Empresa no encontrada.' }, { status: 404 });
    }

    const currentUser = authUserId
      ? await prisma.user.findUnique({
          where: { id: authUserId },
          select: {
            id: true,
            name: true,
            lastName: true,
            jobTitle: true,
            signerRoleLabel: true,
            signatureBase64: true,
          },
        })
      : null;

    return NextResponse.json({
      success: true,
      config: {
        companyId: company.id,
        companyName: company.name,
        camercloudCertCode:
          company.camercloudCertCode || process.env.CAMERCLOUD_CERTIFICATE_CODE || '',
        directBossName: company.directBossName || '',
        directBossTitle: company.directBossTitle || 'Jefe Directo / Operaciones',
        directBossSignature: company.directBossSignature || null,
        hrManagerName: company.hrManagerName || '',
        hrManagerTitle: company.hrManagerTitle || 'Jefe de Recursos Humanos',
        hrManagerSignature: company.hrManagerSignature || null,
        autoSignOnApproval: company.autoSignOnApproval,
        camercloudConfigured: Boolean(
          process.env.CAMERCLOUD_ENDPOINT &&
            process.env.CAMERCLOUD_CLIENT_ID &&
            process.env.CAMERCLOUD_CLIENT_SECRET
        ),
      },
      currentUser,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      companyId,
      camercloudCertCode,
      directBossName,
      directBossTitle,
      directBossSignature,
      hrManagerName,
      hrManagerTitle,
      hrManagerSignature,
      autoSignOnApproval,
      personalUserId,
      personalSignatureBase64,
      personalSignerRoleLabel,
    } = body;

    const targetCompany = companyId
      ? await prisma.company.findUnique({ where: { id: companyId } })
      : await prisma.company.findFirst();

    if (!targetCompany) {
      return NextResponse.json({ error: 'Empresa no encontrada.' }, { status: 404 });
    }

    const updatedCompany = await prisma.company.update({
      where: { id: targetCompany.id },
      data: {
        camercloudCertCode: camercloudCertCode?.trim() || null,
        directBossName: directBossName?.trim() || null,
        directBossTitle: directBossTitle?.trim() || 'Jefe Directo / Operaciones',
        directBossSignature: directBossSignature || null,
        hrManagerName: hrManagerName?.trim() || null,
        hrManagerTitle: hrManagerTitle?.trim() || 'Jefe de Recursos Humanos',
        hrManagerSignature: hrManagerSignature || null,
        autoSignOnApproval: autoSignOnApproval !== false,
      },
    });

    if (personalUserId) {
      await prisma.user.update({
        where: { id: personalUserId },
        data: {
          ...(personalSignatureBase64 !== undefined && {
            signatureBase64: personalSignatureBase64 || null,
          }),
          ...(personalSignerRoleLabel !== undefined && {
            signerRoleLabel: personalSignerRoleLabel || null,
          }),
        },
      });
    }

    return NextResponse.json({ success: true, company: updatedCompany });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}