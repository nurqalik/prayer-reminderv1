import { Stack } from "expo-router";
import { useColor } from "@/hooks/useColor";

export default function SettingsLayout() {
  const background = useColor("background");

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: background },
      }}
    >
      <Stack.Screen name="index" />
    </Stack>
  );
}
