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
} from "lucide-react-native";
import { useEffect, useState } from "react";
import * as SecureStore from "expo-secure-store";
import { CALCULATION_METHODS } from "@/constants/methods";
import {
  Modal,
  TouchableOpacity,
  StyleSheet,
  View as RNView,
} from "react-native";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Utilities
import {
  loadState,
  getMethodOverride,
  setMethodOverride,
} from "@/utils/prayer-storage";
import { refreshAndReschedule } from "@/utils/prayer-api";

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
  const [loading, setLoading] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [tempKey, setTempKey] = useState("");
  const [isEditingKey, setIsEditingKey] = useState(false);

  const namespacedKey = userId ? `${userId}_gemini_api_key` : null;

  useEffect(() => {
    (async () => {
      const [state, methodOverride, storedKey] = await Promise.all([
        loadState(),
        getMethodOverride(),
        namespacedKey ? SecureStore.getItemAsync(namespacedKey) : Promise.resolve(null),
      ]);

      if (methodOverride !== undefined) {
        setCurrentMethod(methodOverride);
      } else if (state) {
        setCurrentMethod(state.method);
      }

      if (!namespacedKey) {
        setApiKey("");
        setIsEditingKey(true);
        return;
      }

      if (storedKey) {
        setApiKey(storedKey);
        setIsEditingKey(false);
      } else {
        setApiKey("");
        setIsEditingKey(true);
      }
    })();
  }, [userId, namespacedKey]);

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
