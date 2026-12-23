// İşlem kaydı (audit log). Kim, hangi etkinlikte, neyi, neyden neye değiştirdi.

import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

export interface AuditEntry {
  actorId: string | null;
  eventId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
}

/** Kayıt verisini hazırlar. Transaction içinde: tx.auditLog.create({ data: auditData(...) }). */
export function auditData(entry: AuditEntry): Prisma.AuditLogUncheckedCreateInput {
  return {
    actorId: entry.actorId,
    eventId: entry.eventId ?? null,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    before: toJson(entry.before),
    after: toJson(entry.after),
  };
}

export async function audit(entry: AuditEntry): Promise<void> {
  await prisma.auditLog.create({ data: auditData(entry) });
}

function toJson(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}
