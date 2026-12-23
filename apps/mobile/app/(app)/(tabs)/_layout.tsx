import { Tabs, useRouter } from 'expo-router';
import { theme } from '../../../src/theme';
import { View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { UnreadBadge } from '../../../src/components/common/UnreadBadge';
import { useUnreadStore } from '../../../src/stores/unread.store';
import { useFeature } from '../../../src/stores/features.store';

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const totalUnread = useUnreadStore((s) => s.totalUnread);
  const chatEnabled = useFeature('chat');

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: theme.colors.surface,
          borderTopWidth: 1,
          borderTopColor: 'rgba(255,255,255,0.06)',
          elevation: 20,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: -4 },
          shadowOpacity: 0.3,
          shadowRadius: 12,
          height: 64 + insets.bottom,
          paddingBottom: insets.bottom > 0 ? insets.bottom : 10,
          paddingTop: 10,
        },
        tabBarBackground: () => <View style={styles.tabBarBackground} />,
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.textMuted,
        tabBarLabelStyle: {
          fontFamily: theme.typography.fontFamily.medium,
          fontSize: 11,
          marginTop: 2,
        },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'home' : 'home-outline'} size={22} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          title: 'Explore',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'compass' : 'compass-outline'} size={22} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="record"
        options={{
          title: 'Record',
          tabBarIcon: () => (
            <View style={styles.recordBtn}>
              <Ionicons name="radio-button-on" size={24} color="#FFFFFF" />
            </View>
          ),
          tabBarLabelStyle: {
            fontFamily: theme.typography.fontFamily.semiBold,
            fontSize: 11,
            marginTop: 4,
            color: theme.colors.primary,
          },
        }}
        listeners={{
          tabPress: (e) => {
            e.preventDefault();
            router.push('/(app)/track' as any);
          },
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          href: chatEnabled ? undefined : null,
          title: 'Messages',
          tabBarIcon: ({ color, focused }) => (
            <View>
              <Ionicons
                name={focused ? 'chatbubbles' : 'chatbubbles-outline'}
                size={22}
                color={color as string}
              />
              <UnreadBadge count={totalUnread} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'person' : 'person-outline'} size={22} color={color as string} />
          ),
        }}
      />

      {/* Secondary routes kept intact for deep links, Explore segments, Home cards & Profile shortcuts */}
      <Tabs.Screen name="feed" options={{ href: null }} />
      <Tabs.Screen name="events" options={{ href: null }} />
      <Tabs.Screen name="leaderboard" options={{ href: null }} />
      <Tabs.Screen name="analytics" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBarBackground: {
    flex: 1,
    backgroundColor: theme.colors.surface,
  },
  recordBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    marginTop: -16,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: theme.colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
    elevation: 6,
    borderWidth: 2,
    borderColor: theme.colors.surface,
  },
});
