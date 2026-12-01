import { getDb } from "./mongo";
import {
  normalizeEnabledMonths,
  normalizeProfitRates,
  type EnabledMonthsConfig,
  type InstallmentConfig,
  type ProfitRatesConfig,
} from "@/lib/pricing/profit-rates";

interface ProfitRatesDoc {
  _id: string;
  rates: ProfitRatesConfig;
  enabled?: EnabledMonthsConfig;
  updatedAt: Date;
  updatedBy: string;
}

export interface ProfitRatesSettings {
  rates: ProfitRatesConfig;
  enabled: EnabledMonthsConfig;
  updatedAt?: string;
  updatedBy?: string;
}

/**
 * อ่านการตั้งค่า % กำไรและงวดผ่อนที่เปิดใช้งานจากคอลเลกชัน settings (เอกสาร _id: "profitRates")
 *
 * ไม่อาศัยแคชในหน่วยความจำเพื่อให้การปรับจากหลังบ้านมีผลทันทีทุกหน้าและทุกโหนด
 * เป็นการอ่านเอกสารใบเดียวด้วย _id ซึ่งเร็วมากและถูกเรียกเฉพาะหน้าคำนวณผ่อนกับหน้าตั้งค่านี้เท่านั้น
 */
export async function getProfitRatesSettings(): Promise<ProfitRatesSettings> {
  const db = await getDb();
  const doc = await db.collection<ProfitRatesDoc>("settings").findOne({ _id: "profitRates" });

  return {
    rates: normalizeProfitRates(doc?.rates),
    enabled: normalizeEnabledMonths(doc?.enabled),
    updatedAt: doc?.updatedAt ? doc.updatedAt.toISOString() : undefined,
    updatedBy: doc?.updatedBy,
  };
}

export async function getInstallmentConfig(): Promise<InstallmentConfig> {
  const settings = await getProfitRatesSettings();
  return { rates: settings.rates, enabled: settings.enabled };
}

export async function saveInstallmentConfig(
  config: InstallmentConfig,
  updatedBy: string,
): Promise<{ updatedAt: Date }> {
  const db = await getDb();
  const updatedAt = new Date();
  await db.collection<ProfitRatesDoc>("settings").updateOne(
    { _id: "profitRates" },
    { $set: { rates: config.rates, enabled: config.enabled, updatedAt, updatedBy } },
    { upsert: true },
  );
  return { updatedAt };
}
