import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { useState, useEffect } from "react";
import Navbar from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { StickyFooter } from "@/components/layout/StickyFooter";
import { AIChatbot } from "@/components/AIChatbot";
import { Analytics } from "@vercel/analytics/react";
import Dashboard from "@/pages/Dashboard";
import StockAnalysis from "@/pages/StockAnalysis";
import Sectors from "@/pages/Sectors";
import Multibagger from "@/pages/Multibagger";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
//screeners 
import Screeners from "@/pages/Screeners";
import NearResistance from "@/pages/NearResistance";
import SupportReversal from "@/pages/SupportReversal";
import ReactionZone from "@/pages/ReactionZone";
import IntradayBreakout from "@/pages/IntradayBreakout";
import IntradayBreakdown from "@/pages/IntradayBreakdown";
import IntradayBreakoutScanner from "@/pages/IntradayBreakoutScanner";
import IntradayReversal from "@/pages/IntradayReversal";
import BreakoutBoardV1 from "@/pages/BreakoutBoardV1";
import NewBreakouts from "@/pages/NewBreakouts";
import AccumulationScanV2 from "@/pages/AccumulationScanV2";
import AlertsScreener from "@/pages/AlertsScreener";
import EtfScreener from "@/pages/EtfScreener";
import WeeklyScreener from "@/pages/WeeklyScreener";
import NiftyAnalysis from "@/pages/NiftyAnalysis";
import ExitTargetScreener from "@/pages/ExitTargetScreener";
import WeeklyRecommendationScreener from "@/pages/WeeklyRecommendationScreener";
import Week52High from "@/pages/Week52High";
import Week52Low from "@/pages/Week52Low";
import Nifty50 from "@/pages/Nifty50";
import DailyNews from "@/pages/DailyNews";
import Backtests from "@/pages/Backtests";
import Admin from "@/pages/Admin";
import Help from "@/pages/Help";
import Pricing from "@/pages/Pricing";
import SebiCompliance from "@/pages/SebiCompliance";
import About from "@/pages/About";
import NotFound from "./pages/NotFound";
import TradeBarPreview from "@/pages/preview/TradeBarPreview";
import TradeTilesPreview from "@/pages/preview/TradeTilesPreview";
import { startAutoRefresh } from "@/lib/googleSheetsService";
import { OnboardingModal } from "@/components/ui/OnboardingModal";
import { CountrySelectionModal, type CountryId } from "@/components/ui/CountrySelectionModal";
import { TraderTypeModal, type TraderType } from "@/components/ui/TraderTypeModal";
import { DisclaimerModal } from "@/components/auth/DisclaimerModal";
import { LoginNudgeModal } from "@/components/auth/LoginNudgeModal";



import { SplashScreen } from "@/components/ui/SplashScreen";
import { useActivityLogger } from "@/hooks/useActivityLogger";
import { AuthProvider, useAuth, hasAcceptedDisclaimer } from "@/context/AuthContext";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { AdminRoute } from "@/components/auth/AdminRoute";
import Login from "@/pages/Login";
import { ProfileSetupModal } from "@/components/auth/ProfileSetupModal";
import { useNotifications } from "@/hooks/useNotifications";
import { NotificationPromptBanner } from "@/components/layout/NotificationPromptBanner";

const queryClient = new QueryClient();

const AppContent = () => {
  useNotifications(); // Mount notification listener globally across app
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showCountrySelection, setShowCountrySelection] = useState(false);
  const [showTraderTypeSelection, setShowTraderTypeSelection] = useState(false);
  const [showProfileSetup, setShowProfileSetup] = useState(false);
  const [slidesFinishedSession, setSlidesFinishedSession] = useState(false);
  const [traderTypeFinishedSession, setTraderTypeFinishedSession] = useState(false);
  const [profileSetupFinishedSession, setProfileSetupFinishedSession] = useState(false);
  const { userData, updateUserData, user, loading: authLoading } = useAuth();
  const [selectedCountry, setSelectedCountry] = useState<CountryId>('india');
  const location = useLocation();
  const navigate = useNavigate();
  const isLoginPage = location.pathname === "/login";

  // A signed-in user with no disclaimer acceptance on record (e.g. closed the tab before finishing
  // sign-up) is sent back to the login page to complete it. Legal pages stay readable.
  useEffect(() => {
    if (FEATURE_FLAGS.BYPASS_LOGIN || !user || !userData || hasAcceptedDisclaimer(userData)) return;
    const path = location.pathname;
    if (path === "/login" || path === "/admin" || path === "/terms" || path === "/sebi-compliance") return;
    navigate("/login", { replace: true, state: { from: path + location.search } });
  }, [user, userData, location.pathname, location.search, navigate]);

  useEffect(() => {
    startAutoRefresh();
  }, []);

  // Sync state with userData when it loads
  useEffect(() => {
    if (userData) {
      if (userData.selectedCountry) {
        setSelectedCountry(userData.selectedCountry as CountryId);
      }
    }
  }, [userData]);

  const isAdminPath = location.pathname === "/admin";

  // Automatically show onboarding steps sequentially if required after auth is ready
  useEffect(() => {
    // Only trigger if we've bypassed or finished the landing page, not on admin/login path, and have userData
    if (FEATURE_FLAGS.ENABLE_ONBOARDING && !isAdminPath && !isLoginPage && userData) {
      // 1. Check for Onboarding Slides
      if (!userData.hasSeenOnboarding && !showOnboarding && !slidesFinishedSession) {
        setShowOnboarding(true);
      }
      // 2. Check for Trader Type (only if onboarding slides are done)
      else if (FEATURE_FLAGS.ENABLE_TRADER_TYPE_ONBOARDING && (userData.hasSeenOnboarding || slidesFinishedSession) && !userData.traderType && !showTraderTypeSelection && !traderTypeFinishedSession) {
        setShowTraderTypeSelection(true);
      }
      // 3. Check for Profile Setup - Name & Checkbox (only after trader type OR if trader type skipped)
      else if (((!FEATURE_FLAGS.ENABLE_TRADER_TYPE_ONBOARDING || (userData.traderType || traderTypeFinishedSession)) && (userData.hasSeenOnboarding || slidesFinishedSession)) && !userData.hasCompletedProfile && !showProfileSetup && !profileSetupFinishedSession) {
        setShowProfileSetup(true);
      }
    }
  }, [userData, showOnboarding, slidesFinishedSession, isAdminPath, showTraderTypeSelection, showProfileSetup, traderTypeFinishedSession, profileSetupFinishedSession]);

  // Track activity
  useActivityLogger();

  const handleOnboardingComplete = () => {
    setShowOnboarding(false);
    setSlidesFinishedSession(true); // Prevent re-triggering in same session
    updateUserData({
      hasSeenOnboarding: true,
    });
  };

  const handleCountrySelect = (countryId: CountryId) => {
    setSelectedCountry(countryId);
    updateUserData({ selectedCountry: countryId });
    setShowCountrySelection(false);

    // After country, check if trader type is needed
    if (!userData?.traderType) {
      setShowTraderTypeSelection(true);
    } else {
      window.dispatchEvent(new CustomEvent("onboardingComplete"));
    }
  };

  const handleTraderTypeSelect = (type: TraderType) => {
    setShowTraderTypeSelection(false);
    setTraderTypeFinishedSession(true);
    updateUserData({ traderType: type });
  };

  const handleProfileSetupComplete = (userName: string) => {
    setShowProfileSetup(false);
    setProfileSetupFinishedSession(true);
    updateUserData({
      name: userName,
      hasCompletedProfile: true
    });
  };

  const handleCountryChange = (countryId: CountryId) => {
    setSelectedCountry(countryId);
    updateUserData({ selectedCountry: countryId });
  };

  // Determine if the main app content should be visible
  // We show main content if:
  // 1. It's the login page
  // 2. User is fully onboarded
  // 3. User is NOT logged in (to allow ProtectedRoute to redirect to /login)
  const isFullyOnboarded = !!(userData?.disclaimerAcceptedAt || FEATURE_FLAGS.BYPASS_LOGIN || !FEATURE_FLAGS.ENABLE_LEGAL_DISCLAIMER);
  const showMainContent = isLoginPage || isFullyOnboarded || !user;

  // Navbar visibility: ONLY show if fully onboarded (or logged out and not on login page)
  const shouldShowNavbar = !isLoginPage && (isFullyOnboarded || !user);

  // Show splash only while auth state is resolving, or while we're logged in but still
  // waiting on the Firestore user profile. Live market data is NOT a blocking condition:
  // the dashboard renders instantly from bundled/cached data and streams live updates in
  // behind the scenes, with each screener showing its own local loading state.
  if (authLoading || (user && !userData)) {
    return <SplashScreen progress={100} />;
  }

  return (
    <div className="min-h-screen bg-background text-foreground transition-colors duration-300 flex flex-col pb-16">
      <NotificationPromptBanner />
      <OnboardingModal
        isOpen={showOnboarding}
        onOpenChange={setShowOnboarding}
        onComplete={handleOnboardingComplete}
      />

      {FEATURE_FLAGS.ENABLE_LEGAL_DISCLAIMER && !FEATURE_FLAGS.BYPASS_LOGIN && <DisclaimerModal />}

      <TraderTypeModal
        isOpen={showTraderTypeSelection}
        onSelect={handleTraderTypeSelect}
      />

      <ProfileSetupModal
        isOpen={showProfileSetup}
        onComplete={handleProfileSetupComplete}
      />

      {showMainContent ? (
        <>
          {shouldShowNavbar && <Navbar selectedCountry={selectedCountry} onCountryChange={handleCountryChange} />}
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/" element={<ProtectedRoute allowAnonymous><Dashboard /></ProtectedRoute>} />
            <Route path="/stocks" element={<ProtectedRoute allowAnonymous><StockAnalysis /></ProtectedRoute>} />
            <Route path="/sectors" element={<ProtectedRoute allowAnonymous><Sectors /></ProtectedRoute>} />
            <Route path="/multibagger" element={<ProtectedRoute allowAnonymous><Multibagger /></ProtectedRoute>} />
            <Route path="/screeners" element={<ProtectedRoute allowAnonymous><Screeners /></ProtectedRoute>} />
            <Route path="/screeners/near-resistance" element={FEATURE_FLAGS.ENABLE_BREAKOUT_SCREENER ? <AdminRoute><NearResistance /></AdminRoute> : <Navigate to="/screeners" replace />} />
            <Route path="/screeners/support-reversal" element={FEATURE_FLAGS.ENABLE_REVERSAL_SCREENER ? <AdminRoute><SupportReversal /></AdminRoute> : <Navigate to="/screeners" replace />} />
            <Route path="/screeners/reaction-zone" element={FEATURE_FLAGS.ENABLE_REACTION_ZONE_SCREENER ? <AdminRoute><ReactionZone /></AdminRoute> : <Navigate to="/screeners" replace />} />
            <Route path="/screeners/intraday-breakout" element={<AdminRoute><IntradayBreakout /></AdminRoute>} />
            <Route path="/screeners/intraday-breakdown" element={<AdminRoute><IntradayBreakdown /></AdminRoute>} />
            <Route path="/screeners/intraday-breakout-scanner" element={<ProtectedRoute allowAnonymous><IntradayBreakoutScanner /></ProtectedRoute>} />
            <Route path="/screeners/intraday-reversal" element={<AdminRoute><IntradayReversal /></AdminRoute>} />
            <Route path="/screeners/nifty-analysis" element={<AdminRoute><NiftyAnalysis /></AdminRoute>} />
            <Route path="/screeners/breakout-v1" element={<AdminRoute><BreakoutBoardV1 /></AdminRoute>} />
            <Route path="/screeners/new-breakouts" element={<ProtectedRoute allowAnonymous><NewBreakouts /></ProtectedRoute>} />
            {/* Replaced by Accumulation Scan 2.0; keep old links working */}
            <Route path="/screeners/obv-accumulation" element={<Navigate to="/screeners/accumulation-v2" replace />} />
            <Route path="/screeners/accumulation-v2" element={<ProtectedRoute allowAnonymous><AccumulationScanV2 /></ProtectedRoute>} />
            <Route path="/screeners/weekly-screener" element={<AdminRoute><WeeklyScreener /></AdminRoute>} />
            <Route path="/screeners/alerts" element={<AdminRoute><AlertsScreener /></AdminRoute>} />
            <Route path="/screeners/etf-obv" element={<ProtectedRoute allowAnonymous><EtfScreener /></ProtectedRoute>} />
            <Route path="/screeners/recommendations" element={<ProtectedRoute allowAnonymous><ExitTargetScreener /></ProtectedRoute>} />
            <Route path="/screeners/weekly-recommendations" element={<ProtectedRoute allowAnonymous><WeeklyRecommendationScreener /></ProtectedRoute>} />
            <Route path="/screeners/52-week-high" element={<ProtectedRoute allowAnonymous><Week52High /></ProtectedRoute>} />
            <Route path="/screeners/52-week-low" element={<ProtectedRoute allowAnonymous><Week52Low /></ProtectedRoute>} />
            <Route path="/screeners/weekly-recommendation" element={<Navigate to="/screeners/weekly-recommendations" replace />} />
            <Route path="/screeners/exit-target" element={<Navigate to="/screeners/recommendations" replace />} />
            <Route path="/nifty50" element={<ProtectedRoute allowAnonymous><Nifty50 /></ProtectedRoute>} />
            <Route path="/daily-news" element={<ProtectedRoute allowAnonymous><DailyNews /></ProtectedRoute>} />
            <Route path="/backtests" element={<ProtectedRoute allowAnonymous><Backtests /></ProtectedRoute>} />
            <Route path="/admin" element={<ProtectedRoute><Admin /></ProtectedRoute>} />
            <Route path="/help" element={<ProtectedRoute allowAnonymous><Help /></ProtectedRoute>} />
            <Route path="/pricing" element={<ProtectedRoute allowAnonymous><Pricing /></ProtectedRoute>} />
            {/* Terms & Conditions now live with the other policies */}
            <Route path="/terms" element={<Navigate to="/sebi-compliance#terms" replace />} />
            <Route path="/sebi-compliance" element={<SebiCompliance />} />
            <Route path="/about" element={<About />} />
            <Route path="/preview/trade-bar" element={<TradeBarPreview />} />
            <Route path="/preview/trade-tiles" element={<TradeTilesPreview />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          {!isLoginPage && <Footer />}
          {!isLoginPage && <StickyFooter />}
          {!isLoginPage && <AIChatbot />}
          {/* Legal pages stay readable so visitors can see what they agree to before signing in */}
          {!isLoginPage && !["/terms", "/sebi-compliance"].includes(location.pathname) && <LoginNudgeModal />}
        </>
      ) : (
        <div className="flex-1 flex items-center justify-center bg-black">
          {/* Dashboard is hidden during onboarding stage */}
          <div className="max-w-md w-full p-8 text-center space-y-4">
            <div className="animate-pulse space-y-4">
              <div className="h-4 bg-white/5 rounded w-3/4 mx-auto"></div>
              <div className="h-4 bg-white/5 rounded w-1/2 mx-auto"></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <AuthProvider>
            <AppContent />
          </AuthProvider>
          <Analytics />
        </BrowserRouter>
      </TooltipProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
