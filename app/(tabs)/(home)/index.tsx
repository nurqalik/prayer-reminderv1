import { Text } from "@/components/ui/text";
import { View } from "@/components/ui/view";
import { ScrollView } from "@/components/ui/scroll-view";
import { useColor } from "@/hooks/useColor";
import {
  RefreshCw,
  Sunrise,
  Sun,
  SunMedium,
  Sunset,
  Moon,
  MapPin,
  Check,
  Utensils,
  Clock,
} from "lucide-react-native";
import { DateTime } from "luxon";
import * as Notifications from "expo-notifications";
import * as Location from "expo-location";
import * as Haptics from "expo-haptics";
import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { useFocusEffect } from "expo-router";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import {
  TouchableOpacity,
  AppState,
  StyleSheet,
  Switch,
  View as RNView,
} from "react-native";
import { Card, CardContent } from "@/components/ui/card";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CALCULATION_METHODS } from "@/constants/methods";

// Utilities
import {
  StoredState,
  PrayerName,
  PRAYER_KEYS,
  ExtraNotifPrefs,
  loadState,
  saveState,
  updatePrayerWidgets,
  getExtraNotifPrefs,
  setExtraNotifPrefs,
} from "@/utils/prayer-storage";
import {
  refreshAndReschedule,
  localDateISO,
  ensureScheduledPrayers,
  parseHHmm,
  computeSahurTime,
  syncExtraNotifications,
} from "@/utils/prayer-api";
import {
  ensureBackgroundTaskRegistered,
  ensureNotifChannel,
} from "@/utils/notification-tasks";
import { useAuth } from "@/hooks/useAuth";

// --------------------- UI Helper Components ---------------------

const PRAYER_ICONS: Record<PrayerName, any> = {
  Fajr: Sunrise,
  Dhuhr: Sun,
  Asr: SunMedium,
  Maghrib: Sunset,
  Isha: Moon,
};

function getGreeting() {
  const hour = DateTime.now().hour;
  if (hour < 12) return "Good Morning";
  if (hour < 17) return "Good Afternoon";
  return "Good Evening";
}

function getNextPrayer(timings: Record<PrayerName, string>): {
  name: PrayerName;
  time: DateTime;
} {
  const now = DateTime.now();
  const nowNoSec = now.set({ second: 0, millisecond: 0 });
  const prayerTimes = PRAYER_KEYS.map((name) => {
    const { hour, minute } = parseHHmm(timings[name]);
    let time = now.set({ hour, minute, second: 0, millisecond: 0 });
    if (time < nowNoSec) {
      time = time.plus({ days: 1 });
    }
    return { name, time };
  });

  prayerTimes.sort((a, b) => a.time.toMillis() - b.time.toMillis());
  return prayerTimes[0];
}

function getCountdown(target: DateTime): string {
  const diff = target.diffNow(["hours", "minutes", "seconds"]).toObject();
  const h = Math.max(0, Math.floor(diff.hours || 0));
  const m = Math.max(0, Math.floor(diff.minutes || 0));
  const s = Math.max(0, Math.floor(diff.seconds || 0));

  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, "0")}s`;
  return `${s}s`;
}

const PrayerItem = ({
  name,
  time,
  isNext,
  isCompleted,
  isLast,
  onToggle,
}: {
  name: PrayerName;
  time: string;
  isNext: boolean;
  isCompleted: boolean;
  isLast: boolean;
  onToggle: () => void;
}) => {
  const IconComponent = PRAYER_ICONS[name];
  const primary = useColor("text");
  const muted = useColor("textMuted");
  const accent = useColor("blue");
  const green = useColor("green");
  const secondary = useColor("secondary");
  const border = useColor("border");

  return (
    <TouchableOpacity
      onPress={onToggle}
      activeOpacity={0.65}
      style={[
        styles.prayerRow,
        !isLast && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: border,
        },
        isNext && { backgroundColor: accent + "0E" },
      ]}
    >
      <RNView
        style={[
          styles.prayerIconWrap,
          {
            backgroundColor: isNext ? accent + "1A" : secondary,
          },
        ]}
      >
        <IconComponent
          size={17}
          color={isCompleted ? muted : isNext ? accent : primary}
        />
      </RNView>

      <RNView
        style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}
      >
        <Text
          style={{
            fontWeight: isNext ? "700" : "500",
            fontSize: 16,
            color: isCompleted ? muted : primary,
            textDecorationLine: isCompleted ? "line-through" : "none",
          }}
        >
          {name}
        </Text>
        {isNext && (
          <RNView style={[styles.nextBadge, { backgroundColor: accent + "1C" }]}>
            <Text style={{ fontSize: 10, fontWeight: "700", color: accent }}>
              NEXT
            </Text>
          </RNView>
        )}
      </RNView>

      <Text
        style={{
          fontWeight: isNext ? "700" : "600",
          fontSize: 15,
          color: isCompleted ? muted : isNext ? accent : primary,
          marginRight: 14,
          fontVariant: ["tabular-nums"],
        }}
      >
        {time}
      </Text>

      <RNView
        style={[
          styles.radioCircle,
          {
            borderColor: isCompleted ? green : isNext ? accent : border,
            backgroundColor: isCompleted ? green : "transparent",
          },
        ]}
      >
        {isCompleted && <Check size={13} color="#ffffff" strokeWidth={3} />}
      </RNView>
    </TouchableOpacity>
  );
};

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const primary = useColor("text");
  const muted = useColor("textMuted");
  const accent = useColor("blue");
  const green = useColor("green");
  const background = useColor("background");
  const card = useColor("card");
  const border = useColor("border");
  const secondary = useColor("secondary");

  const [state, setState] = useState<StoredState | null>(null);
  const [extraPrefs, setExtraPrefs] = useState<ExtraNotifPrefs>({
    sahur: false,
    imsak: false,
  });
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(DateTime.now());
  const { userName } = useAuth();
  const { toast } = useToast();

  // Serialize state mutations and day-rollover refreshes to avoid race conditions
  const toggleQueueRef = useRef<Promise<void>>(Promise.resolve());
  const extraToggleQueueRef = useRef<Promise<void>>(Promise.resolve());
  const extraPrefsRef = useRef<ExtraNotifPrefs>({ sahur: false, imsak: false });
  const daySyncingRef = useRef<boolean>(false);
  const initializedRef = useRef<boolean>(false);

  const syncForCurrentDay = useCallback(async (forcePull = false) => {
    if (daySyncingRef.current) return;
    daySyncingRef.current = true;
    try {
      const [stored, prefs] = await Promise.all([
        loadState(),
        getExtraNotifPrefs(),
      ]);
      extraPrefsRef.current = prefs;
      setExtraPrefs(prefs);
      const today = localDateISO();

      if (!forcePull && stored && stored.dateISO === today && stored.source) {
        setState(stored);
        await ensureScheduledPrayers(stored);
      } else {
        const updated = await refreshAndReschedule(
          undefined,
          stored?.school ?? 0,
          undefined,
          stored ? { lat: stored.lat, lng: stored.lng } : undefined,
        );
        setState(updated);
      }
    } finally {
      daySyncingRef.current = false;
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(DateTime.now()), 1000);

    const sub = AppState.addEventListener("change", async (next) => {
      if (next === "active") {
        try {
          await syncForCurrentDay(false);
        } catch (e) {
          console.warn("Foreground sync error:", e);
        }
      }
    });

    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [syncForCurrentDay]);

  useEffect(() => {
    (async () => {
      try {
        const { status: locStatus } =
          await Location.requestForegroundPermissionsAsync();
        if (locStatus !== "granted")
          throw new Error("Location permission denied");

        const { status: notifStatus } =
          await Notifications.requestPermissionsAsync();
        if (notifStatus !== "granted")
          throw new Error("Notification permission denied");

        await ensureNotifChannel();
        await ensureBackgroundTaskRegistered();
        await syncForCurrentDay(false);
        initializedRef.current = true;
      } catch (e: any) {
        setErr(e?.message ?? "Initialization failed");
      }
    })();
  }, [syncForCurrentDay]);

  // Re-sync state when returning to Home (e.g. after changing calculation method in Settings)
  useFocusEffect(
    useCallback(() => {
      if (!initializedRef.current) return;
      syncForCurrentDay(false).catch((e) =>
        console.warn("Focus sync error:", e),
      );
    }, [syncForCurrentDay]),
  );

  // Auto-pull newest prayer times when calendar date rolls over while app stays open
  const todayISO = now.toFormat("yyyy-LL-dd");
  useEffect(() => {
    if (state && state.dateISO !== todayISO) {
      syncForCurrentDay(true).catch((e) =>
        console.warn("Midnight rollover refresh failed:", e),
      );
    }
  }, [todayISO, state?.dateISO, syncForCurrentDay]);

  const manualRefresh = async () => {
    try {
      setLoading(true);
      setErr(null);
      const latest = await loadState();
      const s = await refreshAndReschedule(
        undefined,
        latest?.school ?? state?.school ?? 0,
        () => {
          toast({
            title: "Method Not Listed",
            description:
              "Your location doesn't have a specific method. Using default (Kemenag Indonesia).",
            variant: "warning",
          });
        },
        latest
          ? { lat: latest.lat, lng: latest.lng }
          : state
            ? { lat: state.lat, lng: state.lng }
            : undefined,
      );
      setState(s);
      toast({
        title: "Refreshed",
        description: "Prayer times updated.",
        variant: "success",
      });
    } catch (e: any) {
      toast({
        title: "Error",
        description: e?.message ?? "Failed to refresh.",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  const toggleCompletion = useCallback((prayer: PrayerName) => {
    Haptics.selectionAsync().catch(() => {});
    toggleQueueRef.current = toggleQueueRef.current
      .then(async () => {
        const latest = await loadState();
        if (!latest) return;

        const isDone = !!latest.completed?.[prayer];
        const newState: StoredState = {
          ...latest,
          completed: {
            ...(latest.completed || {}),
            [prayer]: !isDone,
          },
        };
        setState(newState);
        await saveState(newState);
      })
      .catch((e) => console.warn("Failed to toggle completion:", e));
  }, []);

  const toggleExtraNotif = useCallback(
    (kind: keyof ExtraNotifPrefs, enabled: boolean) => {
      Haptics.selectionAsync().catch(() => {});
      const prevPrefs = extraPrefsRef.current;
      const nextPrefs: ExtraNotifPrefs = {
        ...prevPrefs,
        [kind]: enabled,
      };
      extraPrefsRef.current = nextPrefs;
      setExtraPrefs(nextPrefs);

      extraToggleQueueRef.current = extraToggleQueueRef.current
        .then(async () => {
          await setExtraNotifPrefs(nextPrefs);
          const latestState = state ?? (await loadState());
          if (latestState) {
            await syncExtraNotifications(latestState, nextPrefs);
          }

          const label = kind === "sahur" ? "Sahur" : "Imsak";
          const timeLabel =
            kind === "sahur" && latestState?.imsak
              ? computeSahurTime(latestState.imsak)
              : latestState?.imsak;

          toast({
            title: enabled ? `${label} Reminder On` : `${label} Reminder Off`,
            description:
              enabled && timeLabel
                ? `Scheduled daily at ${timeLabel}.`
                : `${label} notification disabled.`,
            variant: enabled ? "success" : "info",
          });
        })
        .catch((e: any) => {
          extraPrefsRef.current = prevPrefs;
          setExtraPrefs(prevPrefs);
          toast({
            title: "Notification Error",
            description: e?.message ?? "Failed to update reminder.",
            variant: "error",
          });
        });
    },
    [state, toast],
  );

  const nextPrayer = useMemo(() => {
    if (!state) return null;
    return getNextPrayer(state.timings);
  }, [state, now]);

  // Refresh widget highlight when the next prayer changes without overwriting stored completions
  useEffect(() => {
    if (!nextPrayer?.name) return;
    loadState()
      .then((latest) => {
        if (latest) return updatePrayerWidgets(latest);
      })
      .catch(console.warn);
  }, [nextPrayer?.name]);

  const completedCount = useMemo(() => {
    if (!state?.completed) return 0;
    return PRAYER_KEYS.filter((k) => !!state.completed?.[k]).length;
  }, [state?.completed]);

  const sahurTime = useMemo(() => {
    if (!state?.imsak) return null;
    return computeSahurTime(state.imsak);
  }, [state?.imsak]);

  const footerLabel = useMemo(() => {
    if (!state) return "";
    if (state.source === "equran") {
      return `${state.regionLabel || state.tz} · equran.id`;
    }
    const found = CALCULATION_METHODS.find((m) => m.id === state.method);
    const city =
      state.regionLabel || state.tz.split("/")[1]?.replace("_", " ") || state.tz;
    const methodText = found ? found.name : `Method ${state.method}`;
    return `${city} · ${methodText}`;
  }, [state]);

  return (
    <View style={{ flex: 1, backgroundColor: background }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: insets.top + 16,
          paddingBottom: 32,
        }}
      >
        {/* Header Section */}
        <RNView style={styles.header}>
          <RNView style={{ flex: 1, paddingRight: 16 }}>
            <Text style={{ fontSize: 13, color: muted, fontWeight: "500" }}>
              {now.toFormat("EEEE, d MMMM")}
            </Text>
            <Text
              numberOfLines={1}
              ellipsizeMode="tail"
              style={{
                fontSize: 26,
                fontWeight: "700",
                color: primary,
                letterSpacing: -0.5,
                marginTop: 2,
              }}
            >
              {userName ? `${getGreeting()}, ${userName}` : getGreeting()}
            </Text>
          </RNView>

          <TouchableOpacity
            onPress={manualRefresh}
            disabled={loading}
            activeOpacity={0.7}
            style={[
              styles.refreshButton,
              { backgroundColor: card, borderColor: border },
            ]}
          >
            {loading ? (
              <Spinner size="sm" />
            ) : (
              <RefreshCw size={18} color={muted} />
            )}
          </TouchableOpacity>
        </RNView>

        {err && (
          <Card
            style={{
              backgroundColor: "#ef444415",
              borderColor: "#ef444440",
              marginBottom: 20,
            }}
          >
            <CardContent>
              <Text style={{ color: "#ef4444", fontSize: 14 }}>{err}</Text>
            </CardContent>
          </Card>
        )}

        {loading && !state ? (
          <Card style={{ padding: 40, alignItems: "center" }}>
            <CardContent>
              <Spinner showLabel label="Updating times..." />
            </CardContent>
          </Card>
        ) : state && nextPrayer ? (
          <RNView style={{ gap: 20 }}>
            {/* Next Prayer Card (Sleek Zinc Hero) */}
            <Card style={{ padding: 20 }}>
              <CardContent>
                <RNView style={styles.heroTopRow}>
                  <RNView style={styles.heroLabelRow}>
                    <RNView
                      style={[styles.liveDot, { backgroundColor: accent }]}
                    />
                    <Text
                      style={{
                        color: muted,
                        fontWeight: "700",
                        fontSize: 11,
                        letterSpacing: 1,
                      }}
                    >
                      UPCOMING PRAYER
                    </Text>
                  </RNView>

                  <RNView
                    style={[
                      styles.progressChip,
                      { backgroundColor: secondary },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "600",
                        color: completedCount === 5 ? green : muted,
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {completedCount}/5 done
                    </Text>
                  </RNView>
                </RNView>

                <RNView style={styles.heroMainRow}>
                  <RNView>
                    <Text
                      style={{
                        color: primary,
                        fontSize: 34,
                        fontWeight: "800",
                        letterSpacing: -0.8,
                      }}
                    >
                      {nextPrayer.name}
                    </Text>
                    <Text
                      style={{
                        color: muted,
                        fontSize: 14,
                        fontWeight: "500",
                        marginTop: 2,
                      }}
                    >
                      Starts at{" "}
                      <Text
                        style={{
                          color: primary,
                          fontWeight: "700",
                          fontVariant: ["tabular-nums"],
                        }}
                      >
                        {state.timings[nextPrayer.name]}
                      </Text>
                    </Text>
                  </RNView>

                  <RNView style={{ alignItems: "flex-end" }}>
                    <Text
                      style={{
                        color: muted,
                        fontSize: 12,
                        fontWeight: "500",
                        marginBottom: 2,
                      }}
                    >
                      In
                    </Text>
                    <Text
                      style={{
                        color: accent,
                        fontSize: 22,
                        fontWeight: "700",
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {getCountdown(nextPrayer.time)}
                    </Text>
                  </RNView>
                </RNView>
              </CardContent>
            </Card>

            {/* Primary 5-Prayer Schedule */}
            <RNView>
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "700",
                  letterSpacing: 0.8,
                  color: muted,
                  marginBottom: 10,
                  marginLeft: 4,
                }}
              >
                {"TODAY'S SCHEDULE"}
              </Text>
              <Card style={{ padding: 0, overflow: "hidden" }}>
                {PRAYER_KEYS.map((k, idx) => (
                  <PrayerItem
                    key={k}
                    name={k}
                    time={state.timings[k]}
                    isNext={nextPrayer.name === k}
                    isCompleted={!!state.completed?.[k]}
                    isLast={idx === PRAYER_KEYS.length - 1}
                    onToggle={() => toggleCompletion(k)}
                  />
                ))}
              </Card>
            </RNView>

            {/* Separate Pre-Dawn Reminders (Sahur & Imsak — excluded from primary schedule & widgets) */}
            {state.imsak && sahurTime && (
              <RNView>
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "700",
                    letterSpacing: 0.8,
                    color: muted,
                    marginBottom: 10,
                    marginLeft: 4,
                  }}
                >
                  SAHUR & IMSAK
                </Text>
                <Card style={{ padding: 0, overflow: "hidden" }}>
                  {/* Sahur Row (1h before Imsak) */}
                  <RNView
                    style={[
                      styles.extraRow,
                      {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: border,
                      },
                    ]}
                  >
                    <RNView
                      style={[
                        styles.prayerIconWrap,
                        { backgroundColor: secondary },
                      ]}
                    >
                      <Utensils size={16} color={extraPrefs.sahur ? accent : muted} />
                    </RNView>
                    <RNView style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontWeight: "600",
                          fontSize: 15,
                          color: primary,
                        }}
                      >
                        Sahur
                      </Text>
                      <Text style={{ fontSize: 12, color: muted, marginTop: 1 }}>
                        1 hour before Imsak
                      </Text>
                    </RNView>
                    <Text
                      style={{
                        fontWeight: "600",
                        fontSize: 15,
                        color: extraPrefs.sahur ? accent : muted,
                        marginRight: 12,
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {sahurTime}
                    </Text>
                    <Switch
                      value={extraPrefs.sahur}
                      onValueChange={(val) => toggleExtraNotif("sahur", val)}
                      trackColor={{ false: secondary, true: accent + "88" }}
                      thumbColor={extraPrefs.sahur ? accent : "#a1a1aa"}
                    />
                  </RNView>

                  {/* Imsak Row */}
                  <RNView style={styles.extraRow}>
                    <RNView
                      style={[
                        styles.prayerIconWrap,
                        { backgroundColor: secondary },
                      ]}
                    >
                      <Clock size={16} color={extraPrefs.imsak ? accent : muted} />
                    </RNView>
                    <RNView style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontWeight: "600",
                          fontSize: 15,
                          color: primary,
                        }}
                      >
                        Imsak
                      </Text>
                      <Text style={{ fontSize: 12, color: muted, marginTop: 1 }}>
                        Pre-dawn reminder
                      </Text>
                    </RNView>
                    <Text
                      style={{
                        fontWeight: "600",
                        fontSize: 15,
                        color: extraPrefs.imsak ? accent : muted,
                        marginRight: 12,
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {state.imsak}
                    </Text>
                    <Switch
                      value={extraPrefs.imsak}
                      onValueChange={(val) => toggleExtraNotif("imsak", val)}
                      trackColor={{ false: secondary, true: accent + "88" }}
                      thumbColor={extraPrefs.imsak ? accent : "#a1a1aa"}
                    />
                  </RNView>
                </Card>
              </RNView>
            )}

            {/* Location & Source Footer */}
            <RNView style={styles.metaFooter}>
              <MapPin size={12} color={muted} />
              <Text
                variant="caption"
                style={{ fontSize: 12, color: muted }}
                numberOfLines={1}
              >
                {footerLabel}
              </Text>
            </RNView>
          </RNView>
        ) : (
          <RNView
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              paddingTop: 100,
            }}
          >
            <Spinner />
            <Text style={{ marginTop: 16, color: muted, fontSize: 14 }}>
              Loading prayer times...
            </Text>
          </RNView>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 24,
  },
  refreshButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  heroTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  heroLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  progressChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroMainRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  prayerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 15,
    paddingHorizontal: 16,
  },
  extraRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 13,
    paddingHorizontal: 16,
  },
  prayerIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 14,
  },
  nextBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    justifyContent: "center",
    alignItems: "center",
  },
  metaFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingTop: 4,
    opacity: 0.75,
  },
});
