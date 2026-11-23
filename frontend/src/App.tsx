import { ControlLog } from "./features/ControlLog";
import { PortCallsPage } from "./features/PortCallsPage";
import { Navigate, Route, Routes } from "react-router-dom";
import { Login } from "./auth/Login";
import { RequireAuth } from "./auth/RequireAuth";
import { AppLayout } from "./components/AppLayout";
import { Dashboard } from "./features/Dashboard";
import { EventsHistory } from "./features/EventsHistory";
import { SettingsManage } from "./features/SettingsManage";
import { SmsRecipientsManage } from "./features/SmsRecipientsManage";
import { VesselsManage } from "./features/VesselsManage";
import { Statistics } from "./features/Statistics";
import { Report } from "./features/Report";
import { TwinDemo } from "./features/TwinDemo";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/demo" element={<TwinDemo />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/stats" element={<Statistics />} />
          <Route path="/report" element={<Report />} />
          <Route path="/log" element={<ControlLog />} />
          <Route path="/calls" element={<PortCallsPage />} />
          <Route path="/events" element={<EventsHistory />} />
          <Route path="/recipients" element={<SmsRecipientsManage />} />
          <Route path="/settings" element={<SettingsManage />} />
          <Route path="/vessels" element={<VesselsManage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
