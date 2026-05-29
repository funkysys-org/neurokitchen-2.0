import { useState } from 'react';
import { Sidebar, Section } from './components/Sidebar';
import { ShoppingLists } from './sections/ShoppingLists';
import { Inventory } from './sections/Inventory';
import { Recipes } from './sections/Recipes';
import { MealPlan } from './sections/MealPlan';
import { Chat } from './sections/Chat';
import { Settings } from './sections/Settings';
import { Login, AuthUser } from './sections/Login';
import { setAuthToken } from './api/client';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { useLocale } from './i18n';
import { ShoppingCart, Package, BookOpen, CalendarDays, MessageSquare, Settings as SettingsIcon, Menu, LogOut, User } from 'lucide-react';

const TOKEN_KEY = 'grocy_token';
const USER_KEY = 'grocy_user';

function App() {
  const { t } = useLocale();
  const [section, setSection] = useState<Section>('shopping');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<AuthUser | null>(() => {
    const stored = localStorage.getItem(USER_KEY);
    return stored ? JSON.parse(stored) as AuthUser : null;
  });

  const handleLogin = (newToken: string, newUser: AuthUser) => {
    localStorage.setItem(TOKEN_KEY, newToken);
    localStorage.setItem(USER_KEY, JSON.stringify(newUser));
    setAuthToken(newToken);
    setToken(newToken);
    setUser(newUser);
  };

  const handleLogout = () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setAuthToken(null);
    setToken(null);
    setUser(null);
  };

  if (!token || !user) {
    return <Login onLogin={handleLogin} />;
  }

  const SECTION_META: Record<Section, { title: string; icon: React.ComponentType<{ className?: string }> }> = {
    shopping: { title: t.nav_shopping, icon: ShoppingCart },
    inventory: { title: t.nav_inventory, icon: Package },
    recipes: { title: t.nav_recipes, icon: BookOpen },
    mealplan: { title: t.nav_mealplan, icon: CalendarDays },
    chat: { title: t.nav_chat, icon: MessageSquare },
    settings: { title: t.nav_settings, icon: SettingsIcon },
  };

  const meta = SECTION_META[section];
  const Icon = meta.icon;

  const displayName = user.first_name
    ? `${user.first_name}${user.last_name ? ' ' + user.last_name : ''}`
    : user.username;

  return (
    <div className="flex h-screen bg-surface-50 overflow-hidden">
      {/* Mobile overlay */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 md:hidden"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div className={`
        fixed inset-y-0 left-0 z-40 md:relative md:flex md:flex-shrink-0
        transition-transform duration-300
        ${mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
      `}>
        <Sidebar
          active={section}
          onSelect={(s) => {
            setSection(s);
            setMobileSidebarOpen(false);
          }}
          collapsed={sidebarCollapsed}
          onToggle={() => setSidebarCollapsed(c => !c)}
        />
      </div>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top header */}
        <header className="flex-shrink-0 h-16 bg-white border-b border-surface-200 flex items-center gap-4 px-6">
          <button
            onClick={() => setMobileSidebarOpen(true)}
            className="md:hidden p-2 rounded-lg hover:bg-surface-100 text-gray-500 transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-3 flex-1">
            <div className="w-8 h-8 rounded-lg bg-surface-100 flex items-center justify-center">
              <Icon className="w-4 h-4 text-gray-500" />
            </div>
            <h1 className="font-semibold text-gray-800">{meta.title}</h1>
          </div>

          {/* Language switcher + user info + logout */}
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-50 border border-surface-200">
              <User className="w-3.5 h-3.5 text-gray-400" />
              <span className="text-sm text-gray-600 font-medium">{displayName}</span>
            </div>
            <button
              onClick={handleLogout}
              title={t.login_sign_out}
              className="p-2 rounded-lg hover:bg-surface-100 text-gray-400 hover:text-gray-600 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Scrollable content */}
        <main className={`flex-1 p-6 ${section === 'chat' ? 'overflow-hidden flex flex-col' : 'overflow-y-auto'}`}>
          {section === 'shopping' && <ShoppingLists />}
          {section === 'inventory' && <Inventory />}
          {section === 'recipes' && <Recipes />}
          {section === 'mealplan' && <MealPlan />}
          {section === 'chat' && <Chat />}
          {section === 'settings' && <Settings />}
        </main>
      </div>
    </div>
  );
}

export default App;
