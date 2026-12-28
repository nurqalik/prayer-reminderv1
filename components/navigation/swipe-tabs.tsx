import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Dimensions,
  Keyboard,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  createNavigatorFactory,
  DefaultNavigatorOptions,
  ParamListBase,
  TabActionHelpers,
  TabActions,
  TabNavigationState,
  TabRouter,
  TabRouterOptions,
  useNavigationBuilder,
} from "@react-navigation/native";
import { withLayoutContext } from "expo-router";
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export type SwipeTabNavigationOptions = {
  title?: string;
  tabBarLabel?: string;
  tabBarIcon?: (props: {
    focused: boolean;
    color: string;
    size: number;
  }) => React.ReactNode;
};

export type SwipeTabNavigationEventMap = {
  tabPress: {
    data: undefined;
    canPreventDefault: true;
  };
};

type SwipeTabsProps = DefaultNavigatorOptions<
  ParamListBase,
  string | undefined,
  TabNavigationState<ParamListBase>,
  SwipeTabNavigationOptions,
  SwipeTabNavigationEventMap,
  any
> &
  TabRouterOptions & {
    tabBarActiveTintColor?: string;
    tabBarInactiveTintColor?: string;
    tabBarBackgroundColor?: string;
    tabBarBorderColor?: string;
    tabBarHideOnKeyboard?: boolean;
  };

const AnimatedScrollView = Animated.createAnimatedComponent(ScrollView);

function SwipeTabNavigator({
  id,
  initialRouteName,
  children,
  screenOptions,
  tabBarActiveTintColor = "#3b82f6",
  tabBarInactiveTintColor = "#71717a",
  tabBarBackgroundColor = "#09090b",
  tabBarBorderColor = "#27272a",
  tabBarHideOnKeyboard = true,
}: SwipeTabsProps) {
  const { state, navigation, descriptors, NavigationContent } =
    useNavigationBuilder<
      TabNavigationState<ParamListBase>,
      TabRouterOptions,
      TabActionHelpers<ParamListBase>,
      SwipeTabNavigationOptions,
      SwipeTabNavigationEventMap
    >(TabRouter, {
      id,
      initialRouteName,
      children,
      screenOptions,
    });

  const insets = useSafeAreaInsets();
  const [pageWidth, setPageWidth] = useState(
    () => Dimensions.get("window").width,
  );
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const scrollRef = useRef<ScrollView | null>(null);
  const programmaticTargetRef = useRef<number | null>(null);
  const lastOffsetRef = useRef<number>(state.index * pageWidth);
  const scrollX = useSharedValue(state.index * pageWidth);

  const routeCount = state.routes.length;

  useEffect(() => {
    if (!tabBarHideOnKeyboard) return;
    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

    const showSub = Keyboard.addListener(showEvent, () =>
      setKeyboardVisible(true),
    );
    const hideSub = Keyboard.addListener(hideEvent, () =>
      setKeyboardVisible(false),
    );

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [tabBarHideOnKeyboard]);

  // Keep pager offset aligned when route changes externally or container resizes
  useEffect(() => {
    if (pageWidth <= 0) return;

    if (programmaticTargetRef.current === state.index) {
      programmaticTargetRef.current = null;
      return;
    }

    const targetX = state.index * pageWidth;
    if (Math.abs(lastOffsetRef.current - targetX) > 2) {
      scrollRef.current?.scrollTo({ x: targetX, animated: false });
      lastOffsetRef.current = targetX;
      scrollX.value = targetX;
    }
  }, [state.index, pageWidth, scrollX]);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x;
    },
  });

  const commitPageIndex = useCallback(
    (offsetX: number) => {
      if (pageWidth <= 0) return;
      lastOffsetRef.current = offsetX;
      const nextIndex = Math.max(
        0,
        Math.min(routeCount - 1, Math.round(offsetX / pageWidth)),
      );
      programmaticTargetRef.current = null;

      if (nextIndex !== state.index) {
        const targetRoute = state.routes[nextIndex];
        navigation.dispatch({
          ...TabActions.jumpTo(targetRoute.name),
          target: state.key,
        });
      }
    },
    [pageWidth, routeCount, state.index, state.routes, state.key, navigation],
  );

  const handleMomentumScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      commitPageIndex(e.nativeEvent.contentOffset.x);
    },
    [commitPageIndex],
  );

  const handleScrollEndDrag = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const vx = e.nativeEvent.velocity?.x ?? 0;
      if (Math.abs(vx) < 0.05) {
        commitPageIndex(e.nativeEvent.contentOffset.x);
      }
    },
    [commitPageIndex],
  );

  const handleTabPress = useCallback(
    (routeKey: string, routeName: string, index: number) => {
      const event = navigation.emit({
        type: "tabPress",
        target: routeKey,
        canPreventDefault: true,
      });

      if (event.defaultPrevented) return;

      if (index !== state.index) {
        programmaticTargetRef.current = index;
        const targetX = index * pageWidth;
        lastOffsetRef.current = targetX;
        scrollRef.current?.scrollTo({ x: targetX, animated: true });
        navigation.dispatch({
          ...TabActions.jumpTo(routeName),
          target: state.key,
        });
      }
    },
    [navigation, state.index, state.key, pageWidth],
  );

  const indicatorStyle = useAnimatedStyle(() => {
    const slotWidth = routeCount > 0 ? pageWidth / routeCount : 0;
    const progress = pageWidth > 0 ? scrollX.value / pageWidth : 0;
    return {
      width: Math.max(0, slotWidth * 0.42),
      transform: [
        {
          translateX: progress * slotWidth + slotWidth * 0.29,
        },
      ],
    };
  }, [pageWidth, routeCount]);

  return (
    <NavigationContent>
      <View
        style={[styles.container, { backgroundColor: tabBarBackgroundColor }]}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && Math.abs(w - pageWidth) > 0.5) {
            setPageWidth(w);
          }
        }}
      >
        <AnimatedScrollView
          ref={scrollRef as any}
          horizontal
          pagingEnabled
          bounces={false}
          overScrollMode="never"
          nestedScrollEnabled
          directionalLockEnabled
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          decelerationRate="fast"
          onScroll={scrollHandler}
          onMomentumScrollEnd={handleMomentumScrollEnd}
          onScrollEndDrag={handleScrollEndDrag}
          contentOffset={{ x: state.index * pageWidth, y: 0 }}
          style={styles.pager}
        >
          {state.routes.map((route) => (
            <View key={route.key} style={{ width: pageWidth, flex: 1 }}>
              {descriptors[route.key].render()}
            </View>
          ))}
        </AnimatedScrollView>

        {!keyboardVisible && (
          <View
            style={[
              styles.tabBar,
              {
                backgroundColor: tabBarBackgroundColor,
                borderTopColor: tabBarBorderColor,
                height: 58 + insets.bottom,
                paddingBottom: Math.max(insets.bottom, 8),
              },
            ]}
          >
            <Animated.View
              pointerEvents="none"
              style={[
                styles.indicator,
                { backgroundColor: tabBarActiveTintColor },
                indicatorStyle,
              ]}
            />

            {state.routes.map((route, index) => {
              const { options } = descriptors[route.key];
              const focused = state.index === index;
              const color = focused
                ? tabBarActiveTintColor
                : tabBarInactiveTintColor;
              const label =
                options.tabBarLabel ?? options.title ?? route.name;

              return (
                <Pressable
                  key={route.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: focused }}
                  onPress={() => handleTabPress(route.key, route.name, index)}
                  style={styles.tabItem}
                >
                  {options.tabBarIcon?.({
                    focused,
                    color,
                    size: 21,
                  })}
                  <Text
                    numberOfLines={1}
                    style={[styles.tabLabel, { color }]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </NavigationContent>
  );
}

const createSwipeTabNavigator = createNavigatorFactory(SwipeTabNavigator);

const SwipeTabBase = createSwipeTabNavigator();

export const SwipeTabs = withLayoutContext<
  SwipeTabNavigationOptions,
  typeof SwipeTabBase.Navigator,
  TabNavigationState<ParamListBase>,
  SwipeTabNavigationEventMap
>(SwipeTabBase.Navigator);

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  pager: {
    flex: 1,
  },
  tabBar: {
    flexDirection: "row",
    borderTopWidth: 1,
    paddingTop: 6,
    position: "relative",
  },
  indicator: {
    position: "absolute",
    top: 0,
    left: 0,
    height: 2,
    borderRadius: 999,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: "600",
    marginTop: 2,
  },
});
