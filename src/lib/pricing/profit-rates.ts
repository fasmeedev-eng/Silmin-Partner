import { z } from "zod";

/**
 * นิยามและกติกาของ "% กำไร" และ "งวดผ่อนที่เปิดใช้งาน" สำหรับเครื่องคำนวณผ่อนมือถือ
 * โมดูลข้อมูลล้วน import แค่ zod เท่านั้น
 *
 * **ห้าม import อะไรที่แตะ MongoDB หรือ Drive เข้ามาในไฟล์นี้เด็ดขาด** เพราะ client component
 * ทั้งหน้าคำนวณผ่อนฝั่งพาร์ทเนอร์และหน้าตั้งค่าฝั่งแอดมินใช้ไฟล์นี้ร่วมกัน
 */

export type DeviceType = "new" | "used";

export const INSTALLMENT_MONTHS = [3, 6, 10, 12, 15, 18] as const;
export type InstallmentMonth = (typeof INSTALLMENT_MONTHS)[number];

export type ProfitRatesByMonth = Record<InstallmentMonth, number>;
export type EnabledMonthsByMonth = Record<InstallmentMonth, boolean>;

export interface ProfitRatesConfig {
  new: ProfitRatesByMonth;
  used: ProfitRatesByMonth;
}

export interface EnabledMonthsConfig {
  new: EnabledMonthsByMonth;
  used: EnabledMonthsByMonth;
}

export interface InstallmentConfig {
  rates: ProfitRatesConfig;
  enabled: EnabledMonthsConfig;
}

export const DEVICE_TYPE_LABELS: Record<DeviceType, string> = {
  new: "มือ 1",
  used: "มือ 2",
};

/** ค่าเริ่มต้นของ % กำไรรวมทั้งสัญญา แยกตามประเภทเครื่องและจำนวนงวด */
export const DEFAULT_PROFIT_RATES: ProfitRatesConfig = {
  new: {
    3: 50,
    6: 70,
    10: 80,
    12: 90,
    15: 100,
    18: 110,
  },
  used: {
    3: 60,
    6: 75,
    10: 85,
    12: 95,
    15: 105,
    18: 115,
  },
};

/** ค่าเริ่มต้นของงวดผ่อนที่เปิดใช้งาน — เปิดครบทุกงวด */
export const DEFAULT_ENABLED_MONTHS: EnabledMonthsConfig = {
  new: {
    3: true,
    6: true,
    10: true,
    12: true,
    15: true,
    18: true,
  },
  used: {
    3: true,
    6: true,
    10: true,
    12: true,
    15: true,
    18: true,
  },
};

export const DEFAULT_INSTALLMENT_CONFIG: InstallmentConfig = {
  rates: DEFAULT_PROFIT_RATES,
  enabled: DEFAULT_ENABLED_MONTHS,
};

/** ขอบเขตความสมเหตุสมผลเพื่อกันค่าพิมพ์พลาดจนหลุดหน่วย */
export const MAX_PROFIT_RATE_PERCENT = 1000;

function toNumberOrUndefined(value: unknown): unknown {
  if (typeof value === "number") return value;
  if (typeof value !== "string") return value;
  const cleaned = value.trim().replace(/,/g, "");
  return cleaned === "" ? undefined : Number(cleaned);
}

const rateFieldSchema = z.preprocess(
  toNumberOrUndefined,
  z
    .number({ error: "กรอกเป็นตัวเลข" })
    .refine((n) => Number.isFinite(n), { error: "กรอกเป็นตัวเลข" })
    .min(0, { error: "ต้องไม่ติดลบ" })
    .max(MAX_PROFIT_RATE_PERCENT, {
      error: `ต้องไม่เกิน ${MAX_PROFIT_RATE_PERCENT.toLocaleString("en-US")}%`,
    })
    .transform((n) => Math.round(n * 100) / 100),
);

const monthRateMapSchema = z
  .object({
    "3": rateFieldSchema,
    "6": rateFieldSchema,
    "10": rateFieldSchema,
    "12": rateFieldSchema,
    "15": rateFieldSchema,
    "18": rateFieldSchema,
  })
  .transform(
    (obj): ProfitRatesByMonth => ({
      3: obj["3"],
      6: obj["6"],
      10: obj["10"],
      12: obj["12"],
      15: obj["15"],
      18: obj["18"],
    }),
  );

const monthEnabledMapSchema = z
  .object({
    "3": z.boolean(),
    "6": z.boolean(),
    "10": z.boolean(),
    "12": z.boolean(),
    "15": z.boolean(),
    "18": z.boolean(),
  })
  .transform(
    (obj): EnabledMonthsByMonth => ({
      3: obj["3"],
      6: obj["6"],
      10: obj["10"],
      12: obj["12"],
      15: obj["15"],
      18: obj["18"],
    }),
  );

export const installmentConfigInputSchema = z
  .object({
    rates: z.object({
      new: monthRateMapSchema,
      used: monthRateMapSchema,
    }),
    enabled: z.object({
      new: monthEnabledMapSchema,
      used: monthEnabledMapSchema,
    }),
  })
  .superRefine((value, ctx) => {
    for (const deviceType of ["new", "used"] as const) {
      const hasAny = INSTALLMENT_MONTHS.some((month) => value.enabled[deviceType][month]);
      if (!hasAny) {
        ctx.addIssue({
          code: "custom",
          path: ["enabled", deviceType],
          message: `เครื่อง${DEVICE_TYPE_LABELS[deviceType]}ต้องเปิดใช้งานอย่างน้อย 1 งวดผ่อน`,
        });
      }
    }
  });

/** แปลง ZodError เป็นแผนที่ path (เช่น "rates.new.3" หรือ "enabled.new") → ข้อความไทย */
export function profitRateFieldErrors(error: z.ZodError): Record<string, string> {
  const map: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    map[key] ??= issue.message;
  }
  return map;
}

/**
 * เติมค่าเริ่มต้นให้ครบทุกงวดและทุกประเภทเครื่องเสมอ — กันข้อมูลเก่าที่ยังไม่เคยมี 18 งวด
 * หรือเอกสารที่แก้ด้วยมือ ทำให้เครื่องคำนวณพังหรือได้ค่า NaN
 */
export function normalizeProfitRates(raw: unknown): ProfitRatesConfig {
  const source = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};

  const readGroup = (deviceType: DeviceType): ProfitRatesByMonth => {
    const groupRaw =
      typeof source[deviceType] === "object" && source[deviceType] !== null
        ? (source[deviceType] as Record<string, unknown>)
        : {};
    const defaults = DEFAULT_PROFIT_RATES[deviceType];
    const result = { ...defaults };

    for (const month of INSTALLMENT_MONTHS) {
      const candidate = groupRaw[String(month)];
      if (
        typeof candidate === "number" &&
        Number.isFinite(candidate) &&
        candidate >= 0 &&
        candidate <= MAX_PROFIT_RATE_PERCENT
      ) {
        result[month] = Math.round(candidate * 100) / 100;
      }
    }
    return result;
  };

  return {
    new: readGroup("new"),
    used: readGroup("used"),
  };
}

/**
 * เติมค่าเปิด/ปิดของงวดผ่อนให้ครบทุกงวด — ถ้าเอกสารเก่าในฐานข้อมูลยังไม่มีฟิลด์ enabled
 * หรือยังไม่มีงวดใหม่ (เช่น 18 งวด) จะถือว่าเปิดใช้งานเป็นค่าเริ่มต้น
 * และกันกรณีทุกงวดถูกปิดหมดในฐานข้อมูลด้วยมือ
 */
export function normalizeEnabledMonths(raw: unknown): EnabledMonthsConfig {
  const source = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};

  const readGroup = (deviceType: DeviceType): EnabledMonthsByMonth => {
    const groupRaw =
      typeof source[deviceType] === "object" && source[deviceType] !== null
        ? (source[deviceType] as Record<string, unknown>)
        : {};
    const defaults = DEFAULT_ENABLED_MONTHS[deviceType];
    const result = { ...defaults };

    for (const month of INSTALLMENT_MONTHS) {
      const candidate = groupRaw[String(month)];
      if (typeof candidate === "boolean") {
        result[month] = candidate;
      }
    }

    const hasAny = INSTALLMENT_MONTHS.some((month) => result[month]);
    return hasAny ? result : { ...defaults };
  };

  return {
    new: readGroup("new"),
    used: readGroup("used"),
  };
}

/** คืนงวดผ่อนที่เปิดใช้งานสำหรับประเภทเครื่องที่เลือก (เรียงจากน้อยไปมาก) */
export function getActiveMonths(
  enabled: EnabledMonthsConfig,
  deviceType: DeviceType,
): InstallmentMonth[] {
  return INSTALLMENT_MONTHS.filter((month) => enabled[deviceType]?.[month] !== false);
}

/** คืนจำนวนงวดสูงสุดที่เปิดใช้งานอยู่ในระบบ (ใช้แสดงข้อความหน้าคำนวณผ่อน) */
export function getMaxEnabledMonth(enabled: EnabledMonthsConfig): InstallmentMonth {
  const active = INSTALLMENT_MONTHS.filter(
    (month) => enabled.new[month] || enabled.used[month],
  );
  return active[active.length - 1] ?? INSTALLMENT_MONTHS[INSTALLMENT_MONTHS.length - 1];
}

export interface InstallmentResult {
  financedAmount: number;
  profitRatePercent: number;
  profitAmount: number;
  totalInstallment: number;
  monthlyPayment: number;
}

/**
 * ปัดค่างวดต่อเดือนเป็นหลัก 10:
 * เศษหลักหน่วยตั้งแต่ 5 ขึ้นไป (>= 5) ปัดขึ้น, น้อยกว่า 5 (< 5) ปัดลง
 */
export function roundToNearestTen(value: number): number {
  if (value <= 0) return 0;
  const remainder = value % 10;
  const base = value - remainder;
  return remainder >= 5 - 1e-9 ? base + 10 : base;
}

/**
 * สูตรคำนวณผ่อนมือถือกลาง — ใช้ร่วมกันทั้งหน้าคำนวณฝั่งพาร์ทเนอร์และตารางตัวอย่างฝั่งแอดมิน
 * เพื่อให้ตัวเลขที่แอดมินเห็นตอนปรับ % ตรงกับที่ร้านพาร์ทเนอร์เห็น 100%
 */
export function calculateInstallment({
  salePrice,
  downPayment,
  deviceType,
  months,
  profitRates = DEFAULT_PROFIT_RATES,
}: {
  salePrice: number;
  downPayment: number;
  deviceType: DeviceType;
  months: InstallmentMonth;
  profitRates?: ProfitRatesConfig;
}): InstallmentResult {
  const financedAmount = Math.max(salePrice - downPayment, 0);
  const profitRatePercent = profitRates[deviceType]?.[months] ?? 0;
  const profitAmount = financedAmount * (profitRatePercent / 100);
  const totalInstallment = financedAmount + profitAmount;
  const rawMonthlyPayment = months > 0 ? totalInstallment / months : 0;
  const monthlyPayment = roundToNearestTen(rawMonthlyPayment);

  return { financedAmount, profitRatePercent, profitAmount, totalInstallment, monthlyPayment };
}

const percentFormatter = new Intl.NumberFormat("th-TH", {
  maximumFractionDigits: 2,
});

export function formatPercent(value: number): string {
  return percentFormatter.format(value);
}
