import { Card } from "@/components/ui/card";
import { ModeToggle } from "@/components/ui/mode-toggle";
import { ScrollView } from "@/components/ui/scroll-view";
import { Text } from "@/components/ui/text";
import { View } from "@/components/ui/view";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useColor } from "@/hooks/useColor";
import {
  Settings,
  ChevronRight,
  RefreshCcw,
  Check,
  Key,
  LogOut,
  ShieldCheck,
  BellRing,
  Volume2,
  Music,
  FileAudio,
  Play,
  Square,
  RotateCcw,
  SlidersHorizontal,
  AlertTriangle,
} from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import * as SecureStore from "expo-secure-store";
import * as DocumentPicker from "expo-document-picker";
import { CALCULATION_METHODS } from "@/constants/methods";
import {
  Modal,
  Platform,
  Switch,
  TouchableOpacity,
  StyleSheet,
  View as RNView,
} from "react-native";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";

// Utilities
import {
  AlarmModePrefs,
  AlarmTarget,
  DEFAULT_ALARM_MODE_PREFS,
  PRAYER_KEYS,
  loadState,
  getMethodOverride,
  setMethodOverride,
  getAlarmModePrefs,
  setAlarmModePrefs,
} from "@/utils/prayer-storage";
import {
  getAlarmDisplayName,
  refreshAndReschedule,
  scheduleAllPrayers,
} from "@/utils/prayer-api";
import {
  AlarmSoundInfo,
  canScheduleExactAlarms,
  canUseFullScreenIntent,
  getAlarmSound,
  isPrayerAlarmAvailable,
  openExactAlarmSettings,
  openFullScreenIntentSettings,
  pickSystemRingtone,
  previewAlarmSound,
  resetAlarmSound,
  setCustomAudioFile,
  stopPreviewAlarmSound,
  triggerTestNativeAlarm,
} from "@/modules/prayer-alarm";

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { userId, logout, isGuest, isLoggingOut } = useAuth();
  const card = useColor("card");
  const border = useColor("border");
  const primary = useColor("text");
  const muted = useColor("textMuted");
  const accent = useColor("blue");
  const green = useColor("green");
  const red = useColor("red");
  const background = useColor("background");

  const { toast } = useToast();

  const [currentMethod, setCurrentMethod] = useState<number>(20);
  const [modalVisible, setModalVisible] = useState(false);
  const [soundModalVisible, setSoundModalVisible] = useState(false);
  const [targetsModalVisible, setTargetsModalVisible] = useState(false);
  const [alarmPrefs, setAlarmPrefs] = useState<AlarmModePrefs>(
    DEFAULT_ALARM_MODE_PREFS,
  );
  const alarmPrefsRef = useRef<AlarmModePrefs>(DEFAULT_ALARM_MODE_PREFS);
  const alarmQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [alarmSound, setAlarmSound] = useState<AlarmSoundInfo>({
    type: "default",
    uri: "",
    name: "Default System Alarm",
  });
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [sourceType, setSourceType] = useState<"equran" | "aladhan" | undefined>(
    undefined,
  );
  const [exactAlarmAllowed, setExactAlarmAllowed] = useState(true);
  const [fullScreenAllowed, setFullScreenAllowed] = useState(true);
  const [loading, setLoading] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [tempKey, setTempKey] = useState("");
  const [isEditingKey, setIsEditingKey] = useState(false);

  const namespacedKey = userId ? `${userId}_gemini_api_key` : null;
  const nativeAlarmAvailable = isPrayerAlarmAvailable();

  const refreshAlarmPermissions = useCallback(async () => {
    if (Platform.OS !== "android" || !isPrayerAlarmAvailable()) return;
    const [exact, fullScreen] = await Promise.all([
      canScheduleExactAlarms(),
      canUseFullScreenIntent(),
    ]);
    setExactAlarmAllowed(exact);
    setFullScreenAllowed(fullScreen);
  }, []);

  useEffect(() => {
    (async () => {
      const [state, methodOverride, storedKey, loadedAlarmPrefs, soundInfo] =
        await Promise.all([
          loadState(),
          getMethodOverride(),
          namespacedKey
            ? SecureStore.getItemAsync(namespacedKey)
            : Promise.resolve(null),
          getAlarmModePrefs(),
          getAlarmSound(),
        ]);

      alarmPrefsRef.current = loadedAlarmPrefs;
      setAlarmPrefs(loadedAlarmPrefs);
      setAlarmSound(soundInfo);
      setSourceType(state?.source);

      if (methodOverride !== undefined) {
        setCurrentMethod(methodOverride);
      } else if (state) {
        setCurrentMethod(state.method);
      }

      if (!namespacedKey) {
        setApiKey("");
        setIsEditingKey(true);
      } else if (storedKey) {
        setApiKey(storedKey);
        setIsEditingKey(false);
      } else {
        setApiKey("");
        setIsEditingKey(true);
      }

      await refreshAlarmPermissions();
    })();

    return () => {
      stopPreviewAlarmSound().catch(() => {});
    };
  }, [userId, namespacedKey, refreshAlarmPermissions]);

  useFocusEffect(
    useCallback(() => {
      refreshAlarmPermissions().catch(() => {});
      return () => {
        stopPreviewAlarmSound().catch(() => {});
        setIsPreviewing(false);
      };
    }, [refreshAlarmPermissions]),
  );

  const handleSelectMethod = async (methodId: number) => {
    try {
      setLoading(true);
      setModalVisible(false);
      await setMethodOverride(methodId);
      const existing = await loadState();
      const newState = await refreshAndReschedule(
        methodId,
        existing?.school ?? 0,
        () => {
          toast({
            title: "Method Not Listed",
            description:
              "Your location doesn't have a specific method. Using default (Kemenag Indonesia).",
            variant: "warning",
          });
        },
        existing ? { lat: existing.lat, lng: existing.lng } : undefined,
      );
      setCurrentMethod(newState.method);
      setSourceType(newState.source);
      toast({
        title: "Method Updated",
        description: "Prayer times recalculated and saved for future days.",
        variant: "success",
      });
    } catch (e: any) {
      toast({
        title: "Error",
        description: e?.message ?? "Failed to update method.",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async () => {
    try {
      setLoading(true);
      await setMethodOverride(null);
      const existing = await loadState();
      const newState = await refreshAndReschedule(
        undefined,
        existing?.school ?? 0,
        () => {
          toast({
            title: "Method Not Listed",
            description:
              "Your location doesn't have a specific method. Using default (Kemenag Indonesia).",
            variant: "warning",
          });
        },
        existing ? { lat: existing.lat, lng: existing.lng } : undefined,
      );
      setCurrentMethod(newState.method);
      setSourceType(newState.source);
      toast({
        title: "Reset Complete",
        description: "Method reset to automatic location detection.",
        variant: "success",
      });
    } catch (e: any) {
      toast({
        title: "Error",
        description: e?.message ?? "Failed to reset method.",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  const saveApiKey = async () => {
    if (!tempKey.trim() || !userId || !namespacedKey) return;
    try {
      setLoading(true);
      await SecureStore.setItemAsync(namespacedKey, tempKey.trim());
      setApiKey(tempKey.trim());
      setTempKey("");
      setIsEditingKey(false);
      toast({
        title: "API Key Saved",
        description: "Your key is stored locally on your device.",
        variant: "success",
      });
    } catch {
      toast({
        title: "Error",
        description: "Failed to securely save API key.",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    if (isLoggingOut) return;
    const wasGuest = isGuest;
    await logout();

    setApiKey("");
    setIsEditingKey(true);

    if (!wasGuest) {
      toast({
        title: "Logged Out",
        description: "You have been successfully logged out.",
        variant: "success",
      });
    }
  };

  const applyAlarmPrefsUpdate = (nextPrefs: AlarmModePrefs) => {
    const prev = alarmPrefsRef.current;
    alarmPrefsRef.current = nextPrefs;
    setAlarmPrefs(nextPrefs);

    alarmQueueRef.current = alarmQueueRef.current
      .then(async () => {
        await setAlarmModePrefs(nextPrefs);
        const latestState = await loadState();
        if (latestState) {
          await scheduleAllPrayers(latestState, nextPrefs);
        }
      })
      .catch((e: any) => {
        alarmPrefsRef.current = prev;
        setAlarmPrefs(prev);
        toast({
          title: "Alarm Error",
          description: e?.message ?? "Failed to update alarm settings.",
          variant: "error",
        });
      });
  };

  const handleToggleAlarmMaster = (enabled: boolean) => {
    if (enabled && !nativeAlarmAvailable) {
      toast({
        title: "Rebuild Required",
        description:
          "Rebuild the Android dev/release app to enable native lockscreen alarms.",
        variant: "warning",
      });
      return;
    }
    applyAlarmPrefsUpdate({
      ...alarmPrefsRef.current,
      enabled,
    });
  };

  const handleToggleAlarmTarget = (target: AlarmTarget, enabled: boolean) => {
    applyAlarmPrefsUpdate({
      ...alarmPrefsRef.current,
      targets: {
        ...alarmPrefsRef.current.targets,
        [target]: enabled,
      },
    });
  };

  const handlePickRingtone = async () => {
    try {
      await stopPreviewAlarmSound().catch(() => {});
      setIsPreviewing(false);
      const res = await pickSystemRingtone();
      if (res.canceled) return;
      const updated = await getAlarmSound();
      setAlarmSound(updated);
      toast({
        title: "Ringtone Selected",
        description: updated.name,
        variant: "success",
      });
    } catch (e: any) {
      toast({
        title: "Ringtone Error",
        description: e?.message ?? "Could not open system ringtone picker.",
        variant: "error",
      });
    }
  };

  const handlePickAudioFile = async () => {
    try {
      await stopPreviewAlarmSound().catch(() => {});
      setIsPreviewing(false);
      const result = await DocumentPicker.getDocumentAsync({
        type: ["audio/*"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const updated = await setCustomAudioFile(
        asset.uri,
        asset.name || "Custom Audio",
      );
      setAlarmSound(updated);
      toast({
        title: "Audio Selected",
        description: updated.name,
        variant: "success",
      });
    } catch (e: any) {
      toast({
        title: "Audio Error",
        description: e?.message ?? "Could not load selected audio file.",
        variant: "error",
      });
    }
  };

  const handleResetAlarmSound = async () => {
    try {
      await stopPreviewAlarmSound().catch(() => {});
      setIsPreviewing(false);
      const def = await resetAlarmSound();
      setAlarmSound(def);
      toast({
        title: "Sound Reset",
        description: "Using default system alarm sound.",
        variant: "success",
      });
    } catch (e: any) {
      toast({
        title: "Error",
        description: e?.message ?? "Failed to reset alarm sound.",
        variant: "error",
      });
    }
  };

  const handleTogglePreview = async () => {
    try {
      if (isPreviewing) {
        await stopPreviewAlarmSound();
        setIsPreviewing(false);
      } else {
        setIsPreviewing(true);
        await previewAlarmSound();
      }
    } catch (e: any) {
      setIsPreviewing(false);
      toast({
        title: "Preview Error",
        description: e?.message ?? "Could not play alarm sound.",
        variant: "error",
      });
    }
  };

  const handleTestAlarm = async () => {
    try {
      await stopPreviewAlarmSound().catch(() => {});
      setIsPreviewing(false);
      await triggerTestNativeAlarm(getAlarmDisplayName("imsak", sourceType));
    } catch (e: any) {
      toast({
        title: "Alarm Unavailable",
        description: e?.message ?? "Rebuild Android client to test alarms.",
        variant: "error",
      });
    }
  };

  const closeSoundModal = () => {
    stopPreviewAlarmSound().catch(() => {});
    setIsPreviewing(false);
    setSoundModalVisible(false);
  };

  const activeAlarmTargetsCount = (
    [...PRAYER_KEYS, "sahur", "imsak"] as AlarmTarget[]
  ).filter((k) => alarmPrefs.targets[k]).length;

  const alarmSoundSubtitle =
    alarmSound.type === "file"
      ? `Audio · ${alarmSound.name}`
      : alarmSound.type === "ringtone"
        ? `Ringtone · ${alarmSound.name}`
        : alarmSound.name;

  const currentMethodItem = CALCULATION_METHODS.find(
    (m) => m.id === currentMethod,
  );

  return (
    <View style={{ flex: 1, backgroundColor: background }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          gap: 20,
          paddingTop: insets.top + 16,
          paddingHorizontal: 20,
          paddingBottom: 36,
        }}
      >
        {/* Header with compact theme switcher */}
        <RNView style={styles.header}>
          <Text style={[styles.pageTitle, { color: primary }]}>Settings</Text>
          <ModeToggle />
        </RNView>

        <RNView>
          <Text style={[styles.sectionLabel, { color: muted }]}>
            PRAYER CALCULATION
          </Text>
          <Card style={{ padding: 0, overflow: "hidden" }}>
            <TouchableOpacity
              onPress={() => setModalVisible(true)}
              activeOpacity={0.7}
              style={[
                styles.row,
                { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: border },
              ]}
            >
              <RNView
                style={[styles.iconBox, { backgroundColor: accent + "18" }]}
              >
                <Settings size={18} color={accent} />
              </RNView>
              <RNView style={{ flex: 1 }}>
                <Text style={{ fontWeight: "600", fontSize: 15, color: primary }}>
                  Calculation Method
                </Text>
                <Text
                  variant="caption"
                  style={{ color: muted, fontSize: 13, marginTop: 2 }}
                  numberOfLines={1}
                >
                  {currentMethodItem
                    ? `${currentMethodItem.flag} ${currentMethodItem.name}`
                    : `Method ${currentMethod}`}
                </Text>
              </RNView>
              <ChevronRight size={18} color={muted} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleReset}
              disabled={loading}
              activeOpacity={0.7}
              style={styles.row}
            >
              <RNView
                style={[styles.iconBox, { backgroundColor: red + "18" }]}
              >
                <RefreshCcw size={18} color={red} />
              </RNView>
              <RNView style={{ flex: 1 }}>
                <Text style={{ fontWeight: "600", fontSize: 15, color: red }}>
                  Reset to Default
                </Text>
                <Text
                  variant="caption"
                  style={{ color: muted, fontSize: 13, marginTop: 2 }}
                >
                  Detect method automatically from location
                </Text>
              </RNView>
            </TouchableOpacity>
          </Card>
        </RNView>

        {Platform.OS === "android" && (
          <RNView>
            <Text style={[styles.sectionLabel, { color: muted }]}>ALARM</Text>
            <Card style={{ padding: 0, overflow: "hidden" }}>
              <RNView
                style={[
                  styles.row,
                  {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: border,
                  },
                ]}
              >
                <RNView
                  style={[styles.iconBox, { backgroundColor: accent + "18" }]}
                >
                  <BellRing size={18} color={accent} />
                </RNView>
                <RNView style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={{ fontWeight: "600", fontSize: 15, color: primary }}>
                    Full-Screen Alarm
                  </Text>
                  <Text
                    variant="caption"
                    style={{ color: muted, fontSize: 13, marginTop: 2 }}
                  >
                    {nativeAlarmAvailable
                      ? "Ring on lock screen even when app is closed"
                      : "Requires Android native rebuild"}
                  </Text>
                </RNView>
                <Switch
                  value={alarmPrefs.enabled && nativeAlarmAvailable}
                  onValueChange={handleToggleAlarmMaster}
                  trackColor={{ false: border, true: accent + "88" }}
                  thumbColor={
                    alarmPrefs.enabled && nativeAlarmAvailable
                      ? accent
                      : "#a1a1aa"
                  }
                />
              </RNView>

              <TouchableOpacity
                onPress={() => setSoundModalVisible(true)}
                activeOpacity={0.7}
                style={[
                  styles.row,
                  {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: border,
                  },
                ]}
              >
                <RNView
                  style={[styles.iconBox, { backgroundColor: accent + "18" }]}
                >
                  <Volume2 size={18} color={accent} />
                </RNView>
                <RNView style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "600", fontSize: 15, color: primary }}>
                    Alarm Sound
                  </Text>
                  <Text
                    variant="caption"
                    style={{ color: muted, fontSize: 13, marginTop: 2 }}
                    numberOfLines={1}
                  >
                    {alarmSoundSubtitle}
                  </Text>
                </RNView>
                <ChevronRight size={18} color={muted} />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setTargetsModalVisible(true)}
                activeOpacity={0.7}
                style={[
                  styles.row,
                  {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: border,
                  },
                ]}
              >
                <RNView
                  style={[styles.iconBox, { backgroundColor: accent + "18" }]}
                >
                  <SlidersHorizontal size={18} color={accent} />
                </RNView>
                <RNView style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "600", fontSize: 15, color: primary }}>
                    Active Alarms
                  </Text>
                  <Text
                    variant="caption"
                    style={{ color: muted, fontSize: 13, marginTop: 2 }}
                  >
                    {activeAlarmTargetsCount} of 7 reminders ring as alarm
                  </Text>
                </RNView>
                <ChevronRight size={18} color={muted} />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleTestAlarm}
                activeOpacity={0.7}
                style={[
                  styles.row,
                  (!exactAlarmAllowed || !fullScreenAllowed) && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: border,
                  },
                ]}
              >
                <RNView
                  style={[styles.iconBox, { backgroundColor: green + "18" }]}
                >
                  <Play size={17} color={green} />
                </RNView>
                <RNView style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "600", fontSize: 15, color: primary }}>
                    Test Lockscreen Alarm
                  </Text>
                  <Text
                    variant="caption"
                    style={{ color: muted, fontSize: 13, marginTop: 2 }}
                  >
                    Preview ringtone and lock screen UI
                  </Text>
                </RNView>
                <ChevronRight size={18} color={muted} />
              </TouchableOpacity>

              {(!exactAlarmAllowed || !fullScreenAllowed) && (
                <TouchableOpacity
                  onPress={() => {
                    if (!exactAlarmAllowed) {
                      openExactAlarmSettings().catch(() => {});
                    } else {
                      openFullScreenIntentSettings().catch(() => {});
                    }
                  }}
                  activeOpacity={0.7}
                  style={styles.row}
                >
                  <RNView
                    style={[styles.iconBox, { backgroundColor: "#f59e0b18" }]}
                  >
                    <AlertTriangle size={18} color="#f59e0b" />
                  </RNView>
                  <RNView style={{ flex: 1 }}>
                    <Text
                      style={{ fontWeight: "600", fontSize: 15, color: "#f59e0b" }}
                    >
                      Allow Alarm Permissions
                    </Text>
                    <Text
                      variant="caption"
                      style={{ color: muted, fontSize: 13, marginTop: 2 }}
                    >
                      {!exactAlarmAllowed
                        ? "Enable exact alarms in Android settings"
                        : "Enable full-screen lockscreen display"}
                    </Text>
                  </RNView>
                  <ChevronRight size={18} color={muted} />
                </TouchableOpacity>
              )}
            </Card>
          </RNView>
        )}

        {!isGuest && (
          <RNView>
            <Text style={[styles.sectionLabel, { color: muted }]}>
              ASSISTANT
            </Text>
            <Card style={{ padding: 0, overflow: "hidden" }}>
              {!isEditingKey ? (
                <TouchableOpacity
                  onPress={() => setIsEditingKey(true)}
                  activeOpacity={0.7}
                  style={styles.row}
                >
                  <RNView
                    style={[styles.iconBox, { backgroundColor: accent + "18" }]}
                  >
                    <Key size={18} color={accent} />
                  </RNView>
                  <RNView style={{ flex: 1 }}>
                    <Text style={{ fontWeight: "600", fontSize: 15, color: primary }}>
                      Model API Key
                    </Text>
                    <Text
                      variant="caption"
                      style={{
                        color: apiKey ? green : muted,
                        fontSize: 13,
                        marginTop: 2,
                      }}
                    >
                      {apiKey ? "Stored locally on device" : "Tap to configure"}
                    </Text>
                  </RNView>
                  <ChevronRight size={18} color={muted} />
                </TouchableOpacity>
              ) : (
                <RNView style={{ padding: 16, gap: 12 }}>
                  <RNView
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <RNView
                      style={[
                        styles.iconBox,
                        { backgroundColor: accent + "18", marginRight: 0 },
                      ]}
                    >
                      <Key size={18} color={accent} />
                    </RNView>
                    <Text style={{ fontWeight: "600", fontSize: 15, color: primary }}>
                      Model API Key
                    </Text>
                  </RNView>

                  <Input
                    value={tempKey}
                    onChangeText={setTempKey}
                    placeholder="Paste your Gemini API key..."
                    secureTextEntry
                    containerStyle={{ width: "100%" }}
                  />

                  <RNView
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <ShieldCheck size={14} color={green} />
                    <Text style={{ fontSize: 12, color: muted, flex: 1 }}>
                      Stored privately in device SecureStore.
                    </Text>
                  </RNView>

                  <RNView style={{ flexDirection: "row", gap: 8 }}>
                    <Button
                      style={{ flex: 1 }}
                      onPress={saveApiKey}
                      disabled={!tempKey.trim()}
                    >
                      Save Key
                    </Button>
                    {apiKey ? (
                      <Button
                        variant="outline"
                        onPress={() => {
                          setIsEditingKey(false);
                          setTempKey("");
                        }}
                      >
                        Cancel
                      </Button>
                    ) : null}
                  </RNView>
                </RNView>
              )}
            </Card>
          </RNView>
        )}

        <RNView>
          <Text style={[styles.sectionLabel, { color: muted }]}>ACCOUNT</Text>
          {isGuest ? (
            <Card style={{ padding: 16 }}>
              <RNView
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  marginBottom: 14,
                }}
              >
                <RNView
                  style={[styles.iconBox, { backgroundColor: accent + "18" }]}
                >
                  <ShieldCheck size={18} color={accent} />
                </RNView>
                <RNView style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "700", fontSize: 15, color: primary }}>
                    Upgrade Account
                  </Text>
                  <Text variant="caption" style={{ color: muted, fontSize: 13 }}>
                    Sync your data across devices
                  </Text>
                </RNView>
              </RNView>
              <Button size="sm" onPress={handleLogout} disabled={isLoggingOut}>
                {isLoggingOut ? (
                  <Spinner size="sm" color="#fff" />
                ) : (
                  "Link Email or Google"
                )}
              </Button>
            </Card>
          ) : (
            <Card style={{ padding: 0, overflow: "hidden" }}>
              <TouchableOpacity
                onPress={handleLogout}
                disabled={isLoggingOut}
                activeOpacity={0.7}
                style={styles.row}
              >
                <RNView
                  style={[styles.iconBox, { backgroundColor: red + "18" }]}
                >
                  {isLoggingOut ? (
                    <Spinner size="sm" color={red} />
                  ) : (
                    <LogOut size={18} color={red} />
                  )}
                </RNView>
                <RNView style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "600", fontSize: 15, color: red }}>
                    {isLoggingOut ? "Logging out..." : "Logout"}
                  </Text>
                  <Text
                    variant="caption"
                    style={{ color: muted, fontSize: 13, marginTop: 2 }}
                  >
                    End your current session
                  </Text>
                </RNView>
                {!isLoggingOut && <ChevronRight size={18} color={muted} />}
              </TouchableOpacity>
            </Card>
          )}
        </RNView>

        {loading && (
          <RNView style={{ padding: 12, alignItems: "center" }}>
            <Spinner showLabel label="Updating settings..." />
          </RNView>
        )}

        <RNView style={styles.footer}>
          <Text style={{ fontSize: 12, color: muted, opacity: 0.6 }}>
            Roe · {new Date().getFullYear()}
          </Text>
        </RNView>
      </ScrollView>

      <Modal
        animationType="slide"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <RNView
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "rgba(0,0,0,0.6)",
          }}
        >
          <RNView
            style={{
              backgroundColor: card,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              borderTopWidth: 1,
              borderColor: border,
              height: "78%",
              paddingTop: 20,
            }}
          >
            <RNView
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                paddingHorizontal: 20,
                paddingBottom: 14,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: border,
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: "700", color: primary }}>
                Calculation Method
              </Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Text style={{ color: accent, fontWeight: "600", fontSize: 15 }}>
                  Close
                </Text>
              </TouchableOpacity>
            </RNView>

            <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
              {CALCULATION_METHODS.map((m) => (
                <TouchableOpacity
                  key={m.id}
                  onPress={() => handleSelectMethod(m.id)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    paddingVertical: 15,
                    paddingHorizontal: 20,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: border,
                  }}
                >
                  <Text
                    style={{
                      flex: 1,
                      fontSize: 15,
                      color: currentMethod === m.id ? accent : primary,
                      fontWeight: currentMethod === m.id ? "700" : "400",
                    }}
                  >
                    {m.flag}  {m.name}
                  </Text>
                  {currentMethod === m.id && <Check size={18} color={accent} />}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </RNView>
        </RNView>
      </Modal>

      {/* Alarm Sound Picker Modal */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={soundModalVisible}
        onRequestClose={closeSoundModal}
      >
        <RNView
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "rgba(0,0,0,0.6)",
          }}
        >
          <RNView
            style={{
              backgroundColor: card,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              borderTopWidth: 1,
              borderColor: border,
              paddingTop: 20,
              paddingBottom: Math.max(insets.bottom, 24),
            }}
          >
            <RNView
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                paddingHorizontal: 20,
                paddingBottom: 14,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: border,
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: "700", color: primary }}>
                Alarm Sound
              </Text>
              <TouchableOpacity onPress={closeSoundModal}>
                <Text style={{ color: accent, fontWeight: "600", fontSize: 15 }}>
                  Done
                </Text>
              </TouchableOpacity>
            </RNView>

            <RNView style={{ padding: 20, gap: 12 }}>
              <Card style={{ padding: 14 }}>
                <RNView
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <RNView style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, color: muted, fontWeight: "600" }}>
                      CURRENT SOUND
                    </Text>
                    <Text
                      style={{
                        fontSize: 15,
                        fontWeight: "700",
                        color: primary,
                        marginTop: 2,
                      }}
                      numberOfLines={1}
                    >
                      {alarmSound.name}
                    </Text>
                  </RNView>
                  <Button
                    size="sm"
                    variant="outline"
                    onPress={handleTogglePreview}
                  >
                    <RNView
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      {isPreviewing ? (
                        <Square size={13} color={primary} />
                      ) : (
                        <Play size={13} color={primary} />
                      )}
                      <Text style={{ fontSize: 13, fontWeight: "600", color: primary }}>
                        {isPreviewing ? "Stop" : "Preview"}
                      </Text>
                    </RNView>
                  </Button>
                </RNView>
              </Card>

              <Card style={{ padding: 0, overflow: "hidden" }}>
                <TouchableOpacity
                  onPress={handlePickRingtone}
                  activeOpacity={0.7}
                  style={[
                    styles.row,
                    {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: border,
                    },
                  ]}
                >
                  <RNView
                    style={[styles.iconBox, { backgroundColor: accent + "18" }]}
                  >
                    <Music size={18} color={accent} />
                  </RNView>
                  <RNView style={{ flex: 1 }}>
                    <Text style={{ fontWeight: "600", fontSize: 15, color: primary }}>
                      Choose Phone Ringtone
                    </Text>
                    <Text style={{ color: muted, fontSize: 12, marginTop: 2 }}>
                      Pick from device alarm & ringtone list
                    </Text>
                  </RNView>
                  <ChevronRight size={18} color={muted} />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handlePickAudioFile}
                  activeOpacity={0.7}
                  style={[
                    styles.row,
                    {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: border,
                    },
                  ]}
                >
                  <RNView
                    style={[styles.iconBox, { backgroundColor: green + "18" }]}
                  >
                    <FileAudio size={18} color={green} />
                  </RNView>
                  <RNView style={{ flex: 1 }}>
                    <Text style={{ fontWeight: "600", fontSize: 15, color: primary }}>
                      Choose Audio File
                    </Text>
                    <Text style={{ color: muted, fontSize: 12, marginTop: 2 }}>
                      Pick MP3, WAV, M4A, or Adhan audio
                    </Text>
                  </RNView>
                  <ChevronRight size={18} color={muted} />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleResetAlarmSound}
                  activeOpacity={0.7}
                  style={styles.row}
                >
                  <RNView
                    style={[styles.iconBox, { backgroundColor: red + "18" }]}
                  >
                    <RotateCcw size={18} color={red} />
                  </RNView>
                  <RNView style={{ flex: 1 }}>
                    <Text style={{ fontWeight: "600", fontSize: 15, color: red }}>
                      Reset to Default Alarm
                    </Text>
                    <Text style={{ color: muted, fontSize: 12, marginTop: 2 }}>
                      Use device default alarm sound
                    </Text>
                  </RNView>
                </TouchableOpacity>
              </Card>
            </RNView>
          </RNView>
        </RNView>
      </Modal>

      {/* Active Alarm Triggers Modal */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={targetsModalVisible}
        onRequestClose={() => setTargetsModalVisible(false)}
      >
        <RNView
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "rgba(0,0,0,0.6)",
          }}
        >
          <RNView
            style={{
              backgroundColor: card,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              borderTopWidth: 1,
              borderColor: border,
              paddingTop: 20,
              paddingBottom: Math.max(insets.bottom, 24),
            }}
          >
            <RNView
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                paddingHorizontal: 20,
                paddingBottom: 14,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: border,
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: "700", color: primary }}>
                Active Alarms
              </Text>
              <TouchableOpacity onPress={() => setTargetsModalVisible(false)}>
                <Text style={{ color: accent, fontWeight: "600", fontSize: 15 }}>
                  Done
                </Text>
              </TouchableOpacity>
            </RNView>

            <ScrollView style={{ maxHeight: 420 }}>
              {([...PRAYER_KEYS, "sahur", "imsak"] as AlarmTarget[]).map(
                (target, idx, arr) => {
                  const displayName = getAlarmDisplayName(target, sourceType);
                  const subtitle =
                    target === "sahur" || target === "imsak"
                      ? "Rings when toggled on in Home"
                      : "Full-screen lockscreen alarm";
                  return (
                    <RNView
                      key={target}
                      style={[
                        styles.row,
                        idx < arr.length - 1 && {
                          borderBottomWidth: StyleSheet.hairlineWidth,
                          borderBottomColor: border,
                        },
                      ]}
                    >
                      <RNView style={{ flex: 1 }}>
                        <Text
                          style={{
                            fontWeight: "600",
                            fontSize: 15,
                            color: primary,
                          }}
                        >
                          {displayName}
                        </Text>
                        <Text style={{ color: muted, fontSize: 12, marginTop: 2 }}>
                          {subtitle}
                        </Text>
                      </RNView>
                      <Switch
                        value={alarmPrefs.targets[target]}
                        onValueChange={(val) =>
                          handleToggleAlarmTarget(target, val)
                        }
                        trackColor={{ false: border, true: accent + "88" }}
                        thumbColor={
                          alarmPrefs.targets[target] ? accent : "#a1a1aa"
                        }
                      />
                    </RNView>
                  );
                },
              )}
            </ScrollView>
          </RNView>
        </RNView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  pageTitle: {
    fontSize: 28,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.9,
    marginBottom: 8,
    marginLeft: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    padding: 15,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 14,
  },
  footer: {
    marginTop: "auto",
    paddingTop: 16,
    alignItems: "center",
  },
});
