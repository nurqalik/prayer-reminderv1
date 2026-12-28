/* eslint-disable react-native/no-inline-styles */
import React from "react";
import { FlexWidget, TextWidget } from "react-native-android-widget";
import { DateTime } from "luxon";

// Utilities
import { StoredState, PRAYER_KEYS, PrayerName } from "@/utils/prayer-storage";

export function PrayerWidget({ state }: { state: StoredState }) {
  const now = DateTime.now();
  const todayISO = now.toFormat("yyyy-LL-dd");
  const currentMinutes = now.hour * 60 + now.minute;
  let nextPrayerName: PrayerName = PRAYER_KEYS[0];

  if (state?.timings) {
    for (const name of PRAYER_KEYS) {
      const timeStr = state.timings[name];
      if (!timeStr) continue;
      const [h, m] = timeStr.split(":").map(Number);
      const prayerMinutes = h * 60 + m;
      if (prayerMinutes >= currentMinutes) {
        nextPrayerName = name;
        break;
      }
    }
  }

  const isSameDay = !state?.dateISO || state.dateISO === todayISO;

  return (
    <FlexWidget
      style={{
        height: "match_parent",
        width: "match_parent",
        justifyContent: "space-between",
        alignItems: "center",
        backgroundColor: "#18181b",
        borderRadius: 22,
        padding: 16,
        flexDirection: "column",
      }}
      clickAction="OPEN_APP"
    >
      {/* Header */}
      <FlexWidget
        style={{
          width: "match_parent",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          height: "wrap_content",
          marginBottom: 8,
        }}
      >
        <TextWidget
          text="Prayer Schedule"
          style={{
            fontSize: 12,
            color: "#a1a1aa",
            fontWeight: "700",
          }}
        />
        {state?.tz ? (
          <TextWidget
            text={state.tz.split("/")[1]?.replace("_", " ") || ""}
            style={{
              fontSize: 10,
              color: "#71717a",
              fontWeight: "500",
            }}
          />
        ) : null}
      </FlexWidget>

      {/* Prayers List */}
      <FlexWidget
        style={{
          width: "match_parent",
          flex: 1,
          flexDirection: "column",
          justifyContent: "center",
          flexGap: 2,
        }}
      >
        {PRAYER_KEYS.map((k) => {
          const isNext = k === nextPrayerName;
          const isCompleted = isSameDay && !!state?.completed?.[k];

          return (
            <FlexWidget
              key={k}
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                width: "match_parent",
                backgroundColor: isNext ? "#27272a" : "#00000000",
                paddingVertical: 6,
                paddingHorizontal: 10,
                borderRadius: 10,
              }}
            >
              <FlexWidget style={{ flexDirection: "row", alignItems: "center" }}>
                <TextWidget
                  text={isCompleted ? "●" : "○"}
                  style={{
                    fontSize: 12,
                    color: isCompleted
                      ? "#10b981"
                      : isNext
                        ? "#3b82f6"
                        : "#52525b",
                    marginRight: 8,
                    fontWeight: "700",
                  }}
                />
                <TextWidget
                  text={k}
                  style={{
                    fontSize: 14,
                    fontWeight: isNext ? "700" : "500",
                    color: isCompleted
                      ? "#71717a"
                      : isNext
                        ? "#fafafa"
                        : "#d4d4d8",
                  }}
                />
              </FlexWidget>

              <TextWidget
                text={state?.timings?.[k] ?? "--:--"}
                style={{
                  fontSize: 14,
                  fontWeight: isNext ? "700" : "600",
                  color: isCompleted
                    ? "#71717a"
                    : isNext
                      ? "#3b82f6"
                      : "#e4e4e7",
                }}
              />
            </FlexWidget>
          );
        })}
      </FlexWidget>

      {/* Footer */}
      <FlexWidget
        style={{
          width: "match_parent",
          alignItems: "center",
          justifyContent: "center",
          height: "wrap_content",
          marginTop: 6,
        }}
      >
        <TextWidget
          text={now.toFormat("ccc, d LLL")}
          style={{
            fontSize: 10,
            color: "#52525b",
            fontWeight: "600",
          }}
        />
      </FlexWidget>
    </FlexWidget>
  );
}
