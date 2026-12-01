import { Headset, ShieldCheck, Zap } from "lucide-react";
import { auth } from "@/auth";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { guardPartnerAccess } from "@/lib/auth/guard";
import { getInstallmentConfig } from "@/lib/db/profit-rates";
import { getMaxEnabledMonth } from "@/lib/pricing/profit-rates";
import { InstallmentCalculator } from "./installment-calculator";
import { CalculatorHeroArt } from "./calculator-hero-art";

export const metadata = { title: "คำนวณผ่อนมือถือ" };

export default async function PartnerCalculatorPage({
  searchParams,
}: {
  searchParams: Promise<{ price?: string; deviceType?: string }>;
}) {
  // ตรวจสิทธิ์ซ้ำก่อนอ่านฐานข้อมูล (เหตุผลเดียวกับ /partner/products — กันข้อมูลติดไปกับ RSC payload)
  const guard = await guardPartnerAccess();
  if (!guard.allowed) return null;

  const [session, params, installmentConfig] = await Promise.all([
    auth(),
    searchParams,
    getInstallmentConfig(),
  ]);
  const maxMonth = getMaxEnabledMonth(installmentConfig.enabled);
  const trustItems = [
    {
      icon: ShieldCheck,
      title: "ปลอดภัย มั่นใจได้",
      detail: "ข้อมูลลูกค้าปลอดภัย 100% ตามมาตรฐานบริษัท",
    },
    {
      icon: Zap,
      title: "อนุมัติไว ผ่อนสบาย",
      detail: `รู้ผลอนุมัติไว ผ่อนสบาย ๆ นานสูงสุด ${maxMonth} เดือน`,
    },
    {
      icon: Headset,
      title: "ดูแลทุกขั้นตอน",
      detail: "ทีมงานช่วยให้คำแนะนำตลอดการผ่อนชำระ",
    },
  ] as const;
  const rawPrice = params.price?.trim().replace(/,/g, "") ?? "";
  const parsedPrice = Number(rawPrice);
  const initialPrice =
    rawPrice !== "" && Number.isFinite(parsedPrice) && parsedPrice > 0
      ? String(parsedPrice)
      : "";
  const initialDeviceType = params.deviceType === "used" ? "used" : "new";

  return (
    <>
      {/* ใช้แถบนำทางแบบเดียวกับหน้าแรก (sectionNav) — เมนูใช้งานพิเศษ ("หลังบ้าน") จึงย้ายไปอยู่ใน
          แฮมเบอร์เกอร์แทนการโผล่บนแถบ เหมือนหน้าแรกทุกประการ ส่ง isActivePartner ด้วยตามที่ผู้ใช้
          ต้องการให้ปุ่ม "คำนวณผ่อนมือถือ" โผล่บนแถบแม้อยู่หน้านี้อยู่แล้ว (ผ่าน guardPartnerAccess
          มาแล้ว จึงเป็น true เสมอ ไม่ต้องคำนวณจริงเหมือนหน้าแรก) */}
      <SiteHeader
        signedIn
        email={session?.user?.email}
        role={session?.user?.role}
        isActivePartner
        sectionNav
      />

      <main className="surface-tint min-h-svh">
        <div className="mx-auto w-full max-w-[1180px] px-6 py-12 lg:px-8 lg:py-16">
          <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
            <div>
              <h1 className="text-h2 font-bold leading-[1.32]">
                <span className="text-brand">คำนวณ</span>ผ่อนมือถือ
              </h1>
              <p className="mt-4 max-w-[52ch] text-lead text-ink-80">
                ใส่ราคาเครื่องและเงินดาวน์ เพื่อดูยอดผ่อนต่อเดือนคร่าว ๆ
                สำหรับแนะนำลูกค้าให้กับร้าน
              </p>
            </div>

            <div className="order-first flex justify-center lg:order-last lg:justify-end">
              <CalculatorHeroArt />
            </div>
          </div>

          <div className="mt-10 print:mt-0">
            <InstallmentCalculator
              initialPrice={initialPrice}
              initialDeviceType={initialDeviceType}
              installmentConfig={installmentConfig}
            />
          </div>

          <ul className="mt-10 grid gap-y-5 rounded-card bg-canvas p-6 shadow-soft ring-1 ring-hairline/70 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-0 sm:p-8 print:hidden">
            {trustItems.map(({ icon: Icon, title, detail }, index) => (
              <li
                key={title}
                className={`flex items-start gap-4 ${
                  index > 0 ? "sm:border-l sm:border-hairline sm:pl-6" : ""
                }`}
              >
                <span
                  aria-hidden
                  className="flex size-11 shrink-0 items-center justify-center rounded-full bg-pearl text-ink"
                >
                  <Icon className="size-5" strokeWidth={1.9} />
                </span>
                <span className="min-w-0">
                  <span className="block text-body font-semibold text-ink">{title}</span>
                  <span className="mt-0.5 block text-caption leading-[1.6] text-ink-48">
                    {detail}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </main>

      <SiteFooter />
    </>
  );
}
