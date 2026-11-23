import { useState } from "react";

export type Theme = "light" | "dark";

/** 밝은·어두운 화면 전환. 첫 값은 index.html 인라인 스크립트가 지정(저장값, 없으면 OS 설정). */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === "dark" ? "dark" : "light",
  );
  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("ae-theme", next);
    } catch {
      /* 저장 불가 브라우저는 이번 방문에만 적용 */
    }
    setTheme(next);
  };
  return [theme, toggle];
}
