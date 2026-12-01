"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Calculator,
  CircleAlert,
  CircleCheck,
  RotateCcw,
  Smartphone,
  Sparkles,
  Undo2,
} from "lucide-react";
import { controlBase, controlError } from "@/components/ui/form-fields";
import {
  DEFAULT_ENABLED_MONTHS,
  DEFAULT_PROFIT_RATES,
  DEVICE_TYPE_LABELS,
  INSTALLMENT_MONTHS,
  calculateInstallment,
  formatPercent,
  installmentConfigInputSchema,
  profitRateFieldErrors,
  type DeviceType,
  type EnabledMonthsConfig,
  type InstallmentConfig,
  type InstallmentMonth,
  type ProfitRatesConfig,
} from "@/lib/pricing/profit-rates";
import { saveProfitRatesAction } from "./actions";

type RateStrings = Record<DeviceType, Record<InstallmentMonth, string>>;

const DEVICE_TYPES: readonly DeviceType[] = ["new", "used"];

const baht = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });

const thaiDateTime = new Intl.DateTimeFormat("th-TH", {
  day: "numeric",
  month: "short",
  year: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Bangkok",
});

function toStringMap(config: ProfitRatesConfig): RateStrings {
  const build = (deviceType: DeviceType) =>
    Object.fromEntries(
      INSTALLMENT_MONTHS.map((m) => [m, String(config[deviceType][m])]),
    ) as Record<InstallmentMonth, string>;

  return {
    new: build("new"),
    used: build("used"),
  };
}

function cloneEnabled(config: EnabledMonthsConfig): EnabledMonthsConfig {
  return {
    new: { ...config.new },
    used: { ...config.used },
  };
}

function toNumericConfigOrFallback(
  draft: RateStrings,
  fallback: ProfitRatesConfig,
): ProfitRatesConfig {
  const build = (deviceType: DeviceType) =>
    Object.fromEntries(
      INSTALLMENT_MONTHS.map((m) => {
        const raw = draft[deviceType][m].trim().replace(/,/g, "");
        const n = raw === "" ? NaN : Number(raw);
        return [m, Number.isFinite(n) && n >= 0 ? n : fallback[deviceType][m]];
      }),
    ) as Record<InstallmentMonth, number>;

  return {
    new: build("new"),
    used: build("used"),
  };
}

export function ProfitRatesForm({
  initial,
  updatedAt: initialUpdatedAt,
  updatedBy: initialUpdatedBy,
}: {
  initial: InstallmentConfig;
  updatedAt?: string;
  updatedBy?: string;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState<InstallmentConfig>(initial);
  const [values, setValues] = useState<RateStrings>(() => toStringMap(initial.rates));
  const [enabled, setEnabled] = useState<EnabledMonthsConfig>(() => cloneEnabled(initial.enabled));
  const [sampleFinanced, setSampleFinanced] = useState("10000");

  const [fieldErrs, setFieldErrs] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [done, setDone] = useState(false);
  const [meta, setMeta] = useState({ updatedAt: initialUpdatedAt, updatedBy: initialUpdatedBy });
  const [pending, start] = useTransition();

  const isRateDirty = (deviceType: DeviceType, month: InstallmentMonth): boolean => {
    const raw = values[deviceType][month].trim().replace(/,/g, "");
    if (raw === "") return true;
    const num = Number(raw);
    if (!Number.isFinite(num)) return true;
    return Math.round(num * 100) / 100 !== saved.rates[deviceType][month];
  };

  const isToggleDirty = (deviceType: DeviceType, month: InstallmentMonth): boolean =>
    enabled[deviceType][month] !== saved.enabled[deviceType][month];

  const dirty = DEVICE_TYPES.some((deviceType) =>
    INSTALLMENT_MONTHS.some(
      (month) => isRateDirty(deviceType, month) || isToggleDirty(deviceType, month),
    ),
  );

  const isDefault = DEVICE_TYPES.every((deviceType) =>
    INSTALLMENT_MONTHS.every((month) => {
      const raw = values[deviceType][month].trim().replace(/,/g, "");
      const num = Number(raw);
      return (
        raw !== "" &&
        Number.isFinite(num) &&
        num === DEFAULT_PROFIT_RATES[deviceType][month] &&
        enabled[deviceType][month] === DEFAULT_ENABLED_MONTHS[deviceType][month]
      );
    }),
  );

  const updateCell = (deviceType: DeviceType, month: InstallmentMonth, nextVal: string) => {
    setDone(false);
    setFormError(undefined);
    setValues((prev) => ({
      ...prev,
      [deviceType]: {
        ...prev[deviceType],
        [month]: nextVal,
      },
    }));
    const key = `rates.${deviceType}.${month}`;
    if (fieldErrs[key]) {
      setFieldErrs((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    }
  };

  const toggleMonth = (deviceType: DeviceType, month: InstallmentMonth) => {
    setDone(false);
    setFormError(undefined);
    setEnabled((prev) => ({
      ...prev,
      [deviceType]: {
        ...prev[deviceType],
        [month]: !prev[deviceType][month],
      },
    }));
    const key = `enabled.${deviceType}`;
    if (fieldErrs[key]) {
      setFieldErrs((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    }
  };

  const handleRevert = () => {
    setValues(toStringMap(saved.rates));
    setEnabled(cloneEnabled(saved.enabled));
    setFieldErrs({});
    setFormError(undefined);
    setDone(false);
  };

  const handleResetDefaults = () => {
    setValues(toStringMap(DEFAULT_PROFIT_RATES));
    setEnabled(cloneEnabled(DEFAULT_ENABLED_MONTHS));
    setFieldErrs({});
    setFormError(undefined);
    setDone(false);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(undefined);
    setDone(false);

    const parsed = installmentConfigInputSchema.safeParse({
      rates: values,
      enabled,
    });
    if (!parsed.success) {
      setFieldErrs(profitRateFieldErrors(parsed.error));
      setFormError("กรุณาตรวจสอบตัวเลข % กำไรและการเปิดใช้งานงวดผ่อนให้ถูกต้อง");
      return;
    }

    setFieldErrs({});
    start(async () => {
      const result = await saveProfitRatesAction(parsed.data);
      if (!result.ok) {
        if (result.errors) setFieldErrs(result.errors);
        setFormError(result.message ?? "บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
        return;
      }
      if (result.config) {
        setSaved(result.config);
        setValues(toStringMap(result.config.rates));
        setEnabled(cloneEnabled(result.config.enabled));
      }
      if (result.updatedAt || result.updatedBy) {
        setMeta({
          updatedAt: result.updatedAt ?? meta.updatedAt,
          updatedBy: result.updatedBy ?? meta.updatedBy,
        });
      }
      setDone(true);
      router.refresh();
    });
  };

  const previewRates = toNumericConfigOrFallback(values, saved.rates);
  const sampleAmount = Math.max(Number(sampleFinanced.replace(/,/g, "")) || 0, 0);

  return (
    <form onSubmit={handleSubmit} className="mt-8 space-y-6" noValidate>
      {formError ? (
        <p
          role="alert"
          className="flex items-start gap-2.5 rounded-input bg-danger/[0.06] p-4 text-caption text-danger-ink ring-1 ring-danger/25 ring-inset"
        >
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" strokeWidth={2.25} />
          {formError}
        </p>
      ) : null}

      {done && !dirty ? (
        <p
          role="status"
          className="flex items-center gap-2.5 rounded-input bg-canvas p-4 text-caption font-medium text-ink shadow-soft ring-1 ring-hairline/70"
        >
          <CircleCheck aria-hidden className="size-[18px] shrink-0 text-brand" />
          บันทึกการตั้งค่าเรียบร้อยแล้ว มีผลกับหน้าคำนวณผ่อนมือถือของพาร์ทเนอร์ทันที
        </p>
      ) : null}

      {/* ── การ์ดปรับ % กำไร และ เปิด–ปิด งวดผ่อน (มือ 1 และ มือ 2) ─────────── */}
      <div className="grid gap-6 lg:grid-cols-2">
        {DEVICE_TYPES.map((deviceType) => {
          const Icon = deviceType === "new" ? Sparkles : Smartphone;
          const title = deviceType === "new" ? "เครื่องมือ 1" : "เครื่องมือ 2";
          const subtitle =
            deviceType === "new"
              ? "เปิด–ปิดงวดผ่อนและกำหนด % กำไรสำหรับเครื่องใหม่"
              : "เปิด–ปิดงวดผ่อนและกำหนด % กำไรสำหรับเครื่องมือสอง";
          const activeCount = INSTALLMENT_MONTHS.filter((m) => enabled[deviceType][m]).length;
          const groupError = fieldErrs[`enabled.${deviceType}`];

          return (
            <section
              key={deviceType}
              className="rounded-card bg-canvas p-6 shadow-soft ring-1 ring-hairline/70 sm:p-7"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden
                    className={`flex size-10 shrink-0 items-center justify-center rounded-input ${
                      deviceType === "new"
                        ? "bg-gold text-[#0a0a0a]"
                        : "bg-pearl text-ink ring-1 ring-hairline ring-inset"
                    }`}
                  >
                    <Icon className="size-[18px]" strokeWidth={2} />
                  </span>
                  <div>
                    <h2 className="text-body font-semibold text-ink">{title}</h2>
                    <p className="text-fine text-ink-48">{subtitle}</p>
                  </div>
                </div>

                <span
                  className={`inline-flex min-h-[28px] shrink-0 items-center rounded-full px-3 text-fine font-semibold tabular-nums ${
                    activeCount === 0
                      ? "bg-danger/10 text-danger-ink ring-1 ring-danger/25 ring-inset"
                      : "bg-pearl text-ink-80 ring-1 ring-hairline ring-inset"
                  }`}
                >
                  เปิดอยู่ {activeCount}/{INSTALLMENT_MONTHS.length} งวด
                </span>
              </div>

              {groupError ? (
                <p
                  role="alert"
                  className="mt-4 flex items-start gap-2 rounded-input bg-danger/[0.06] p-3.5 text-caption text-danger-ink ring-1 ring-danger/25 ring-inset"
                >
                  <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" strokeWidth={2.25} />
                  {groupError}
                </p>
              ) : null}

              <div className="mt-6 space-y-3.5">
                {INSTALLMENT_MONTHS.map((month) => {
                  const id = `rate-${deviceType}-${month}`;
                  const errKey = `rates.${deviceType}.${month}`;
                  const error = fieldErrs[errKey];
                  const isOn = enabled[deviceType][month];
                  const rateChanged = isRateDirty(deviceType, month);
                  const toggleChanged = isToggleDirty(deviceType, month);
                  const savedRate = saved.rates[deviceType][month];

                  return (
                    <div
                      key={month}
                      className={`rounded-input px-3.5 py-2.5 ring-1 ring-inset transition-colors ${
                        isOn
                          ? "bg-canvas ring-hairline/70"
                          : "bg-pearl/70 ring-hairline/50"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isOn}
                            aria-label={`${isOn ? "ปิด" : "เปิด"}งวดผ่อน ${month} งวด สำหรับเครื่อง${DEVICE_TYPE_LABELS[deviceType]}`}
                            onClick={() => toggleMonth(deviceType, month)}
                            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-btn px-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                          >
                            <span
                              aria-hidden
                              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                                isOn ? "bg-nav" : "bg-hairline"
                              }`}
                            >
                              <span
                                className={`inline-block size-4 rounded-full bg-white shadow-sm transition-transform ${
                                  isOn ? "translate-x-6" : "translate-x-1"
                                }`}
                              />
                            </span>
                            <span
                              className={`w-7 text-left text-fine font-semibold ${
                                isOn ? "text-ink" : "text-ink-48"
                              }`}
                            >
                              {isOn ? "เปิด" : "ปิด"}
                            </span>
                          </button>

                          <div className="min-w-0">
                            <label
                              htmlFor={id}
                              className={`block text-caption font-semibold ${
                                isOn ? "text-ink" : "text-ink-48 line-through"
                              }`}
                            >
                              ผ่อน {month} งวด
                            </label>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                              {!isOn ? (
                                <span className="text-fine text-ink-48">ไม่แสดงในหน้าคำนวณ</span>
                              ) : null}
                              {rateChanged ? (
                                <span className="inline-flex min-h-[20px] items-center rounded-full bg-gold px-2 text-fine font-semibold text-[#0a0a0a]">
                                  เดิม {formatPercent(savedRate)}%
                                </span>
                              ) : null}
                              {toggleChanged ? (
                                <span className="inline-flex min-h-[20px] items-center rounded-full bg-gold px-2 text-fine font-semibold text-[#0a0a0a]">
                                  {isOn ? "เปิดใหม่" : "จะปิดงวดนี้"}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div className={`relative w-32 shrink-0 sm:w-36 ${isOn ? "" : "opacity-60"}`}>
                          <input
                            id={id}
                            type="text"
                            inputMode="decimal"
                            value={values[deviceType][month]}
                            onChange={(e) => updateCell(deviceType, month, e.target.value)}
                            aria-invalid={error ? true : undefined}
                            aria-describedby={error ? `${id}-error` : undefined}
                            placeholder={String(DEFAULT_PROFIT_RATES[deviceType][month])}
                            className={`${controlBase} pr-10 text-right font-semibold tabular-nums ${
                              error ? controlError : ""
                            }`}
                          />
                          <span
                            aria-hidden
                            className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-caption font-medium text-ink-48"
                          >
                            %
                          </span>
                        </div>
                      </div>

                      {error ? (
                        <p
                          id={`${id}-error`}
                          role="alert"
                          className="mt-1.5 flex items-center justify-end gap-1.5 text-fine text-danger-ink"
                        >
                          <CircleAlert aria-hidden className="size-3.5 shrink-0" strokeWidth={2.25} />
                          {error}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* ── แถบปุ่มบันทึก ────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending || !dirty}
          className="inline-flex min-h-[56px] items-center justify-center rounded-btn bg-nav px-8 text-body font-semibold text-white shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift disabled:pointer-events-none disabled:opacity-50 motion-reduce:hover:translate-y-0"
        >
          {pending ? "กำลังบันทึก…" : dirty ? "บันทึกการตั้งค่า" : "ยังไม่มีการเปลี่ยนแปลง"}
        </button>

        {dirty ? (
          <button
            type="button"
            disabled={pending}
            onClick={handleRevert}
            className="inline-flex min-h-[56px] items-center gap-2 rounded-btn bg-canvas px-6 text-body font-medium text-ink ring-1 ring-hairline ring-inset transition-colors hover:bg-pearl disabled:opacity-50"
          >
            <Undo2 aria-hidden className="size-4" />
            ยกเลิกการแก้ไข
          </button>
        ) : null}

        <button
          type="button"
          disabled={pending || isDefault}
          onClick={handleResetDefaults}
          className="inline-flex min-h-[56px] items-center gap-2 rounded-btn bg-canvas px-6 text-body font-medium text-ink-80 ring-1 ring-hairline ring-inset transition-colors hover:bg-pearl hover:text-ink disabled:pointer-events-none disabled:opacity-45 sm:ml-auto"
        >
          <RotateCcw aria-hidden className="size-4" />
          คืนค่าเริ่มต้น
        </button>
      </div>

      {/* ── ตัวอย่างผลคำนวณแบบเรียลไทม์ ─────────────────────────────────── */}
      <section className="overflow-hidden rounded-card bg-nav text-white shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-6 py-5 sm:px-7">
          <div className="flex items-center gap-3">
            <span
              aria-hidden
              className="flex size-10 shrink-0 items-center justify-center rounded-input bg-white/10 text-gold"
            >
              <Calculator className="size-[18px]" strokeWidth={2} />
            </span>
            <div>
              <h2 className="text-body font-semibold">ตัวอย่างค่างวดต่อเดือน (ทดลองคำนวณ)</h2>
              <p className="mt-0.5 text-fine text-white/55">
                ใช้สูตรเดียวกับหน้าคำนวณผ่อนมือถือจริง (รวมการปัดเศษหลัก 10) งวดที่ปิดไว้จะไม่แสดงในหน้าพาร์ทเนอร์
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <label htmlFor="sample-financed" className="text-caption text-white/70">
              ยอดจัดตัวอย่าง
            </label>
            <div className="relative w-36">
              <input
                id="sample-financed"
                type="text"
                inputMode="numeric"
                value={sampleFinanced}
                onChange={(e) => setSampleFinanced(e.target.value)}
                className="min-h-[44px] w-full rounded-input bg-white/10 px-3.5 pr-11 text-right text-caption font-semibold tabular-nums text-white ring-1 ring-white/15 ring-inset placeholder:text-white/35 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-gold"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-fine text-white/55"
              >
                บาท
              </span>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left">
            <thead>
              <tr className="border-b border-white/10 text-fine text-white/55">
                <th scope="col" className="px-6 py-3.5 font-normal sm:px-7">
                  งวดผ่อน
                </th>
                <th scope="col" className="px-4 py-3.5 text-right font-normal">
                  {DEVICE_TYPE_LABELS.new} (% กำไร)
                </th>
                <th scope="col" className="px-4 py-3.5 text-right font-normal">
                  {DEVICE_TYPE_LABELS.new} / เดือน
                </th>
                <th scope="col" className="px-4 py-3.5 text-right font-normal">
                  {DEVICE_TYPE_LABELS.used} (% กำไร)
                </th>
                <th scope="col" className="px-6 py-3.5 text-right font-normal sm:px-7">
                  {DEVICE_TYPE_LABELS.used} / เดือน
                </th>
              </tr>
            </thead>
            <tbody>
              {INSTALLMENT_MONTHS.map((month) => {
                const newOn = enabled.new[month];
                const usedOn = enabled.used[month];
                const newCalc = calculateInstallment({
                  salePrice: sampleAmount,
                  downPayment: 0,
                  deviceType: "new",
                  months: month,
                  profitRates: previewRates,
                });
                const usedCalc = calculateInstallment({
                  salePrice: sampleAmount,
                  downPayment: 0,
                  deviceType: "used",
                  months: month,
                  profitRates: previewRates,
                });

                return (
                  <tr key={month} className="border-t border-white/[0.08]">
                    <th
                      scope="row"
                      className={`px-6 py-4 text-caption font-medium sm:px-7 ${
                        newOn || usedOn ? "text-white" : "text-white/40"
                      }`}
                    >
                      {month} งวด
                    </th>

                    {newOn ? (
                      <>
                        <td className="px-4 py-4 text-right text-caption tabular-nums text-white/70">
                          {formatPercent(previewRates.new[month])}%
                        </td>
                        <td className="px-4 py-4 text-right text-body font-semibold tabular-nums text-gold">
                          {baht.format(newCalc.monthlyPayment)} บาท
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-4 text-right text-caption text-white/30">—</td>
                        <td className="px-4 py-4 text-right text-caption text-white/40">ปิดใช้งาน</td>
                      </>
                    )}

                    {usedOn ? (
                      <>
                        <td className="px-4 py-4 text-right text-caption tabular-nums text-white/70">
                          {formatPercent(previewRates.used[month])}%
                        </td>
                        <td className="px-6 py-4 text-right text-body font-semibold tabular-nums text-gold sm:px-7">
                          {baht.format(usedCalc.monthlyPayment)} บาท
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-4 text-right text-caption text-white/30">—</td>
                        <td className="px-6 py-4 text-right text-caption text-white/40 sm:px-7">
                          ปิดใช้งาน
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {meta.updatedAt ? (
        <p className="text-fine text-ink-48">
          แก้ไขล่าสุดเมื่อ {thaiDateTime.format(new Date(meta.updatedAt))}
          {meta.updatedBy ? ` · โดย ${meta.updatedBy}` : null}
        </p>
      ) : (
        <p className="text-fine text-ink-48">กำลังใช้งานค่าเริ่มต้นของระบบ (ยังไม่เคยแก้ไข)</p>
      )}
    </form>
  );
}
