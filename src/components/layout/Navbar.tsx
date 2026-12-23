import { Link, useLocation } from "react-router-dom";
import { Search, Grid3X3, BarChart3, Rocket, FlaskConical, Bell, BellOff, Loader2, Send, Filter, ChevronDown, Menu, MessageSquare, HelpCircle, TrendingUp, Newspaper, Info, Scale } from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";
import { InstallPWA } from "@/components/InstallPWA";
import { useNotifications } from "@/hooks/useNotifications";
import { useState, useRef, useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import { toast } from "@/hooks/use-toast";
import { CountrySelector } from "@/components/ui/CountrySelector";
import type { CountryId } from "@/components/ui/CountrySelectionModal";
import { FEATURE_FLAGS } from "@/lib/featureFlags";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { User, LogOut, Crown, Shield } from "lucide-react";
import { isAdminScreener, isPaidScreener } from "@/lib/screenerAccess";

const ScreenerTierBadge = ({ path }: { path: string }) => {
  if (isAdminScreener(path)) {
    return (
      <span className="px-1.5 py-px rounded-full text-[9px] font-bold uppercase tracking-wider border bg-rose-500/15 border-rose-500/30 text-rose-400">
        Admin
      </span>
    );
  }
  const paid = isPaidScreener(path);
  return (
    <span className={`px-1.5 py-px rounded-full text-[9px] font-bold uppercase tracking-wider border ${
      paid ? "bg-amber-500/15 border-amber-500/30 text-amber-400" : "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
    }`}>
      {paid ? "Paid" : "Free"}
    </span>
  );
};

interface NavbarProps {
  selectedCountry: CountryId | null;
  onCountryChange: (countryId: CountryId) => void;
}

const Navbar = ({ selectedCountry, onCountryChange }: NavbarProps) => {
  const location = useLocation();
  const { user, userData, logout, isElite, isPro, isAdmin } = useAuth();
  const { isEnabled, isLoading, isSupported, toggleNotifications } = useNotifications();
  const [isSending, setIsSending] = useState(false);
  const [isScreenersOpen, setIsScreenersOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const closeTimeout = useRef<NodeJS.Timeout | null>(null);
  const screenersMenuRef = useRef<HTMLDivElement | null>(null);
  // When opened by a click the menu stays open until the user clicks elsewhere or picks an item;
  // when opened by hovering it closes shortly after the mouse leaves.
  const openedByClick = useRef(false);

  const handleMouseEnter = () => {
    if (closeTimeout.current) clearTimeout(closeTimeout.current);
    setIsScreenersOpen(true);
  };

  const handleMouseLeave = () => {
    if (openedByClick.current) return;
    closeTimeout.current = setTimeout(() => {
      setIsScreenersOpen(false);
    }, 600);
  };

  const toggleScreenersByClick = () => {
    if (closeTimeout.current) clearTimeout(closeTimeout.current);
    const next = !(isScreenersOpen && openedByClick.current);
    openedByClick.current = next;
    setIsScreenersOpen(next);
  };

  // Close on outside click or Escape
  useEffect(() => {
    if (!isScreenersOpen) {
      openedByClick.current = false;
      return;
    }
    const onPointerDown = (e: PointerEvent) => {
      if (screenersMenuRef.current && !screenersMenuRef.current.contains(e.target as Node)) {
        setIsScreenersOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsScreenersOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isScreenersOpen]);

  // Admin: Manual trigger for market mood notification
  const sendMarketMoodNotification = async () => {
    setIsSending(true);
    try {
      const response = await fetch('/api/send-market-mood', {
        method: 'POST',
      });
      const data = await response.json();

      if (data.success) {
        toast({
          title: 'Notification Sent!',
          description: `${data.notification.body} - Sent to ${data.notification.successCount} users`,
        });
      } else {
        throw new Error(data.message || 'Failed to send');
      }
    } catch (error) {
      toast({
        title: 'Failed to Send',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsSending(false);
    }
  };

  const navItems = [
    { path: "/", label: "Dashboard", icon: BarChart3 },
    { path: "/stocks", label: "Stocks", icon: Search },
    { path: "/nifty50", label: "NIFTY", icon: TrendingUp },
    { path: "/daily-news", label: "News", icon: Newspaper },
    { path: "/screeners", label: "Screeners", icon: Filter },
    { path: "/pricing", label: "Packages", icon: Crown },
    { path: "/about", label: "About", icon: Info },
    { path: "/help", label: "Help", icon: HelpCircle },
  ];

  return (
    <nav className="sticky top-0 z-[100] border-b border-border/50 bg-background/80 backdrop-blur-xl">
      <div className="container mx-auto px-4 min-[1700px]:max-w-[1680px] min-[1920px]:max-w-[1840px]">
        <div className="flex h-16 items-center justify-between">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-2 group shrink-0 mr-2 lg:mr-4">
            <div className="relative shrink-0">
              <div className="absolute inset-0 bg-primary/20 blur-lg rounded-full group-hover:bg-primary/30 transition-colors" />
              <img src="/complogo.png" alt="LASA Logo" className="relative h-8 w-8 object-contain" />
            </div>
            <span className="text-base sm:text-lg lg:text-xl font-bold gradient-text whitespace-nowrap">LASA RESEARCH SERVICES</span>
          </Link>

          {/* Navigation Links - Desktop */}
          <div className="hidden xl:flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path ||
                (item.path === "/screeners" && location.pathname.startsWith("/screeners"));

              if (item.path === "/screeners") {
                return (
                  <div
                    key={item.path}
                    ref={screenersMenuRef}
                    className="relative"
                    onMouseEnter={handleMouseEnter}
                    onMouseLeave={handleMouseLeave}
                  >
                    <button
                      type="button"
                      onClick={toggleScreenersByClick}
                      aria-haspopup="true"
                      aria-expanded={isScreenersOpen}
                      className={`nav-link flex items-center gap-2 ${isActive ? "active" : ""}`}
                    >
                      <Icon className="h-4 w-4 hidden min-[1920px]:block" />
                      <span className="hidden sm:inline">{item.label}</span>
                      <ChevronDown className={`h-3 w-3 opacity-50 transition-transform ${isScreenersOpen ? 'rotate-180' : ''}`} />
                    </button>

                    <div 
                      className={`absolute top-full left-0 min-w-[220px] max-h-[calc(100vh-5rem)] overflow-y-auto overscroll-contain p-2 pt-3 bg-background border border-border/50 rounded-xl shadow-2xl transition-all duration-200 z-[150] ${isScreenersOpen ? 'opacity-100 translate-y-0 pointer-events-auto' : 'opacity-0 translate-y-2 pointer-events-none invisible'}`}
                      onMouseEnter={handleMouseEnter}
                      onMouseLeave={handleMouseLeave}
                    >
                      <div className="absolute -top-2 left-0 w-full h-2 bg-transparent" /> { /* Bridge the gap */}
                      {isAdmin && (
                      <Link
                        to="/screeners/alerts"
                        onClick={() => setIsScreenersOpen(false)}
                        className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">Alerts <ScreenerTierBadge path="/screeners/alerts" /></span>
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">F&amp;O Near Weekly EMA</span>
                        </div>
                      </Link>
                      )}
                      <Link
                        to="/screeners/recommendations"
                        onClick={() => setIsScreenersOpen(false)}
                        className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">Short Term Trades <ScreenerTierBadge path="/screeners/recommendations" /></span>
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Holding 1–4 Weeks</span>
                        </div>
                      </Link>
                      <Link
                        to="/screeners/weekly-recommendations"
                        onClick={() => setIsScreenersOpen(false)}
                        className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">Positional Trades <ScreenerTierBadge path="/screeners/weekly-recommendations" /></span>
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Holding 2–6 Months</span>
                        </div>
                      </Link>
                      {isAdmin && (
                      <Link
                        to="/screeners/weekly-screener"
                        onClick={() => setIsScreenersOpen(false)}
                        className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">Weekly Screener <ScreenerTierBadge path="/screeners/weekly-screener" /></span>
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Latest Week</span>
                        </div>
                      </Link>
                      )}
                      {isAdmin && (
                      <Link
                        to="/screeners/breakout-v1"
                        onClick={() => setIsScreenersOpen(false)}
                        className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">Breakout Board v1 <ScreenerTierBadge path="/screeners/breakout-v1" /></span>
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Excel / Tabular</span>
                        </div>
                      </Link>
                      )}
                      {FEATURE_FLAGS.ENABLE_NEW_BREAKOUTS_SCREENER && (
                        <Link
                          to="/screeners/new-breakouts"
                          onClick={() => setIsScreenersOpen(false)}
                          className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                        >
                          <div className="flex flex-col">
                            <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">New Breakouts <ScreenerTierBadge path="/screeners/new-breakouts" /></span>
                            <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Recent Breakouts</span>
                          </div>
                        </Link>
                      )}
                      {FEATURE_FLAGS.ENABLE_BREAKOUT_SCREENER && isAdmin && (
                        <Link
                          to="/screeners/near-resistance"
                          onClick={() => setIsScreenersOpen(false)}
                          className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                        >
                          <div className="flex flex-col">
                            <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">Breakout <ScreenerTierBadge path="/screeners/near-resistance" /></span>
                            <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Bullish Setups</span>
                          </div>
                        </Link>
                      )}
                      {FEATURE_FLAGS.ENABLE_REVERSAL_SCREENER && isAdmin && (
                        <Link
                          to="/screeners/support-reversal"
                          onClick={() => setIsScreenersOpen(false)}
                          className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                        >
                          <div className="flex flex-col">
                            <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">Reversal <ScreenerTierBadge path="/screeners/support-reversal" /></span>
                            <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Potential Reversals</span>
                          </div>
                        </Link>
                      )}
                      {FEATURE_FLAGS.ENABLE_REACTION_ZONE_SCREENER && isAdmin && (
                        <Link
                          to="/screeners/reaction-zone"
                          onClick={() => setIsScreenersOpen(false)}
                          className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                        >
                          <div className="flex flex-col">
                            <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">Reaction Zone <ScreenerTierBadge path="/screeners/reaction-zone" /></span>
                            <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Algo Level Proximity</span>
                          </div>
                        </Link>
                      )}
                      {isAdmin && (
                      <Link
                        to="/screeners/intraday-breakout"
                        onClick={() => setIsScreenersOpen(false)}
                        className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">Intraday Volume Breakout <ScreenerTierBadge path="/screeners/intraday-breakout" /></span>
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Breakout Momentum</span>
                        </div>
                      </Link>
                      )}
                      {isAdmin && (
                      <Link
                        to="/screeners/intraday-breakdown"
                        onClick={() => setIsScreenersOpen(false)}
                        className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">Intraday Breakdown <ScreenerTierBadge path="/screeners/intraday-breakdown" /></span>
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Breakdown Momentum</span>
                        </div>
                      </Link>
                      )}
                      {isAdmin && (
                      <Link
                        to="/screeners/intraday-reversal"
                        onClick={() => setIsScreenersOpen(false)}
                        className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">Intraday Reversal <ScreenerTierBadge path="/screeners/intraday-reversal" /></span>
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">HA Reversal Signals</span>
                        </div>
                      </Link>
                      )}
                      <Link
                        to="/screeners/intraday-breakout-scanner"
                        onClick={() => setIsScreenersOpen(false)}
                        className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">Mean Reversion <ScreenerTierBadge path="/screeners/intraday-breakout-scanner" /></span>
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Reversion + Breakout Pattern</span>
                        </div>
                      </Link>

                      <Link
                        to="/screeners/accumulation-v2"
                        onClick={() => setIsScreenersOpen(false)}
                        className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">Accumulation Scan 2.0 <ScreenerTierBadge path="/screeners/accumulation-v2" /></span>
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Weekly OBV Accumulation</span>
                        </div>
                      </Link>
                      <Link
                        to="/screeners/etf-obv"
                        onClick={() => setIsScreenersOpen(false)}
                        className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">ETF Strength <ScreenerTierBadge path="/screeners/etf-obv" /></span>
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">All ETFs · Weekly Strength</span>
                        </div>
                      </Link>
                      {isAdmin && (
                      <Link
                        to="/screeners/nifty-analysis"
                        onClick={() => setIsScreenersOpen(false)}
                        className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">Optics <ScreenerTierBadge path="/screeners/nifty-analysis" /></span>
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Nifty Options</span>
                        </div>
                      </Link>
                      )}
                      <Link
                        to="/screeners/52-week-high"
                        onClick={() => setIsScreenersOpen(false)}
                        className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">52 Week High <ScreenerTierBadge path="/screeners/52-week-high" /></span>
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Near 52W High</span>
                        </div>
                      </Link>
                      <Link
                        to="/screeners/52-week-low"
                        onClick={() => setIsScreenersOpen(false)}
                        className="block px-3 py-2.5 rounded-lg hover:bg-primary/10 transition-colors group/item mt-1 text-left"
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-semibold flex items-center gap-2 whitespace-nowrap">52 Week Low <ScreenerTierBadge path="/screeners/52-week-low" /></span>
                          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Near 52W Low</span>
                        </div>
                      </Link>
                    </div>
                  </div>
                );
              }

              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`nav-link flex items-center gap-2 ${isActive ? "active" : ""}`}
                >
                  <Icon className="h-4 w-4 hidden min-[1920px]:block" />
                  <span className="hidden sm:inline">{item.label}</span>
                </Link>
              );
            })}
          </div>

          <div className="hidden xl:flex items-center gap-3 min-[1920px]:gap-4">
            {!user && (
              /* Guest: Login CTA - kept first so it's never pushed off-screen by the icon cluster */
              <Link to="/login">
                <Button className="h-10 px-4 gap-2 rounded-xl font-bold bg-primary text-primary-foreground hover:bg-primary/90">
                  <User className="h-4 w-4" />
                  Login
                </Button>
              </Link>
            )}

            {/* Install PWA Button - only shown on very wide screens to keep the bar from overflowing */}
            <div className="hidden 2xl:contents">
              <InstallPWA />
            </div>

            {/* Country Selector - hidden on narrower laptops for the same reason */}
            <div className="hidden min-[1700px]:contents">
              <CountrySelector
                selectedCountry={selectedCountry || 'india'}
                onCountryChange={onCountryChange}
              />
            </div>

            {/* Notification Toggle */}
            {isSupported && (
              <button
                onClick={toggleNotifications}
                disabled={isLoading}
                className={`relative p-2 rounded-lg transition-all duration-200 ${isEnabled
                  ? 'bg-primary/10 border border-primary/20 text-primary hover:bg-primary/20'
                  : 'bg-white/5 border border-white/10 text-muted-foreground hover:bg-white/10 hover:text-foreground'
                  }`}
                title={isEnabled ? 'Disable notifications' : 'Enable notifications'}
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isEnabled ? (
                  <Bell className="h-4 w-4" />
                ) : (
                  <BellOff className="h-4 w-4" />
                )}
                {isEnabled && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-primary" />
                  </span>
                )}
              </button>
            )}

            <ThemeToggle />

            {/* Account menu: shown to everyone (Compliance lives here); account items only when signed in */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="relative h-10 w-auto px-2 flex items-center gap-2 hover:bg-white/5 group border border-white/5 rounded-xl">
                  <div className="h-7 w-7 rounded-lg bg-primary/20 flex items-center justify-center ring-1 ring-primary/40">
                    <User className="h-4 w-4 text-primary" />
                  </div>
                  <div className="hidden min-[1920px]:flex flex-col items-start gap-0.5">
                    <span className="text-sm font-semibold truncate max-w-[100px]">
                      {userData?.name || "User"}
                    </span>
                    <span className="text-[10px] text-muted-foreground uppercase tracking-tight">
                      {isElite ? 'Elite Member' : isPro ? 'Pro Member' : 'Free Tier'}
                    </span>
                  </div>
                  <ChevronDown className="h-3 w-3 opacity-50 group-hover:opacity-100 transition-opacity" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-56 mt-2 bg-background/95 backdrop-blur-xl border-white/10" align="end" forceMount>
                <DropdownMenuLabel className="font-normal">
                  <div className="flex flex-col space-y-1">
                    <p className="text-sm font-medium leading-none">{user ? (userData?.name || "User") : "Guest"}</p>
                    {user && (
                      <>
                        <p className="text-xs leading-none text-muted-foreground truncate max-w-[180px]">
                          {user?.email || user?.phoneNumber || "No contact info"}
                        </p>
                        <p className="text-[10px] leading-none text-muted-foreground uppercase tracking-tight pt-0.5">
                          {isElite ? 'Elite Member' : isPro ? 'Pro Member' : 'Free Tier'}
                        </p>
                      </>
                    )}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator className="bg-white/10" />
                <Link to="/sebi-compliance">
                  <DropdownMenuItem className="focus:bg-primary/10 cursor-pointer py-2.5">
                    <Scale className="mr-2 h-4 w-4" />
                    <span>Compliance</span>
                  </DropdownMenuItem>
                </Link>
                {!user && (
                  <Link to="/login">
                    <DropdownMenuItem className="focus:bg-primary/10 cursor-pointer py-2.5">
                      <User className="mr-2 h-4 w-4" />
                      <span>Login</span>
                    </DropdownMenuItem>
                  </Link>
                )}
                {user && (<>
                <DropdownMenuSeparator className="bg-white/10" />
                <Link to="/pricing">
                  <DropdownMenuItem className="focus:bg-primary/10 cursor-pointer py-2.5">
                    <User className="mr-2 h-4 w-4" />
                    <span>Account Profile</span>
                  </DropdownMenuItem>
                </Link>
                <Link to="/pricing">
                  <DropdownMenuItem
                    className="focus:bg-success/10 cursor-pointer py-2.5 text-success font-medium"
                  >
                    <Crown className="mr-2 h-4 w-4" />
                    <span>Upgrade to Pro</span>
                  </DropdownMenuItem>
                </Link>
                <DropdownMenuSeparator className="bg-white/10" />

                {/* Admin Quick Action (previously static buttons) */}
                <DropdownMenuItem
                  className="focus:bg-white/5 cursor-pointer py-2.5"
                  onClick={() => toast({ title: "Feedback", description: "Coming Soon! We'd love to hear from you." })}
                >
                  <MessageSquare className="mr-2 h-4 w-4" />
                  <span>Feedback</span>
                </DropdownMenuItem>

                <DropdownMenuSeparator className="bg-white/10" />
                <DropdownMenuItem className="focus:bg-destructive/10 text-destructive cursor-pointer py-2.5" onClick={() => logout()}>
                  <LogOut className="mr-2 h-4 w-4" />
                  <span>Logout</span>
                </DropdownMenuItem>
                </>)}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Mobile Right Actions (Top Row) */}
          <div className="xl:hidden flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Notification Toggle - Mobile Header */}
            {isSupported && (
              <button
                onClick={toggleNotifications}
                disabled={isLoading}
                className={`relative p-1.5 rounded-lg transition-all duration-200 ${isEnabled
                  ? 'bg-primary/10 border border-primary/20 text-primary'
                  : 'bg-white/5 border border-white/10 text-muted-foreground'
                  }`}
                title={isEnabled ? 'Disable notifications' : 'Enable notifications'}
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isEnabled ? (
                  <Bell className="h-4 w-4" />
                ) : (
                  <BellOff className="h-4 w-4" />
                )}
                {isEnabled && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-primary" />
                  </span>
                )}
              </button>
            )}

            <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-white/5">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[80vw] sm:w-[350px] p-6 pt-10 border-l border-white/10 bg-[#060606] overflow-y-auto">
                <div className="flex flex-col min-h-full gap-6 pb-8">
                  {/* Mobile User Profile & Packages Card */}
                  <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-xl bg-primary/20 flex items-center justify-center ring-1 ring-primary/40">
                          <User className="h-5 w-5 text-primary" />
                        </div>
                        <div className="flex flex-col">
                          <span className="text-sm font-semibold text-white truncate max-w-[120px]">
                            {userData?.name || "User"}
                          </span>
                          <span className="text-[10px] text-muted-foreground uppercase tracking-tight">
                            {isElite ? 'Elite Member' : isPro ? 'Pro Member' : 'Free Tier'}
                          </span>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500/10 border border-amber-500/20 text-amber-400">
                        {isElite ? 'Elite' : isPro ? 'Pro' : 'Free'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <Link
                        to="/pricing"
                        onClick={() => setIsMobileMenuOpen(false)}
                        className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-xs font-semibold text-white transition-all"
                      >
                        <User className="h-3.5 w-3.5 text-primary" />
                        <span>Account</span>
                      </Link>
                      <Link
                        to="/pricing"
                        onClick={() => setIsMobileMenuOpen(false)}
                        className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-gradient-to-r from-amber-500/20 to-emerald-500/20 border border-amber-500/30 hover:from-amber-500/30 hover:to-emerald-500/30 text-xs font-bold text-amber-300 transition-all shadow-lg shadow-amber-500/10"
                      >
                        <Crown className="h-3.5 w-3.5 text-amber-400" />
                        <span>Packages</span>
                      </Link>
                      <Link
                        to="/sebi-compliance"
                        onClick={() => setIsMobileMenuOpen(false)}
                        className="col-span-2 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-xs font-semibold text-white transition-all"
                      >
                        <Scale className="h-3.5 w-3.5 text-primary" />
                        <span>Compliance</span>
                      </Link>
                    </div>
                  </div>

                  {/* Mobile Nav Links */}
                  <div className="flex flex-col gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Menu</h3>
                    {navItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = location.pathname === item.path ||
                        (item.path === "/screeners" && location.pathname.startsWith("/screeners"));

                      if (item.path === "/screeners") {
                        return (
                          <div key={item.path} className="space-y-1">
                            <Link
                              to="/screeners"
                              onClick={() => setIsMobileMenuOpen(false)}
                              className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-colors ${isActive ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-white/5 hover:text-foreground"}`}
                            >
                              <Icon className="h-5 w-5" />
                              <span className="font-medium">Screeners</span>
                            </Link>
                            <div className="pl-12 space-y-1 border-l border-white/5 ml-6">
                              {isAdmin && <Link to="/screeners/alerts" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">Alerts</Link>}
                              <Link to="/screeners/recommendations" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">Short Term Trades</Link>
                              <Link to="/screeners/weekly-recommendations" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">Positional Trades</Link>
                              {isAdmin && <Link to="/screeners/weekly-screener" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">Weekly Screener</Link>}
                              {isAdmin && <Link to="/screeners/breakout-v1" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">Breakout Board v1</Link>}
                              {FEATURE_FLAGS.ENABLE_NEW_BREAKOUTS_SCREENER && (
                                <Link to="/screeners/new-breakouts" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">New Breakouts</Link>
                              )}
                              {FEATURE_FLAGS.ENABLE_BREAKOUT_SCREENER && isAdmin && <Link to="/screeners/near-resistance" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">Breakout</Link>}
                              {FEATURE_FLAGS.ENABLE_REVERSAL_SCREENER && isAdmin && <Link to="/screeners/support-reversal" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">Reversal</Link>}
                              {FEATURE_FLAGS.ENABLE_REACTION_ZONE_SCREENER && isAdmin && <Link to="/screeners/reaction-zone" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">Reaction Zone</Link>}
                              {isAdmin && <Link to="/screeners/intraday-breakout" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">Intraday Volume Breakout</Link>}
                              {isAdmin && <Link to="/screeners/intraday-breakdown" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">Intraday Breakdown</Link>}
                              {isAdmin && <Link to="/screeners/intraday-reversal" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">Intraday Reversal</Link>}
                              <Link to="/screeners/intraday-breakout-scanner" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">Mean Reversion</Link>

                              <Link to="/screeners/accumulation-v2" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">Accumulation Scan 2.0</Link>
                              <Link to="/screeners/etf-obv" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">ETF Strength</Link>
                              {isAdmin && <Link to="/screeners/nifty-analysis" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">Optics</Link>}
                              <Link to="/screeners/52-week-high" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">52 Week High</Link>
                              <Link to="/screeners/52-week-low" onClick={() => setIsMobileMenuOpen(false)} className="block px-4 py-2 text-sm text-muted-foreground hover:text-primary transition-colors">52 Week Low</Link>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <Link
                          key={item.path}
                          to={item.path}
                          onClick={() => setIsMobileMenuOpen(false)}
                          className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-colors ${isActive ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-white/5 hover:text-foreground"}`}
                        >
                          <Icon className="h-5 w-5" />
                          <span className="font-medium">{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>

                  <div className="h-px bg-white/10 my-2" />

                  {/* Mobile Actions */}
                  <div className="flex flex-col gap-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Settings & Actions</h3>

                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">Theme</span>
                      <ThemeToggle />
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">Region</span>
                      <CountrySelector
                        selectedCountry={selectedCountry || 'india'}
                        onCountryChange={onCountryChange}
                        showNameOnMobile={true}
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">Notifications</span>
                      {isSupported && (
                        <button
                          onClick={toggleNotifications}
                          disabled={isLoading}
                          className={`relative p-2 rounded-lg transition-all duration-200 ${isEnabled
                            ? 'bg-primary/10 border border-primary/20 text-primary'
                            : 'bg-white/5 border border-white/10 text-muted-foreground'
                            }`}
                        >
                          {isLoading ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : isEnabled ? (
                            <Bell className="h-4 w-4" />
                          ) : (
                            <BellOff className="h-4 w-4" />
                          )}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-muted-foreground">Feedback</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => toast({ title: "Feedback", description: "Coming Soon! We'd love to hear from you." })}
                        className="h-8 w-8 hover:bg-primary/10 hover:text-primary"
                      >
                        <MessageSquare className="h-4 w-4" />
                      </Button>
                    </div>

                    <div className="h-px bg-white/10 my-2" />

                    {!user ? (
                      <Link to="/login" onClick={() => setIsMobileMenuOpen(false)}>
                        <Button className="w-full justify-start gap-3 h-11 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90">
                          <User className="h-5 w-5" />
                          <span>Login</span>
                        </Button>
                      </Link>
                    ) : (
                      <Button
                        variant="destructive"
                        className="w-full justify-start gap-3 h-11 rounded-xl"
                        onClick={() => logout()}
                      >
                        <LogOut className="h-5 w-5" />
                        <span>Logout</span>
                      </Button>
                    )}
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>

        {/* Mobile Quick Action Bar - Shifted just below header LASA RESEARCH SERVICES */}
        <div className="xl:hidden flex items-center justify-between py-1.5 px-0.5 border-t border-border/30 gap-1 w-full overflow-x-hidden">
          <Link
            to="/"
            onClick={() => setIsMobileMenuOpen(false)}
            className={`flex-1 flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-colors ${location.pathname === "/" ? "bg-primary/15 text-primary font-semibold" : "text-muted-foreground hover:text-foreground"}`}
          >
            <BarChart3 className="h-4 w-4" />
            <span className="text-[9px] font-medium mt-0.5 leading-tight">Dashboard</span>
          </Link>
          <Link
            to="/stocks"
            onClick={() => setIsMobileMenuOpen(false)}
            className={`flex-1 flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-colors ${location.pathname === "/stocks" ? "bg-primary/15 text-primary font-semibold" : "text-muted-foreground hover:text-foreground"}`}
          >
            <Search className="h-4 w-4" />
            <span className="text-[9px] font-medium mt-0.5 leading-tight">Stocks</span>
          </Link>
          <Link
            to="/nifty50"
            onClick={() => setIsMobileMenuOpen(false)}
            className={`flex-1 flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-colors ${location.pathname === "/nifty50" ? "bg-primary/15 text-primary font-semibold" : "text-muted-foreground hover:text-foreground"}`}
          >
            <TrendingUp className="h-4 w-4" />
            <span className="text-[9px] font-medium mt-0.5 leading-tight">NIFTY</span>
          </Link>
          <Link
            to="/screeners"
            onClick={() => setIsMobileMenuOpen(false)}
            className={`flex-1 flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-colors ${location.pathname.startsWith("/screeners") ? "bg-primary/15 text-primary font-semibold" : "text-muted-foreground hover:text-foreground"}`}
          >
            <Filter className="h-4 w-4" />
            <span className="text-[9px] font-medium mt-0.5 leading-tight">Screeners</span>
          </Link>
          <Link
            to="/daily-news"
            onClick={() => setIsMobileMenuOpen(false)}
            className={`flex-1 flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-colors ${location.pathname === "/daily-news" ? "bg-primary/15 text-primary font-semibold" : "text-muted-foreground hover:text-foreground"}`}
          >
            <Newspaper className="h-4 w-4" />
            <span className="text-[9px] font-medium mt-0.5 leading-tight">News</span>
          </Link>
          <Link
            to="/pricing"
            onClick={() => setIsMobileMenuOpen(false)}
            className={`flex-1 flex flex-col items-center justify-center py-1 px-0.5 rounded-lg transition-colors ${location.pathname === "/pricing" ? "bg-amber-500/20 text-amber-400 font-semibold" : "text-amber-400/80 hover:text-amber-400"}`}
          >
            <Crown className="h-4 w-4" />
            <span className="text-[9px] font-medium mt-0.5 leading-tight">Packages</span>
          </Link>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
