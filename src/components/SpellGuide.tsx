import type { SpellKind } from "@/lib/spells";

export const SPELLS: Record<SpellKind, { shape: string; effect: string; icon: string }> = {
  circle: { shape: "วงกลม", effect: "ดอกไม้ไฟ", icon: "M16 5a11 11 0 1 0 .01 0" },
  zigzag: { shape: "ซิกแซก", effect: "สายฟ้า", icon: "M6 6h20L6 26h20" },
  triangle: { shape: "สามเหลี่ยม", effect: "ดาว", icon: "M16 5 28 26H4Z" },
};

/** รูปคือสิ่งที่ต้องวาด คำคือสิ่งที่จะได้ */
export function SpellGuide({ active }: { active: SpellKind | null }) {
  return (
    <section className="spells" aria-label="คาถา">
      <p>วาดรูปแล้วหยุดมือ</p>
      <ul>
        {Object.entries(SPELLS).map(([kind, { shape, effect, icon }]) => (
          <li key={kind} data-active={kind === active}>
            <svg viewBox="0 0 32 32" role="img" aria-label={shape}>
              <path d={icon} />
            </svg>
            {effect}
          </li>
        ))}
      </ul>
    </section>
  );
}
