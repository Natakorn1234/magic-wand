import Link from "next/link";

export default function NotFound() {
  return (
    <main className="missing">
      <h1>ไม่พบห้องนี้</h1>
      <p>ลิงก์อาจไม่ครบ ลองสแกน QR บนจอคอมอีกครั้ง</p>
      <Link className="button" href="/">
        กลับหน้าแรก
      </Link>
    </main>
  );
}
