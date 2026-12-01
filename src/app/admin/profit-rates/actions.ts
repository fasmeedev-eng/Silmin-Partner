"use server";

import { revalidatePath } from "next/cache";
import { guardRole } from "@/lib/auth/guard";
import { writeAdminAudit } from "@/lib/db/audit";
import { getInstallmentConfig, saveInstallmentConfig } from "@/lib/db/profit-rates";
import {
  DEVICE_TYPE_LABELS,
  INSTALLMENT_MONTHS,
  formatPercent,
  installmentConfigInputSchema,
  profitRateFieldErrors,
  type DeviceType,
  type InstallmentConfig,
} from "@/lib/pricing/profit-rates";

export interface SaveProfitRatesResult {
  ok: boolean;
  message?: string;
  errors?: Record<string, string>;
  config?: InstallmentConfig;
  updatedAt?: string;
  updatedBy?: string;
}

const DEVICE_TYPES: readonly DeviceType[] = ["new", "used"];

export async function saveProfitRatesAction(input: unknown): Promise<SaveProfitRatesResult> {
  // ตรวจสิทธิ์บนเซิร์ฟเวอร์ทุกครั้ง — server action เรียกตรงได้โดยไม่ต้องเปิดหน้าเว็บ
  const guard = await guardRole(["admin"]);
  if (!guard.allowed) {
    return { ok: false, message: "เฉพาะแอดมินเท่านั้นที่ปรับ % กำไรและงวดผ่อนได้" };
  }

  const parsed = installmentConfigInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "กรุณาตรวจสอบตัวเลข % กำไรและการเปิดใช้งานงวดผ่อนให้ถูกต้อง",
      errors: profitRateFieldErrors(parsed.error),
    };
  }

  const next = parsed.data;
  const before = await getInstallmentConfig();

  const changes: string[] = [];
  for (const deviceType of DEVICE_TYPES) {
    for (const month of INSTALLMENT_MONTHS) {
      if (before.rates[deviceType][month] !== next.rates[deviceType][month]) {
        changes.push(
          `${DEVICE_TYPE_LABELS[deviceType]} (${month} งวด): ${formatPercent(before.rates[deviceType][month])}% → ${formatPercent(next.rates[deviceType][month])}%`,
        );
      }
      if (before.enabled[deviceType][month] !== next.enabled[deviceType][month]) {
        changes.push(
          `${DEVICE_TYPE_LABELS[deviceType]} (${month} งวด): ${before.enabled[deviceType][month] ? "เปิด" : "ปิด"} → ${next.enabled[deviceType][month] ? "เปิด" : "ปิด"}`,
        );
      }
    }
  }

  if (changes.length === 0) {
    return { ok: true, config: before };
  }

  const { updatedAt } = await saveInstallmentConfig(next, guard.staff.email);
  await writeAdminAudit({
    actorUserId: guard.staff.userId,
    actorEmail: guard.staff.email,
    action: "profit_rates_changed",
    detail: `ปรับตั้งค่า % กำไรและงวดผ่อน: ${changes.join(" · ")}`,
  });

  revalidatePath("/admin/profit-rates");
  revalidatePath("/admin/users");
  revalidatePath("/partner/calculator");

  return {
    ok: true,
    config: next,
    updatedAt: updatedAt.toISOString(),
    updatedBy: guard.staff.email,
  };
}
