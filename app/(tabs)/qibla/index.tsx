import React, { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { TouchableOpacity, StyleSheet, View as RNView } from "react-native";
import Svg, { Circle, Line, G, Path, Rect, Text as SvgText } from "react-native-svg";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  Easing,
} from "react-native-reanimated";
import * as Location from "expo-location";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { Compass as CompassIcon, MapPin, RefreshCw, AlertCircle } from "lucide-react-native";

import { View } from "@/components/ui/view";
import { Text } from "@/components/ui/text";
import { Spinner } from "@/components/ui/spinner";
import { useColor } from "@/hooks/useColor";
import { loadState } from "@/utils/prayer-storage";

// Ka'bah coordinates in Makkah, Saudi Arabia
const KAABAH_LAT = 21.422487;
const KAABAH_LNG = 39.826206;

const CARDINALS = [
  "N", "NNE", "NE", "ENE",
  "E", "ESE", "SE", "SSE",
  "S", "SSW", "SW", "WSW",
  "W", "WNW", "NW", "NNW",
];

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Forward azimuth from user's coordinates to the Ka'bah in degrees [0, 360).
 */
function calculateQiblaBearing(lat: number, lng: number): number {
  const phi1 = toRad(lat);
  const phi2 = toRad(KAABAH_LAT);
  const deltaLambda = toRad(KAABAH_LNG - lng);

  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);

  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Great-circle distance to Makkah in kilometers (Haversine formula).
 */
function calculateDistanceKm(lat: number, lng: number): number {
  const R = 6371;
  const dLat = toRad(KAABAH_LAT - lat);
  const dLng = toRad(KAABAH_LNG - lng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat)) *
      Math.cos(toRad(KAABAH_LAT)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Shortest signed angular difference in degrees [-180, 180].
 */
function shortestAngleDelta(fromDeg: number, toDegVal: number): number {
  return ((toDegVal - fromDeg + 540) % 360) - 180;
}

function formatCardinal(deg: number): string {
  const idx = Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
  return CARDINALS[idx];
}

const DIAL_SIZE = 296;
const CENTER = DIAL_SIZE / 2;
const OUTER_RADIUS = 132;
const TICK_OUTER = 124;

export default function QiblaScreen() {
  const insets = useSafeAreaInsets();
  const background = useColor("background");
  const card = useColor("card");
  const border = useColor("border");
  const text = useColor("text");
  const muted = useColor("textMuted");
  const accent = useColor("blue");
  const green = useColor("green");
  const red = useColor("red");
  const orange = useColor("orange");

  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [cityLabel, setCityLabel] = useState<string>("Locating...");
  const [heading, setHeading] = useState<number | null>(null);
  const [accuracy, setAccuracy] = useState<number>(3);
  const [sensorError, setSensorError] = useState<string | null>(null);
  const [locLoading, setLocLoading] = useState<boolean>(false);

  const dialRotation = useSharedValue(0);
  const unwrappedDialRef = useRef<number | null>(null);
  const wasAlignedRef = useRef<boolean>(false);

  const qiblaBearing = useMemo(() => {
    if (!coords) return null;
    return calculateQiblaBearing(coords.lat, coords.lng);
  }, [coords]);

  const distanceKm = useMemo(() => {
    if (!coords) return null;
    return Math.round(calculateDistanceKm(coords.lat, coords.lng));
  }, [coords]);

  const alignmentDelta = useMemo(() => {
    if (heading === null || qiblaBearing === null) return null;
    return shortestAngleDelta(heading, qiblaBearing);
  }, [heading, qiblaBearing]);

  const isAligned = alignmentDelta !== null && Math.abs(alignmentDelta) <= 5;

  // Trigger subtle haptic feedback once when entering Qibla alignment
  useEffect(() => {
    if (isAligned && !wasAlignedRef.current) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    wasAlignedRef.current = isAligned;
  }, [isAligned]);

  const fetchLocation = useCallback(async () => {
    try {
      setLocLoading(true);
      setSensorError(null);

      // Seed immediately from stored state if available
      const stored = await loadState();
      if (stored && !coords) {
        setCoords({ lat: stored.lat, lng: stored.lng });
        if (stored.tz) {
          setCityLabel(stored.tz.split("/")[1]?.replace("_", " ") || "Current Location");
        }
      }

      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setSensorError("Location permission is needed to calculate Qibla direction.");
        setLocLoading(false);
        return;
      }

      let lat: number | undefined;
      let lng: number | undefined;

      try {
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } catch {
        const last = await Location.getLastKnownPositionAsync();
        if (last) {
          lat = last.coords.latitude;
          lng = last.coords.longitude;
        }
      }

      if (lat !== undefined && lng !== undefined) {
        setCoords({ lat, lng });
        try {
          const geo = await Location.reverseGeocodeAsync({
            latitude: lat,
            longitude: lng,
          });
          const place = geo[0];
          const label =
            place?.city ||
            place?.subregion ||
            place?.region ||
            place?.country ||
            `${lat.toFixed(2)}, ${lng.toFixed(2)}`;
          setCityLabel(label);
        } catch {
          setCityLabel(`${lat.toFixed(2)}°, ${lng.toFixed(2)}°`);
        }
      }
    } catch (e: any) {
      setSensorError(e?.message || "Failed to acquire location.");
    } finally {
      setLocLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLocation();
  }, [fetchLocation]);

  // Subscribe to compass heading only while the Qibla tab is focused
  useFocusEffect(
    useCallback(() => {
      let subscription: Location.LocationSubscription | null = null;
      let active = true;

      (async () => {
        try {
          const { status } = await Location.requestForegroundPermissionsAsync();
          if (status !== "granted" || !active) return;

          subscription = await Location.watchHeadingAsync(
            (data) => {
              if (!active) return;
              const raw = data.trueHeading >= 0 ? data.trueHeading : data.magHeading;
              if (Number.isNaN(raw)) return;

              setHeading(raw);
              setAccuracy(data.accuracy);

              const targetDial = -raw;
              if (unwrappedDialRef.current === null) {
                unwrappedDialRef.current = targetDial;
                dialRotation.value = targetDial;
              } else {
                const delta = shortestAngleDelta(unwrappedDialRef.current, targetDial);
                unwrappedDialRef.current += delta;
                dialRotation.value = withTiming(unwrappedDialRef.current, {
                  duration: 120,
                  easing: Easing.out(Easing.quad),
                });
              }
            },
            (err) => {
              if (active) {
                setSensorError(err || "Compass sensor unavailable on this device.");
              }
            },
          );
        } catch (e: any) {
          if (active) {
            setSensorError(e?.message || "Compass sensor unavailable.");
          }
        }
      })();

      return () => {
        active = false;
        subscription?.remove();
      };
    }, [dialRotation]),
  );

  const dialAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${dialRotation.value}deg` }],
  }));

  // Build static tick marks for the SVG dial
  const ticks = useMemo(() => {
    const items = [];
    for (let deg = 0; deg < 360; deg += 5) {
      const isMajor = deg % 30 === 0;
      const isMedium = !isMajor && deg % 15 === 0;
      const length = isMajor ? 10 : isMedium ? 6 : 3;
      const rad = toRad(deg - 90);
      const x1 = CENTER + TICK_OUTER * Math.cos(rad);
      const y1 = CENTER + TICK_OUTER * Math.sin(rad);
      const x2 = CENTER + (TICK_OUTER - length) * Math.cos(rad);
      const y2 = CENTER + (TICK_OUTER - length) * Math.sin(rad);
      items.push({ deg, x1, y1, x2, y2, isMajor, isMedium });
    }
    return items;
  }, []);

  const guidanceText = useMemo(() => {
    if (alignmentDelta === null) return "Hold device flat";
    if (isAligned) return "Aligned with Qibla";
    const absDeg = Math.round(Math.abs(alignmentDelta));
    return alignmentDelta > 0
      ? `Turn ${absDeg}° right`
      : `Turn ${absDeg}° left`;
  }, [alignmentDelta, isAligned]);

  return (
    <View
      style={[
        styles.screen,
        {
          backgroundColor: background,
          paddingTop: insets.top + 16,
          paddingBottom: 24,
        },
      ]}
    >
      {/* Top Bar */}
      <RNView style={styles.header}>
        <RNView>
          <Text style={[styles.title, { color: text }]}>Qibla</Text>
          <RNView style={styles.locationRow}>
            <MapPin size={13} color={muted} />
            <Text style={[styles.locationText, { color: muted }]} numberOfLines={1}>
              {cityLabel}
            </Text>
          </RNView>
        </RNView>

        <TouchableOpacity
          onPress={fetchLocation}
          disabled={locLoading}
          activeOpacity={0.7}
          style={[
            styles.iconButton,
            { backgroundColor: card, borderColor: border },
          ]}
        >
          {locLoading ? (
            <Spinner size="sm" />
          ) : (
            <RefreshCw size={18} color={muted} />
          )}
        </TouchableOpacity>
      </RNView>

      {/* Main Compass Area */}
      <RNView style={styles.compassSection}>
        {/* Status / Guidance Badge */}
        <RNView
          style={[
            styles.statusPill,
            {
              backgroundColor: isAligned ? green + "18" : card,
              borderColor: isAligned ? green + "55" : border,
            },
          ]}
        >
          <RNView
            style={[
              styles.statusDot,
              { backgroundColor: isAligned ? green : accent },
            ]}
          />
          <Text
            style={[
              styles.statusText,
              { color: isAligned ? green : text },
            ]}
          >
            {guidanceText}
          </Text>
        </RNView>

        {/* Compass Container */}
        <RNView style={styles.dialWrapper}>
          {/* Fixed top phone-heading index marker */}
          <RNView style={styles.topMarkerContainer}>
            <RNView
              style={[
                styles.topMarker,
                { backgroundColor: isAligned ? green : text },
              ]}
            />
          </RNView>

          <Animated.View style={[styles.dialAnimated, dialAnimatedStyle]}>
            <Svg width={DIAL_SIZE} height={DIAL_SIZE} viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}>
              {/* Outer ring */}
              <Circle
                cx={CENTER}
                cy={CENTER}
                r={OUTER_RADIUS}
                stroke={isAligned ? green : border}
                strokeWidth={isAligned ? 2 : 1.5}
                fill={card}
              />

              {/* Inner subtle ring */}
              <Circle
                cx={CENTER}
                cy={CENTER}
                r={82}
                stroke={border}
                strokeWidth={1}
                strokeDasharray="3 4"
                fill="none"
              />

              {/* Degree Ticks */}
              {ticks.map((t) => (
                <Line
                  key={t.deg}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke={
                    t.deg === 0
                      ? red
                      : t.isMajor
                        ? text
                        : muted
                  }
                  strokeOpacity={t.deg === 0 ? 1 : t.isMajor ? 0.85 : 0.35}
                  strokeWidth={t.isMajor ? 1.8 : 1}
                />
              ))}

              {/* Cardinal Labels */}
              <SvgText
                x={CENTER}
                y={46}
                fill={red}
                fontSize={13}
                fontWeight="700"
                textAnchor="middle"
              >
                N
              </SvgText>
              <SvgText
                x={DIAL_SIZE - 42}
                y={CENTER + 4}
                fill={muted}
                fontSize={12}
                fontWeight="600"
                textAnchor="middle"
              >
                E
              </SvgText>
              <SvgText
                x={CENTER}
                y={DIAL_SIZE - 36}
                fill={muted}
                fontSize={12}
                fontWeight="600"
                textAnchor="middle"
              >
                S
              </SvgText>
              <SvgText
                x={42}
                y={CENTER + 4}
                fill={muted}
                fontSize={12}
                fontWeight="600"
                textAnchor="middle"
              >
                W
              </SvgText>

              {/* Qibla Bearing Pointer + Ka'bah Marker */}
              {qiblaBearing !== null && (
                <G rotation={qiblaBearing} origin={`${CENTER}, ${CENTER}`}>
                  {/* Direction line from center to Qibla rim */}
                  <Line
                    x1={CENTER}
                    y1={CENTER}
                    x2={CENTER}
                    y2={CENTER - 98}
                    stroke={isAligned ? green : accent}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                  />
                  {/* Arrow head */}
                  <Path
                    d={`M ${CENTER} ${CENTER - 108} L ${CENTER - 6} ${CENTER - 94} L ${CENTER + 6} ${CENTER - 94} Z`}
                    fill={isAligned ? green : accent}
                  />
                  {/* Minimal Ka'bah emblem near outer ring */}
                  <Rect
                    x={CENTER - 8}
                    y={CENTER - 125}
                    width={16}
                    height={16}
                    rx={3}
                    fill="#09090b"
                    stroke={isAligned ? green : "#eab308"}
                    strokeWidth={1.5}
                  />
                  <Line
                    x1={CENTER - 6}
                    y1={CENTER - 119}
                    x2={CENTER + 6}
                    y2={CENTER - 119}
                    stroke="#eab308"
                    strokeWidth={1.4}
                  />
                </G>
              )}

              {/* Center pivot */}
              <Circle cx={CENTER} cy={CENTER} r={6} fill={isAligned ? green : accent} />
              <Circle cx={CENTER} cy={CENTER} r={2.5} fill={card} />
            </Svg>
          </Animated.View>
        </RNView>

        {accuracy <= 1 && !sensorError && (
          <RNView style={[styles.noticeBanner, { backgroundColor: orange + "14", borderColor: orange + "35" }]}>
            <AlertCircle size={14} color={orange} />
            <Text style={[styles.noticeText, { color: orange }]}>
              Low compass accuracy — move phone in a figure-8 to calibrate
            </Text>
          </RNView>
        )}

        {sensorError && (
          <RNView style={[styles.noticeBanner, { backgroundColor: red + "14", borderColor: red + "35" }]}>
            <AlertCircle size={14} color={red} />
            <Text style={[styles.noticeText, { color: red }]}>
              {sensorError}
            </Text>
          </RNView>
        )}
      </RNView>

      {/* Bottom Metric Strip */}
      <RNView
        style={[
          styles.statsCard,
          { backgroundColor: card, borderColor: border },
        ]}
      >
        <RNView style={styles.statCol}>
          <Text style={[styles.statLabel, { color: muted }]}>QIBLA</Text>
          <Text style={[styles.statValue, { color: text }]}>
            {qiblaBearing !== null
              ? `${Math.round(qiblaBearing)}° ${formatCardinal(qiblaBearing)}`
              : "--"}
          </Text>
        </RNView>

        <RNView style={[styles.statDivider, { backgroundColor: border }]} />

        <RNView style={styles.statCol}>
          <Text style={[styles.statLabel, { color: muted }]}>HEADING</Text>
          <Text style={[styles.statValue, { color: text }]}>
            {heading !== null
              ? `${Math.round(heading)}° ${formatCardinal(heading)}`
              : "--"}
          </Text>
        </RNView>

        <RNView style={[styles.statDivider, { backgroundColor: border }]} />

        <RNView style={styles.statCol}>
          <Text style={[styles.statLabel, { color: muted }]}>DISTANCE</Text>
          <Text style={[styles.statValue, { color: text }]}>
            {distanceKm !== null
              ? `${distanceKm.toLocaleString()} km`
              : "--"}
          </Text>
        </RNView>
      </RNView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    paddingHorizontal: 20,
    justifyContent: "space-between",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: {
    fontSize: 28,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 4,
  },
  locationText: {
    fontSize: 13,
    fontWeight: "500",
    maxWidth: 220,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  compassSection: {
    alignItems: "center",
    justifyContent: "center",
    gap: 20,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 13,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  dialWrapper: {
    width: DIAL_SIZE,
    height: DIAL_SIZE + 14,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  topMarkerContainer: {
    position: "absolute",
    top: 0,
    zIndex: 2,
    alignItems: "center",
  },
  topMarker: {
    width: 3,
    height: 14,
    borderRadius: 2,
  },
  dialAnimated: {
    width: DIAL_SIZE,
    height: DIAL_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  noticeBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    maxWidth: 320,
  },
  noticeText: {
    fontSize: 12,
    fontWeight: "500",
    flexShrink: 1,
  },
  statsCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  statCol: {
    flex: 1,
    alignItems: "center",
    gap: 4,
  },
  statDivider: {
    width: 1,
    height: 28,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1,
  },
  statValue: {
    fontSize: 15,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
});
