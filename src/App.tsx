import React, { useState, useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AIRecipe, FilterState, Difficulty, CookingHistoryItem } from "./types";
import RecipeDetailModal from "./components/RecipeDetailModal";
import { alarmSoundEngine } from "./utils/audio";
import { auth, googleAuthProvider, db, isFirebaseAvailable, handleFirestoreError, OperationType } from "./lib/firebase";
import { onAuthStateChanged, signInWithPopup, signOut, GoogleAuthProvider } from "firebase/auth";
import { doc, setDoc, deleteDoc, getDocs, collection } from "firebase/firestore";
import { LogIn, LogOut, RefreshCw, Eye, Trash2, CalendarRange, Sparkles, ClipboardCheck, Wifi, WifiOff, Settings, Bot, Share2, Check, Wand2, Image } from "lucide-react";
import { CURATED_RECIPES } from "./data/curatedRecipes";
import { generate1000Languages, LOCALIZATIONS, t as globalT } from "./data/languages";
import CookModePanel from "./components/CookModePanel";
import GlobalCutleryGuide from "./components/GlobalCutleryGuide";
import { COMMON_ALLERGENS, getRecipeAllergens } from "./utils/allergenHelper";
import SeasonalChefsTip from "./components/SeasonalChefsTip";
import RecipeDifficultyBadge from "./components/RecipeDifficultyBadge";
import { normalizeRecipe } from "./utils/recipe";
import AppSplashScreen from "./components/AppSplashScreen";
import { GeminiChefChat } from "./components/GeminiChefChat";
import { GroceryOrderModal } from "./components/GroceryOrderModal";
import { apiUrl } from "./lib/api";

const containerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05
    }
  }
};

const cardVariants = {
  hidden: { opacity: 0, y: 16 },
  show: { 
    opacity: 1, 
    y: 0,
    transition: {
      type: "spring",
      stiffness: 240,
      damping: 20
    }
  }
};

const THEMES = {
  forest: {
    primary: "#1E3D2F",
    accent: "#D95F2B",
    white: "#FFFFFF",
    bg: "#FAF8F4",
    border: "#EEDECA",
    text: "#1E293B",
    muted: "#64748B",
    chip: "#F1F5F9",
    lightGreen: "#E6F4EC",
    green: "#2B6B44",
    orange: "#FFF1EA"
  },
  slate: {
    primary: "#1E293B",
    accent: "#3B82F6",
    white: "#FFFFFF",
    bg: "#F8FAFC",
    border: "#CBD5E1",
    text: "#0F172A",
    muted: "#64748B",
    chip: "#F1F5F9",
    lightGreen: "#DBEAFE",
    green: "#10B981",
    orange: "#EFF6FF"
  },
  charcoal: {
    primary: "#111827",
    accent: "#F59E0B",
    white: "#1F2937",
    bg: "#111827",
    border: "#374151",
    text: "#F9FAFB",
    muted: "#9CA3AF",
    chip: "#374151",
    lightGreen: "#1F2937",
    green: "#10B981",
    orange: "#374151"
  },
  terracotta: {
    primary: "#7C2D12",
    accent: "#EA580C",
    white: "#FFFFFF",
    bg: "#FFFBEB",
    border: "#FED7AA",
    text: "#431407",
    muted: "#78350F",
    chip: "#FFEDD5",
    lightGreen: "#FEF3C7",
    green: "#16A34A",
    orange: "#FFF7ED"
  },
  lavender: {
    primary: "#4C1D95",
    accent: "#EC4899",
    white: "#FFFFFF",
    bg: "#FAF5FF",
    border: "#E9D5FF",
    text: "#1E1B4B",
    muted: "#6B21A8",
    chip: "#F3E8FF",
    lightGreen: "#FDF2F8",
    green: "#10B981",
    orange: "#FDF2F8"
  },
  solar: {
    primary: "#991B1B",
    accent: "#F59E0B",
    white: "#FFFFFF",
    bg: "#FFF5F5",
    border: "#FECACA",
    text: "#7F1D1D",
    muted: "#B91C1C",
    chip: "#FEE2E2",
    lightGreen: "#FEF3C7",
    green: "#10B981",
    orange: "#FFFBEB"
  }
};

const POPULAR = [
  ["🍗", "Chicken"], 
  ["🍅", "Tomato"], 
  ["🥚", "Egg"], 
  ["🧀", "Cheese"], 
  ["🐟", "Salmon"], 
  ["🥩", "Beef"], 
  ["🥔", "Potato"], 
  ["🍝", "Pasta"], 
  ["🍄", "Mushroom"], 
  ["🧄", "Garlic"], 
  ["🧅", "Onion"], 
  ["🌶️", "Pepper"], 
  ["🥦", "Broccoli"], 
  ["🍋", "Lemon"], 
  ["🥕", "Carrot"], 
  ["🍚", "Rice"],
  ["🫘", "Beans"],
  ["🍌", "Matoke"],
  ["🫓", "Chapati"],
  ["🥜", "Groundnut"],
  ["🥬", "Cabbage"],
  ["🐟", "Tilapia"]
];

const DIETARY = ["Vegetarian", "Vegan", "Halal", "Gluten-Free", "Dairy-Free"];
const TIMES = [15, 30, 45, 60];
const DIFFS = ["Easy", "Medium", "Hard"];
const CUISINES = ["Italian", "Asian", "African", "American", "Mediterranean", "Indian"];

function parseAIRecipes(rawRecipes: any[]): AIRecipe[] {
  return rawRecipes.map(normalizeRecipe);
}

export default function App() {
  const [currentTheme, setCurrentTheme] = useState<string>(() => {
    return localStorage.getItem("pantry_theme") || "forest";
  });
  const [currentLanguage, setCurrentLanguage] = useState<string>(() => {
    return localStorage.getItem("pantry_language") || "en";
  });
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);

  const C = THEMES[currentTheme as keyof typeof THEMES] || THEMES.forest;

  // Translation helper
  const t = (key: string, fallbackText?: string): string => {
    return globalT(key, currentLanguage, fallbackText);
  };

  const allLanguages = React.useMemo(() => generate1000Languages(), []);

  const [ings, setIngs] = useState<string[]>([]);
  const [input, setInput] = useState<string>("");
  const [filters, setFilters] = useState<FilterState>({
    dietary: [],
    time: null,
    difficulty: null,
    cuisine: null,
    excludedAllergens: []
  });

  const [directCookRecipe, setDirectCookRecipe] = useState<AIRecipe | null>(null);

  const [recipes, setRecipes] = useState<AIRecipe[]>([]);
  const [savedRecipes, setSavedRecipes] = useState<AIRecipe[]>([]);
  const [cart, setCart] = useState<string[]>([]);
  const [checked, setChecked] = useState<string[]>([]);
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [history, setHistory] = useState<CookingHistoryItem[]>([]);

  // User auth, database profile synchronization, and Google Tasks integration
  const [user, setUser] = useState<any>(null);
  const [sqlUserId, setSqlUserId] = useState<number | null>(null);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(() => {
    const val = sessionStorage.getItem("pantry_google_access_token");
    if (!val || typeof val !== "string" || val === "null" || val === "undefined" || val.trim().length < 10) return null;
    return val;
  });
  const [syncing, setSyncing] = useState<boolean>(false);
  const [taskLists, setTaskLists] = useState<any[]>([]);
  const [selectedTaskListId, setSelectedTaskListId] = useState<string>("");
  const [exportingTasksCart, setExportingTasksCart] = useState<boolean>(false);
  const [tasksMessage, setTasksMessage] = useState<string | null>(null);

  // Statuses
  const [recipeEngine, setRecipeEngine] = useState<"instant" | "creative">("instant");
  const [consultWeb, setConsultWeb] = useState<boolean>(false);
  const [fontPreference, setFontPreference] = useState<string>(localStorage.getItem("pantry_font") || "sans");
  const [layoutDensity, setLayoutDensity] = useState<string>(localStorage.getItem("pantry_density") || "comfortable");
  const [narrationSpeed, setNarrationSpeed] = useState<number>(parseFloat(localStorage.getItem("pantry_narration_speed") || "1.0"));
  const [soundOn, setSoundOn] = useState<boolean>(localStorage.getItem("pantry_sound") !== "false");
  const [loading, setLoading] = useState<boolean>(false);
  const [scanning, setScanning] = useState<boolean>(false);
  const [scanMsg, setScanMsg] = useState<string>("");
  const [errorText, setErrorText] = useState<string | null>(null);

  // Tab View Navigation & AI Supervisor Drawer State
  const [showSplash, setShowSplash] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<"search" | "guide" | "saved" | "shopping" | "history">("search");
  const [filterOpen, setFilterOpen] = useState<boolean>(false);
  const [supervisorOpen, setSupervisorOpen] = useState<boolean>(false);
  const [selectedRecipe, setSelectedRecipe] = useState<AIRecipe | null>(null);
  const [chefChatOpen, setChefChatOpen] = useState<boolean>(false);
  const [chefChatInitialQuery, setChefChatInitialQuery] = useState<string>("");
  const [orderModalOpen, setOrderModalOpen] = useState<boolean>(false);

  // Deep-link check on initial page load (e.g., ?recipe=Classic%20Margherita%20Pizza)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const recipeParam = params.get("recipe");
      if (recipeParam) {
        const decodedName = decodeURIComponent(recipeParam).trim().toLowerCase();
        const match = CURATED_RECIPES.find(r => r.name.toLowerCase() === decodedName);
        if (match) {
          setSelectedRecipe(normalizeRecipe(match));
        }
      }
    } catch (e) {
      // silent catch
    }
  }, []);

  // Kitchen Timer states
  const [timerSeconds, setTimerSeconds] = useState<number>(0);
  const [timerActive, setTimerActive] = useState<boolean>(false);
  const [timerTotal, setTimerTotal] = useState<number>(0);
  const [timerOpen, setTimerOpen] = useState<boolean>(false);
  const [ringtone, setRingtone] = useState<string>(() => {
    const saved = localStorage.getItem("pantry_timer_ringtone");
    if (saved) {
      alarmSoundEngine.setRingtone(saved);
      return saved;
    }
    alarmSoundEngine.setRingtone("chime");
    return "chime";
  });
  const [isAlarmRinging, setIsAlarmRinging] = useState<boolean>(false);

  // Cart copied states
  const [cartCopied, setCartCopied] = useState<boolean>(false);
  const [recipeSearchQuery, setRecipeSearchQuery] = useState<string>("");

  // Offline Mode States
  const [isOffline, setIsOffline] = useState<boolean>(() => typeof navigator !== "undefined" ? !navigator.onLine : false);
  const [forceOffline, setForceOffline] = useState<boolean>(false);
  const activeOffline = isOffline || forceOffline;

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    if (activeOffline && recipeEngine === "creative") {
      setRecipeEngine("instant");
    }
  }, [activeOffline, recipeEngine]);

  // Automatically trigger search when switching between engines
  useEffect(() => {
    if (ings.length > 0) {
      findRecipes();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipeEngine]);

  // Suggested Recipes (AI Chef Section) Sorting State
  const [recipeSortBy, setRecipeSortBy] = useState<"missing" | "time" | "calories" | "name" | "rating">(() => {
    return (localStorage.getItem("recipe_sort_by") as any) || "missing";
  });
  const [recipeSortOrder, setRecipeSortOrder] = useState<"asc" | "desc">(() => {
    return (localStorage.getItem("recipe_sort_order") as any) || "asc";
  });

  // Shopping Cart List Sorting State
  const [cartSortBy, setCartSortBy] = useState<"checked" | "alphabetical">(() => {
    return (localStorage.getItem("cart_sort_by") as any) || "checked";
  });
  const [cartSortOrder, setCartSortOrder] = useState<"asc" | "desc">(() => {
    return (localStorage.getItem("cart_sort_order") as any) || "asc";
  });

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Stop alarm ringing helper
  const handleStopAlarm = () => {
    setIsAlarmRinging(false);
    alarmSoundEngine.stop();
  };

  const handleChangeRingtone = (name: string) => {
    const wasRinging = isAlarmRinging;
    setRingtone(name);
    alarmSoundEngine.setRingtone(name);
    localStorage.setItem("pantry_timer_ringtone", name);
    // Preview for 1.5s; if the alarm is ringing, keep it ringing in the new tone.
    alarmSoundEngine.play(wasRinging ? 0 : 1500);
  };

  // Timer countdown hook
  useEffect(() => {
    let interval: any = null;
    if (timerActive && timerSeconds > 0) {
      interval = setInterval(() => {
        setTimerSeconds(prev => prev - 1);
      }, 1000);
    } else if (timerSeconds === 0 && timerActive) {
      setTimerActive(false);
      setIsAlarmRinging(true);
      alarmSoundEngine.play(0); // Rings until cancelled
    }
    return () => clearInterval(interval);
  }, [timerActive, timerSeconds]);

  // Clean play engines on unmount
  useEffect(() => {
    return () => {
      alarmSoundEngine.stop();
    };
  }, []);

  // Copy shopping list to clipboard helper
  const copyCartToClipboard = () => {
    if (cart.length === 0) return;
    const dateStr = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    const safeCheckedArr = Array.isArray(checked) ? checked : [];
    const activeItems = cart.filter(i => !safeCheckedArr.includes(i));
    const checkedItems = cart.filter(i => safeCheckedArr.includes(i));

    let text = `🛒 FRIDGE CHEF - SHOPPING LIST (${dateStr})\n`;
    text += `========================================\n`;
    if (activeItems.length > 0) {
      text += `📝 NEED TO BUY:\n`;
      activeItems.forEach(item => {
        text += `  [ ] ${item.charAt(0).toUpperCase() + item.slice(1)}\n`;
      });
    }
    if (checkedItems.length > 0) {
      text += `\n✅ IN STOCK / GATHERED:\n`;
      checkedItems.forEach(item => {
        text += `  [x] ${item.charAt(0).toUpperCase() + item.slice(1)}\n`;
      });
    }
    text += `\n----------------------------------------\n`;
    text += `💡 Generated via Chef Gemini Pantry Intelligence.`;

    try {
      navigator.clipboard.writeText(text);
      setCartCopied(true);
      setTimeout(() => setCartCopied(false), 2500);
    } catch (err) {
      console.error(err);
    }
  };

  // Load persistence states on mount
  useEffect(() => {
    try {
      const storedIngs = localStorage.getItem("pantry_ingredients");
      if (storedIngs) setIngs(JSON.parse(storedIngs));

      const storedSaved = localStorage.getItem("pantry_recipes_saved");
      if (storedSaved) setSavedRecipes(JSON.parse(storedSaved).map(normalizeRecipe));

      const storedCart = localStorage.getItem("pantry_shopping_cart");
      if (storedCart) setCart(JSON.parse(storedCart));

      const storedChecked = localStorage.getItem("pantry_checked_cart");
      if (storedChecked) {
        try {
          const parsed = JSON.parse(storedChecked);
          if (Array.isArray(parsed)) setChecked(parsed);
          else setChecked([]);
        } catch {
          setChecked([]);
        }
      }

      const storedRatings = localStorage.getItem("pantry_recipe_ratings");
      if (storedRatings) setRatings(JSON.parse(storedRatings));

      const storedHistory = localStorage.getItem("pantry_cooking_history");
      if (storedHistory) setHistory(JSON.parse(storedHistory));
    } catch (e) {
      console.error("Failed to load local data:", e);
    }
  }, []);

  // Sync / Load database profile and tasks list logic
  const syncWithCloudSQL = async (currentUser: any, idToken: string) => {
    setSyncing(true);
    try {
      const response = await fetch(apiUrl("/api/auth/sync"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${idToken}`
        }
      });
      if (response.ok) {
        const data = await response.json();
        if (data.disabled) {
          console.log("Cloud SQL database is not configured. Running in high-fidelity offline-first local mode.");
          setSqlUserId(null);
          return;
        }
        if (data.user) {
          setSqlUserId(data.user.id);
        }
        
        // Merge server and local data instead of overwriting: a fresh account
        // (empty arrays) must never wipe what is already on this device.
        const readLocal = (k: string): any[] => {
          try { const v = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
        };
        const unionStr = (a: string[], b: string[]) =>
          Array.from(new Map([...a, ...b].map(x => [x.toLowerCase().trim(), x])).values());
        const unionBy = <T,>(a: T[], b: T[], key: (x: T) => string) =>
          Array.from(new Map([...a, ...b].map(x => [key(x), x])).values());
        const post = (path: string, body: any) =>
          fetch(path, {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": `Bearer ${idToken}` },
            body: JSON.stringify(body)
          }).catch(err => console.error(`Sync ${path} error:`, err));

        const srvPantry: string[] = data.pantry ?? [];
        const pantry = unionStr(readLocal("pantry_ingredients"), srvPantry);
        setIngs(pantry);
        localStorage.setItem("pantry_ingredients", JSON.stringify(pantry));
        if (pantry.length !== srvPantry.length) post("/api/sync-pantry", { pantry });

        const srvCart: string[] = data.cart ?? [];
        const cartMerged = unionStr(readLocal("pantry_shopping_cart"), srvCart);
        setCart(cartMerged);
        localStorage.setItem("pantry_shopping_cart", JSON.stringify(cartMerged));
        if (cartMerged.length !== srvCart.length) post("/api/sync-cart", { cart: cartMerged });

        const srvSaved: AIRecipe[] = (data.savedRecipes ?? []).map(normalizeRecipe);
        const srvSavedIds = new Set(srvSaved.map(r => r.id));
        const localSaved: AIRecipe[] = readLocal("pantry_recipes_saved").map(normalizeRecipe);
        const savedMerged = unionBy(localSaved, srvSaved, r => r.id);
        setSavedRecipes(savedMerged);
        localStorage.setItem("pantry_recipes_saved", JSON.stringify(savedMerged));
        localSaved.filter(r => !srvSavedIds.has(r.id)).forEach(r => post("/api/save-recipe", { recipe: r }));

        const srvHistory: CookingHistoryItem[] = data.history ?? [];
        const srvHistoryIds = new Set(srvHistory.map(h => h.id));
        const localHistory: CookingHistoryItem[] = readLocal("pantry_cooking_history");
        const historyMerged = unionBy(localHistory, srvHistory, h => h.id)
          .sort((a, b) => b.cookedAt.localeCompare(a.cookedAt));
        setHistory(historyMerged);
        localStorage.setItem("pantry_cooking_history", JSON.stringify(historyMerged));
        localHistory.filter(h => !srvHistoryIds.has(h.id)).forEach(h => post("/api/add-cooking-history", { historyItem: h }));
      } else {
        console.warn("SQL Synced connection inactive:", await response.text());
      }
    } catch (e: any) {
      console.log("Cloud SQL synchronizer not active: using secure client-side database storage.", e?.message || e);
    } finally {
      setSyncing(false);
    }
  };

  const loadGoogleTaskLists = async (accessToken: string) => {
    if (!accessToken || typeof accessToken !== "string" || accessToken === "null" || accessToken === "undefined" || accessToken.trim().length < 10) return;
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) return;
      const res = await fetch(apiUrl("/api/tasks/lists"), {
        headers: {
          "Authorization": `Bearer ${idToken}`,
          "X-Google-Token": accessToken
        }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.items && data.items.length > 0) {
          setTaskLists(data.items);
          setSelectedTaskListId(data.items[0].id);
        }
      } else {
        if (res.status === 401 || res.status === 400) {
          setGoogleAccessToken(null);
          sessionStorage.removeItem("pantry_google_access_token");
          console.info("Google Tasks token inactive or expired. Re-authentication available in shopping list.");
        } else {
          console.warn("Google lists fetch warning:", await res.text());
        }
      }
    } catch (e) {
      console.warn("Notice: Google Task Lists could not be loaded", e);
    }
  };
  
  useEffect(() => {
    localStorage.setItem("recipe_sort_by", recipeSortBy);
  }, [recipeSortBy]);

  useEffect(() => {
    localStorage.setItem("recipe_sort_order", recipeSortOrder);
  }, [recipeSortOrder]);

  useEffect(() => {
    localStorage.setItem("cart_sort_by", cartSortBy);
  }, [cartSortBy]);

  useEffect(() => {
    localStorage.setItem("cart_sort_order", cartSortOrder);
  }, [cartSortOrder]);

  const syncWithFirestore = async (currentUser: any) => {
    if (!isFirebaseAvailable || !db || !currentUser) return;
    try {
      const userRef = doc(db, "users", currentUser.uid);
      await setDoc(userRef, {
        userId: currentUser.uid,
        email: currentUser.email || "",
        displayName: currentUser.displayName || "",
        updatedAt: new Date().toISOString()
      }, { merge: true });

      const recipesRef = collection(db, "users", currentUser.uid, "savedRecipes");
      const snapshot = await getDocs(recipesRef);
      if (!snapshot.empty) {
        const fetched: AIRecipe[] = [];
        snapshot.forEach(docSnap => {
          const data = docSnap.data();
          if (data.name) {
            fetched.push(normalizeRecipe(data));
          }
        });
        if (fetched.length > 0) {
          setSavedRecipes(prev => {
            const map = new Map<string, AIRecipe>();
            fetched.forEach(r => map.set(r.id, r));
            prev.forEach(r => map.set(r.id, r)); // local copy wins (it has the full detail)
            const merged = Array.from(map.values());
            localStorage.setItem("pantry_recipes_saved", JSON.stringify(merged));
            return merged;
          });
        }
      }
    } catch (err) {
      console.warn("Optional Firestore sync notice:", err);
    }
  };

  const googleTokenRef = useRef<string | null>(googleAccessToken);
  useEffect(() => { googleTokenRef.current = googleAccessToken; }, [googleAccessToken]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        setUser(currentUser);
        const idToken = await currentUser.getIdToken();
        await syncWithCloudSQL(currentUser, idToken);
        await syncWithFirestore(currentUser);
        
        const gTok = googleTokenRef.current;
        if (gTok && typeof gTok === "string" && gTok.trim().length > 10 && gTok !== "null" && gTok !== "undefined") {
          loadGoogleTaskLists(gTok);
        }
      } else {
        setUser(null);
        setSqlUserId(null);
      }
    });
    return () => unsubscribe();
  }, []);

  const handleConnectGoogleTasks = async (): Promise<boolean> => {
    try {
      setSyncing(true);
      const result = await signInWithPopup(auth, googleAuthProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const accessToken = credential?.accessToken;
      if (accessToken && typeof accessToken === "string" && accessToken.trim().length > 10) {
        setGoogleAccessToken(accessToken);
        sessionStorage.setItem("pantry_google_access_token", accessToken);
        await loadGoogleTaskLists(accessToken);
        return true;
      }
      return false;
    } catch (error: any) {
      if (error?.code !== "auth/popup-closed-by-user") {
        console.warn("Google Tasks Authorization notice:", error?.message || error);
      }
      return false;
    } finally {
      setSyncing(false);
    }
  };

  const handleSignIn = async () => {
    try {
      setSyncing(true);
      const result = await signInWithPopup(auth, googleAuthProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const accessToken = credential?.accessToken;
      if (accessToken && typeof accessToken === "string" && accessToken.trim().length > 10) {
        setGoogleAccessToken(accessToken);
        sessionStorage.setItem("pantry_google_access_token", accessToken);
        loadGoogleTaskLists(accessToken);
      }
      
      const idToken = await result.user.getIdToken();
      await syncWithCloudSQL(result.user, idToken);
    } catch (error: any) {
      console.error("Sign-in failed:", error);
      setErrorText("Cloud authenticate failed: " + error.message);
    } finally {
      setSyncing(false);
    }
  };

  const handleSignOut = async () => {
    try {
      setSyncing(true);
      await signOut(auth);
      setUser(null);
      setSqlUserId(null);
      setGoogleAccessToken(null);
      sessionStorage.removeItem("pantry_google_access_token");
      setTaskLists([]);
      setSelectedTaskListId("");
      
      setIngs([]);
      setSavedRecipes([]);
      setCart([]);
      setChecked([]);
      setHistory([]);
      
      localStorage.removeItem("pantry_ingredients");
      localStorage.removeItem("pantry_recipes_saved");
      localStorage.removeItem("pantry_shopping_cart");
      localStorage.removeItem("pantry_checked_cart");
      localStorage.removeItem("pantry_cooking_history");
    } catch (error: any) {
      console.error("Sign-out failed:", error);
    } finally {
      setSyncing(false);
    }
  };

  const handleAddRecipeToGoogleTasks = async (title: string, notes: string): Promise<any> => {
    let token = googleAccessToken || sessionStorage.getItem("pantry_google_access_token");
    if (!token || token === "null" || token === "undefined") {
      const connected = await handleConnectGoogleTasks();
      if (!connected) throw new Error("Google Tasks connection was declined or failed.");
      token = sessionStorage.getItem("pantry_google_access_token");
    }
    
    if (!token || token === "null" || token === "undefined") throw new Error("Google access token is missing.");

    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) throw new Error("Firebase auth token missing.");

    const listId = selectedTaskListId || "@default";

    const res = await fetch(apiUrl("/api/tasks/add"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${idToken}`,
        "X-Google-Token": token
      },
      body: JSON.stringify({
        listId,
        title,
        notes
      })
    });

    if (!res.ok) {
      const err = await res.text();
      console.error("Google Task insertion failed:", err);
      throw new Error("Unable to add task item to your list: " + err);
    }

    return await res.json();
  };

  const handleExportCartToGoogleTasks = async () => {
    if (cart.length === 0) return;
    let token = googleAccessToken || sessionStorage.getItem("pantry_google_access_token");
    if (!token || token === "null" || token === "undefined") {
       const connected = await handleConnectGoogleTasks();
       if (!connected) return;
       token = sessionStorage.getItem("pantry_google_access_token");
    }
    setExportingTasksCart(true);
    setTasksMessage("Exporting cart items to Google Tasks...");
    try {
      const targetList = taskLists.find(l => l.id === selectedTaskListId);
      const listName = targetList ? targetList.title : "Default List";
      const idToken = await auth.currentUser?.getIdToken();

      for (const item of cart) {
        const res = await fetch(apiUrl("/api/tasks/add"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${idToken!}`,
            "X-Google-Token": token!
          },
          body: JSON.stringify({
            listId: selectedTaskListId || "@default",
            title: `Buy ${item} (Pantry Shopping list)`,
            notes: `Exported via Pantry Intelligence Chef application.`
          })
        });
        if (!res.ok) throw new Error(`Could not add "${item}" (HTTP ${res.status}). Re-authenticate Google Tasks and try again.`);
      }
      setTasksMessage(`✓ Exported all ${cart.length} items to Tasks list "${listName}"!`);
      setTimeout(() => setTasksMessage(null), 5000);
    } catch (e: any) {
      console.error(e);
      setTasksMessage("✕ Failed to export cart: " + e.message);
    } finally {
      setExportingTasksCart(false);
    }
  };

  // Update logic helper
  const updateIngsState = (newList: string[]) => {
    setIngs(newList);
    localStorage.setItem("pantry_ingredients", JSON.stringify(newList));
    if (user && sqlUserId) {
      auth.currentUser?.getIdToken().then(token => {
        fetch(apiUrl("/api/sync-pantry"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({ pantry: newList })
        }).catch(err => console.error("Sync pantry error:", err));
      });
    }
  };

  const toggleIng = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    const exists = ings.some((i) => i.toLowerCase() === clean.toLowerCase());
    if (exists) {
      const filtered = ings.filter((i) => i.toLowerCase() !== clean.toLowerCase());
      updateIngsState(filtered);
    } else {
      updateIngsState([...ings, clean]);
    }
  };

  const removeIng = (name: string) => {
    const list = ings.filter((i) => i !== name);
    updateIngsState(list);
  };

  const addInput = () => {
    const clean = input.trim();
    if (clean) {
      if (!ings.some((i) => i.toLowerCase() === clean.toLowerCase())) {
        updateIngsState([...ings, clean]);
      }
      setInput("");
    }
  };

  // Convert image utility
  const toBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = (error) => reject(error);
    });
  };

  // Trigger base64 scan
  const scan = async (file: File) => {
    setScanning(true);
    setScanMsg("Locating food resources...");
    setErrorText(null);

    try {
      const base64Content = await toBase64(file);
      setScanMsg("Analyzing food elements...");

      const response = await fetch(apiUrl("/api/scan"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          image: base64Content,
          mimeType: file.type
        })
      });

      if (!response.ok) {
        const errDetail = await response.json().catch(() => null);
        throw new Error(errDetail?.error || "Invalid scanner status.");
      }

      const detectedList: string[] = await response.json();
      if (detectedList && detectedList.length > 0) {
        const updated = [...ings];
        detectedList.forEach((item) => {
          if (!updated.some((u) => u.toLowerCase() === item.toLowerCase().trim())) {
            updated.push(item.trim());
          }
        });
        updateIngsState(updated);
        setScanMsg(`✓ Detected ${detectedList.length} items successfully!`);
      } else {
        setScanMsg("Empty plate or unrecognized items.");
      }
    } catch (err: any) {
      console.error(err);
      setErrorText("Pantry camera analysis failed. Please specify text chips manual style.");
      setScanMsg("Scanner failed.");
    } finally {
      setTimeout(() => setScanMsg(""), 4000);
      setScanning(false);
    }
  };

  // Local matching function for Offline Mode
  const findRecipesOfflineLocal = (userIngs: string[], activeFilters: FilterState) => {
    const cleanUserIngs = userIngs.map(i => i.toLowerCase().trim()).filter(i => i.length >= 2);
    
    const scored = CURATED_RECIPES.map((recipe) => {
      const used: string[] = [];
      const missing: string[] = [];

      for (const ingLine of recipe.allIngs) {
        const lowerIng = ingLine.toLowerCase();
        
        // Match criteria: keyword matches or substring overlap
        const matchByKeyword = recipe.keywords ? recipe.keywords.some(kw => {
          const inLine = lowerIng.includes(kw);
          const userHas = cleanUserIngs.some(ui => ui.includes(kw) || kw.includes(ui));
          return inLine && userHas;
        }) : false;

        const matchBySubstring = cleanUserIngs.some(ui => lowerIng.includes(ui) || ui.includes(lowerIng));

        if (matchByKeyword || matchBySubstring) {
          used.push(ingLine);
        } else {
          missing.push(ingLine);
        }
      }

      // Calculate dynamic overlapping rates
      const usedCount = used.length;
      const missingCount = missing.length;
      const matchRatio = usedCount / recipe.allIngs.length;

      // Custom diet verification heuristics
      const lowerName = recipe.name.toLowerCase();
      const lowerDesc = recipe.desc.toLowerCase();
      const lowerCuisine = recipe.cuisine.toLowerCase();
      const fullText = (recipe.allIngs.join(" ") + " " + lowerName + " " + lowerDesc + " " + lowerCuisine).toLowerCase();

      const hasMeat = ["chicken", "beef", "pork", "sausage", "bacon", "salmon", "fish", "cod", "shrimp", "tuna", "pork chop", "stewing beef"].some(x => fullText.includes(x));
      const hasDairyOrEgg = ["milk", "cream", "butter", "cheese", "egg", "yogurt", "cheddar", "mozzarella", "feta", "parmesan"].some(x => fullText.includes(x));
      const hasGluten = ["flour", "bread", "toast", "dough", "pizza", "pita", "flatbread", "pancake", "pancakes", "penne", "pasta", "spaghetti"].some(x => fullText.includes(x));
      const hasKetoVeto = ["potato", "potatoes", "rice", "oats", "sugar", "syrup", "flour", "bread", "toast", "dough", "pizza", "pita", "flatbread", "pancake", "pancakes", "penne", "pasta", "spaghetti"].some(x => fullText.includes(x));

      let isDietMatched = true;
      if (activeFilters && activeFilters.dietary && activeFilters.dietary.length > 0) {
        for (const diet of activeFilters.dietary) {
          const dLower = diet.toLowerCase();
          if (dLower.includes("vegetarian") && hasMeat) {
            isDietMatched = false;
          } else if (dLower.includes("vegan") && (hasMeat || hasDairyOrEgg)) {
            isDietMatched = false;
          } else if (dLower.includes("gluten") && hasGluten) {
            isDietMatched = false;
          } else if (dLower.includes("keto") && hasKetoVeto) {
            isDietMatched = false;
          }
        }
      }

      let isCuisineMatched = true;
      if (activeFilters && activeFilters.cuisine && activeFilters.cuisine !== "Any") {
        isCuisineMatched = lowerCuisine.includes(activeFilters.cuisine.toLowerCase()) || lowerName.includes(activeFilters.cuisine.toLowerCase());
      }

      let isTimeMatched = true;
      if (activeFilters && activeFilters.time) {
        isTimeMatched = recipe.time <= Number(activeFilters.time);
      }

      let isDifficultyMatched = true;
      if (activeFilters && activeFilters.difficulty) {
        const reqDiff = activeFilters.difficulty.toLowerCase();
        isDifficultyMatched = recipe.difficulty.toLowerCase() === reqDiff;
      }

      const nameMatch = cleanUserIngs.some(ui => lowerName.includes(ui) || ui.includes(lowerName));
      const cuisineMatch = cleanUserIngs.some(ui => lowerCuisine.includes(ui) || ui.includes(lowerCuisine));

      return {
        recipe: {
          ...recipe,
          used,
          missing
        },
        usedCount,
        missingCount,
        matchRatio,
        nameMatch,
        cuisineMatch,
        isDietMatched,
        isCuisineMatched,
        isTimeMatched,
        isDifficultyMatched
      };
    });

    // Filter based on criteria, fall back gracefully to all if filters are too restrictive
    let filtered = scored.filter(s => s.isDietMatched && s.isCuisineMatched && s.isTimeMatched && s.isDifficultyMatched);
    if (filtered.length === 0) {
      // Fall back to just diet matched
      filtered = scored.filter(s => s.isDietMatched);
    }
    if (filtered.length === 0) {
      // Fall back to everything
      filtered = scored;
    }

    // Relevance guarantee: if ingredients are provided, filter out recipes with zero matches, provided we have at least one match
    if (cleanUserIngs.length > 0) {
      const hasAnyMatches = filtered.some(s => s.usedCount > 0);
      if (hasAnyMatches) {
        filtered = filtered.filter(s => s.usedCount > 0);
      }
    }

    // Sort by direct keyword/name match, then highest available ingredients matched, then fewest missing ingredients
    filtered.sort((a, b) => {
      const scoreA = (a.nameMatch ? 100 : 0) + (a.cuisineMatch ? 50 : 0);
      const scoreB = (b.nameMatch ? 100 : 0) + (b.cuisineMatch ? 50 : 0);
      if (scoreB !== scoreA) {
        return scoreB - scoreA;
      }
      if (b.usedCount !== a.usedCount) {
        return b.usedCount - a.usedCount;
      }
      return a.missingCount - b.missingCount;
    });

    return filtered.map(f => f.recipe);
  };

  // AI Recipes Lookup
  const findRecipes = async () => {
    if (ings.length === 0) return;

    setLoading(true);
    setErrorText(null);
    setRecipes([]);

    // Runs the on-device catalog matcher. Needs no server, so it also works
    // when the static site is hosted without the Express backend (e.g. Vercel).
    const runLocal = (note?: string) => {
      try {
        setRecipes(parseAIRecipes(findRecipesOfflineLocal(ings, filters)));
        if (note) setErrorText(note);
      } catch (err: any) {
        console.error(err);
        setErrorText("Failed to match recipes locally. Please try again.");
      } finally {
        setLoading(false);
      }
    };

    if (activeOffline) {
      setTimeout(() => runLocal(
        recipeEngine === "creative"
          ? "Note: Creative AI requires internet connectivity. Switched to offline recipe catalog."
          : undefined
      ), 150);
      return;
    }

    // Instant Match is defined as "no API calls": always answer it locally.
    if (recipeEngine === "instant" && !consultWeb) {
      runLocal();
      return;
    }

    try {
      const response = await fetch(apiUrl("/api/recipes"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ings, filters, engine: recipeEngine, consultWeb })
      });

      // A host without the backend answers with a plain-text/HTML 404, not JSON.
      const isJson = (response.headers.get("content-type") || "").includes("application/json");
      if (!response.ok || !isJson) {
        let detail = "";
        if (isJson) {
          try { detail = (await response.json()).error || ""; } catch { /* ignore */ }
        }
        if (!isJson || response.status === 404) {
          runLocal("The AI recipe service isn't reachable right now, so these come from the built-in cookbook.");
          return;
        }
        throw new Error(detail || "Pantry AI was unable to construct manuals.");
      }

      const raw: any[] = await response.json();
      setRecipes(parseAIRecipes(raw));
    } catch (err: any) {
      console.error(err);
      setErrorText(err.message || "Encountered an issue retrieving items. Try with generic ingredients.");
    } finally {
      setLoading(false);
    }
  };

  // Cook list toggles
  const handleToggleSave = (recipe: AIRecipe) => {
    let updated: AIRecipe[];
    const exists = savedRecipes.some((s) => s.id === recipe.id);
    if (exists) {
      updated = savedRecipes.filter((s) => s.id !== recipe.id);
      if (user && isFirebaseAvailable && db) {
        deleteDoc(doc(db, "users", user.uid, "savedRecipes", recipe.id)).catch(err => console.warn("Firestore unsave notice:", err));
      }
      if (user && sqlUserId) {
        auth.currentUser?.getIdToken().then(token => {
          fetch(apiUrl("/api/delete-recipe"), {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${token}`
            },
            body: JSON.stringify({ apiRecipeId: recipe.id.toString() })
          }).catch(err => console.error("Sync delete-recipe error:", err));
        });
      }
    } else {
      updated = [...savedRecipes, recipe];
      if (user && sqlUserId) {
        auth.currentUser?.getIdToken().then(token => {
          fetch(apiUrl("/api/save-recipe"), {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${token}`
            },
            body: JSON.stringify({ recipe })
          }).catch(err => console.error("Sync save-recipe error:", err));
        });
      }
      if (user && isFirebaseAvailable && db) {
        try {
          const recipeId = recipe.id;
          // Full recipe so it renders after sync; drop inline data-URL images (Firestore 1MB doc limit).
          const full = JSON.parse(JSON.stringify(recipe));
          if (typeof full.imageUrl === "string" && full.imageUrl.startsWith("data:")) delete full.imageUrl;
          setDoc(doc(db, "users", user.uid, "savedRecipes", recipeId), {
            ...full,
            recipeId,
            savedAt: new Date().toISOString(),
            userId: user.uid
          }, { merge: true }).catch(err => {
            try { handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/savedRecipes/${recipeId}`); } catch(e){}
          });
        } catch(e) {}
      }
    }
    setSavedRecipes(updated);
    localStorage.setItem("pantry_recipes_saved", JSON.stringify(updated));
  };

  const handleRateRecipe = (recipeName: string, rating: number) => {
    const updated = { ...ratings, [recipeName]: rating };
    setRatings(updated);
    localStorage.setItem("pantry_recipe_ratings", JSON.stringify(updated));
  };

  const handleLogCooked = (recipe: AIRecipe) => {
    const newItem: CookingHistoryItem = {
      id: crypto.randomUUID(),
      recipeName: recipe.name,
      recipeEmoji: recipe.emoji || "🍽️",
      cookedAt: new Date().toISOString(),
      rating: ratings[recipe.name] || 0,
      ingredientsCount: recipe.allIngs ? recipe.allIngs.length : 0
    };
    const updated = [newItem, ...history];
    setHistory(updated);
    localStorage.setItem("pantry_cooking_history", JSON.stringify(updated));

    if (user && sqlUserId) {
      auth.currentUser?.getIdToken().then(token => {
        fetch(apiUrl("/api/add-cooking-history"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({ historyItem: newItem })
        }).catch(err => console.error("Sync history error:", err));
      });
    }
  };

  const clearHistory = () => {
    if (window.confirm && !window.confirm("Are you sure you want to clear your cooking log history? This cannot be undone.")) {
      return;
    }
    setHistory([]);
    localStorage.removeItem("pantry_cooking_history");

    if (user && sqlUserId) {
      auth.currentUser?.getIdToken().then(token => {
        fetch(apiUrl("/api/clear-cooking-history"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({})
        }).catch(err => console.error("Sync clear history error:", err));
      });
    }
  };

  const getCookCount = (recipeName: string) => {
    return history.filter((h) => h.recipeName && h.recipeName.toLowerCase() === recipeName.toLowerCase()).length;
  };

  const isSaved = (recipe: AIRecipe) => savedRecipes.some((s) => s.id === recipe.id);

  // Cart Management
  const addToCart = (newIngredients: string[]) => {
    const updated = [...cart];
    newIngredients.forEach((item) => {
      const cleanItem = item.trim().toLowerCase();
      if (cleanItem && !updated.some((c) => c.toLowerCase() === cleanItem)) {
        updated.push(item.trim());
      }
    });
    setCart(updated);
    localStorage.setItem("pantry_shopping_cart", JSON.stringify(updated));

    if (user && sqlUserId) {
      auth.currentUser?.getIdToken().then(token => {
        fetch(apiUrl("/api/sync-cart"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({ cart: updated })
        }).catch(err => console.error("Sync cart error:", err));
      });
    }
  };

  const toggleCheck = (item: string) => {
    const safeCheckedArr = Array.isArray(checked) ? checked : [];
    const updated = safeCheckedArr.includes(item)
      ? safeCheckedArr.filter((x) => x !== item)
      : [...safeCheckedArr, item];
    setChecked(updated);
    localStorage.setItem("pantry_checked_cart", JSON.stringify(updated));
  };

  const clearChecked = () => {
    const safeCheckedArr = Array.isArray(checked) ? checked : [];
    const remaining = cart.filter((item) => !safeCheckedArr.includes(item));
    setCart(remaining);
    localStorage.setItem("pantry_shopping_cart", JSON.stringify(remaining));

    setChecked([]);
    localStorage.setItem("pantry_checked_cart", JSON.stringify([]));

    if (user && sqlUserId) {
      auth.currentUser?.getIdToken().then(token => {
        fetch(apiUrl("/api/sync-cart"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({ cart: remaining })
        }).catch(err => console.error("Sync cart error:", err));
      });
    }
  };

  const filterCount = [
    filters.dietary.length > 0,
    filters.time !== null,
    filters.difficulty !== null,
    filters.cuisine !== null
  ].filter(Boolean).length;

  return (
    <div style={{ background: C.white, minHeight: "100vh", width: "100%", margin: 0, padding: 0, boxSizing: "border-box" }} className="selection:bg-amber-500 selection:text-white">
      {/* X-Style App Launch Splash Screen */}
      <AnimatePresence>
        {showSplash && <AppSplashScreen onFinish={() => setShowSplash(false)} />}
      </AnimatePresence>

      {/* Full-bleed Edge-to-Edge Container */}
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3 }}
        style={{
          width: "100%",
          maxWidth: "100%",
          background: C.white,
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          borderRadius: 0,
          boxShadow: "none",
          border: "none",
          overflow: "hidden",
          position: "relative",
          fontFamily: fontPreference === "sans" ? "var(--font-sans)" : (fontPreference === "serif" ? "var(--font-serif)" : "var(--font-mono)")
        }}
      >
        {/* HEADER */}
        <div style={{ background: C.primary, padding: "40px 20px 20px", position: "relative", overflow: "hidden", flexShrink: 0 }}>
          <div style={{ position: "absolute", top: -30, right: -30, width: 140, height: 140, borderRadius: "50%", background: `${C.accent}30` }} />
          <div style={{ position: "absolute", bottom: -20, left: 60, width: 80, height: 80, borderRadius: "50%", background: `${C.white}10` }} />
          <div style={{ position: "relative" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
              <div style={{ fontSize: 10, letterSpacing: 3, color: `${C.white}70`, fontWeight: 600, textTransform: "uppercase", fontFamily: "monospace" }}>Pantry Intelligence</div>
              
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {/* Offline Mode Badge Button */}
                <button
                  id="header-offline-btn"
                  onClick={() => setForceOffline(!forceOffline)}
                  title={activeOffline ? "Working offline using your local digital cookbook database. Click to switch to live server." : "Connected to the internet. Click to force offline mode."}
                  style={{
                    background: activeOffline ? "#D97706" : "rgba(255,255,255,0.15)",
                    border: "none",
                    borderRadius: 20,
                    padding: "4px 10px",
                    color: C.white,
                    fontSize: 11,
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    cursor: "pointer",
                    transition: "all 0.2s"
                  }}
                >
                  {activeOffline ? (
                    <>
                      <WifiOff className="w-3.5 h-3.5" style={{ color: "#FFF" }} />
                      <span>Offline</span>
                    </>
                  ) : (
                    <>
                      <Wifi className="w-3.5 h-3.5" style={{ opacity: 0.8 }} />
                      <span>Online</span>
                    </>
                  )}
                </button>

                {/* Global Timer Header Badge Button */}
                <button 
                  id="header-timer-btn"
                  onClick={() => setTimerOpen(true)}
                  style={{
                    background: isAlarmRinging ? "#DC2626" : (timerActive && timerSeconds > 0 ? C.accent : "rgba(255,255,255,0.15)"),
                    border: "none",
                    borderRadius: 20,
                    padding: "4px 10px",
                    color: C.white,
                    fontSize: 11,
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    cursor: "pointer",
                    transition: "all 0.2s",
                    boxShadow: isAlarmRinging ? "0 0 12px #DC2626" : "none"
                  }}
                  className={isAlarmRinging ? "animate-pulse" : ""}
                >
                  ⏱️ {isAlarmRinging ? "Ringing!" : (timerSeconds > 0 ? `${Math.floor(timerSeconds / 60)}:${String(timerSeconds % 60).padStart(2, "0")}` : "Timer")}
                </button>

                {/* Gemini Sous-Chef AI Chatbot Trigger */}
                <button
                  id="header-gemini-chat-btn"
                  onClick={() => setChefChatOpen(true)}
                  title="Ask Gemini Sous-Chef with Google Search Grounding"
                  style={{
                    background: "linear-gradient(135deg, #F59E0B, #EA580C)",
                    border: "1px solid rgba(255,255,255,0.4)",
                    borderRadius: 20,
                    padding: "5px 12px",
                    color: C.white,
                    fontSize: 11,
                    fontWeight: 800,
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    cursor: "pointer",
                    boxShadow: "0 2px 8px rgba(245, 158, 11, 0.35)",
                    transition: "all 0.2s"
                  }}
                  className="hover:scale-105 active:scale-95"
                >
                  <Bot className="w-3.5 h-3.5" />
                  <span>Ask Chef</span>
                </button>

                {/* Settings Configuration Badge Button */}
                <button
                  id="header-settings-btn"
                  onClick={() => setSettingsOpen(true)}
                  title="Configure Themes, 1000+ Languages, Legal & Privacy Policies"
                  style={{
                    background: "rgba(255,255,255,0.2)",
                    border: "1px solid rgba(255,255,255,0.3)",
                    borderRadius: 20,
                    padding: "5px 12px",
                    color: C.white,
                    fontSize: 11,
                    fontWeight: 800,
                    display: "flex",
                    alignItems: "center",
                    gap: 5,
                    cursor: "pointer",
                    transition: "all 0.2s"
                  }}
                >
                  <Settings className="w-3.5 h-3.5" style={{ opacity: 1 }} />
                  <span>Settings</span>
                </button>
              </div>
            </div>
            <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 28, fontWeight: 900, color: C.white, lineHeight: 1.1 }}>
              AI Chef
            </div>
            <div style={{ fontSize: 12, color: `${C.white}80`, marginTop: 6 }}>
              Scan, select ingredients · get instant recipes
            </div>
            <div style={{ fontSize: 11, fontStyle: "italic", color: `${C.white}90`, marginTop: 8, opacity: 0.95, borderTop: "1px solid rgba(255,255,255,0.15)", paddingTop: 6, fontFamily: "'Playfair Display', serif" }}>
              "Made by the Chefs, trusted by the chefs, and approved by the chefs"
            </div>
          </div>
        </div>

        {/* TAB NAV */}
        <div style={{ display: "flex", background: C.primary, padding: "0 16px 16px", flexShrink: 0, gap: 4, overflowX: "auto" }} className="scrollbar-thin">
          {[
            ["search", "🔍", `${t("discover")}`],
            ["guide", "🍴", "Global Guide"],
            ["saved", "❤️", `${t("saved")}${savedRecipes.length ? ` (${savedRecipes.length})` : ""}`],
            ["shopping", "🛒", `${t("cart")}${cart.length ? ` (${cart.length})` : ""}`],
            ["history", "📖", `${t("history")}${history.length ? ` (${history.length})` : ""}`]
          ].map(([id, icon, label]) => (
            <button 
              key={id} 
              id={`tab-btn-${id}`}
              onClick={() => setActiveTab(id as any)} 
              style={{
                flex: 1, 
                background: activeTab === id ? C.accent : "transparent",
                border: "none", 
                borderRadius: 10, 
                padding: "8px 4px", 
                cursor: "pointer",
                color: activeTab === id ? C.white : `${C.white}60`,
                fontSize: 12, 
                fontWeight: 600, 
                transition: "all 0.2s",
                outline: "none"
              }}
            >
              {icon} {label}
            </button>
          ))}
        </div>

        {/* DYNAMIC SCROLL CONTAINER */}
        <div style={{ flex: 1, overflowY: "auto", padding: "16px 16px 24px", boxSizing: "border-box" }} className="scrollbar-thin">
          <AnimatePresence mode="wait">
            {/* SEARCH TAB */}
            {activeTab === "search" && (
              <motion.div
                key="search"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                {/* Refurbished Welcome Greeting Card */}
                <div style={{ background: "linear-gradient(135deg, #1E3D2F 0%, #2B6B44 100%)", borderRadius: 20, padding: 16, color: "white", marginBottom: 14, position: "relative", overflow: "hidden", boxShadow: "0 4px 15px rgba(30,61,47,0.15)" }}>
                  <div style={{ position: "absolute", top: -15, right: -10, fontStyle: "normal", fontSize: 56, opacity: 0.12, transform: "rotate(15deg)" }}>👩‍🍳</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                    <span style={{ background: "rgba(255,255,255,0.2)", fontSize: 9, padding: "2px 7px", borderRadius: 20, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>Chef Mode Active</span>
                  </div>
                  <h3 style={{ fontFamily: "'Playfair Display', serif", fontSize: 17, fontWeight: 900, margin: 0, lineHeight: 1.2 }}>Let's cook something tasty!</h3>
                  <p style={{ fontSize: 11, color: "rgba(255,255,255,0.85)", margin: "4px 0 0 0", lineHeight: 1.3 }}>Select ingredients in stock or scan your kitchen fridge to instantly generate smart gourmet recipe ideas.</p>
                </div>

                {activeOffline && (
                  <div style={{
                    background: "#FEF3C7",
                    border: "1px solid #F59E0B",
                    borderRadius: 14,
                    padding: "10px 14px",
                    color: "#92400E",
                    fontSize: 11,
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    marginBottom: 14,
                    boxShadow: "0 1px 2px rgba(0,0,0,0.05)"
                  }}>
                    <span style={{ fontSize: 18 }}>📶</span>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 12 }}>Offline Mode Active</div>
                      <div style={{ opacity: 0.9, lineHeight: 1.3 }}>You are disconnected from the live server. AI Chef has automatically enabled offline recipe matching using your local cookbook database of {CURATED_RECIPES.length} staple recipes. Feel free to cook offline!</div>
                    </div>
                  </div>
                )}

                {/* Chef Quick Insights Widget */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
                  <div style={{ background: "#F1EBE0", borderRadius: 14, padding: "8px 12px", border: "1px solid #E5DCCF", display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 20 }}>🥕</span>
                    <div>
                      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>My Pantry</div>
                      <div style={{ fontSize: 12, fontWeight: 800, color: C.text }}>{ings.length} Ingredients</div>
                    </div>
                  </div>
                  <button 
                    onClick={() => { setTimerOpen(true); }}
                    style={{ 
                      background: isAlarmRinging ? "#FEE2E2" : "#FFF1EA", 
                      borderRadius: 14, 
                      padding: "8px 12px", 
                      border: isAlarmRinging ? "1px solid #FCA5A5" : "1px solid #FCDFD0", 
                      display: "flex", 
                      alignItems: "center", 
                      gap: 8, 
                      cursor: "pointer", 
                      textAlign: "left", 
                      width: "100%", 
                      outline: "none" 
                    }}
                    className={`hover:scale-[1.02] transition-transform active:scale-95 duration-150 ${isAlarmRinging ? "animate-pulse" : ""}`}
                  >
                    <span style={{ fontSize: 20 }}>⏱️</span>
                    <div>
                      <div style={{ fontSize: 9, color: isAlarmRinging ? "#991B1B" : C.muted, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>
                        {isAlarmRinging ? "ALARM RINGING" : "Kitchen Timer"}
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 800, color: isAlarmRinging ? "#DC2626" : C.accent }}>
                        {isAlarmRinging ? "Stop Alarm 🔔" : (timerSeconds > 0 ? `${Math.floor(timerSeconds / 60)}:${String(timerSeconds % 60).padStart(2, "0")}` : "Set Alarm")}
                      </div>
                    </div>
                  </button>
                </div>

                {/* Global Cutlery & Appliance Feature Spotlight Banner */}
                <button
                  type="button"
                  onClick={() => setActiveTab("guide")}
                  style={{
                    width: "100%",
                    background: "linear-gradient(135deg, #FAF8F4 0%, #F1EBE0 100%)",
                    borderRadius: 16,
                    padding: "12px 14px",
                    border: `1px solid ${C.border}`,
                    marginBottom: 14,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    cursor: "pointer",
                    textAlign: "left",
                    boxShadow: "0 2px 6px rgba(0,0,0,0.02)"
                  }}
                  className="hover:border-amber-700 transition-colors"
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontSize: 24, background: C.white, padding: "6px", borderRadius: 12, border: `1px solid ${C.border}` }}>
                      🌍
                    </span>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 800, color: C.text, display: "flex", alignItems: "center", gap: 6 }}>
                        <span>Global Cutlery & Appliance Guide</span>
                        <span style={{ fontSize: 9, background: C.primary, color: "white", padding: "2px 6px", borderRadius: 10, fontWeight: 800 }}>NEW</span>
                      </div>
                      <div style={{ fontSize: 10, color: C.muted, marginTop: 2 }}>
                        Chopsticks, Western formal settings, Injera, Sous Vide, Air Fryer & Wok standards
                      </div>
                    </div>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 800, color: C.primary }}>
                    Explore →
                  </span>
                </button>

                {/* Seasonal Produce & Chef's Tip Grounded Section */}
                <SeasonalChefsTip 
                  themeColors={C} 
                  onAddIngredient={(ing) => toggleIng(ing)} 
                  selectedIngredients={ings} 
                />

                {/* Camera Scan Box */}
                <div style={{ background: C.white, borderRadius: 16, padding: 16, marginBottom: 14, border: `1px solid ${C.border}`, boxShadow: "0 2px 10px rgba(0,0,0,0.02)" }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 10, display: "flex", alignItems: "center", gap: 5 }}>
                    📸 Scan Your Fridge
                  </div>
                  <input 
                    ref={fileInputRef} 
                    type="file" 
                    accept="image/*" 
                    capture="environment" 
                    style={{ display: "none" }}
                    onChange={e => e.target.files?.[0] && scan(e.target.files[0])} 
                  />
                  <button 
                    onClick={() => fileInputRef.current?.click()} 
                    disabled={scanning} 
                    style={{
                      width: "100%", 
                      padding: "12px", 
                      background: scanning ? C.chip : C.primary, 
                      color: scanning ? C.muted : C.white,
                      border: "none", 
                      borderRadius: 12, 
                      fontSize: 13, 
                      fontWeight: 700, 
                      cursor: scanning ? "not-allowed" : "pointer",
                      display: "flex", 
                      alignItems: "center", 
                      justifyContent: "center", 
                      gap: 8, 
                      transition: "all 0.2s",
                    }}
                  >
                    {scanning ? (
                      <>
                        <div style={{ width: 14, height: 14, border: "2.5px solid #ccc", borderTopColor: C.accent, borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
                        Scanning Shelf Elements...
                      </>
                    ) : "📸 Take / Upload Photo"}
                  </button>
                  {scanMsg && (
                    <div style={{ marginTop: 8, fontSize: 12, color: scanMsg.startsWith("✓") ? C.green : C.accent, fontWeight: 600, textAlign: "center", background: "#FAF8F4", padding: "6px", borderRadius: 8 }}>
                      {scanMsg}
                    </div>
                  )}
                </div>

                {/* Custom Input */}
                <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                  <div style={{ flex: 1, background: C.white, border: `1px solid ${C.border}`, borderRadius: 12, display: "flex", alignItems: "center", padding: "0 14px", boxShadow: "0 2px 6px rgba(0,0,0,0.02)" }}>
                    <span style={{ color: C.muted, marginRight: 8, fontSize: 13 }}>🔍</span>
                    <input 
                      value={input} 
                      onChange={e => setInput(e.target.value)} 
                      onKeyDown={e => e.key === "Enter" && addInput()}
                      placeholder="Type kitchen ingredient..." 
                      className="placeholder:font-normal font-semibold focus:outline-hidden"
                      style={{ flex: 1, border: "none", background: "none", fontSize: 13, color: C.text, padding: "12px 0" }} 
                    />
                  </div>
                  <button 
                    onClick={addInput} 
                    style={{ background: C.accent, color: C.white, border: "none", borderRadius: 12, padding: "0 18px", fontSize: 18, cursor: "pointer", fontWeight: 700 }}
                  >
                    +
                  </button>
                </div>

                {/* Popular chips */}
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 10, color: C.muted, fontWeight: 600, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 8, fontFamily: "monospace" }}>Popular Items</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {POPULAR.map(([em, name]) => {
                      const sel = ings.some(x => x.toLowerCase() === name.toLowerCase());
                      return (
                        <button 
                          key={name} 
                          onClick={() => toggleIng(name)} 
                          style={{
                            background: sel ? C.primary : "#F1EBE0", 
                            color: sel ? C.white : C.text,
                            border: "none", 
                            borderRadius: 20, 
                            padding: "6px 12px", 
                            fontSize: 11, 
                            cursor: "pointer",
                            fontWeight: sel ? 700 : 500, 
                            transition: "all 0.15s", 
                            display: "flex", 
                            alignItems: "center", 
                            gap: 4,
                          }}
                        >
                          <span>{em}</span> {name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Selected ingredients */}
                {ings.length > 0 && (
                  <div style={{ background: C.white, borderRadius: 16, padding: 14, marginBottom: 14, border: `1px solid ${C.border}` }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: C.text }}>✅ My Ingredients ({ings.length})</div>
                      <button onClick={() => updateIngsState([])} style={{ background: "none", border: "none", fontSize: 11, color: C.accent, cursor: "pointer", fontWeight: 600 }}>Clear all</button>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {ings.map(i => (
                        <span key={i} style={{ background: C.lightGreen, color: C.green, fontSize: 12, padding: "4px 10px", borderRadius: 20, fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                          <span style={{ textTransform: "capitalize" }}>{i}</span>
                          <button onClick={() => removeIng(i)} style={{ background: "none", border: "none", cursor: "pointer", color: C.green, fontSize: 14, lineHeight: 1, padding: 0, fontWeight: 700 }}>×</button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Recipe Search Speed Optimization Selector */}
                <div style={{
                  background: "#FDFBF7",
                  border: `1px dashed ${C.border}`,
                  borderRadius: 14,
                  padding: "10px 14px",
                  marginBottom: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 11, fontWeight: 750, color: C.text, textTransform: "uppercase", letterSpacing: 0.5, fontFamily: "monospace" }}>
                      ⚡ Recipe Lookup Engine
                    </span>
                    <span style={{ fontSize: 9, background: activeOffline ? "#FEF3C7" : (recipeEngine === "instant" ? C.green + "15" : C.accent + "15"), color: activeOffline ? "#D97706" : (recipeEngine === "instant" ? C.green : C.accent), fontWeight: 800, padding: "2px 6px", borderRadius: 10 }}>
                      {activeOffline ? "📶 OFFLINE ACTIVE" : (recipeEngine === "instant" ? "⚡ ZERO DELAYS" : "🧠 CREATIVE AI")}
                    </span>
                  </div>
                  
                  <div style={{ display: "flex", background: "rgba(0,0,0,0.04)", padding: 3, borderRadius: 10, gap: 2 }}>
                    <button
                      id="engine-instant-btn"
                      onClick={() => setRecipeEngine("instant")}
                      style={{
                        flex: 1,
                        background: recipeEngine === "instant" ? C.white : "transparent",
                        color: recipeEngine === "instant" ? C.text : C.muted,
                        border: "none",
                        borderRadius: 8,
                        padding: "6px 8px",
                        fontSize: 11,
                        fontWeight: recipeEngine === "instant" ? 750 : 600,
                        cursor: "pointer",
                        transition: "all 0.15s",
                        boxShadow: recipeEngine === "instant" ? "0 2px 5px rgba(0,0,0,0.06)" : "none",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 4
                      }}
                    >
                      ⚡ Instant Match
                    </button>
                    <button
                      id="engine-creative-btn"
                      onClick={() => {
                        if (activeOffline) {
                          alert("Creative Chef AI requires internet connectivity. Currently cooking offline using local digital cookbook.");
                        } else {
                          setRecipeEngine("creative");
                        }
                      }}
                      style={{
                        flex: 1,
                        background: recipeEngine === "creative" && !activeOffline ? C.white : "transparent",
                        color: activeOffline ? `${C.muted}70` : (recipeEngine === "creative" ? C.text : C.muted),
                        border: "none",
                        borderRadius: 8,
                        padding: "6px 8px",
                        fontSize: 11,
                        fontWeight: recipeEngine === "creative" && !activeOffline ? 750 : 600,
                        cursor: activeOffline ? "not-allowed" : "pointer",
                        opacity: activeOffline ? 0.6 : 1,
                        transition: "all 0.15s",
                        boxShadow: recipeEngine === "creative" && !activeOffline ? "0 2px 5px rgba(0,0,0,0.08)" : "none",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 4
                      }}
                      title={activeOffline ? "Requires online connection" : "AI creative generator"}
                    >
                      ✨ Creative Chef AI {activeOffline && "🔌"}
                    </button>
                  </div>
                  <div style={{ fontSize: 10, color: C.muted, lineHeight: 1.3, fontStyle: "italic" }}>
                    {activeOffline
                      ? `📶 Standard offline matching is currently enabled because you are disconnected from the network. Matches your items with the built-in ${CURATED_RECIPES.length}-recipe cookbook.`
                      : (recipeEngine === "instant" 
                          ? `⚡ Instant match maps your pantry items instantly with ${CURATED_RECIPES.length} staple recipes. No API calls or delays!`
                          : "✨ Creative AI uses Gemini 3.5-Flash in real-time to design deep custom Michelin-starred recipes based entirely on your exact list."
                        )
                    }
                  </div>

                  {!activeOffline && (
                    <div style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      background: consultWeb ? "rgba(30,61,47,0.04)" : "rgba(0,0,0,0.02)",
                      border: consultWeb ? `1px dashed ${C.primary}` : `1px dashed ${C.border}`,
                      padding: "8px 12px",
                      borderRadius: 12,
                      marginTop: 6
                    }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                        <span style={{ fontSize: 11, fontWeight: 750, color: C.text }}>
                          🌐 Consult the Website (Search Grounding)
                        </span>
                        <span style={{ fontSize: 9, color: C.muted }}>
                          Consult live Google Search to discover unlimited recipes.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setConsultWeb(!consultWeb);
                        }}
                        style={{
                          background: consultWeb ? C.primary : "#E2E8F0",
                          color: consultWeb ? "white" : C.muted,
                          border: "none",
                          borderRadius: 20,
                          padding: "4px 10px",
                          fontSize: 10,
                          fontWeight: 850,
                          cursor: "pointer",
                          transition: "all 0.15s"
                        }}
                      >
                        {consultWeb ? "ACTIVE" : "OFF"}
                      </button>
                    </div>
                  )}
                </div>

                {/* Find Recipes Actions */}
                <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
                  <button 
                    onClick={() => setFilterOpen(true)} 
                    style={{
                      background: C.white, 
                      border: `1px solid ${C.border}`, 
                      borderRadius: 12, 
                      padding: "0 12px",
                      fontSize: 12, 
                      fontWeight: 700, 
                      cursor: "pointer", 
                      color: C.text, 
                      whiteSpace: "nowrap",
                      display: "flex", 
                      alignItems: "center", 
                      gap: 4, 
                      position: "relative",
                    }}
                  >
                    ⚙️ Filters
                    {filterCount > 0 && (
                      <span style={{ background: C.accent, color: C.white, borderRadius: "50%", width: 16, height: 16, fontSize: 9, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800 }}>
                        {filterCount}
                      </span>
                    )}
                  </button>
                  <button 
                    id="primary-find-btn"
                    onClick={findRecipes} 
                    disabled={loading || !ings.length} 
                    style={{
                      flex: 1, 
                      background: ings.length ? C.accent : "#E2D9CE", 
                      color: ings.length ? C.white : C.muted,
                      border: "none", 
                      borderRadius: 12, 
                      padding: "12px", 
                      fontSize: 13, 
                      fontWeight: 700, 
                      cursor: ings.length ? "pointer" : "not-allowed", 
                      transition: "all 0.2s"
                    }}
                  >
                    {loading ? "🔎 Finding Recipes..." : `🍽 Find Recipes (${ings.length})`}
                  </button>
                </div>

                {/* Skeletons Loading Indicator */}
                {loading && Array.from({ length: 2 }).map((_, i) => (
                  <div 
                    key={i} 
                    style={{ 
                      background: "#F5EFE6", 
                      borderRadius: 16, 
                      height: 110, 
                      marginBottom: 12, 
                      opacity: 0.7,
                      border: "1px dashed #E5DCCF", 
                      animation: "pulse 1.2s ease infinite", 
                      animationDelay: `${i * 0.2}s` 
                    }} 
                  />
                ))}

                {/* Error Banner */}
                {errorText && (
                  <div style={{ background: "#FDF2F2", border: "1px solid #FBD5D5", color: "#9B1C1C", fontSize: 12, padding: "12px", borderRadius: 12, marginBottom: 14, fontWeight: 500 }}>
                    ⚠️ {errorText}
                  </div>
                )}

                {/* Recipe lists suggestions */}
                {!loading && recipes.length > 0 && (() => {
                  const filteredRecipes = recipes.filter(r => {
                    if (filters.excludedAllergens && filters.excludedAllergens.length > 0) {
                      const detected = getRecipeAllergens(r);
                      const isExcluded = filters.excludedAllergens.some(allg => detected.includes(allg as any));
                      if (isExcluded) return false;
                    }
                    const q = recipeSearchQuery.toLowerCase().trim();
                    if (!q) return true;
                    return r.name.toLowerCase().includes(q) || 
                           r.desc.toLowerCase().includes(q) || 
                           r.cuisine.toLowerCase().includes(q) ||
                           r.allIngs.some(ing => ing.toLowerCase().includes(q));
                  });

                  const sortedRecipes = [...filteredRecipes].sort((a, b) => {
                    let valA: any = 0;
                    let valB: any = 0;
                    if (recipeSortBy === "missing") {
                      valA = a.missing ? a.missing.length : 0;
                      valB = b.missing ? b.missing.length : 0;
                    } else if (recipeSortBy === "time") {
                      valA = a.time || 0;
                      valB = b.time || 0;
                    } else if (recipeSortBy === "calories") {
                      valA = a.nutritional?.calories || 0;
                      valB = b.nutritional?.calories || 0;
                    } else if (recipeSortBy === "name") {
                      return recipeSortOrder === "asc"
                        ? a.name.localeCompare(b.name)
                        : b.name.localeCompare(a.name);
                    } else if (recipeSortBy === "rating") {
                      valA = ratings[a.name] || 0;
                      valB = ratings[b.name] || 0;
                    }
                    return recipeSortOrder === "asc" ? valA - valB : valB - valA;
                  });

                  return (
                    <>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
                        <div style={{ fontSize: 10, color: C.muted, fontWeight: 600, letterSpacing: 1.5, textTransform: "uppercase", fontFamily: "monospace" }}>
                          🍽️ Suggested Recipes ({filteredRecipes.length} of {recipes.length})
                        </div>
                        
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span style={{ fontSize: 11, color: C.muted, fontWeight: 700 }}>Sort:</span>
                          <select
                            id="recipe-sort-select"
                            value={recipeSortBy}
                            onChange={(e) => setRecipeSortBy(e.target.value as any)}
                            style={{
                              background: C.white,
                              border: `1px solid ${C.border}`,
                              borderRadius: 8,
                              padding: "4px 8px",
                              fontSize: 11,
                              fontWeight: 700,
                              color: C.text,
                              outline: "none",
                              cursor: "pointer",
                              boxShadow: "0 1px 2px rgba(0,0,0,0.02)"
                            }}
                          >
                            <option value="missing">Best Match (Fewer Missing)</option>
                            <option value="time">Cooking Time</option>
                            <option value="calories">Calories</option>
                            <option value="name">Alphabetical</option>
                            <option value="rating">Rating</option>
                          </select>
                          
                          <button
                            id="recipe-sort-order-btn"
                            onClick={() => setRecipeSortOrder(prev => prev === "asc" ? "desc" : "asc")}
                            style={{
                              background: C.white,
                              border: `1px solid ${C.border}`,
                              borderRadius: 8,
                              width: 24,
                              height: 24,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: 11,
                              cursor: "pointer",
                              color: C.text,
                              boxShadow: "0 1px 2px rgba(0,0,0,0.02)",
                            }}
                            title={recipeSortOrder === "asc" ? "Ascending Order" : "Descending Order"}
                          >
                            {recipeSortOrder === "asc" ? "↑" : "↓"}
                          </button>
                        </div>
                      </div>

                      {/* Interactive Search / Filter bar for Suggested Recipes */}
                      <div style={{ 
                        background: C.white, 
                        border: `1px solid ${C.border}`, 
                        borderRadius: 12, 
                        display: "flex", 
                        alignItems: "center", 
                        padding: "0 12px", 
                        marginBottom: 14, 
                        boxShadow: "0 1px 3px rgba(0,0,0,0.01)" 
                      }}>
                        <span style={{ color: C.muted, marginRight: 8, fontSize: 13 }}>🔍</span>
                        <input 
                          value={recipeSearchQuery} 
                          onChange={e => setRecipeSearchQuery(e.target.value)} 
                          placeholder="Filter suggestions by name, cuisine, or ingredient..." 
                          className="placeholder:font-normal font-semibold focus:outline-hidden"
                          style={{ flex: 1, border: "none", background: "none", fontSize: 12, color: C.text, padding: "10px 0", outline: "none" }} 
                        />
                        {recipeSearchQuery && (
                          <button 
                            onClick={() => setRecipeSearchQuery("")}
                            style={{ background: "none", border: "none", cursor: "pointer", color: C.muted, fontSize: 14, fontWeight: 700, padding: "0 4px" }}
                          >
                            ×
                          </button>
                        )}
                      </div>

                      {(() => {
                        const allHaveZeroMatches = ings.length > 0 && sortedRecipes.every(r => !r.used || r.used.length === 0);
                        return allHaveZeroMatches && (
                          <div style={{
                            background: "#FFFBEB",
                            border: "1px solid #FCD34D",
                            borderRadius: 14,
                            padding: "12px 14px",
                            color: "#78350F",
                            fontSize: 11,
                            marginBottom: 14,
                            lineHeight: 1.4,
                            display: "flex",
                            alignItems: "start",
                            gap: 10,
                            boxShadow: "0 1px 2px rgba(0,0,0,0.05)"
                          }}>
                            <span style={{ fontSize: 16, marginTop: -2 }}>💡</span>
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 2 }}>No direct matches in local digital cookbook</div>
                              <div style={{ opacity: 0.9 }}>
                                We couldn't find exact matches for your listed ingredients in the staple recipes. We are showing general culinary ideas. Add common staples (eggs, milk, bread, butter, chicken, rice) or switch to <strong>Creative Chef AI</strong> to build a custom recipe!
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {sortedRecipes.length === 0 ? (
                        <div style={{ textAlign: "center", padding: "30px 10px", color: C.muted }}>
                          <div style={{ fontSize: 28, marginBottom: 8 }}>🔍</div>
                          <div style={{ fontSize: 13, fontFamily: "'Playfair Display', serif", fontWeight: 700, color: C.text, marginBottom: 4 }}>No recipes match your filter</div>
                          <div style={{ fontSize: 11, lineHeight: 1.4 }}>Try typing another search keyword or clear the filter query.</div>
                        </div>
                      ) : (
                        <motion.div 
                          variants={containerVariants}
                          initial="hidden"
                          animate="show"
                          style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 12, marginBottom: 12 }}
                        >
                          {sortedRecipes.map(r => (
                            <RecipeCard 
                              key={r.id} 
                              r={r} 
                              isSaved={isSaved(r)} 
                              toggleSave={() => handleToggleSave(r)} 
                              onOpen={() => setSelectedRecipe(r)} 
                              onStartCooking={() => setDirectCookRecipe(r)}
                              rating={ratings[r.name] || 0}
                            />
                          ))}
                        </motion.div>
                      )}
                    </>
                  );
                })()}

                {/* Empty Recipes state representation */}
                {!loading && recipes.length === 0 && ings.length > 0 && (
                  <div style={{ textAlign: "center", padding: "24px 10px", color: C.muted }}>
                    <div style={{ fontSize: 36, marginBottom: 8 }}>🥣</div>
                    <div style={{ fontSize: 14, fontFamily: "'Playfair Display', serif", fontWeight: 700, color: C.text, marginBottom: 4 }}>Ready to cook?</div>
                    <div style={{ fontSize: 11, lineHeight: 1.4 }}>Hit "Find Recipes" to generate AI chef cookbooks based on your ingredients.</div>
                  </div>
                )}
              </motion.div>
            )}

            {/* GLOBAL CUTLERY & KITCHEN APPLIANCE GUIDE TAB */}
            {activeTab === "guide" && (
              <motion.div
                key="guide"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <GlobalCutleryGuide
                  themeColors={C}
                  narrationSpeed={narrationSpeed}
                  soundOn={soundOn}
                />
              </motion.div>
            )}

            {/* SAVED TAB */}
            {activeTab === "saved" && (
              <motion.div
                key="saved"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                {savedRecipes.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "48px 20px", color: C.muted }}>
                    <div style={{ fontSize: 44, marginBottom: 12 }}>❤️</div>
                    <div style={{ fontSize: 14, fontFamily: "'Playfair Display', serif", fontWeight: 700, color: C.text, marginBottom: 4 }}>No Bookmarked Recipes</div>
                    <div style={{ fontSize: 11, lineHeight: 1.4 }}>Tap the heart emoji bookmark of suggestions to save steps forever.</div>
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize: 10, color: C.muted, fontWeight: 600, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 12, fontFamily: "monospace" }}>Saved Cookbooks ({savedRecipes.length})</div>
                    <motion.div 
                      variants={containerVariants}
                      initial="hidden"
                      animate="show"
                      style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 12, marginBottom: 12 }}
                    >
                      {savedRecipes.map(r => (
                        <RecipeCard 
                          key={r.id} 
                          r={r} 
                          isSaved={true} 
                          toggleSave={() => handleToggleSave(r)} 
                          onOpen={() => setSelectedRecipe(r)} 
                          onStartCooking={() => setDirectCookRecipe(r)}
                          rating={ratings[r.name] || 0}
                        />
                      ))}
                    </motion.div>
                  </>
                )}
              </motion.div>
            )}

            {/* SHOPPING TAB */}
            {activeTab === "shopping" && (
              <motion.div
                key="shopping"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
                  <div>
                    <h3 style={{ fontFamily: "'Playfair Display', serif", fontSize: 18, fontWeight: 850, color: C.text, margin: 0 }}>Shopping Ingredients</h3>
                    <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{cart.length} items · {Array.isArray(checked) ? checked.length : 0} checked</div>
                  </div>
                  
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    {cart.length > 0 && (
                      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <span style={{ fontSize: 10, color: C.muted, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>Sort:</span>
                        <select
                          id="cart-sort-select"
                          value={cartSortBy}
                          onChange={(e) => setCartSortBy(e.target.value as any)}
                          style={{
                            background: C.white,
                            border: `1px solid ${C.border}`,
                            borderRadius: 8,
                            padding: "4px 8px",
                            fontSize: 11,
                            fontWeight: 700,
                            color: C.text,
                            outline: "none",
                            cursor: "pointer",
                            boxShadow: "0 1px 2px rgba(0,0,0,0.02)"
                          }}
                        >
                          <option value="checked">Pending First</option>
                          <option value="alphabetical">Alphabetical</option>
                        </select>
                        <button
                          id="cart-sort-order-btn"
                          onClick={() => setCartSortOrder(prev => prev === "asc" ? "desc" : "asc")}
                          style={{
                            background: C.white,
                            border: `1px solid ${C.border}`,
                            borderRadius: 8,
                            width: 24,
                            height: 24,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: 11,
                            cursor: "pointer",
                            color: C.text,
                            boxShadow: "0 1px 2px rgba(0,0,0,0.02)",
                          }}
                          title={cartSortOrder === "asc" ? "Ascending Order" : "Descending Order"}
                        >
                          {cartSortOrder === "asc" ? "↑" : "↓"}
                        </button>
                      </div>
                    )}

                    <div style={{ display: "flex", gap: 6 }}>
                      {cart.length > 0 && (
                        <button 
                          id="copy-cart-btn"
                          onClick={copyCartToClipboard}
                          style={{
                            background: cartCopied ? C.green : "#FAF6F0", 
                            color: cartCopied ? C.white : C.text, 
                            border: "1px solid #E5DCCF", 
                            borderRadius: 8, 
                            padding: "6px 10px", 
                            fontSize: 10, 
                            fontWeight: 700, 
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: 4,
                            transition: "all 0.15s"
                          }}
                        >
                          📋 {cartCopied ? "Copied!" : "Copy List"}
                        </button>
                      )}
                      {(Array.isArray(checked) ? checked.length : 0) > 0 && (
                        <button 
                          id="clear-checked-btn"
                          onClick={clearChecked} 
                          style={{ background: C.accent, color: C.white, border: "none", borderRadius: 8, padding: "6px 10px", fontSize: 10, fontWeight: 700, cursor: "pointer" }}
                        >
                          Clear Checked ({(Array.isArray(checked) ? checked.length : 0)})
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {cart.length > 0 && (
                  <div style={{
                    background: "linear-gradient(135deg, #F0FDF4 0%, #DCFCE7 100%)",
                    border: "1px solid #86EFAC",
                    borderRadius: 16,
                    padding: 16,
                    marginBottom: 16,
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                    boxShadow: "0 2px 8px rgba(34, 197, 94, 0.08)"
                  }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <div style={{ width: 42, height: 42, borderRadius: 12, background: "#BBF7D0", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, boxShadow: "0 2px 4px rgba(0,0,0,0.05)" }}>
                          🥑
                        </div>
                        <div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "#14532D" }}>Direct Grocery Delivery</h4>
                            <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 6, background: "#16A34A", color: "#FFFFFF" }}>FAST</span>
                          </div>
                          <p style={{ margin: "2px 0 0", fontSize: 11, color: "#166534" }}>
                            Have all {cart.length} ingredients shopped from Whole Foods, Trader Joe's, or local markets in ~40 mins.
                          </p>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <button
                          id="place-grocery-order-btn"
                          onClick={() => setOrderModalOpen(true)}
                          style={{
                            background: "#16A34A",
                            color: "#FFFFFF",
                            border: "none",
                            borderRadius: 10,
                            padding: "9px 16px",
                            fontSize: 12,
                            fontWeight: 800,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            boxShadow: "0 2px 8px rgba(22, 163, 74, 0.3)",
                            transition: "all 0.15s"
                          }}
                          className="hover:scale-105 active:scale-95 hover:bg-emerald-700"
                        >
                          🛍️ Make Grocery Order
                        </button>
                        <button
                          id="view-grocery-orders-btn"
                          onClick={() => setOrderModalOpen(true)}
                          style={{
                            background: "#FFFFFF",
                            color: "#166534",
                            border: "1px solid #86EFAC",
                            borderRadius: 10,
                            padding: "9px 12px",
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: "pointer",
                            transition: "all 0.15s"
                          }}
                          className="hover:bg-emerald-50"
                        >
                          📦 Past Orders
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {cart.length > 0 && (
                  <div style={{
                    background: "#F0F6FF",
                    border: "1px dashed #BFDBFE",
                    borderRadius: 16,
                    padding: 16,
                    marginBottom: 16,
                    display: "flex",
                    flexDirection: "column",
                    gap: 12
                  }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div style={{ width: 36, height: 36, borderRadius: 10, background: "#DBEAFE", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20 }}>
                        🗓️
                      </div>
                      <div style={{ flex: 1 }}>
                        <h4 style={{ margin: 0, fontSize: 13, fontWeight: 750, color: "#1E3A8A" }}>Sync with Google Tasks</h4>
                        <p style={{ margin: 0, fontSize: 11, color: "#1E40AF" }}>
                          Export your shopping ingredients to your Google Tasks list for mobile checklists!
                        </p>
                      </div>
                    </div>

                    {!googleAccessToken ? (
                      <button
                        id="connect-tasks-cart-btn"
                        onClick={handleConnectGoogleTasks}
                        style={{
                          alignSelf: "flex-start",
                          background: "#2563EB",
                          color: "#FFFFFF",
                          border: "none",
                          borderRadius: 8,
                          padding: "8px 12px",
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 6
                        }}
                      >
                        🔑 Authenticate Google Tasks
                      </button>
                    ) : (
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 10 }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                          <span style={{ fontSize: 10, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: 0.5 }}>Target Task List</span>
                          {taskLists.length > 0 ? (
                            <select
                              id="task-list-selector"
                              value={selectedTaskListId}
                              onChange={(e) => setSelectedTaskListId(e.target.value)}
                              style={{
                                background: "#FFFFFF",
                                border: "1px solid #CBD5E1",
                                borderRadius: 8,
                                padding: "6px 12px",
                                fontSize: 12,
                                fontWeight: 600,
                                color: "#334155"
                              }}
                            >
                              {taskLists.map(list => (
                                <option key={list.id} value={list.id}>{list.title}</option>
                              ))}
                            </select>
                          ) : (
                            <span style={{ fontSize: 11, color: "#64748B", fontStyle: "italic" }}>
                              Loading your Task Lists...
                            </span>
                          )}
                        </div>

                        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                          <button
                            id="export-tasks-cart-btn"
                            onClick={handleExportCartToGoogleTasks}
                            disabled={exportingTasksCart || cart.length === 0}
                            style={{
                              background: "#2563EB",
                              color: "#FFFFFF",
                              border: "none",
                              borderRadius: 8,
                              padding: "8px 14px",
                              fontSize: 11,
                              fontWeight: 700,
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                              transition: "all 0.15s",
                              opacity: exportingTasksCart || cart.length === 0 ? 0.6 : 1
                            }}
                          >
                            {exportingTasksCart ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : "🚀"} 
                            Export {cart.length} items to Tasks
                          </button>

                          <a
                            href="https://tasks.google.com"
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              background: "#F1F5F9",
                              color: "#334155",
                              border: "1px solid #CBD5E1",
                              borderRadius: 8,
                              padding: "8px 14px",
                              fontSize: 11,
                              fontWeight: 700,
                              textDecoration: "none",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 6,
                              transition: "all 0.15s"
                            }}
                          >
                            📋 Open Google Tasks ↗
                          </a>
                        </div>
                      </div>
                    )}

                    {tasksMessage && (
                      <div style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: tasksMessage.startsWith("✓") ? "#15803D" : "#B91C1C",
                        background: tasksMessage.startsWith("✓") ? "#DCFCE7" : "#FEE2E2",
                        padding: "8px 12px",
                        borderRadius: 8,
                        marginTop: 4
                      }}>
                        {tasksMessage}
                      </div>
                    )}
                  </div>
                )}

                {cart.length > 0 && (
                  <div style={{
                    background: "#F0FDF4",
                    border: "1px dashed #BBF7D0",
                    borderRadius: 16,
                    padding: 16,
                    marginBottom: 16,
                    display: "flex",
                    flexDirection: "column",
                    gap: 12
                  }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div style={{ width: 36, height: 36, borderRadius: 10, background: "#DCFCE7", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20 }}>
                        🛒
                      </div>
                      <div style={{ flex: 1 }}>
                        <h4 style={{ margin: 0, fontSize: 13, fontWeight: 750, color: "#166534" }}>Order Pending Ingredients</h4>
                        <p style={{ margin: 0, fontSize: 11, color: "#15803D" }}>
                          Order online from Instacart, Amazon Fresh or Walmart where available, or find local markets and prices near you.
                        </p>
                      </div>
                    </div>

                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      <a
                        id="shop-instacart-btn"
                        href={`https://www.instacart.com/store/s?k=${encodeURIComponent(cart.filter(item => !(Array.isArray(checked) ? checked : []).includes(item)).join(", "))}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          textDecoration: "none",
                          background: "#10B981",
                          color: "#FFFFFF",
                          border: "none",
                          borderRadius: 8,
                          padding: "8px 12px",
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          boxShadow: "0 1px 2px rgba(0,0,0,0.05)"
                        }}
                      >
                        🥕 Shop Pending on Instacart
                      </a>

                      <a
                        id="shop-amazon-btn"
                        href={`https://www.amazon.com/s?k=${encodeURIComponent(cart.filter(item => !(Array.isArray(checked) ? checked : []).includes(item)).join(" "))}&i=amazonfresh`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          textDecoration: "none",
                          background: "#232F3E",
                          color: "#FFFFFF",
                          border: "none",
                          borderRadius: 8,
                          padding: "8px 12px",
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          boxShadow: "0 1px 2px rgba(0,0,0,0.05)"
                        }}
                      >
                        📦 Shop Pending on Amazon Fresh
                      </a>

                      <a
                        id="shop-walmart-btn"
                        href={`https://www.walmart.com/search?q=${encodeURIComponent(cart.filter(item => !(Array.isArray(checked) ? checked : []).includes(item)).join(" "))}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          textDecoration: "none",
                          background: "#0071CE",
                          color: "#FFFFFF",
                          border: "none",
                          borderRadius: 8,
                          padding: "8px 12px",
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          boxShadow: "0 1px 2px rgba(0,0,0,0.05)"
                        }}
                      >
                        💙 Shop Pending on Walmart
                      </a>

                      <a
                        id="shop-local-market-btn"
                        href="https://www.google.com/maps/search/?api=1&query=market+supermarket"
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          textDecoration: "none",
                          background: "#166534",
                          color: "#FFFFFF",
                          border: "none",
                          borderRadius: 8,
                          padding: "8px 12px",
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          boxShadow: "0 1px 2px rgba(0,0,0,0.05)"
                        }}
                      >
                        📍 Find a Market Near Me
                      </a>

                      <a
                        id="shop-local-search-btn"
                        href={`https://www.google.com/search?q=${encodeURIComponent("buy " + cart.filter(item => !(Array.isArray(checked) ? checked : []).includes(item)).join(", ") + " near me")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          textDecoration: "none",
                          background: "#475569",
                          color: "#FFFFFF",
                          border: "none",
                          borderRadius: 8,
                          padding: "8px 12px",
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          boxShadow: "0 1px 2px rgba(0,0,0,0.05)"
                        }}
                      >
                        🔎 Search Pending Items Near Me
                      </a>
                    </div>
                  </div>
                )}

                {cart.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "48px 20px", color: C.muted }}>
                    <div style={{ fontSize: 44, marginBottom: 12 }}>🛒</div>
                    <div style={{ fontSize: 14, fontFamily: "'Playfair Display', serif", fontWeight: 700, color: C.text, marginBottom: 4 }}>Cart list is empty</div>
                    <div style={{ fontSize: 11, lineHeight: 1.4, marginBottom: 16 }}>Open any generated recipe detail card and add missing items to cart.</div>
                    <button
                      id="view-orders-empty-cart-btn"
                      onClick={() => setOrderModalOpen(true)}
                      style={{
                        background: "#F0FDF4",
                        color: "#166534",
                        border: "1px solid #86EFAC",
                        borderRadius: 10,
                        padding: "8px 16px",
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6
                      }}
                      className="hover:bg-emerald-100"
                    >
                      📦 View Past Grocery Orders
                    </button>
                  </div>
                ) : (() => {
                  const safeCheckedList = Array.isArray(checked) ? checked : [];
                  const sortedCart = [...cart].sort((a, b) => {
                    if (cartSortBy === "checked") {
                      const isAChecked = safeCheckedList.includes(a);
                      const isBChecked = safeCheckedList.includes(b);
                      if (isAChecked && !isBChecked) return cartSortOrder === "asc" ? 1 : -1;
                      if (!isAChecked && isBChecked) return cartSortOrder === "asc" ? -1 : 1;
                    }
                    // alphabetical within status OR if sorting alphabetically globally
                    return cartSortOrder === "asc" ? a.localeCompare(b) : b.localeCompare(a);
                  });

                  return (
                    <div style={{ background: C.white, borderRadius: 16, border: `1px solid ${C.border}`, overflow: "hidden", boxShadow: "0 2px 10px rgba(0,0,0,0.02)" }}>
                      {sortedCart.map((item, i) => {
                        const isCheckedItem = safeCheckedList.includes(item);
                        return (
                          <div 
                            key={item} 
                            onClick={() => toggleCheck(item)} 
                            style={{
                              display: "flex", 
                              alignItems: "center", 
                              gap: 12, 
                              padding: "10px 14px",
                              borderBottom: i < sortedCart.length - 1 ? `1px solid ${C.border}` : "none",
                              cursor: "pointer", 
                              transition: "background 0.15s",
                              background: isCheckedItem ? "#FAF8F4" : C.white,
                            }}
                          >
                            <div 
                              style={{
                                width: 18, 
                                height: 18, 
                                borderRadius: 6, 
                                border: `2px solid ${isCheckedItem ? C.green : "#CBD5E1"}`,
                                background: isCheckedItem ? C.green : "none",
                                display: "flex", 
                                alignItems: "center", 
                                justifyContent: "center", 
                                flexShrink: 0, 
                                transition: "all 0.15s",
                              }}
                            >
                              {isCheckedItem && (
                                <span style={{ color: C.white, fontSize: 11, fontWeight: 900 }}>✓</span>
                              )}
                            </div>
                            
                            <span style={{ fontSize: 13, color: isCheckedItem ? C.muted : C.text, textDecoration: isCheckedItem ? "line-through" : "none", flex: 1, textTransform: "capitalize", fontWeight: 600 }}>
                              {item}
                            </span>

                          {/* Quick Market Shortcuts */}
                          <div 
                            style={{ 
                              display: "flex", 
                              alignItems: "center", 
                              gap: 4 
                            }}
                            onClick={(e) => e.stopPropagation()} // Prevent completing item checkbox on badge click
                          >
                            <a
                              href={`https://www.instacart.com/store/s?k=${encodeURIComponent(item)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                textDecoration: "none",
                                fontSize: 10,
                                background: "#E8F5E9",
                                color: "#2E7D32",
                                border: "1px solid #A5D6A7",
                                borderRadius: 4,
                                padding: "2px 6px",
                                fontWeight: 700,
                                display: "inline-flex",
                                alignItems: "center",
                                transition: "transform 0.1s"
                              }}
                              title={`Buy "${item}" on Instacart`}
                              className="hover:scale-105 active:scale-95"
                            >
                              🥕 Buy
                            </a>
                            <a
                              href={`https://www.amazon.com/s?k=${encodeURIComponent(item)}&i=amazonfresh`}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                textDecoration: "none",
                                fontSize: 10,
                                background: "#FFF3E0",
                                color: "#E65100",
                                border: "1px solid #FFCC80",
                                borderRadius: 4,
                                padding: "2px 6px",
                                fontWeight: 700,
                                display: "inline-flex",
                                alignItems: "center",
                                transition: "transform 0.1s"
                              }}
                              title={`Buy "${item}" on Amazon`}
                              className="hover:scale-105 active:scale-95"
                            >
                              📦 Fresh
                            </a>
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item + " market")}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                textDecoration: "none",
                                fontSize: 10,
                                background: "#ECFDF5",
                                color: "#047857",
                                border: "1px solid #A7F3D0",
                                borderRadius: 4,
                                padding: "2px 6px",
                                fontWeight: 700,
                                display: "inline-flex",
                                alignItems: "center",
                                transition: "transform 0.1s"
                              }}
                              title={`Find "${item}" at a market near you`}
                              className="hover:scale-105 active:scale-95"
                            >
                              📍 Near me
                            </a>
                          </div>
                        </div>
                      );
                    })}
                    </div>
                  );
                })()}
              </motion.div>
            )}

            {/* HISTORY JOURNAL TAB */}
            {activeTab === "history" && (
              <motion.div
                key="history"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                  <div>
                    <h3 style={{ fontFamily: "'Playfair Display', serif", fontSize: 18, fontWeight: 850, color: C.text, margin: 0 }}>My Cooking Journal</h3>
                    <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>
                      {history.length} Gourmet dishes prepared · {(() => {
                        const rated = history.filter(h => h.rating > 0);
                        return rated.length ? `★ ${(rated.reduce((sum, h) => sum + h.rating, 0) / rated.length).toFixed(1)} Avg Rating` : "No ratings yet";
                      })()}
                    </div>
                  </div>
                  {history.length > 0 && (
                    <button 
                      id="clear-history-btn"
                      onClick={clearHistory} 
                      style={{ 
                        background: "#F1EBE0", 
                        color: C.text, 
                        border: "1px solid #E5DCCF", 
                        borderRadius: 8, 
                        padding: "6px 12px", 
                        fontSize: 10, 
                        fontWeight: 700, 
                        cursor: "pointer",
                        transition: "all 0.15s"
                      }}
                      className="hover:bg-red-50 hover:text-red-600 hover:border-red-200"
                    >
                      🗑️ Clear Log
                    </button>
                  )}
                </div>

                {/* Cooked Stats Dashboard Block */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1.2fr", gap: 8, marginBottom: 16 }}>
                  <div style={{ background: "#E6F4EC", border: "1px solid #C2E7D1", borderRadius: 14, padding: "10px", textAlign: "center" }}>
                    <div style={{ fontSize: 18 }}>🍳</div>
                    <div style={{ fontSize: 14, fontWeight: 900, color: C.green, marginTop: 2 }}>{history.length}</div>
                    <div style={{ fontSize: 8, color: C.green, fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 1 }}>Total Cooked</div>
                  </div>
                  <div style={{ background: "#FFF9F2", border: "1px solid #FCDFD0", borderRadius: 14, padding: "10px", textAlign: "center" }}>
                    <div style={{ fontSize: 18 }}>⭐</div>
                    <div style={{ fontSize: 14, fontWeight: 900, color: C.accent, marginTop: 2 }}>
                      {(() => {
                        const score = history.filter(h => h.rating > 0);
                        return score.length ? (score.reduce((acc, h) => acc + h.rating, 0) / score.length).toFixed(1) : "-.-";
                      })()}
                    </div>
                    <div style={{ fontSize: 8, color: C.accent, fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 1 }}>Avg Rating</div>
                  </div>
                  <div style={{ background: "#FAF8F4", border: `1px solid ${C.border}`, borderRadius: 14, padding: "10px", textAlign: "center", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                    <div style={{ fontSize: 8, color: C.muted, fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.5 }}>Favorite Dish</div>
                    <div style={{ fontSize: 10, fontWeight: 800, color: C.text, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={(() => {
                      if (!history.length) return "None yet";
                      const counts: Record<string, number> = {};
                      history.forEach(h => { counts[h.recipeName] = (counts[h.recipeName] || 0) + 1; });
                      const fav = Object.entries(counts).sort((a,b) => b[1] - a[1])[0];
                      return fav ? fav[0] : "None yet";
                    })()}>
                      {(() => {
                        if (!history.length) return "None yet";
                        const counts: Record<string, number> = {};
                        history.forEach(h => { counts[h.recipeName] = (counts[h.recipeName] || 0) + 1; });
                        const fav = Object.entries(counts).sort((a,b) => b[1] - a[1])[0];
                        return fav ? fav[0] : "None yet";
                      })()}
                    </div>
                  </div>
                </div>

                {history.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "48px 20px", color: C.muted }}>
                    <div style={{ fontSize: 44, marginBottom: 12 }}>📖</div>
                    <div style={{ fontSize: 14, fontFamily: "'Playfair Display', serif", fontWeight: 700, color: C.text, marginBottom: 4 }}>No cooked entries yet</div>
                    <div style={{ fontSize: 11, lineHeight: 1.4 }}>When you prepare any recipe, hit the "🍳 Cooked this!" button in the recipe card details to preserve your customized logs here!</div>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {history.map((item, idx) => {
                      const cookedDate = new Date(item.cookedAt);
                      const timeStr = cookedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                      const dateStr = cookedDate.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
                      const matchInPool = [...recipes, ...savedRecipes].find(r => r.name.toLowerCase() === item.recipeName.toLowerCase());

                      return (
                        <motion.div
                          key={item.id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: Math.min(idx * 0.04, 0.4) }}
                          className="hover:shadow-md transition-shadow"
                          style={{
                            background: C.white,
                            borderRadius: 16,
                            padding: "12px 14px",
                            border: `1px solid ${C.border}`,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 12
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                            <span style={{ fontSize: 28, background: "#FAF6F0", width: 44, height: 44, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", border: "1px solid #FAF1E6", flexShrink: 0 }}>
                              {item.recipeEmoji}
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <h4 
                                onClick={() => {
                                  if (matchInPool) {
                                    setSelectedRecipe(matchInPool);
                                  }
                                }}
                                style={{ 
                                  fontFamily: "'Playfair Display', serif", 
                                  fontSize: 14, 
                                  fontWeight: 900, 
                                  color: C.text, 
                                  margin: 0,
                                  cursor: matchInPool ? "pointer" : "default"
                                }} 
                                className={`truncate ${matchInPool ? "hover:underline hover:text-[#2B6B44]" : ""}`}
                                title={matchInPool ? "Click to view full recipe details" : item.recipeName}
                              >
                                {item.recipeName}
                              </h4>
                              
                              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                                <span style={{ fontSize: 9, color: C.muted, fontWeight: 700, fontFamily: "monospace" }}>
                                  📅 {dateStr} at {timeStr}
                                </span>
                                {item.rating > 0 && (
                                  <span style={{ fontSize: 10, color: "#F59E0B", fontWeight: 800, background: "#FFFBEB", border: "1px solid #FDE68A", padding: "1px 5px", borderRadius: 4, display: "inline-flex", alignItems: "center", gap: 2 }}>
                                    ★ {item.rating}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", flexShrink: 0 }}>
                            {matchInPool ? (
                              <button
                                onClick={() => setSelectedRecipe(matchInPool)}
                                style={{
                                  background: "#FAF6F0",
                                  color: C.green,
                                  border: "1px solid #C2E7D1",
                                  borderRadius: 8,
                                  padding: "4px 8px",
                                  fontSize: 10,
                                  fontWeight: 800,
                                  cursor: "pointer",
                                  transition: 'all 0.1s'
                                }}
                                className="active:scale-95 hover:bg-[#E6F4EC]"
                              >
                                📖 Recipe
                              </button>
                            ) : (
                              <span style={{ fontSize: 9, color: C.muted, fontWeight: 700, fontStyle: "italic", background: "#F8FAFC", border: "1px solid #E2E8F0", padding: "3px 6px", borderRadius: 6 }}>
                                Logged
                              </span>
                            )}
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>

      {/* FILTER BOTTOM DRAWER */}
      <AnimatePresence>
        {filterOpen && (
          <div style={{ position: "fixed", inset: 0, zIndex: 100, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
            {/* Overlay background exit blocker */}
            <div onClick={() => setFilterOpen(false)} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.4)", backdropFilter: "blur(2px)" }} />
            
            <motion.div 
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 280 }}
              style={{ 
                position: "relative", 
                background: C.white, 
                borderRadius: "24px 24px 0 0", 
                padding: "20px 20px 32px", 
                maxHeight: "80vh", 
                overflowY: "auto",
                borderTop: `1px solid ${C.border}`,
                boxShadow: "0 -4px 20px rgba(0,0,0,0.06)"
              }}
              className="scrollbar-thin"
            >
              <div style={{ width: 36, height: 4, background: "#CBD5E1", borderRadius: 2, margin: "0 auto 16px" }} />
              
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 18, fontWeight: 900, color: C.text }}>Cook Settings</div>
                <button 
                  onClick={() => setFilters({ dietary: [], time: null, difficulty: null, cuisine: null, excludedAllergens: [] })} 
                  style={{ background: "none", border: "none", fontSize: 12, cursor: "pointer", color: C.accent, fontWeight: 700 }}
                >
                  Reset all
                </button>
              </div>

              <FilterSection title="Dietary Needs">
                {DIETARY.map(d => {
                  const sel = filters.dietary.includes(d);
                  return (
                    <FilterChip 
                      key={d} 
                      label={d} 
                      selected={sel} 
                      onClick={() => setFilters(p => ({ ...p, dietary: sel ? p.dietary.filter(x => x !== d) : [...p.dietary, d] }))} 
                    />
                  );
                })}
              </FilterSection>

              <FilterSection title="Exclude Allergens">
                {COMMON_ALLERGENS.map(allg => {
                  const sel = (filters.excludedAllergens || []).includes(allg);
                  return (
                    <FilterChip 
                      key={allg} 
                      label={"🚫 No " + allg} 
                      selected={sel} 
                      onClick={() => setFilters(p => ({ 
                        ...p, 
                        excludedAllergens: sel 
                          ? (p.excludedAllergens || []).filter(x => x !== allg) 
                          : [...(p.excludedAllergens || []), allg] 
                      }))} 
                    />
                  );
                })}
              </FilterSection>

              <FilterSection title="Maximum Prep & Cook duration">
                {TIMES.map(t => (
                  <FilterChip 
                    key={t} 
                    label={`${t} min`} 
                    selected={filters.time === t} 
                    onClick={() => setFilters(p => ({ ...p, time: p.time === t ? null : t }))} 
                  />
                ))}
              </FilterSection>

              <FilterSection title="Difficulty Rank">
                {DIFFS.map(d => (
                  <FilterChip 
                    key={d} 
                    label={d} 
                    selected={filters.difficulty === d} 
                    onClick={() => setFilters(p => ({ ...p, difficulty: (p.difficulty === d ? null : d as Difficulty) }))} 
                  />
                ))}
              </FilterSection>

              <FilterSection title="Cuisines Style">
                {CUISINES.map(c => (
                  <FilterChip 
                    key={c} 
                    label={c} 
                    selected={filters.cuisine === c} 
                    onClick={() => setFilters(p => ({ ...p, cuisine: p.cuisine === c ? null : c }))} 
                  />
                ))}
              </FilterSection>

              <button 
                onClick={() => setFilterOpen(false)} 
                style={{
                  width: "100%", 
                  background: C.primary, 
                  color: C.white, 
                  border: "none", 
                  borderRadius: 12,
                  padding: "13px", 
                  fontSize: 13, 
                  fontWeight: 700, 
                  cursor: "pointer", 
                  marginTop: 14,
                }}
              >
                Apply Active Filters {filterCount > 0 ? `(${filterCount})` : ""}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* KITCHEN TIMER OVERLAY DRAWER */}
      <AnimatePresence>
        {timerOpen && (
          <div style={{ position: "fixed", inset: 0, zIndex: 120, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
            {/* Background Backdrop */}
            <div onClick={() => setTimerOpen(false)} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)" }} />
            
            <motion.div 
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 280 }}
              style={{ 
                position: "relative", 
                background: C.white, 
                borderRadius: "28px 28px 0 0", 
                padding: "24px 24px 36px", 
                maxHeight: "85vh", 
                overflowY: "auto",
                borderTop: `1px solid ${C.border}`,
                boxShadow: "0 -8px 32px rgba(0,0,0,0.12)",
                color: C.text
              }}
            >
              <div style={{ width: 40, height: 4, background: "#CBD5E1", borderRadius: 2, margin: "0 auto 20px" }} />
              
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 24 }}>⏱️</span>
                  <div>
                    <h3 style={{ fontFamily: "'Playfair Display', serif", fontSize: 20, fontWeight: 950, color: C.text, margin: 0 }}>Gourmet Kitchen Timer</h3>
                    <p style={{ fontSize: 11, color: C.muted, margin: 0 }}>Never overcook key ingredients</p>
                  </div>
                </div>
                <button 
                  onClick={() => setTimerOpen(false)} 
                  style={{ background: "#FAF6F0", border: "1px solid #E5DCCF", borderRadius: "50%", width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontWeight: "bold" }}
                >
                  ✕
                </button>
              </div>

              {/* ACTIVE ALARM BANNER */}
              {isAlarmRinging && (
                <div style={{ background: "#FEE2E2", border: "2px solid #F87171", borderRadius: 20, padding: "16px 20px", display: "flex", flexDirection: "column", alignItems: "center", marginBottom: 20, boxShadow: "0 10px 15px -3px rgba(239, 68, 68, 0.1)" }}>
                  <span style={{ fontSize: 36 }} className="animate-bounce">🔔</span>
                  <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 18, fontWeight: 900, color: "#991B1B", marginTop: 8, marginBottom: 4 }}>Chef's Timer Completed!</div>
                  <p style={{ fontSize: 12, color: "#7F1D1D", margin: "0 0 12px 0", textAlign: "center", fontWeight: 500 }}>Your gourmet dish is completed and ready for processing!</p>
                  <button
                    onClick={handleStopAlarm}
                    style={{
                      background: "#DC2626",
                      color: "white",
                      border: "none",
                      borderRadius: 12,
                      padding: "10px 24px",
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: "pointer",
                      width: "100%",
                      boxShadow: "0 4px 14px rgba(220, 38, 38, 0.35)",
                      textTransform: "uppercase",
                      letterSpacing: 0.5
                    }}
                  >
                    🔇 Stop Active Alarm
                  </button>
                </div>
              )}

              {/* TIMER DISPLAY GRAPHIC */}
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", margin: "24px 0" }}>
                <div 
                  style={{ 
                    position: "relative", 
                    width: 170, 
                    height: 170, 
                    borderRadius: "50%", 
                    background: isAlarmRinging 
                      ? "#FEF2F2" 
                      : (timerActive && timerSeconds > 0 ? `${C.accent}0a` : "#FAF8F4"), 
                    border: isAlarmRinging 
                      ? "6px solid #EF4444" 
                      : `6px solid ${timerSeconds === 0 && timerTotal > 0 ? C.accent : "#EEDECA"}`,
                    display: "flex", 
                    flexDirection: "column", 
                    alignItems: "center", 
                    justifyContent: "center",
                    boxShadow: "inset 0 4px 10px rgba(0,0,0,0.02), 0 4px 18px rgba(0,0,0,0.02)",
                  }}
                  className={isAlarmRinging ? "animate-pulse" : ""}
                >
                  {timerSeconds === 0 && timerTotal > 0 && !isAlarmRinging && (
                    <div style={{ fontSize: 11, color: C.accent, fontWeight: 800, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>
                      Ding! Done 🍳
                    </div>
                  )}

                  {isAlarmRinging && (
                    <div style={{ fontSize: 11, color: "#DC2626", fontWeight: 800, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>
                      ALERT! 🔔
                    </div>
                  )}

                  <div style={{ fontSize: 38, fontWeight: 900, fontFamily: "monospace", color: isAlarmRinging ? "#DC2626" : (timerSeconds > 0 ? C.text : C.muted), letterSpacing: -1 }}>
                    {Math.floor(timerSeconds / 60)}:{String(timerSeconds % 60).padStart(2, "0")}
                  </div>

                  <div style={{ fontSize: 11, color: isAlarmRinging ? "#B91C1C" : C.muted, marginTop: 4, fontWeight: 600 }}>
                    {isAlarmRinging ? "Ringing..." : (timerActive ? "Active" : "Paused")}
                  </div>
                </div>
              </div>

              {/* ALARM RINGTONE SELECTOR */}
              <div style={{ marginBottom: 24, background: "#FAF8F4", padding: 14, borderRadius: 20, border: `1px solid ${C.border}` }}>
                <div style={{ fontSize: 11, color: C.muted, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 10, fontFamily: "monospace", display: "flex", alignItems: "center", gap: 6 }}>
                  🔔 Alarm Sound Ringtone
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {[
                    { id: "chime", name: "Celestial Chimes 🔔" },
                    { id: "digital", name: "Classic Beeps 📢" },
                    { id: "whistle", name: "Chef Whistle 🍲" },
                    { id: "zen", name: "Zen Bowl Sing 🧘" }
                  ].map((t) => (
                    <button
                      key={t.id}
                      onClick={() => { alarmSoundEngine.unlock(); handleChangeRingtone(t.id); }}
                      style={{
                        background: ringtone === t.id ? C.primary : "white",
                        color: ringtone === t.id ? "white" : C.text,
                        border: `1px solid ${ringtone === t.id ? C.primary : "#E2E8F0"}`,
                        borderRadius: 12,
                        padding: "8px 10px",
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: "pointer",
                        display: "flex",
                        justifyContent: "center",
                        alignItems: "center",
                        transition: "all 0.15s"
                      }}
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: 10, color: C.muted, marginTop: 10, textAlign: "center", fontStyle: "italic", fontWeight: 500 }}>
                  Tap any preset to hear a quick live audio preview!
                </div>
              </div>

              {/* TIMER QUICK PRESETS */}
              <div style={{ marginBottom: 20 }}>
                <div style={{ fontSize: 10, color: C.muted, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 8, fontFamily: "monospace", textAlign: "center" }}>
                  Quick Preset Minutes
                </div>
                <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: 8 }}>
                  {[1, 3, 5, 8, 10, 15, 20].map(m => (
                    <button 
                      key={m}
                      onClick={() => {
                        alarmSoundEngine.unlock();
                        handleStopAlarm();
                        setTimerSeconds(m * 60);
                        setTimerTotal(m * 60);
                        setTimerActive(true);
                      }}
                      style={{
                        background: timerTotal === m * 60 ? C.primary : "#FAF6F0",
                        color: timerTotal === m * 60 ? C.white : C.text,
                        border: "1px solid #E5DCCF",
                        borderRadius: 14,
                        padding: "6px 14px",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer"
                      }}
                    >
                      {m} Min
                    </button>
                  ))}
                </div>
              </div>

              {/* CONTROLS AREA */}
              <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
                <button 
                  onClick={() => {
                    setTimerSeconds(0);
                    setTimerTotal(0);
                    setTimerActive(false);
                    handleStopAlarm();
                  }}
                  disabled={timerSeconds === 0 && !isAlarmRinging}
                  style={{
                    flex: 1,
                    background: "#F1EBE0",
                    color: C.text,
                    border: "none",
                    borderRadius: 12,
                    padding: "12px",
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: (timerSeconds === 0 && !isAlarmRinging) ? "not-allowed" : "pointer"
                  }}
                >
                  Reset
                </button>

                <button 
                  onClick={() => {
                    if (isAlarmRinging) {
                      handleStopAlarm();
                    } else {
                      setTimerActive(!timerActive);
                    }
                  }}
                  disabled={timerSeconds === 0 && !isAlarmRinging}
                  style={{
                    flex: 2,
                    background: isAlarmRinging ? "#DC2626" : (timerActive ? C.accent : C.green),
                    color: C.white,
                    border: "none",
                    borderRadius: 12,
                    padding: "12px",
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: (timerSeconds === 0 && !isAlarmRinging) ? "not-allowed" : "pointer",
                    boxShadow: isAlarmRinging ? "0 4px 14px rgba(220, 38, 38, 0.3)" : "none"
                  }}
                >
                  {isAlarmRinging ? "Stop Alarm Ringtone 🔔" : (timerActive ? "Pause Timer" : "Start Timer")}
                </button>
              </div>

              {/* MANUAL ADJUST SLIDERS */}
              <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 14 }}>
                <button 
                  onClick={() => {
                    const extra = Math.max(0, timerSeconds - 30);
                    setTimerSeconds(extra);
                    if (extra === 0) setTimerActive(false);
                  }}
                  disabled={timerSeconds === 0}
                  style={{ background: "#FAF8F4", border: "1px solid #CBD5E1", fontSize: 11, padding: "5px 12px", borderRadius: 8, cursor: "pointer", fontWeight: 700 }}
                >
                  -30s
                </button>
                <button 
                  onClick={() => {
                    setTimerSeconds(prev => prev + 30);
                    setTimerTotal(prev => prev + 30);
                  }}
                  style={{ background: "#FAF8F4", border: "1px solid #CBD5E1", fontSize: 11, padding: "5px 12px", borderRadius: 8, cursor: "pointer", fontWeight: 700 }}
                >
                  +30s
                </button>
                <button 
                  onClick={() => {
                    setTimerSeconds(prev => prev + 300);
                    setTimerTotal(prev => prev + 300);
                  }}
                  style={{ background: "#FAF8F4", border: "1px solid #CBD5E1", fontSize: 11, padding: "5px 12px", borderRadius: 8, cursor: "pointer", fontWeight: 700 }}
                >
                  +5m
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* SETTINGS OVERLAY DRAWER */}
      <AnimatePresence>
        {settingsOpen && (
          <div style={{ position: "fixed", inset: 0, zIndex: 120, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
            {/* Background Backdrop */}
            <div onClick={() => setSettingsOpen(false)} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)" }} />
            
            <motion.div 
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 280 }}
              style={{ 
                position: "relative", 
                background: C.white, 
                borderRadius: "28px 28px 0 0", 
                padding: "24px 24px 36px", 
                maxHeight: "85vh", 
                overflowY: "auto",
                borderTop: `1px solid ${C.border}`,
                boxShadow: "0 -8px 32px rgba(0,0,0,0.12)",
                color: C.text
              }}
            >
              <div style={{ width: 40, height: 4, background: "#CBD5E1", borderRadius: 2, margin: "0 auto 20px" }} />
              
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 24 }}>⚙️</span>
                  <div>
                    <h3 style={{ fontFamily: "'Playfair Display', serif", fontSize: 20, fontWeight: 950, color: C.text, margin: 0 }}>App Settings & Legal</h3>
                    <p style={{ fontSize: 11, color: C.muted, margin: 0 }}>Configure theme, 1000+ languages & view privacy policy by Oii Studios</p>
                  </div>
                </div>
                <button 
                  onClick={() => setSettingsOpen(false)} 
                  style={{ background: "#FAF6F0", border: "1px solid #E5DCCF", borderRadius: "50%", width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", fontWeight: "bold" }}
                >
                  ✕
                </button>
              </div>

              {/* THEME SELECTION SECTION */}
              <div style={{ marginBottom: 24, background: "#FAF8F4", padding: 14, borderRadius: 20, border: `1px solid ${C.border}` }}>
                <div style={{ fontSize: 11, color: C.muted, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 12, fontFamily: "monospace" }}>
                  🎨 Palette Visual Theme
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {[
                    { id: "forest", name: "Forest Green (Default)", color: "#1E3D2F" },
                    { id: "slate", name: "Slate Ocean (Modern)", color: "#1E293B" },
                    { id: "charcoal", name: "Charcoal Dark (Noir)", color: "#111827" },
                    { id: "terracotta", name: "Terracotta Warm", color: "#7C2D12" },
                    { id: "lavender", name: "Lavender Breeze", color: "#4C1D95" },
                    { id: "solar", name: "Solar Sunset (Bold)", color: "#991B1B" }
                  ].map((t) => (
                    <button
                      key={t.id}
                      onClick={() => {
                        setCurrentTheme(t.id);
                        localStorage.setItem("pantry_theme", t.id);
                      }}
                      style={{
                        background: currentTheme === t.id ? C.primary : "white",
                        color: currentTheme === t.id ? "white" : C.text,
                        border: `1px solid ${currentTheme === t.id ? C.primary : "#E2E8F0"}`,
                        borderRadius: 12,
                        padding: "8px 10px",
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        transition: "all 0.15s"
                      }}
                    >
                      <span style={{ width: 12, height: 12, borderRadius: "50%", background: t.color, border: "1px solid rgba(0,0,0,0.15)" }} />
                      <span style={{ flex: 1, textAlign: "left" }}>{t.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 1000 INTERNATIONAL LANGUAGES SECTION */}
              <div style={{ marginBottom: 24, background: "#FAF8F4", padding: 14, borderRadius: 20, border: `1px solid ${C.border}` }}>
                <div style={{ fontSize: 11, color: C.muted, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 10, fontFamily: "monospace", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span>🌐 Choose International Language</span>
                  <span style={{ fontSize: 9, background: C.accent, color: "white", padding: "1px 6px", borderRadius: 8 }}>1000 Languages Supported</span>
                </div>
                
                {/* Search box for 1000 languages */}
                <div style={{ position: "relative", marginBottom: 10 }}>
                  <input
                    type="text"
                    id="lang-search-input"
                    placeholder="Search 1,000 international languages (e.g. Swahili, Luganda, Spanish)..."
                    onChange={(e) => {
                      const q = e.target.value.toLowerCase();
                      const listEl = document.getElementById("lang-filtered-list");
                      if (listEl) {
                        const children = listEl.children;
                        for (let i = 0; i < children.length; i++) {
                          const child = children[i] as HTMLElement;
                          const name = child.getAttribute("data-name") || "";
                          if (name.includes(q)) {
                            child.style.display = "flex";
                          } else {
                            child.style.display = "none";
                          }
                        }
                      }
                    }}
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      borderRadius: 10,
                      border: "1px solid #CBD5E1",
                      fontSize: 11,
                      outline: "none",
                      boxSizing: "border-box"
                    }}
                  />
                </div>

                <div 
                  id="lang-filtered-list"
                  style={{ 
                    maxHeight: "140px", 
                    overflowY: "auto", 
                    background: "white", 
                    borderRadius: 12, 
                    border: "1px solid #E2E8F0",
                    padding: 4
                  }}
                  className="scrollbar-thin"
                >
                  {allLanguages.map((lang) => {
                    const isSelected = currentLanguage === lang.code;
                    return (
                      <div
                        key={lang.code}
                        data-name={`${lang.name.toLowerCase()} ${lang.nativeName.toLowerCase()}`}
                        onClick={() => {
                          setCurrentLanguage(lang.code);
                          localStorage.setItem("pantry_language", lang.code);
                        }}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "6px 12px",
                          borderRadius: 8,
                          cursor: "pointer",
                          background: isSelected ? `${C.accent}12` : "transparent",
                          color: isSelected ? C.accent : C.text,
                          fontSize: 11,
                          fontWeight: isSelected ? 750 : 500,
                          transition: "all 0.1s"
                        }}
                      >
                        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span>🌍</span>
                          <span>{lang.name}</span>
                        </span>
                        <span style={{ fontSize: 10, opacity: 0.7, fontFamily: "monospace" }}>{lang.nativeName}</span>
                      </div>
                    );
                  })}
                </div>

                {/* Localized feedback note */}
                <div style={{ marginTop: 8, fontSize: 10, color: C.muted, fontStyle: "italic", textAlign: "center" }}>
                  Selected Language: <strong>{allLanguages.find(l => l.code === currentLanguage)?.name || currentLanguage}</strong>. App UI dynamically adjusts labels and parameters.
                </div>
              </div>

              {/* GOURMET SUITE CUSTOMIZER SETTINGS */}
              <div style={{ marginBottom: 24, background: "#FAF8F4", padding: 14, borderRadius: 20, border: `1px solid ${C.border}` }}>
                <div style={{ fontSize: 11, color: C.muted, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 12, fontFamily: "monospace" }}>
                  ⚙️ Gourmet Suite Display & Audio Config
                </div>

                {/* 1. Typography Selection */}
                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: C.text, marginBottom: 6 }}>
                    ✍️ Executive Typography Font Style
                  </label>
                  <div style={{ display: "flex", gap: 4, background: "rgba(0,0,0,0.04)", padding: 3, borderRadius: 10 }}>
                    {[
                      { id: "sans", name: "Inter Sans" },
                      { id: "serif", name: "Elegant Serif" },
                      { id: "mono", name: "Tech Mono" }
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setFontPreference(f.id);
                          localStorage.setItem("pantry_font", f.id);
                        }}
                        style={{
                          flex: 1,
                          background: fontPreference === f.id ? "white" : "transparent",
                          color: fontPreference === f.id ? C.text : C.muted,
                          border: "none",
                          borderRadius: 8,
                          padding: "6px 4px",
                          fontSize: 10,
                          fontWeight: fontPreference === f.id ? 800 : 500,
                          cursor: "pointer",
                          transition: "all 0.15s",
                          boxShadow: fontPreference === f.id ? "0 2px 4px rgba(0,0,0,0.05)" : "none"
                        }}
                      >
                        {f.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Sizing Density */}
                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: C.text, marginBottom: 6 }}>
                    📐 Sizing Density Layout
                  </label>
                  <div style={{ display: "flex", gap: 4, background: "rgba(0,0,0,0.04)", padding: 3, borderRadius: 10 }}>
                    {[
                      { id: "comfortable", name: "🧸 Comfortable Spacing" },
                      { id: "compact", name: "⚡ Compact Mode" }
                    ].map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          setLayoutDensity(d.id);
                          localStorage.setItem("pantry_density", d.id);
                        }}
                        style={{
                          flex: 1,
                          background: layoutDensity === d.id ? "white" : "transparent",
                          color: layoutDensity === d.id ? C.text : C.muted,
                          border: "none",
                          borderRadius: 8,
                          padding: "6px 4px",
                          fontSize: 10,
                          fontWeight: layoutDensity === d.id ? 800 : 500,
                          cursor: "pointer",
                          transition: "all 0.15s",
                          boxShadow: layoutDensity === d.id ? "0 2px 4px rgba(0,0,0,0.05)" : "none"
                        }}
                      >
                        {d.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3. Narration Speed */}
                <div style={{ marginBottom: 16 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <label style={{ fontSize: 11, fontWeight: 700, color: C.text }}>
                      🗣 Narration Speed Assistant
                    </label>
                    <span style={{ fontSize: 10, fontFamily: "monospace", fontWeight: "bold", color: C.accent }}>
                      {narrationSpeed.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.5"
                    max="2.0"
                    step="0.25"
                    value={narrationSpeed}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setNarrationSpeed(val);
                      localStorage.setItem("pantry_narration_speed", val.toString());
                    }}
                    style={{
                      width: "100%",
                      accentColor: C.primary,
                      cursor: "pointer"
                    }}
                  />
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 8, color: C.muted, marginTop: 2 }}>
                    <span>0.5x (Slow)</span>
                    <span>1.0x (Normal)</span>
                    <span>2.0x (Fast)</span>
                  </div>
                </div>

                {/* 4. Sound & Audio Switches */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <label style={{ fontSize: 11, fontWeight: 700, color: C.text }}>
                    🔊 Notification Sound Effects
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !soundOn;
                      setSoundOn(next);
                      localStorage.setItem("pantry_sound", next.toString());
                    }}
                    style={{
                      background: soundOn ? C.green : "#CBD5E1",
                      color: "white",
                      border: "none",
                      borderRadius: 20,
                      padding: "4px 12px",
                      fontSize: 10,
                      fontWeight: 850,
                      cursor: "pointer",
                      transition: "all 0.15s"
                    }}
                  >
                    {soundOn ? "🔊 ENABLED" : "🔇 MUTED"}
                  </button>
                </div>
              </div>

              {/* COOKING LEGAL STUFF & OII STUDIOS PRIVACY POLICY */}
              <div style={{ background: "#FAF8F4", padding: 14, borderRadius: 20, border: `1px solid ${C.border}`, marginBottom: 14 }}>
                <div style={{ fontSize: 11, color: C.muted, fontWeight: 800, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 10, fontFamily: "monospace" }}>
                  ⚖️ Legal Disclosures & Privacy Policy
                </div>
                
                <div 
                  style={{ 
                    maxHeight: "180px", 
                    overflowY: "auto", 
                    fontSize: 10, 
                    lineHeight: 1.4, 
                    color: C.muted, 
                    background: "white", 
                    padding: 12, 
                    borderRadius: 12, 
                    border: "1px solid #E2E8F0" 
                  }}
                  className="scrollbar-thin"
                >
                  <div style={{ fontWeight: 800, color: C.text, marginBottom: 4, fontSize: 11 }}>1. Privacy Policy Overview</div>
                  <p style={{ margin: "0 0 10px 0" }}>
                    At <strong>AI Chef (Oii Studios)</strong>, we take your privacy extremely seriously. We do not track, trade, sell, or collect individual ingredients lists, recipe generation history, or saved items to third-party ad brokers. All cooking data is persisted locally in your client's secure local storage.
                  </p>

                  <div style={{ fontWeight: 800, color: C.text, marginBottom: 4, fontSize: 11 }}>2. Data Collection & Cloud Synchronization</div>
                  <p style={{ margin: "0 0 10px 0" }}>
                    If you choose to log in with your Google Account, we securely synchronize your profile, saved recipe metadata, and kitchen inventory to our persistent Cloud databases (Firebase Firestore). If you authorize Google Tasks, we create grocery checkout lists under your explicit authorization. We never access your other Google workspace data or read unrelated files.
                  </p>

                  <div style={{ fontWeight: 800, color: C.text, marginBottom: 4, fontSize: 11 }}>3. AI Content & Chef Liability Waiver</div>
                  <p style={{ margin: "0 0 10px 0" }}>
                    All culinary recipes, measurements, steps, and suggestions generated by AI Chef are created programmatically via high-performance Gemini LLMs. Cooking is an art and requires human judgment. <strong>Oii Studios</strong> is not liable for kitchen incidents, food allergies, undercooked meat, or other cooking safety hazards. Please verify food safety guidelines and temperature instructions before serving.
                  </p>

                  <div style={{ fontWeight: 800, color: C.text, marginBottom: 4, fontSize: 11 }}>4. Terms of Service</div>
                  <p style={{ margin: "0 0 10px 0" }}>
                    By cooking with AI Chef, you agree to cook safely and follow standard recipe rules. Our digital cookbook catalog of {CURATED_RECIPES.length} staple recipes is provided under Oii Studios copyright and is for virtual utility purpose only.
                  </p>
                  
                  <div style={{ fontWeight: 800, color: C.text, marginBottom: 4, fontSize: 11 }}>5. Cookie Policy</div>
                  <p style={{ margin: 0 }}>
                    AI Chef utilizes standard local browser state elements to preserve your preferences (theme selection, active language setting, kitchen inventory) across sessions. No tracking pixels or telemetry cookies are deployed.
                  </p>
                </div>
              </div>

              {/* COPYRIGHT BY OII STUDIOS */}
              <div style={{ textAlign: "center", padding: "10px 0 0", borderTop: "1px solid #E2E8F0" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: C.text }}>
                  AI Chef by Oii Studios
                </div>
                <div style={{ fontSize: 9, color: C.muted, marginTop: 2 }}>
                  © 2026 Oii Studios. All rights reserved. Version 2.4.0 (Gourmet Suite Edition).
                </div>
                <div style={{ fontSize: 11, fontStyle: "italic", color: C.accent, marginTop: 8, fontFamily: "'Playfair Display', serif", fontWeight: "bold" }}>
                  "Made by the Chefs, trusted by the chefs, and approved by the chefs"
                </div>
              </div>

              <button
                onClick={() => setSettingsOpen(false)}
                style={{
                  width: "100%",
                  background: C.primary,
                  color: C.white,
                  border: "none",
                  borderRadius: 12,
                  padding: "13px",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                  marginTop: 14
                }}
              >
                Close Settings & Cook!
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* DETAILED INTERACTIVE MULTI-STEP RECIPE MANUAL MODAL */}
      <AnimatePresence>
        {selectedRecipe && (
          <RecipeDetailModal
            recipe={selectedRecipe}
            isSaved={isSaved(selectedRecipe)}
            onToggleSave={() => handleToggleSave(selectedRecipe)}
            onAddMissingToCart={(missingItems) => {
              addToCart(missingItems);
              setActiveTab("shopping");
              setSelectedRecipe(null);
            }}
            onStartTimer={(seconds) => {
              setTimerSeconds(seconds);
              setTimerTotal(seconds);
              setTimerActive(true);
              setTimerOpen(true);
            }}
            userRating={ratings[selectedRecipe.name] || 0}
            onRateRecipe={(rating) => handleRateRecipe(selectedRecipe.name, rating)}
            onLogCooked={() => handleLogCooked(selectedRecipe)}
            cookCount={getCookCount(selectedRecipe.name)}
            onAddToTasks={handleAddRecipeToGoogleTasks}
            onClose={() => setSelectedRecipe(null)}
            currentLanguage={currentLanguage}
          />
        )}
      </AnimatePresence>

      {/* DIRECT DASHBOARD INITIATED STEP-BY-STEP COOKING MODE */}
      <AnimatePresence>
        {directCookRecipe && (
          <CookModePanel
            steps={directCookRecipe.steps}
            recipeName={directCookRecipe.name}
            ingredients={directCookRecipe.allIngs}
            currentLanguage={currentLanguage}
            onClose={() => setDirectCookRecipe(null)}
            onComplete={() => {
              setDirectCookRecipe(null);
              handleLogCooked(directCookRecipe);
            }}
          />
        )}
      </AnimatePresence>

      {/* GROCERY DELIVERY ORDER MODAL (Enforces sign-in on ordering only) */}
      <GroceryOrderModal
        isOpen={orderModalOpen}
        onClose={() => setOrderModalOpen(false)}
        user={user}
        onSignIn={handleSignIn}
        cartItems={cart}
        onOrderCompleted={() => setCart([])}
        themeColors={C}
      />

      {/* GEMINI MULTI-TURN CHEF CHATBOT DRAWER WITH GOOGLE SEARCH GROUNDING */}
      <GeminiChefChat
        isOpen={chefChatOpen}
        onClose={() => setChefChatOpen(false)}
        themeColors={C}
        initialQuery={chefChatInitialQuery}
        currentPantryItems={ings}
      />

      {/* FLOATING QUICK LAUNCHER FOR GEMINI CHEF CHAT */}
      <button
        id="floating-gemini-chef-chat-btn"
        onClick={() => setChefChatOpen(true)}
        title="Chat with Gemini Sous-Chef"
        style={{
          background: "linear-gradient(135deg, #F59E0B, #EA580C)",
          boxShadow: "0 4px 16px rgba(234, 88, 12, 0.4)"
        }}
        className="fixed bottom-5 right-5 z-40 px-4 py-3 rounded-full text-white font-bold text-xs flex items-center gap-2 hover:scale-105 active:scale-95 transition-all cursor-pointer border border-white/20"
      >
        <Bot className="w-4 h-4" />
        <span className="hidden sm:inline">Ask Gemini Chef</span>
      </button>
    </div>
  );
}

// RECIPE SINGLE ROW CARD
function RecipeCard({ 
  r, 
  isSaved, 
  toggleSave, 
  onOpen,
  onStartCooking,
  rating = 0
}: { 
  r: AIRecipe; 
  isSaved: boolean; 
  toggleSave: () => void; 
  onOpen: () => void;
  onStartCooking?: () => void;
  rating?: number;
  key?: any;
}) {
  const currentTheme = localStorage.getItem("pantry_theme") || "forest";
  const C = THEMES[currentTheme as keyof typeof THEMES] || THEMES.forest;
  const layoutDensity = localStorage.getItem("pantry_density") || "comfortable";
  const isCompact = layoutDensity === "compact";
  const activeFont = localStorage.getItem("pantry_font") || "sans";
  const [copiedShare, setCopiedShare] = useState<boolean>(false);
  const [currentImgUrl, setCurrentImgUrl] = useState<string | undefined>(r.imageUrl);
  const [isGeneratingImg, setIsGeneratingImg] = useState<boolean>(false);

  const handleGenerateImage = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isGeneratingImg) return;
    setIsGeneratingImg(true);
    try {
      const res = await fetch(apiUrl("/api/generate-image"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipeName: r.name,
          prompt: `A gourmet plated dish of ${r.name}, ${r.desc}, high-end professional culinary food photography, 4k`
        })
      });
      const data = await res.json();
      if (data?.imageUrl) {
        setCurrentImgUrl(data.imageUrl);
        r.imageUrl = data.imageUrl;
      }
    } catch (err) {
      console.info("Info: Falling back to high-res gourmet image for recipe card.");
      const cleanPrompt = encodeURIComponent(`plated gourmet food ${r.name}`);
      const fallbackUrl = `https://image.pollinations.ai/prompt/${cleanPrompt}?width=800&height=600&nologo=true&seed=${Math.floor(Math.random() * 900000)}`;
      setCurrentImgUrl(fallbackUrl);
      r.imageUrl = fallbackUrl;
    } finally {
      setIsGeneratingImg(false);
    }
  };

  const handleShare = (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const origin = window.location.origin + window.location.pathname;
      const deepLink = `${origin}?recipe=${encodeURIComponent(r.name)}`;
      const shareTitle = `${r.emoji || "🍽️"} ${r.name}`;
      const shareText = `🍳 Check out this recipe: ${r.name}!\n"${r.desc}"\n⏱️ ${r.time}m | 🧠 ${r.cuisine}\n\nLink: ${deepLink}`;

      if (navigator.share) {
        navigator.share({
          title: shareTitle,
          text: shareText,
          url: deepLink
        }).catch(() => {});
      } else {
        navigator.clipboard.writeText(shareText);
        setCopiedShare(true);
        setTimeout(() => setCopiedShare(false), 2000);
      }
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <motion.div 
      onClick={onOpen}
      variants={cardVariants}
      exit={{ opacity: 0, scale: 0.96 }}
      whileHover={{ 
        y: -4, 
        borderColor: "#E5DCCF",
        boxShadow: "0 12px 24px -10px rgba(30, 61, 47, 0.12), 0 4px 12px -2px rgba(30, 61, 47, 0.04)"
      }}
      whileTap={{ scale: 0.98 }}
      style={{
        background: C.white,
        borderRadius: 16,
        padding: isCompact ? "10px 12px" : 14,
        marginBottom: isCompact ? 8 : 12,
        border: `1px solid ${C.border}`,
        boxShadow: "0 2px 8px rgba(0,0,0,0.02)",
        cursor: "pointer",
        position: "relative",
        display: "flex",
        alignItems: "center",
        gap: isCompact ? 10 : 12,
      }}
    >
      {currentImgUrl ? (
        <img
          src={currentImgUrl}
          alt={r.name}
          style={{
            width: isCompact ? 44 : 52,
            height: isCompact ? 44 : 52,
            borderRadius: 12,
            objectFit: "cover",
            flexShrink: 0,
            border: "1px solid #FAF4EB",
            boxShadow: "0 2px 6px rgba(0,0,0,0.08)"
          }}
          referrerPolicy="no-referrer"
        />
      ) : (
        <div style={{ fontSize: isCompact ? 24 : 30, background: "#FDFBF7", padding: isCompact ? "4px" : "8px", borderRadius: 12, border: "1px solid #FAF4EB", display: "flex", alignItems: "center", justifyContent: "center", width: isCompact ? 40 : 48, height: isCompact ? 40 : 48, flexShrink: 0 }}>
          {r.emoji}
        </div>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 15, fontWeight: 900, color: C.text, marginBottom: 2 }} className="truncate">
          {r.name}
        </div>
        {rating > 0 && (
          <div style={{ display: "flex", gap: 2.5, alignItems: "center", marginBottom: 4 }} title={`My rating: ${rating}/5`}>
            {Array.from({ length: 5 }).map((_, idx) => (
              <span 
                key={idx} 
                style={{ 
                  color: idx < rating ? "#F59E0B" : "#E2E8F0", 
                  fontSize: 12, 
                  lineHeight: 1,
                  textShadow: "0 1px 0 rgba(0,0,0,0.05)"
                }}
              >
                ★
              </span>
            ))}
          </div>
        )}
        <div style={{ fontSize: 11, color: C.muted, fontStyle: "italic", marginBottom: 6 }} className="truncate">
          "{r.desc}"
        </div>
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 5, alignItems: "center" }}>
          <span style={{ fontSize: 9, padding: "2px 6px", borderRadius: 4, background: "#FAF6F0", color: C.muted, fontWeight: 700, border: "1px solid #F0E8DD" }}>⏱ {r.time}m</span>
          <RecipeDifficultyBadge difficulty={r.difficulty} variant="badge" size="sm" />
          <span style={{ fontSize: 9, padding: "2px 6px", borderRadius: 4, background: "#FAF6F0", color: C.muted, fontWeight: 700, border: "1px solid #F0E8DD" }}>🧠 {r.cuisine}</span>
          {getRecipeAllergens(r).map(allg => (
            <span 
              key={allg} 
              style={{ 
                fontSize: 9, 
                padding: "2px 6px", 
                borderRadius: 4, 
                background: "#FEF2F2", 
                color: "#EF4444", 
                fontWeight: 700, 
                border: "1px solid #FEE2E2" 
              }}
              title="Contains allergen"
            >
              ⚠️ {allg}
            </span>
          ))}
        </div>
        
        {/* have vs missing checklist status & Actions */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
          <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: C.green, background: C.lightGreen, padding: "1px 6px", borderRadius: 8 }}>✓ {r.used?.length || 0} have</span>
            {r.missing?.length > 0 && (
              <span style={{ fontSize: 10, fontWeight: 700, color: C.accent, background: C.orange, padding: "1px 6px", borderRadius: 8 }}>🛒 {r.missing.length} need</span>
            )}
          </div>
          
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              onClick={handleGenerateImage}
              disabled={isGeneratingImg}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                fontSize: 10,
                fontWeight: 800,
                color: "#FFFFFF",
                background: isGeneratingImg ? "#94A3B8" : "linear-gradient(135deg, #F97316 0%, #D95F2B 100%)",
                padding: "4px 8px",
                borderRadius: 10,
                border: "none",
                boxShadow: "0 2px 6px rgba(217, 95, 43, 0.25)",
                cursor: isGeneratingImg ? "wait" : "pointer",
                transition: "all 0.1s"
              }}
              className="hover:scale-105 active:scale-95"
              title="Generate AI realistic meal visualization image"
            >
              <Wand2 className={`w-3 h-3 text-amber-100 ${isGeneratingImg ? "animate-spin" : ""}`} />
              <span>{isGeneratingImg ? "Generating..." : "Generate Image"}</span>
            </button>

            <button
              onClick={handleShare}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                fontSize: 10,
                fontWeight: 800,
                color: copiedShare ? "#D97706" : C.text,
                background: copiedShare ? "#FEF3C7" : "#FAF6F0",
                padding: "4px 8px",
                borderRadius: 10,
                border: `1px solid ${copiedShare ? "#FCD34D" : "#F0E8DD"}`,
                cursor: "pointer",
                transition: "all 0.1s"
              }}
              className="hover:scale-105 active:scale-95"
              title="Share deep-link with friends"
            >
              {copiedShare ? (
                <>
                  <Check className="w-3 h-3 text-amber-600" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3 h-3 text-slate-600" />
                  <span>Share</span>
                </>
              )}
            </button>

            {onStartCooking && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onStartCooking();
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 10,
                  fontWeight: 800,
                  color: "white",
                  background: C.primary,
                  padding: "4px 10px",
                  borderRadius: 10,
                  border: "none",
                  boxShadow: `0 2px 4px ${C.primary}30`,
                  cursor: "pointer",
                  transition: "transform 0.1s"
                }}
                className="hover:scale-105 active:scale-95"
              >
                🍳 Cook
              </button>
            )}
            
            <a
              href={`https://www.youtube.com/results?search_query=${encodeURIComponent(r.youtubeQuery || `how to cook ${r.name} tutorial`)}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.stopPropagation();
              }}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                fontSize: 10,
                fontWeight: 800,
                color: "white",
                background: "#FF0000",
                padding: "4px 10px",
                borderRadius: 10,
                textDecoration: "none",
                boxShadow: "0 2px 4px rgba(255, 0, 0, 0.15)",
                transition: "transform 0.1s"
              }}
              className="hover:scale-105 active:scale-95 hover:bg-[#CC0000]"
            >
              <span>▶</span> Watch
            </a>
          </div>
        </div>
      </div>
      
      {/* Quick Action Top Right Controls (Share + Save) */}
      <div 
        style={{
          position: "absolute",
          top: 8,
          right: 8,
          display: "flex",
          alignItems: "center",
          gap: 2
        }}
      >
        <button
          onClick={handleShare}
          title="Share deep-link text"
          style={{
            background: copiedShare ? "#FEF3C7" : "none",
            border: copiedShare ? "1px solid #FCD34D" : "none",
            borderRadius: 8,
            padding: "4px",
            fontSize: 12,
            cursor: "pointer",
            color: copiedShare ? "#D97706" : C.muted,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transition: "all 0.15s"
          }}
          className="hover:text-amber-700 active:scale-95"
        >
          {copiedShare ? (
            <Check className="w-3.5 h-3.5 text-amber-600" />
          ) : (
            <Share2 className="w-3.5 h-3.5" />
          )}
        </button>

        <button 
          onClick={(e) => {
            e.stopPropagation();
            toggleSave();
          }}
          style={{
            background: "none",
            border: "none",
            fontSize: 16,
            cursor: "pointer",
            padding: "4px",
            color: isSaved ? C.accent : C.muted,
          }}
          className="active:scale-95"
          title={isSaved ? "Remove from saved" : "Save recipe"}
        >
          {isSaved ? "❤️" : "🤍"}
        </button>
      </div>
    </motion.div>
  );
}

// REUSABLE SUB-SECTION HELPER FOR FILTER
function FilterSection({ title, children }: { title: string; children: React.ReactNode }) {
  const currentTheme = localStorage.getItem("pantry_theme") || "forest";
  const C = THEMES[currentTheme as keyof typeof THEMES] || THEMES.forest;

  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 9, color: C.muted, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 6, fontFamily: "monospace" }}>{title}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{children}</div>
    </div>
  );
}

// REUSABLE FILTER CHIP PILLS
function FilterChip({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void; key?: any }) {
  const currentTheme = localStorage.getItem("pantry_theme") || "forest";
  const C = THEMES[currentTheme as keyof typeof THEMES] || THEMES.forest;

  return (
    <button 
      onClick={onClick}
      style={{
        background: selected ? C.primary : "#FAF6F0",
        color: selected ? C.white : C.text,
        border: selected ? "none" : "1px solid #E5DCCF",
        borderRadius: 20,
        padding: "5px 12px",
        fontSize: 11,
        cursor: "pointer",
        fontWeight: selected ? 700 : 500,
        transition: "all 0.15s",
        outline: "none"
      }}
    >
      {label}
    </button>
  );
}
