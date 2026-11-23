import { useNavigate } from "react-router-dom";
import { BerthToggle, Shell, SideNav, ThemeButton } from "../components/Shell";
import { DigitalTwin } from "../twin/DigitalTwin";
import { useDemoLive } from "../twin/demo";

/** 공개 시연용 라우트(/demo): 백엔드·로그인 없이 시뮬레이션 데이터로 동작. 화면 틀은 관제 화면과 같음. */
export function TwinDemo() {
  const live = useDemoLive();
  const navigate = useNavigate();
  const select = (vesselId: string) => navigate(`/demo?vessel=${encodeURIComponent(vesselId)}`);
  return (
    <Shell
      home="/demo"
      toggle={<BerthToggle vessels={live.vessels} lines={live.lines} onSelect={select} />}
      tools={
        <>
          <span className="chip-demo">시연 모드</span>
          <ThemeButton />
        </>
      }
      side={
        <SideNav
          home="/demo"
          vessels={live.vessels}
          lines={live.lines}
          bollards={live.bollards}
          liveReadings={live.liveReadings}
          onSelect={select}
          onSelectLine={(vesselId, lineId) =>
            navigate(`/demo?vessel=${encodeURIComponent(vesselId)}&line=${encodeURIComponent(lineId)}`)
          }
          onOpenVessel={(vesselId) => navigate(`/demo?vessel=${encodeURIComponent(vesselId)}&detail=1`)}
        />
      }
    >
      <DigitalTwin live={live} demo />
    </Shell>
  );
}
