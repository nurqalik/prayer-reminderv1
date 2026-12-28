import { useColor } from "@/hooks/useColor";
import { Home, Compass, MessageCircle, Settings } from "lucide-react-native";
import { SwipeTabs } from "@/components/navigation/swipe-tabs";

export default function TabsLayout() {
  const accent = useColor("blue");
  const muted = useColor("textMuted");
  const background = useColor("background");
  const border = useColor("border");

  return (
    <SwipeTabs
      tabBarActiveTintColor={accent}
      tabBarInactiveTintColor={muted}
      tabBarBackgroundColor={background}
      tabBarBorderColor={border}
      tabBarHideOnKeyboard
    >
      <SwipeTabs.Screen
        name="(home)"
        options={{
          title: "Home",
          tabBarIcon: ({ color }) => (
            <Home size={21} color={color} strokeWidth={2} />
          ),
        }}
      />

      <SwipeTabs.Screen
        name="qibla"
        options={{
          title: "Qibla",
          tabBarIcon: ({ color }) => (
            <Compass size={21} color={color} strokeWidth={2} />
          ),
        }}
      />

      <SwipeTabs.Screen
        name="chat"
        options={{
          title: "Chat",
          tabBarIcon: ({ color }) => (
            <MessageCircle size={21} color={color} strokeWidth={2} />
          ),
        }}
      />

      <SwipeTabs.Screen
        name="settings"
        options={{
          title: "Settings",
          tabBarIcon: ({ color }) => (
            <Settings size={21} color={color} strokeWidth={2} />
          ),
        }}
      />
    </SwipeTabs>
  );
}
