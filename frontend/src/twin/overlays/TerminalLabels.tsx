import { Html } from "@react-three/drei";
import { BOLLARD_Z, QUAY_TOP, type QuaySection } from "../layout";

/** 부두 구간 이름(신선대부두·감만부두 등): 구간 왼쪽 끝 안벽 위에 표시. 구간이 하나면 생략. */
export function TerminalLabels({ sections }: { sections: QuaySection[] }) {
  if (sections.length < 2) return null;
  return (
    <>
      {sections.map((s) => (
        <Html key={s.key} position={[s.xMin, QUAY_TOP + 2, BOLLARD_Z - 24]} zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
          <div className="twin-sec">{s.name}</div>
        </Html>
      ))}
    </>
  );
}
