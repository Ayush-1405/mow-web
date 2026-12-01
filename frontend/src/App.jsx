import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { friendlyError } from "./lib/friendlyError";
import { lazyWithRetry } from "./lib/staleChunk";
import { Routes, Route, useNavigate, useParams, Navigate, useLocation } from "react-router-dom";
import { supabase } from "./lib/supabase";
import { t } from "./lib/i18n";
import { showBrowserNotification, subscribeToPush } from "./lib/pushNotifications";
import { routeFor } from "./lib/notificationRoutes";
import NotificationPrompt from "./components/NotificationPrompt.jsx";
import { useForegroundRefresh } from "./lib/useForegroundRefresh";
import ChatNavButton from "./components/ChatNavButton.jsx";
import AppHeader from "./components/AppHeader.jsx";
import { useAppViewport } from "./lib/useAppViewport";
import UpdateBanner from "./components/UpdateBanner.jsx";
import Login from "./screens/Login.jsx";
import ChangePassword from "./screens/ChangePassword.jsx";
import AddPhone from "./screens/AddPhone.jsx";
import DeptShell from "./components/DeptShell.jsx";
import ManagementBadge from "./components/ManagementBadge.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import InteriorProfileGate from "./components/InteriorProfileGate.jsx";
import { useCurrentUserAccess, withPermissions } from "./lib/access.js";
import { DEPARTMENT_ROUTES, buildOrderedDepartments } from "./lib/departmentConfig.js";

// Route-level code splitting: every screen below used to be a static
// top-of-file import, so the very first page load pulled in Retail,
// Interior (18 modules), Reports/Analytics, User Management, Audit Log —
// every department any session might ever visit — into one JS chunk,
// whether or not that session ever opens them. Only Login/ChangePassword
// stay eager (needed before a session even exists, and small). Each
// lazy() call becomes its own chunk, fetched only the first time its route
// actually renders, then cached by the browser/module registry for the
// rest of the session — including its OTHER usage site, for the handful of
// screens (TodayTasks/AssignTask/Bridges/Notifications/UserCreation) that
// are reachable both from a dedicated route and from the legacy view
// switcher lower in this file.
const TodayTasks = lazyWithRetry(() => import("./screens/TodayTasks.jsx"));
const AssignTask = lazyWithRetry(() => import("./screens/AssignTask.jsx"));
// Old Job Order links (?job=ID from notifications, reports, bookmarks) land on
// the one Job Card page; the page itself enforces access through RLS.
function JobOrdersRedirect() {
  const id = new URLSearchParams(window.location.search).get("job");
  return <Navigate to={id ? `/factory-job/${id}` : "/factory/job-cards"} replace />;
}

const Bridges = lazyWithRetry(() => import("./screens/Bridges.jsx"));
const MoodAiChat = lazyWithRetry(() => import("./components/MoodAiChat.jsx"));
const StudioHome = lazyWithRetry(() => import("./screens/studio/StudioHome.jsx"));
const StudioWorkspace = lazyWithRetry(() => import("./screens/studio/StudioWorkspace.jsx"));
const Notifications = lazyWithRetry(() => import("./screens/Notifications.jsx"));
const UserCreation = lazyWithRetry(() => import("./screens/UserCreation.jsx"));
const ManagementDashboard = lazyWithRetry(() => import("./screens/ManagementDashboard.jsx"));
const AuditLog = lazyWithRetry(() => import("./screens/AuditLog.jsx"));
const AdminDepartments = lazyWithRetry(() => import("./screens/AdminDepartments.jsx"));
const DepartmentDashboard = lazyWithRetry(() => import("./screens/DepartmentDashboard.jsx"));
const ManagementControlTower = lazyWithRetry(() => import("./screens/ManagementControlTower.jsx"));
const Reports = lazyWithRetry(() => import("./screens/Reports.jsx"));
const Analytics = lazyWithRetry(() => import("./screens/Analytics.jsx"));
const RetailLeads = lazyWithRetry(() => import("./screens/retail/RetailLeads.jsx"));
const RetailQuotations = lazyWithRetry(() => import("./screens/retail/RetailQuotations.jsx"));
const RetailOrders = lazyWithRetry(() => import("./screens/retail/RetailOrders.jsx"));
const RetailScanQR = lazyWithRetry(() => import("./screens/retail/RetailScanQR.jsx"));
const RetailAddProduct = lazyWithRetry(() => import("./screens/retail/RetailAddProduct.jsx"));
const RetailProductApprovals = lazyWithRetry(() => import("./screens/retail/RetailProductApprovals.jsx"));
const RetailDisplay = lazyWithRetry(() => import("./screens/retail/RetailDisplay.jsx"));
const RetailStoreOps = lazyWithRetry(() => import("./screens/retail/RetailStoreOps.jsx"));
const RetailStock = lazyWithRetry(() => import("./screens/retail/RetailStock.jsx"));
const RetailStockTransfer = lazyWithRetry(() => import("./screens/retail/RetailStockTransfer.jsx"));
const RetailDelivery = lazyWithRetry(() => import("./screens/retail/RetailDelivery.jsx"));
const RetailPacking = lazyWithRetry(() => import("./screens/retail/RetailPacking.jsx"));
const RetailCustomerTimeline = lazyWithRetry(() => import("./screens/retail/RetailCustomerTimeline.jsx"));
const GodownHandovers = lazyWithRetry(() => import("./screens/godown/GodownHandovers.jsx"));
const GodownDashboard = lazyWithRetry(() => import("./screens/godown/GodownDashboard.jsx"));
const GodownStockIntake = lazyWithRetry(() => import("./screens/godown/GodownStockIntake.jsx"));
const GodownStock = lazyWithRetry(() => import("./screens/godown/GodownStock.jsx"));
const GodownMyWorkToday = lazyWithRetry(() => import("./screens/godown/GodownMyWorkToday.jsx"));
const GodownScanQR = lazyWithRetry(() => import("./screens/godown/GodownScanQR.jsx"));
const GodownProductDetail = lazyWithRetry(() => import("./screens/godown/GodownProductDetail.jsx"));
const GodownReports = lazyWithRetry(() => import("./screens/godown/GodownReports.jsx"));
const DispatchQueue = lazyWithRetry(() => import("./screens/dispatch/DispatchQueue.jsx"));
const RetailComplaints = lazyWithRetry(() => import("./screens/retail/RetailComplaints.jsx"));
const RetailTargets = lazyWithRetry(() => import("./screens/retail/RetailTargets.jsx"));
const RetailPerformance = lazyWithRetry(() => import("./screens/retail/RetailPerformance.jsx"));
const RetailDailyUpdate = lazyWithRetry(() => import("./screens/retail/RetailDailyUpdate.jsx"));
const RetailImportLeads = lazyWithRetry(() => import("./screens/retail/RetailImportLeads.jsx"));
const RetailReports = lazyWithRetry(() => import("./screens/retail/RetailReports.jsx"));
const InteriorHeadDashboard = lazyWithRetry(() => import("./screens/interior/InteriorHeadDashboard.jsx"));
const InteriorAttachments = lazyWithRetry(() => import("./screens/interior/InteriorAttachments.jsx"));
const InteriorSiteExecution = lazyWithRetry(() => import("./screens/interior/InteriorSiteExecution.jsx"));
const InteriorDailyUpdates = lazyWithRetry(() => import("./screens/interior/InteriorDailyUpdates.jsx"));
const InteriorMaterials = lazyWithRetry(() => import("./screens/interior/InteriorMaterials.jsx"));
const InteriorPurchaseManagement = lazyWithRetry(() => import("./screens/interior/InteriorPurchaseManagement.jsx"));
const FactoryJobOrders = lazyWithRetry(() => import("./screens/factory/FactoryJobOrders.jsx"));
const AiTaskAssistant = lazyWithRetry(() => import("./screens/AiTaskAssistant.jsx"));
const FactoryAiIntake = lazyWithRetry(() => import("./screens/factory/FactoryAiIntake.jsx"));
const FactoryInbox = lazyWithRetry(() => import("./screens/factory/FactoryInbox.jsx"));
const FactoryJobCardPage = lazyWithRetry(() => import("./screens/factory/FactoryJobCardPage.jsx"));
const FactoryTasks = lazyWithRetry(() => import("./screens/factory/FactoryTasks.jsx"));
const ChatPage = lazyWithRetry(() => import("./screens/chat/ChatPage.jsx"));
const FactoryWorkOverview = lazyWithRetry(() => import("./screens/factory/FactoryWorkOverview.jsx"));
const FactoryDashboard = lazyWithRetry(() => import("./screens/factory/FactoryDashboard.jsx"));
const FactoryJobCards = lazyWithRetry(() => import("./screens/factoryjobs/FactoryJobCards.jsx"));
const FactoryJobCardForm = lazyWithRetry(() => import("./screens/factoryjobs/FactoryJobCardForm.jsx"));
const FactoryJobCardDetail = lazyWithRetry(() => import("./screens/factoryjobs/FactoryJobCardDetail.jsx"));
// v3_17 AI Employee Performance
const MyPerformance = lazyWithRetry(() => import("./screens/performance/MyPerformance.jsx"));
const PerformanceReport = lazyWithRetry(() => import("./screens/performance/PerformanceReport.jsx"));
const TeamPerformance = lazyWithRetry(() => import("./screens/performance/TeamPerformance.jsx"));
const PerformanceControlTower = lazyWithRetry(() => import("./screens/performance/PerformanceControlTower.jsx"));
// v3_19 Mood AI Core
const MoodAiControlCenter = lazyWithRetry(() => import("./screens/moodai/MoodAiControlCenter.jsx"));
const RetailDashboard = lazyWithRetry(() => import("./screens/retail/RetailDashboard.jsx"));
// E-commerce department (v3_35): Shopify overview, orders, catalogue, stock, listing checklist, connection settings
const EcomHome = lazyWithRetry(() => import("./screens/ecommerce/EcomHome.jsx"));
const EcomOrders = lazyWithRetry(() => import("./screens/ecommerce/EcomOrders.jsx"));
const EcomOrderDetail = lazyWithRetry(() => import("./screens/ecommerce/EcomOrders.jsx").then((m) => ({ default: m.EcomOrderDetail })));
const EcomProducts = lazyWithRetry(() => import("./screens/ecommerce/EcomProducts.jsx"));
const EcomProductDetail = lazyWithRetry(() => import("./screens/ecommerce/EcomProducts.jsx").then((m) => ({ default: m.EcomProductDetail })));
const EcomInventory = lazyWithRetry(() => import("./screens/ecommerce/EcomInventory.jsx"));
const EcomMovements = lazyWithRetry(() => import("./screens/ecommerce/EcomInventory.jsx").then((m) => ({ default: m.EcomMovements })));
const EcomToAdd = lazyWithRetry(() => import("./screens/ecommerce/EcomToAdd.jsx"));
const EcomConnection = lazyWithRetry(() => import("./screens/ecommerce/EcomConnection.jsx"));
const FactoryMasterReport = lazyWithRetry(() => import("./screens/factory/FactoryMasterReport.jsx"));
const FactoryWipStages = lazyWithRetry(() => import("./screens/factory/FactoryWipStages.jsx"));
const FactoryInProcessQC = lazyWithRetry(() => import("./screens/factory/FactoryInProcessQC.jsx"));
const FactoryFinalQC = lazyWithRetry(() => import("./screens/factory/FactoryFinalQC.jsx"));
const FactoryRework = lazyWithRetry(() => import("./screens/factory/FactoryRework.jsx"));
const FactoryRejection = lazyWithRetry(() => import("./screens/factory/FactoryRejection.jsx"));
const FactoryProductionPlanning = lazyWithRetry(() => import("./screens/factory/FactoryProductionPlanning.jsx"));
const FactoryBom = lazyWithRetry(() => import("./screens/factory/FactoryBom.jsx"));
const FactoryCuttingLists = lazyWithRetry(() => import("./screens/factory/FactoryCuttingLists.jsx"));
const FactoryWorkerProductivity = lazyWithRetry(() => import("./screens/factory/FactoryWorkerProductivity.jsx"));
const FactoryShiftProductivity = lazyWithRetry(() => import("./screens/factory/FactoryShiftProductivity.jsx"));
const FactoryWastage = lazyWithRetry(() => import("./screens/factory/FactoryWastage.jsx"));
const FactoryFinishedGoods = lazyWithRetry(() => import("./screens/factory/FactoryFinishedGoods.jsx"));
const FactoryPacking = lazyWithRetry(() => import("./screens/factory/FactoryPacking.jsx"));
const FactoryProductTimeTracking = lazyWithRetry(() => import("./screens/factory/FactoryProductTimeTracking.jsx"));
const FactoryProductCosting = lazyWithRetry(() => import("./screens/factory/FactoryProductCosting.jsx"));
const FactoryRawMaterialAvailability = lazyWithRetry(() => import("./screens/factory/FactoryRawMaterialAvailability.jsx"));
const FactoryMaterialIssue = lazyWithRetry(() => import("./screens/factory/FactoryMaterialIssue.jsx"));
const FactoryMaterialToOrder = lazyWithRetry(() => import("./screens/factory/FactoryMaterialToOrder.jsx"));
const FactoryMaterialOrderDetail = lazyWithRetry(() => import("./screens/factory/FactoryMaterialOrderDetail.jsx"));
const FactorySegmentBoard = lazyWithRetry(() => import("./screens/factory/FactorySegmentBoard.jsx"));
const FactorySegmentNewJob = lazyWithRetry(() => import("./screens/factory/FactorySegmentNewJob.jsx"));
const FactorySegmentWip = lazyWithRetry(() => import("./screens/factory/FactorySegmentWip.jsx"));
const FactoryPoVerification = lazyWithRetry(() => import("./screens/factory/FactoryPoVerification.jsx"));
const FactoryMachineTracking = lazyWithRetry(() => import("./screens/factory/FactoryMachineTracking.jsx"));
const FactoryTransfer = lazyWithRetry(() => import("./screens/factory/FactoryTransfer.jsx"));
const FactoryDrawings = lazyWithRetry(() => import("./screens/factory/FactoryDrawings.jsx"));
const FactoryInventoryCosting = lazyWithRetry(() => import("./screens/factory/FactoryInventoryCosting.jsx"));
const InteriorTasks = lazyWithRetry(() => import("./screens/interior/InteriorTasks.jsx"));
const InteriorRequests = lazyWithRetry(() => import("./screens/interior/InteriorRequests.jsx"));
const InteriorTimeline = lazyWithRetry(() => import("./screens/interior/InteriorTimeline.jsx"));
const InteriorProjectCreate = lazyWithRetry(() => import("./screens/interior/InteriorProjectCreate.jsx"));
const InteriorClientComm = lazyWithRetry(() => import("./screens/interior/InteriorClientComm.jsx"));
const InteriorPayments = lazyWithRetry(() => import("./screens/interior/InteriorPayments.jsx"));
const InteriorCompletion = lazyWithRetry(() => import("./screens/interior/InteriorCompletion.jsx"));
const InteriorProjectDetail = lazyWithRetry(() => import("./screens/interior/InteriorProjectDetail.jsx"));
const InteriorMasterReportSelect = lazyWithRetry(() => import("./screens/interior/InteriorMasterReportSelect.jsx"));
const InteriorMasterReport = lazyWithRetry(() => import("./screens/interior/InteriorMasterReport.jsx"));
const InteriorWorkingDrawings = lazyWithRetry(() => import("./screens/interior/InteriorWorkingDrawings.jsx"));
const InteriorDeletedFiles = lazyWithRetry(() => import("./screens/interior/InteriorDeletedFiles.jsx"));
const ProcurementDashboard = lazyWithRetry(() => import("./screens/procurement/ProcurementDashboard.jsx"));
const MyProfile = lazyWithRetry(() => import("./screens/MyProfile.jsx"));
const OrderForm = lazyWithRetry(() => import("./screens/procurement/OrderForm.jsx"));
const PurchaseRequestList = lazyWithRetry(() => import("./screens/procurement/PurchaseRequestList.jsx"));
const PurchaseRequestForm = lazyWithRetry(() => import("./screens/procurement/PurchaseRequestForm.jsx"));
const PurchaseRequestDetail = lazyWithRetry(() => import("./screens/procurement/PurchaseRequestDetail.jsx"));
const ProcurementVendors = lazyWithRetry(() => import("./screens/procurement/ProcurementVendors.jsx"));
const ProcurementReminders = lazyWithRetry(() => import("./screens/procurement/ProcurementReminders.jsx"));
const CompanySettings = lazyWithRetry(() => import("./screens/CompanySettings.jsx"));
const ProcurementRejections = lazyWithRetry(() => import("./screens/procurement/ProcurementRejections.jsx"));

// Lightweight loading skeleton shown only while a lazy chunk is actually
// in flight (typically well under a second on a normal connection, and
// never shown again for a screen once its chunk has loaded once this
// session) — never a full blank page, never the app's own boot spinner.
function RouteLoadingSkeleton() {
  return (
    <div style={{ padding: 24 }}>
      <div className="skeleton-block" style={{ height: 90, marginBottom: 12 }} />
      <div className="skeleton-block" style={{ height: 160 }} />
    </div>
  );
}

// Nav/screen visibility only — never the real authorization boundary. The actual gate for every action is server-side: staff-create-user's
// own role_creation_rules lookup, and RLS/RPC scoping for tasks/Bridge/dashboard data (all keyed off auth.uid()). Every role and
// capability decision in the UI comes from `profile.permissions` (lib/access.js), built once in loadProfile from the exact role code plus
// the server's own capability list -- never from a display label and never scattered per screen.

// Design / Design Approval / Design Lock / Drawings / Material Selection
// were consolidated into one Working Drawings module — old bookmarked URLs
// must keep working, per the spec's explicit "old URLs must safely
// redirect" requirement, so they're never removed outright, just pointed
// at the new locked route (preserving :projectId when the old URL had one).
function RedirectToWorkingDrawings() {
  const { projectId } = useParams();
  return <Navigate to={projectId ? `/interior-projects/working-drawings/${projectId}` : "/interior-projects/working-drawings"} replace />;
}

// Purchase Coordination + Purchase Board consolidated into Purchase
// Management, whose one canonical route is /interior-projects/purchase —
// same "keep old URLs working" treatment as Working Drawings. Also used to
// retire the short-lived /interior-projects/purchase-management path back
// down to a redirect once the canonical route moved.
function RedirectToPurchaseManagement() {
  const { projectId } = useParams();
  return <Navigate to={projectId ? `/interior-projects/purchase/${projectId}` : "/interior-projects/purchase"} replace />;
}

// Deal Closure + Project Timeline used to be two separate cards/tabs/routes
// that opened the exact same InteriorTimeline screen — consolidated into
// one "Project Timeline & Deal Closure" module at /interior-projects/project-timeline.
// Neither old route ever carried a :projectId segment (InteriorTimeline
// itself has no useParams-based lock, only the lockedProjectId prop used
// from inside Project Detail), so this is a plain unconditional redirect.
function RedirectToProjectTimeline() {
  return <Navigate to="/interior-projects/project-timeline" replace />;
}

export default function App() {
  const navigate = useNavigate();
  const location = useLocation();
  useAppViewport(); // shell height follows the VISIBLE viewport (on-screen keyboard / browser chrome) via one CSS variable
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [lookups, setLookups] = useState(null);
  // "Create task from a Project Chat message" leaves a draft for the Assign Task form: open that view (the draft is read once there)
  const [view, setView] = useState(() => { try { return sessionStorage.getItem("mow.assign_draft") ? "assign" : "tasks"; } catch { return "tasks"; } });
  const [lang, setLang] = useState("en");
  // arriving at "/" with a chat-message draft (Project Chat -> "Create task") opens the Assign Task form, where it is reviewed and submitted
  useEffect(() => {
    if (location.pathname !== "/") return;
    try { if (sessionStorage.getItem("mow.assign_draft")) setView("assign"); } catch { /* storage unavailable */ }
  }, [location.pathname]);
  // a Mood AI task draft while this page is already open: show the form, re-created so it reads the new draft
  const [assignKey, setAssignKey] = useState(0);
  useEffect(() => {
    const onDraft = () => { setView("assign"); setAssignKey((k) => k + 1); };
    window.addEventListener("mow-assign-draft", onDraft);
    return () => window.removeEventListener("mow-assign-draft", onDraft);
  }, []);
  const [toast, setToast] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);
  // Persistent bilingual error state for a failed profile/lookup/bootstrap
  // request. Set only to one of the two fixed messages below — never to a
  // raw Supabase/Postgres error string — so this never leaks backend detail.
  // While set, it takes over rendering (see the bootError branch below)
  // instead of leaving the user on an indefinite spinner.
  const [bootError, setBootError] = useState(null);

  const showToast = useCallback((kind, message) => {
    setToast({ kind, message: kind === "error" ? friendlyError(message) : message });
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => setToast(null), 4500);
  }, []);

  // Fixed bilingual messages only — never a raw Supabase/Postgres error
  // string — so the boot-error screen can never leak backend detail.
  const BOOT_ERROR_PROFILE = {
    en: "Could not load your profile. Please try again.",
    gu: "તમારી પ્રોફાઇલ લોડ કરી શકાઈ નથી. કૃપા કરીને ફરી પ્રયાસ કરો.",
  };
  const BOOT_ERROR_LOOKUPS = {
    en: "Could not load app data. Please try again.",
    gu: "એપ ડેટા લોડ કરી શકાયો નથી. કૃપા કરીને ફરી પ્રયાસ કરો.",
  };

  const loadLookups = useCallback(async () => {
    const [dep, rol, tt, pr, pt, st] = await Promise.all([
      supabase.from("departments").select("*").eq("is_active", true),
      supabase.from("roles").select("*").eq("is_active", true),
      supabase.from("task_types").select("*").eq("is_active", true),
      supabase.from("priority_master").select("*").eq("is_active", true).order("sort_order"),
      supabase.from("proof_types").select("*").eq("is_active", true),
      supabase.from("status_master").select("*").eq("is_active", true).order("sort_order"),
    ]);
    if (dep.error || rol.error || tt.error || pr.error || pt.error || st.error) {
      setBootError(BOOT_ERROR_LOOKUPS);
      return false;
    }
    const departments = dep.data || [];
    const roles = rol.data || [];
    const taskTypes = tt.data || [];
    const priorities = pr.data || [];
    const proofTypes = pt.data || [];
    const statuses = st.data || [];
    setLookups({
      departments,
      roles,
      taskTypes,
      priorities,
      proofTypes,
      statuses,
      departmentById: Object.fromEntries(departments.map((d) => [d.id, d])),
      roleById: Object.fromEntries(roles.map((r) => [r.id, r])),
      statusById: Object.fromEntries(statuses.map((s) => [s.id, s])),
    });
    return true;
  }, []);

  // What the current `profile` state was built from. This reload runs on every return to the foreground, so an unchanged result must leave
  // the state alone: a new object would re-render the whole app, tear down the realtime channels and re-apply the saved language.
  const profileKey = useRef(null);

  const loadProfile = useCallback(async (userId) => {
    // The capability list is computed by the database from the caller's own role (auth.uid()); the browser never supplies a role.
    const [{ data, error }, capsRes] = await Promise.all([
      supabase.from("user_profiles").select("*, roles(code, name_en, name_gu)").eq("id", userId).maybeSingle(),
      supabase.rpc("staff_my_capabilities"),
    ]);
    if (error || !data) {
      setBootError(BOOT_ERROR_PROFILE);
      return null;
    }
    if (capsRes.error) console.warn("Could not load capabilities; sensitive features stay hidden:", capsRes.error.message);
    const roleCode = data.roles?.code || "";
    const p = withPermissions({ ...data, roleCode }, capsRes.data?.capabilities);
    const key = JSON.stringify([data, capsRes.data?.capabilities]);
    if (key !== profileKey.current) {
      profileKey.current = key;
      setLang(data.language_pref === "gu" ? "gu" : "en");
      setProfile(p);
    }
    return p;
  }, [showToast]);

  const loadUnread = useCallback(async () => {
    const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).eq("is_read", false);
    setUnreadCount(count || 0);
    // the number on the app icon (installed app on Android / iPhone / desktop)
    try { if (count > 0) navigator.setAppBadge?.(count); else navigator.clearAppBadge?.(); } catch { /* not supported */ }
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      if (data?.session) {
        setSession(data.session);
        // The home screen is the likely destination: fetch its chunk alongside the data so it doesn't start only after boot finishes.
        if (window.location.pathname === "/") import("./screens/TodayTasks.jsx").catch(() => {});
        // Independent requests run together; the unread badge fills in by itself and never holds up the first screen.
        const [p, ok] = await Promise.all([loadProfile(data.session.user.id), loadLookups()]);
        if (p) setMustChangePassword(!!p.must_change_password);
        if (p && ok) loadUnread();
      }
      setBooting(false);
    }
    bootstrap();
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      if (!newSession) {
        profileKey.current = null;
        setProfile(null);
        setLookups(null);
      }
    });
    return () => {
      active = false;
      sub?.subscription?.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live unread-count badge + real-time push: notifications_select_own
  // already scopes every row to this signed-in user, so any insert/update
  // reaching this subscriber is necessarily one of theirs. INSERT also
  // triggers a browser-native notification (see lib/pushNotifications) —
  // every open device/tab signed in as this user holds its own independent
  // subscription, so all of them pop it at once. UPDATE (e.g. marking read
  // elsewhere) only refreshes the count, never re-shows a popup.
  useEffect(() => {
    if (!session || !profile) return undefined;
    // Permission is asked from a button (NotificationPrompt) -- browsers ignore a request made on load. If it was already granted, make sure
    // this device is (still) registered for background push.
    subscribeToPush(supabase);
    // Defensive: this effect re-runs whenever `profile` or `lang` changes
    // (a language toggle, or a role/department change reloading the
    // profile) — if a same-named channel from the previous run hasn't
    // fully detached yet, `.channel(name)` can hand back an already-
    // subscribed instance and the `.on()` calls below throw "cannot add
    // postgres_changes callbacks ... after subscribe()", crashing the
    // whole app shell (confirmed live elsewhere in this app via the
    // shared subscribeTable helper — same root cause, fixed the same way
    // here since this pair predates that helper and calls the client API
    // directly).
    const stale = supabase.getChannels().find((ch) => ch.topic === "realtime:app_unread_badge");
    if (stale) supabase.removeChannel(stale);
    const channel = supabase
      .channel("app_unread_badge")
      // Filtered to this user's rows: the server no longer evaluates every other person's notifications for this connection, which is what
      // made delivery slower as more people were online. (RLS still applies as the security boundary.)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_id=eq.${profile.id}` }, (payload) => {
        loadUnread();
        const row = payload.new;
        if (row) {
          showBrowserNotification({
            id: row.id,
            title: "Mood of Wood",
            body: lang === "gu" ? row.title_gu : row.title_en,
            url: routeFor(row) || "/",
          });
        }
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "notifications", filter: `recipient_id=eq.${profile.id}` }, () => loadUnread())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [session, profile, loadUnread, lang]);

  // Messages from the service worker: a tapped notification asks the already-open app to go to its target (instant, no reload); a rotated
  // push subscription asks it to re-save the new one.
  useEffect(() => {
    if (!session || !("serviceWorker" in navigator)) return undefined;
    const onMessage = (e) => {
      if (e.data?.type === "mow-navigate" && typeof e.data.url === "string" && e.data.url.startsWith("/")) navigate(e.data.url);
      else if (e.data?.type === "mow-push-resync") subscribeToPush(supabase);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [session, navigate]);

  // Live permission refresh: if this user's own role/department/active
  // status changes mid-session (e.g. a Super Admin grant, or any future
  // role/department change), reload the profile immediately so
  // isManagement/isSuperAdmin/isDeptHead and the whole access matrix update
  // without a forced logout/login — these flags come from a plain DB read
  // (loadProfile), never from JWT claims, so no fresh token is needed.
  useEffect(() => {
    if (!session?.user?.id) return undefined;
    const staleProfileChannel = supabase.getChannels().find((ch) => ch.topic === "realtime:app_own_profile_changes");
    if (staleProfileChannel) supabase.removeChannel(staleProfileChannel);
    const channel = supabase
      .channel("app_own_profile_changes")
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "user_profiles", filter: `id=eq.${session.user.id}` },
        () => loadProfile(session.user.id),
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [session?.user?.id, loadProfile]);

  // Belt-and-suspenders on top of the two realtime channels above: if a
  // websocket was dropped while the tab was backgrounded/offline (phone
  // locked, brief network drop, a role change made while asleep), silently
  // catch up on both the profile and the unread count once the tab/device
  // is usable again -- never a forced logout, never a page reload. One
  // combined callback instead of two separate useForegroundRefresh calls,
  // so there's only ever one extra set of online/focus/visibilitychange
  // listeners for this, not two.
  const refreshOnForeground = useCallback(() => {
    if (session?.user?.id) loadProfile(session.user.id);
    if (session) { loadUnread(); subscribeToPush(supabase); }
  }, [session, loadProfile, loadUnread]);
  useForegroundRefresh(session ? refreshOnForeground : undefined);

  async function handleLoggedIn({ mustChangePassword: mcp }) {
    setBootError(null);
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    const p = await loadProfile(data.session.user.id);
    setMustChangePassword(mcp || !!p?.must_change_password);
    if (p && !(mcp || p.must_change_password)) {
      const ok = await loadLookups();
      if (ok) await loadUnread();
    }
  }

  async function handlePasswordChanged() {
    setMustChangePassword(false);
    const p = await loadProfile(session.user.id);
    if (p) {
      const ok = await loadLookups();
      if (ok) await loadUnread();
    }
  }

  // Retry handler for the persistent boot-error screen below. Re-runs
  // exactly the same profile -> lookups -> unread-count sequence used at
  // startup, for the current session, so a transient failure (e.g. a
  // dropped connection) can be recovered from without forcing a re-login.
  async function retryBoot() {
    if (!session) return;
    setBootError(null);
    const p = await loadProfile(session.user.id);
    if (p) {
      setMustChangePassword(!!p.must_change_password);
      if (!p.must_change_password) {
        const ok = await loadLookups();
        if (ok) await loadUnread();
      }
    }
  }

  async function handleLogout() {
    // Only this device: the default ("global") ends the session on every phone and computer of this user, so their
    // other open tabs fail to refresh ("Refresh Token Not Found", 400) and are signed out.
    await supabase.auth.signOut({ scope: "local" });
    setSession(null);
    profileKey.current = null;
    setProfile(null);
    setLookups(null);
    setMustChangePassword(false);
    setBootError(null);
    setView("tasks");
  }

  // Department / Management Control Tower access — computed from the SAME
  // profile + lookups.departments already loaded above (no extra network
  // call). See lib/access.js: this only decides what the UI offers: the
  // real boundary is Postgres RLS on staff_tasks/bridges/user_profiles.
  const access = useCurrentUserAccess(profile, lookups?.departments);
  const orderedAccessibleDepartments = useMemo(
    () => buildOrderedDepartments(access.accessibleDepartments),
    [access.accessibleDepartments],
  );
  // "Departments" header button target: the user's own department page if
  // they have one, Management Control Tower for Management, otherwise the
  // first department they're authorized for (if any).
  // Reports / Analytics links — Management-only, computed the same
  // no-extra-network-call, no-flash way as everything else in `access`
  // (see lib/access.js). Rendered by Sidebar right after Management
  // Control Tower on every department page, not just the Tower itself.
  const managementLinks = useMemo(() => {
    if (!access.canAccessManagement()) return [];
    return [
      { route: "/reports", icon: "📄", name_en: t("reportsNav", "en"), name_gu: t("reportsNav", "gu") },
      { route: "/analytics", icon: "📈", name_en: t("analyticsNav", "en"), name_gu: t("analyticsNav", "gu") },
      { route: "/performance/control", icon: "🛰️", name_en: "AI Performance", name_gu: "AI પ્રદર્શન" },
      { route: "/mood-ai", icon: "🧠", name_en: "Mood AI", name_gu: "Mood AI" },
      { route: "/company-settings", icon: "🏢", name_en: "Company & settings", name_gu: "કંપની અને સેટિંગ" },
    ];
  }, [access]);
  const myDepartmentRoute = useMemo(() => {
    if (!profile) return null;
    if (profile.permissions.hasGlobalOversight) return DEPARTMENT_ROUTES.CONTROL_TOWER;
    const own = orderedAccessibleDepartments.find((d) => d.id === profile.department_id);
    return own?.route || orderedAccessibleDepartments[0]?.route || null;
  }, [profile, orderedAccessibleDepartments]);

  // Quick Actions on a department dashboard hand off to the existing
  // Today's Tasks / Assign Task / Bridges tabs rather than duplicating that
  // already-working functionality.
  const openLegacyView = useCallback((viewKey) => {
    setView(viewKey);
    navigate("/");
  }, [navigate]);

  const navItems = useMemo(() => {
    if (!profile) return [];
    const items = [
      { key: "tasks", icon: "📋", label: t("todaysTasks", lang) },
      { key: "assign", icon: "📝", label: t("assignTask", lang) },
      { key: "bridges", icon: "🌉", label: t("bridges", lang) },
      { key: "notifications", icon: "🔔", label: t("notifications", lang) },
    ];
    if (profile.permissions.canViewLeadershipScreens) {
      items.push({ key: "users", icon: "👥", label: t("userCreation", lang) });
      items.push({ key: "dashboard", icon: "📊", label: t("dashboard", lang) });
      items.push({ key: "auditlog", icon: "🗂️", label: t("auditLog", lang) });
    }
    if (profile.permissions.isSuperAdmin) {
      items.push({ key: "admindepartments", icon: "🏛️", label: t("adminDepartmentsTitle", lang) });
    }
    return items;
  }, [profile, lang]);

  if (booting) {
    return <div className="center-page"><div className="spinner" style={{ border: "2.5px solid #ebe3d6", borderTopColor: "#7a4a24" }} /></div>;
  }

  if (!session) {
    return <Login lang={lang} onLoggedIn={handleLoggedIn} />;
  }

  // Persistent bilingual error screen. Takes priority over the password
  // screen and the spinner below so a failed profile/lookup/bootstrap
  // request never leaves the user stuck indefinitely. Only ever shows a
  // fixed message (BOOT_ERROR_PROFILE / BOOT_ERROR_LOOKUPS) — never a raw
  // backend error — and offers Retry (re-runs the same load sequence) or
  // Logout (returns to the login screen).
  if (bootError) {
    return (
      <div className="center-page">
        <div className="auth-card">
          <div className="logo-title">
            <h1>Mood of Wood</h1>
          </div>
          <div className="msg error">{bootError.en} / {bootError.gu}</div>
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button className="btn btn-primary" onClick={retryBoot}>
              Retry / ફરી પ્રયાસ કરો
            </button>
            <button className="btn btn-outline" onClick={handleLogout}>
              {t("logout", lang)}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (mustChangePassword) {
    return <ChangePassword lang={lang} onDone={handlePasswordChanged} />;
  }

  if (!profile || !lookups) {
    return <div className="center-page"><div className="spinner" style={{ border: "2.5px solid #ebe3d6", borderTopColor: "#7a4a24" }} /></div>;
  }

  // The mobile number is also a login id: anyone without one adds it before using the app (shown on every open until done).
  if (!String(profile.phone || "").trim()) {
    return <AddPhone lang={lang} profile={profile} onDone={() => loadProfile(session.user.id)} onLogout={handleLogout} />;
  }

  // Department dashboard route element: looks up the department row by its
  // stable `code` and gates it with ProtectedRoute using the SAME
  // access.canAccessDepartment() check the sidebar itself was filtered
  // with — a user can never see a link they aren't also allowed to follow
  // directly by URL. profile/lookups are already guaranteed loaded at this
  // point (the two guards above), so there is no loading state to handle.
  function deptPage(code) {
    const dept = lookups.departments.find((d) => d.code === code);
    const allowed = dept ? access.canAccessDepartment(dept) : false;
    // Factory gets a dedicated, source-department-wise dashboard over real
    // inhouse_production_requests data instead of the generic
    // DepartmentDashboard shell's Department Functions grid — decided here,
    // at the route level, so DepartmentDashboard's own hooks are never
    // conditionally skipped for any department.
    // v3_15: the Factory home is the simple Job Cards board; the older Factory tools stay under /factory/advanced.
    const Body = code === "FACTORY" ? FactoryJobCards : code === "RETAIL" ? RetailDashboard : code === "ECOMMERCE" ? EcomHome : DepartmentDashboard;
    return (
      <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout}>
        <ProtectedRoute allowed={allowed} lang={lang}>
          {dept
            ? <Body lang={lang} profile={profile} lookups={lookups} department={dept} onOpenLegacy={openLegacyView} />
            : <div className="msg error">Department not configured in the database yet.</div>}
        </ProtectedRoute>
      </DeptShell>
    );
  }

  // Same wrapping as deptPage() (DeptShell + ProtectedRoute, gated on the
  // SAME access.canAccessDepartment() check for that department code) but
  // renders a real module screen instead of the generic DepartmentDashboard
  // — used for every Retail/Interior route the function-card registry
  // (lib/moduleRegistry.js) points at.
  function deptModulePage(code, element) {
    const dept = lookups.departments.find((d) => d.code === code);
    const allowed = dept ? access.canAccessDepartment(dept) : false;
    return (
      <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout}>
        <ProtectedRoute allowed={allowed} lang={lang}>
          {dept ? element : <div className="msg error">Department not configured in the database yet.</div>}
        </ProtectedRoute>
      </DeptShell>
    );
  }

  const controlTowerAllowed = access.canAccessManagement();

  // Mood Design Studio (v3_36): Interior Projects or Product Design/R&D access (or Management). The database re-checks every
  // drawing against the project's own rules (ds_can_access_drawing), so this gate only decides who sees the entry point.
  const studioAllowed = controlTowerAllowed || ["INTERIOR", "RND"].some((code) => {
    const dept = lookups.departments.find((d) => d.code === code);
    return dept ? access.canAccessDepartment(dept) : false;
  });
  function studioPage(element) {
    return (
      <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout}>
        <ProtectedRoute allowed={studioAllowed} lang={lang}>{element}</ProtectedRoute>
      </DeptShell>
    );
  }

  return (
    <>
    <UpdateBanner lang={lang} />
    {/* Mood AI floating chat (Phase C): outside the routes so it stays open while moving between pages */}
    <Suspense fallback={null}>
      <MoodAiChat lang={lang} departments={orderedAccessibleDepartments.map((d) => d.code).filter(Boolean)} management={controlTowerAllowed} />
    </Suspense>
    <Suspense fallback={<RouteLoadingSkeleton />}>
    <Routes>
      <Route path="/management" element={
        <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout}>
          <ProtectedRoute allowed={controlTowerAllowed} lang={lang}>
            <ManagementControlTower lang={lang} lookups={lookups} departments={lookups.departments} />
          </ProtectedRoute>
        </DeptShell>
      } />
      <Route path="/reports" element={
        <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout}>
          <ProtectedRoute allowed={controlTowerAllowed} lang={lang}>
            <Reports lang={lang} lookups={lookups} departments={lookups.departments} />
          </ProtectedRoute>
        </DeptShell>
      } />
      <Route path="/analytics" element={
        <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout}>
          <ProtectedRoute allowed={controlTowerAllowed} lang={lang}>
            <Analytics lang={lang} lookups={lookups} departments={lookups.departments} />
          </ProtectedRoute>
        </DeptShell>
      } />
      <Route path="/company-settings" element={
        <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout}>
          <ProtectedRoute allowed={controlTowerAllowed} lang={lang}>
            <CompanySettings lang={lang} />
          </ProtectedRoute>
        </DeptShell>
      } />
      {/* Router-addressable versions of the same TodayTasks/Bridges screens
          already reachable from "/" via the legacy view toggle — added so
          the Control Tower KPI tiles and a notification click can link
          straight to a task/bridge instead of only being reachable through
          the bottom-nav. staff_tasks/bridges RLS already scopes what each
          caller sees (Management sees everything, a regular employee sees
          only their own), so this needs no extra allow-check beyond being
          logged in — same as the bottom-nav's own "Today's Tasks"/"Bridge"
          buttons, which are open to every role today. */}
      <Route path="/tasks" element={
        <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout}>
          <TodayTasks lang={lang} profile={profile} lookups={lookups} showToast={showToast} />
        </DeptShell>
      } />
      <Route path="/bridges" element={
        <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout}>
          <Bridges lang={lang} profile={profile} lookups={lookups} showToast={showToast} />
        </DeptShell>
      } />
      <Route path="/ai-tasks" element={
        <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout}>
          <AiTaskAssistant profile={profile} lookups={lookups} />
        </DeptShell>
      } />
      <Route path="/factory-request" element={
        <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout}>
          <FactoryAiIntake lang={lang} profile={profile} lookups={lookups} />
        </DeptShell>
      } />
      <Route path="/factory-inbox" element={<Navigate to="/factory/inbox" replace />} />
      <Route path="/factory-requests" element={
        <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout}>
          <FactoryInbox lang={lang} profile={profile} lookups={lookups} mode="requests" />
        </DeptShell>
      } />
      <Route path="/factory-job/:id" element={
        <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout}>
          <FactoryJobCardPage lang={lang} profile={profile} lookups={lookups} />
        </DeptShell>
      } />
      <Route path="/chat" element={
        <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout} flush>
          <ChatPage lang={lang} profile={profile} />
        </DeptShell>
      } />
      <Route path="/notifications" element={
        <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout}>
          <Notifications lang={lang} showToast={showToast} />
        </DeptShell>
      } />
      <Route path="/users" element={
        <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout}>
          <ProtectedRoute allowed={profile.permissions.canViewLeadershipScreens} lang={lang}>
            <UserCreation lang={lang} profile={profile} lookups={lookups} showToast={showToast} />
          </ProtectedRoute>
        </DeptShell>
      } />
      <Route path="/retail" element={deptPage("RETAIL")} />
      <Route path="/retail/leads" element={deptModulePage("RETAIL", <RetailLeads lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/retail/quotations" element={deptModulePage("RETAIL", <RetailQuotations lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/retail/orders" element={deptModulePage("RETAIL", <RetailOrders lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/retail/scan" element={deptModulePage("RETAIL", <RetailScanQR lang={lang} />)} />
      <Route path="/retail/add-product" element={deptModulePage("RETAIL", <RetailAddProduct lang={lang} />)} />
      <Route path="/retail/product-approvals" element={deptModulePage("RETAIL", <RetailProductApprovals lang={lang} />)} />
      <Route path="/retail/product/:sku" element={deptModulePage("RETAIL", <GodownProductDetail lang={lang} profile={profile} />)} />
      <Route path="/retail/display" element={deptModulePage("RETAIL", <RetailDisplay lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/retail/store-ops" element={deptModulePage("RETAIL", <RetailStoreOps lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/retail/stock" element={deptModulePage("RETAIL", <RetailStock lang={lang} />)} />
      <Route path="/retail/stock-transfer" element={deptModulePage("RETAIL", <RetailStockTransfer lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/retail/delivery" element={deptModulePage("RETAIL", <RetailDelivery lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/retail/packing" element={deptModulePage("RETAIL", <RetailPacking lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/retail/customer/:customerId" element={deptModulePage("RETAIL", <RetailCustomerTimeline lang={lang} profile={profile} />)} />
      <Route path="/retail/complaints" element={deptModulePage("RETAIL", <RetailComplaints lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/retail/targets" element={deptModulePage("RETAIL", <RetailTargets lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/retail/performance" element={deptModulePage("RETAIL", <RetailPerformance lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/retail/daily-update" element={deptModulePage("RETAIL", <RetailDailyUpdate lang={lang} />)} />
      <Route path="/retail/import" element={deptModulePage("RETAIL", <RetailImportLeads lang={lang} />)} />
      <Route path="/retail/reports" element={deptModulePage("RETAIL", <RetailReports lang={lang} />)} />
      <Route path="/franchise-dealer" element={deptPage("FRANCHISE")} />
      <Route path="/marketing" element={deptPage("MARKETING")} />
      <Route path="/ecommerce" element={deptPage("ECOMMERCE")} />
      <Route path="/design-studio" element={studioPage(<StudioHome lang={lang} />)} />
      <Route path="/design-studio/w" element={<ProtectedRoute allowed={studioAllowed} lang={lang}><StudioWorkspace /></ProtectedRoute>} />
      <Route path="/ecommerce/orders" element={deptModulePage("ECOMMERCE", <EcomOrders lang={lang} mode="orders" />)} />
      <Route path="/ecommerce/orders/:id" element={deptModulePage("ECOMMERCE", <EcomOrderDetail lang={lang} />)} />
      <Route path="/ecommerce/fulfilment" element={deptModulePage("ECOMMERCE", <EcomOrders lang={lang} mode="fulfilment" />)} />
      <Route path="/ecommerce/returns" element={deptModulePage("ECOMMERCE", <EcomOrders lang={lang} mode="returns" />)} />
      <Route path="/ecommerce/products" element={deptModulePage("ECOMMERCE", <EcomProducts lang={lang} mode="catalogue" />)} />
      <Route path="/ecommerce/products/:id" element={deptModulePage("ECOMMERCE", <EcomProductDetail lang={lang} />)} />
      <Route path="/ecommerce/low-stock" element={deptModulePage("ECOMMERCE", <EcomProducts lang={lang} mode="low" />)} />
      <Route path="/ecommerce/out-of-stock" element={deptModulePage("ECOMMERCE", <EcomProducts lang={lang} mode="out" />)} />
      <Route path="/ecommerce/inventory" element={deptModulePage("ECOMMERCE", <EcomInventory lang={lang} />)} />
      <Route path="/ecommerce/movements" element={deptModulePage("ECOMMERCE", <EcomMovements lang={lang} />)} />
      <Route path="/ecommerce/to-add" element={deptModulePage("ECOMMERCE", <EcomToAdd lang={lang} />)} />
      <Route path="/ecommerce/connection" element={deptModulePage("ECOMMERCE", <EcomConnection lang={lang} />)} />
      <Route path="/interior-projects" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorHeadDashboard lang={lang} staffProfile={profile} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/quotation" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorAttachments lang={lang} stage="Quotation" titleKey="interiorAttachmentsTitle" /></InteriorProfileGate>)} />
      <Route path="/interior-projects/design" element={<RedirectToWorkingDrawings />} />
      <Route path="/interior-projects/drawings" element={<RedirectToWorkingDrawings />} />
      <Route path="/interior-projects/design-approval" element={<RedirectToWorkingDrawings />} />
      <Route path="/interior-projects/design-lock" element={<RedirectToWorkingDrawings />} />
      <Route path="/interior-projects/site-execution" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorSiteExecution lang={lang} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/daily-updates" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorDailyUpdates lang={lang} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/materials" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorMaterials lang={lang} filterSource={null} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/purchase" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorPurchaseManagement lang={lang} staffProfile={profile} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/purchase/:projectId" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorPurchaseManagement lang={lang} staffProfile={profile} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/purchase-management" element={<RedirectToPurchaseManagement />} />
      <Route path="/interior-projects/purchase-management/:projectId" element={<RedirectToPurchaseManagement />} />
      <Route path="/interior-projects/tasks" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorTasks lang={lang} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/requests" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorRequests lang={lang} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/project-timeline" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorTimeline lang={lang} staffProfile={profile} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/timeline" element={<RedirectToProjectTimeline />} />
      <Route path="/interior-projects/deal-closure" element={<RedirectToProjectTimeline />} />
      <Route path="/interior-projects/new" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorProjectCreate lang={lang} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/communication" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorClientComm lang={lang} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/payments" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorPayments lang={lang} lookups={lookups} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/completion" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorCompletion lang={lang} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/detail/:projectId" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorProjectDetail lang={lang} staffProfile={profile} lookups={lookups} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/master-report" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorMasterReportSelect lang={lang} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/master-report/:projectId" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorMasterReport lang={lang} staffProfile={profile} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/material-selection" element={<RedirectToWorkingDrawings />} />
      <Route path="/interior-projects/material-selection/:projectId" element={<RedirectToWorkingDrawings />} />
      <Route path="/interior-projects/working-drawings" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorWorkingDrawings lang={lang} staffProfile={profile} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/working-drawings/:projectId" element={deptModulePage("INTERIOR", <InteriorProfileGate lang={lang}><InteriorWorkingDrawings lang={lang} staffProfile={profile} /></InteriorProfileGate>)} />
      <Route path="/interior-projects/deleted-files" element={deptModulePage("INTERIOR",
        <ProtectedRoute allowed={profile.permissions.canViewLeadershipScreens} lang={lang}>
          <InteriorProfileGate lang={lang}><InteriorDeletedFiles lang={lang} staffProfile={profile} /></InteriorProfileGate>
        </ProtectedRoute>
      )} />
      <Route path="/b2b-b2g" element={deptPage("B2B_B2G")} />
      <Route path="/procurement" element={deptModulePage("PROCUREMENT", <ProcurementDashboard lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/procurement/requests" element={deptModulePage("PROCUREMENT", <PurchaseRequestList lang={lang} profile={profile} lookups={lookups} mode="procurement" />)} />
      <Route path="/procurement/vendors" element={deptModulePage("PROCUREMENT", <ProcurementVendors lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/procurement/reminders" element={deptModulePage("PROCUREMENT", <ProcurementReminders lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/procurement/rejections" element={deptModulePage("PROCUREMENT", <ProcurementRejections lang={lang} />)} />
      {/* Every department raises and tracks purchase requests here; what each person sees and may do is decided by RLS and the proc_* functions. */}
      {[
        ["/profile", <MyProfile key="me" lang={lang} onSaved={() => loadProfile(session.user.id)} />],
        ["/profile/:userId", <MyProfile key="person" lang={lang} />],
        ["/purchase-requests", <PurchaseRequestList key="list" lang={lang} profile={profile} lookups={lookups} mode="requests" />],
        ["/orders/new", <OrderForm key="order-new" lang={lang} profile={profile} lookups={lookups} />],
        // Factory Job Cards (v3_15): any department sends and follows them; RLS and the fjc_* functions decide who sees and does what.
        ["/factory-job-cards", <FactoryJobCards key="fjc-list" lang={lang} profile={profile} lookups={lookups} />],
        ["/factory-job-cards/new", <FactoryJobCardForm key="fjc-new" lang={lang} profile={profile} lookups={lookups} />],
        ["/factory-job-cards/:id", <FactoryJobCardDetail key="fjc-detail" lang={lang} profile={profile} lookups={lookups} />],
        // AI Employee Performance (v3_17): the perf_* database functions decide whose data each person may see.
        ["/performance", <MyPerformance key="perf-me" lang={lang} />],
        ["/performance/person/:userId", <MyPerformance key="perf-person" lang={lang} />],
        ["/performance/report/:id", <PerformanceReport key="perf-report" lang={lang} />],
        ["/performance/team", <TeamPerformance key="perf-team" lang={lang} lookups={lookups} />],
        ["/performance/control", <ProtectedRoute key="perf-control" allowed={controlTowerAllowed} lang={lang}><PerformanceControlTower lang={lang} lookups={lookups} /></ProtectedRoute>],
        // Mood AI Control Center (v3_19): Owner + Management; mai_control_center() re-checks on the server.
        ["/mood-ai", <ProtectedRoute key="mood-ai" allowed={controlTowerAllowed} lang={lang}><MoodAiControlCenter lang={lang} /></ProtectedRoute>],
        ["/orders/:id/edit", <OrderForm key="order-edit" lang={lang} profile={profile} lookups={lookups} />],
        ["/purchase-requests/new", <Navigate key="new" to="/orders/new" replace />],
        ["/purchase-requests/:id/edit", <PurchaseRequestForm key="edit" lang={lang} profile={profile} lookups={lookups} />],
        ["/purchase-requests/:id", <PurchaseRequestDetail key="detail" lang={lang} profile={profile} lookups={lookups} />],
      ].map(([path, element]) => (
        <Route key={path} path={path} element={
          <DeptShell lang={lang} items={orderedAccessibleDepartments} managementLinks={managementLinks} managementBadge={profile.permissions.showManagementBadge} onBackToTasks={() => navigate("/")} onLogout={handleLogout}>
            {element}
          </DeptShell>
        } />
      ))}
      {/* Simplified home for Godown, Inventory & Dispatch (v2_93o) — two big, icon-first tiles instead of the full
          Department Functions grid, since most Godown staff aren't office workers. The full grid + reports stay
          one tap away at /inventory/setup, nothing removed. */}
      <Route path="/inventory" element={deptModulePage("GODOWN_INV", <GodownDashboard lang={lang} profile={profile} />)} />
      <Route path="/inventory/setup" element={deptModulePage("GODOWN_INV",
        <DepartmentDashboard lang={lang} profile={profile} lookups={lookups} department={lookups.departments.find((d) => d.code === "GODOWN_INV")} onOpenLegacy={openLegacyView} />)} />
      <Route path="/godown/stock-intake" element={deptModulePage("GODOWN_INV", <GodownStockIntake lang={lang} />)} />
      <Route path="/godown/handovers" element={deptModulePage("GODOWN_INV", <GodownHandovers lang={lang} profile={profile} />)} />
      <Route path="/godown/stock" element={deptModulePage("GODOWN_INV", <GodownStock lang={lang} />)} />
      <Route path="/godown/my-work" element={deptModulePage("GODOWN_INV", <GodownMyWorkToday lang={lang} />)} />
      <Route path="/godown/scan" element={deptModulePage("GODOWN_INV", <GodownScanQR lang={lang} />)} />
      <Route path="/godown/product/:sku" element={deptModulePage("GODOWN_INV", <GodownProductDetail lang={lang} profile={profile} />)} />
      <Route path="/godown/reports" element={deptModulePage("GODOWN_INV", <GodownReports lang={lang} />)} />
      <Route path="/dispatch/queue" element={deptModulePage("GODOWN_INV", <DispatchQueue lang={lang} profile={profile} />)} />
      {/* Merged department (v2_93n): Dispatch/Logistics folded into Godown, Inventory & Dispatch — old bookmarks redirect. */}
      <Route path="/dispatch" element={<Navigate to="/inventory" replace />} />
      <Route path="/factory" element={deptPage("FACTORY")} />
      <Route path="/factory/advanced" element={deptModulePage("FACTORY", <FactoryDashboard lang={lang} profile={profile} />)} />
      <Route path="/factory/inbox" element={deptModulePage("FACTORY", <FactoryInbox lang={lang} profile={profile} lookups={lookups} mode="inbox" />)} />
      <Route path="/factory/job-cards" element={deptModulePage("FACTORY", <FactoryInbox lang={lang} profile={profile} lookups={lookups} mode="jobcards" />)} />
      <Route path="/factory/my-work" element={deptModulePage("FACTORY", <FactoryInbox lang={lang} profile={profile} lookups={lookups} mode="mytasks" />)} />
      <Route path="/factory/my-tasks" element={<Navigate to="/factory/tasks" replace />} />
      <Route path="/factory/tasks" element={deptModulePage("FACTORY", <FactoryTasks lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/factory/overview" element={deptModulePage("FACTORY", <FactoryWorkOverview lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/factory/completed" element={deptModulePage("FACTORY", <FactoryInbox lang={lang} profile={profile} lookups={lookups} mode="completed" />)} />
      <Route path="/factory/job-orders" element={<JobOrdersRedirect />} />
      <Route path="/factory/legacy-job-orders" element={deptModulePage("FACTORY", <FactoryJobOrders lang={lang} profile={profile} />)} />
      <Route path="/factory/wip-stages" element={deptModulePage("FACTORY", <FactoryWipStages lang={lang} profile={profile} />)} />
      <Route path="/factory/in-process-qc" element={deptModulePage("FACTORY", <FactoryInProcessQC lang={lang} profile={profile} />)} />
      <Route path="/factory/final-qc" element={deptModulePage("FACTORY", <FactoryFinalQC lang={lang} profile={profile} />)} />
      <Route path="/factory/rework" element={deptModulePage("FACTORY", <FactoryRework lang={lang} profile={profile} />)} />
      <Route path="/factory/rejection" element={deptModulePage("FACTORY", <FactoryRejection lang={lang} profile={profile} />)} />
      <Route path="/factory/production-planning" element={deptModulePage("FACTORY", <FactoryProductionPlanning lang={lang} profile={profile} />)} />
      <Route path="/factory/bom" element={deptModulePage("FACTORY", <FactoryBom lang={lang} profile={profile} />)} />
      <Route path="/factory/cutting-lists" element={deptModulePage("FACTORY", <FactoryCuttingLists lang={lang} profile={profile} />)} />
      <Route path="/factory/worker-productivity" element={deptModulePage("FACTORY", <FactoryWorkerProductivity lang={lang} profile={profile} />)} />
      <Route path="/factory/shift-productivity" element={deptModulePage("FACTORY", <FactoryShiftProductivity lang={lang} profile={profile} />)} />
      <Route path="/factory/wastage" element={deptModulePage("FACTORY", <FactoryWastage lang={lang} profile={profile} />)} />
      <Route path="/factory/finished-goods" element={deptModulePage("FACTORY", <FactoryFinishedGoods lang={lang} profile={profile} />)} />
      <Route path="/factory/packing" element={deptModulePage("FACTORY", <FactoryPacking lang={lang} profile={profile} />)} />
      <Route path="/factory/product-time-tracking" element={deptModulePage("FACTORY", <FactoryProductTimeTracking lang={lang} profile={profile} />)} />
      <Route path="/factory/product-costing" element={deptModulePage("FACTORY", <FactoryProductCosting lang={lang} profile={profile} />)} />
      <Route path="/factory/raw-material-availability" element={deptModulePage("FACTORY", <FactoryRawMaterialAvailability lang={lang} profile={profile} />)} />
      <Route path="/factory/material-issue" element={deptModulePage("FACTORY", <FactoryMaterialIssue lang={lang} profile={profile} />)} />
      <Route path="/factory/material-to-order" element={deptModulePage("FACTORY", <FactoryMaterialToOrder lang={lang} profile={profile} lookups={lookups} />)} />
      {/* Dedicated per-segment pages (handwritten workflow spec): real routes behind each Dashboard "Open"
          button, not a shared Inbox filter. Sofa/Modular/Metal Fabrication reuse one parameterized board/
          new-job/detail component (their record shape, status model and stage engine are identical); Material
          to Order already has its own distinct screen, so these are route aliases + one new detail page. */}
      <Route path="/factory/material-orders" element={deptModulePage("FACTORY", <FactoryMaterialToOrder lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/factory/material-orders/new" element={deptModulePage("FACTORY", <FactoryMaterialToOrder lang={lang} profile={profile} lookups={lookups} autoOpenForm />)} />
      <Route path="/factory/material-orders/:materialOrderId" element={deptModulePage("FACTORY", <FactoryMaterialOrderDetail lang={lang} />)} />
      <Route path="/factory/:segment/new" element={deptModulePage("FACTORY", <FactorySegmentNewJob lang={lang} profile={profile} />)} />
      <Route path="/factory/:segment/:jobCardId/wip" element={deptModulePage("FACTORY", <FactorySegmentWip lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/factory/po-verification" element={deptModulePage("FACTORY", <FactoryPoVerification lang={lang} profile={profile} />)} />
      <Route path="/factory/:segment/:id" element={deptModulePage("FACTORY", <FactoryJobCardPage lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/factory/:segment" element={deptModulePage("FACTORY", <FactorySegmentBoard lang={lang} profile={profile} lookups={lookups} />)} />
      <Route path="/factory/machine-tracking" element={deptModulePage("FACTORY", <FactoryMachineTracking lang={lang} profile={profile} />)} />
      <Route path="/factory/transfer" element={deptModulePage("FACTORY", <FactoryTransfer lang={lang} profile={profile} />)} />
      <Route path="/factory/drawings" element={deptModulePage("FACTORY", <FactoryDrawings lang={lang} profile={profile} />)} />
      <Route path="/factory/inventory-costing" element={deptModulePage("FACTORY", <FactoryInventoryCosting lang={lang} profile={profile} />)} />
      <Route path="/factory/master-report" element={deptModulePage("FACTORY", <FactoryMasterReport lang={lang} profile={profile} />)} />
      <Route path="/product-rnd" element={deptPage("RND")} />
      <Route path="/hr-admin" element={deptPage("HR_ADMIN")} />
      <Route path="/accounts-finance" element={deptPage("ACCOUNTS")} />
      <Route path="/customer-service" element={deptPage("CUST_SERVICE")} />
      <Route path="*" element={
    <div className="app-shell">
      <AppHeader
        moreLabel={t("moreActions", lang)}
        subtitle={`${profile.full_name} · ${profile.roles?.[lang === "gu" ? "name_gu" : "name_en"] || profile.roleCode}`}
        primary={(
          <>
            <ChatNavButton />
            <button
              className="icon-btn bell"
              onClick={() => { setView("notifications"); loadUnread(); }}
              aria-label={t("notifications", lang)}
              title={t("notifications", lang)}
            >
              🔔{unreadCount > 0 && <span className="dot">{unreadCount > 9 ? "9+" : unreadCount}</span>}
            </button>
          </>
        )}
        secondary={[
          { key: "refresh", icon: "🔄", label: t("refresh", lang), iconOnly: true, onClick: () => window.location.reload() },
          { key: "lang", label: lang === "en" ? "ગુજરાતી" : "EN", onClick: () => setLang(lang === "en" ? "gu" : "en") },
          ...(myDepartmentRoute ? [{ key: "departments", icon: "🗼", label: t("departmentsNav", lang), onClick: () => navigate(myDepartmentRoute) }] : []),
          { key: "profile", icon: "👤", label: lang === "gu" ? "મારી પ્રોફાઇલ" : "My Profile", onClick: () => navigate("/profile") },
          { key: "logout", label: t("logout", lang), onClick: handleLogout },
        ]}
      />

      <main className="main-area">
        <NotificationPrompt lang={lang} />
        {profile.permissions.showManagementBadge && <ManagementBadge />}
        {toast && <div className={`msg ${toast.kind}`}>{toast.message}</div>}
        {view === "tasks" && <TodayTasks lang={lang} profile={profile} lookups={lookups} showToast={showToast} />}
        {view === "assign" && <AssignTask key={assignKey} lang={lang} profile={profile} lookups={lookups} showToast={showToast} />}
        {view === "bridges" && <Bridges lang={lang} profile={profile} lookups={lookups} showToast={showToast} />}
        {view === "notifications" && <Notifications lang={lang} showToast={showToast} />}
        {view === "users" && profile.permissions.canViewLeadershipScreens && (
          <UserCreation lang={lang} profile={profile} lookups={lookups} showToast={showToast} />
        )}
        {view === "dashboard" && profile.permissions.canViewLeadershipScreens && (
          <ManagementDashboard lang={lang} lookups={lookups} showToast={showToast} />
        )}
        {view === "auditlog" && profile.permissions.canViewLeadershipScreens && (
          <AuditLog lang={lang} lookups={lookups} showToast={showToast} />
        )}
        {view === "admindepartments" && profile.permissions.isSuperAdmin && (
          <AdminDepartments lang={lang} lookups={lookups} showToast={showToast} onChanged={loadLookups} />
        )}
      </main>

      <nav className="bottom-nav">
        {navItems.map((item) => (
          <button
            key={item.key}
            className={view === item.key ? "active" : ""}
            onClick={() => setView(item.key)}
          >
            <span className="nav-icon" aria-hidden="true">{item.icon}</span>
            {item.label}
          </button>
        ))}
      </nav>
    </div>
      } />
    </Routes>
    </Suspense>
    </>
  );
}
