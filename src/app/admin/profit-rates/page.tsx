import { AccessDenied } from "@/components/access-denied";
import { guardRole } from "@/lib/auth/guard";
import { getProfitRatesSettings } from "@/lib/db/profit-rates";
import { ProfitRatesForm } from "./profit-rates-form";

export const metadata = { title: "จัดการ % กำไร" };

/**
 * หน้าตั้งค่า % กำไรสำหรับหน้าคำนวณผ่อนมือถือ
 *
 * admin เท่านั้น — ตัวเลขนี้กำหนดค่างวดที่พาร์ทเนอร์ใช้เสนอราคาให้ลูกค้าโดยตรง
 * จึงอยู่ระดับเดียวกับ /admin/pricing/* และ /admin/permissions
 */
export default async function AdminProfitRatesPage() {
  const guard = await guardRole(["admin"]);
  if (!guard.allowed) {
    if (guard.reason === "unauthenticated") return null;
    return <AccessDenied reason={guard.reason} role={guard.role} email={guard.email} />;
  }

  const settings = await getProfitRatesSettings();

  return (
    <main className="mx-auto w-full max-w-[1180px] px-6 py-10 lg:px-8 lg:py-12">
      <p className="text-caption text-ink-48">ระบบหลังบ้าน</p>
      <h1 className="mt-1 text-h3 font-bold leading-[1.32] sm:text-h2">จัดการ % กำไร</h1>

      <p className="mt-5 max-w-[66ch] text-lead text-ink-80">
        ปรับเปอร์เซ็นต์กำไรและเลือกเปิด–ปิดงวดผ่อน (3–18 งวด) แยกตามประเภทเครื่องได้อย่างอิสระ
        เมื่อกดบันทึกจะมีผลทันทีกับพาร์ทเนอร์ทุกคน
      </p>

      <ProfitRatesForm
        initial={{ rates: settings.rates, enabled: settings.enabled }}
        updatedAt={settings.updatedAt}
        updatedBy={settings.updatedBy}
      />

      <p className="mt-8 max-w-[70ch] rounded-input bg-pearl p-4 text-fine leading-[1.8] text-ink-48 ring-1 ring-hairline ring-inset">
        สูตรคำนวณ: ยอดผ่อนรวม = ยอดจัดไฟแนนซ์ + (ยอดจัดไฟแนนซ์ × % กำไร) แล้วหารตามจำนวนงวดพร้อมปัดเศษหลัก 10 ·
        ทุกการแก้ไขถูกบันทึกไว้ในประวัติที่หน้าผู้ใช้และบทบาท
      </p>
    </main>
  );
}
