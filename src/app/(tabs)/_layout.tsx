import { Tabs } from 'expo-router/js-tabs';

import { TabBar, TABS } from '@/core/today/tab-bar';

/** A notification that opens the logging sheet on a cold start has the first tab under it. */
export const unstable_settings = { anchor: 'today' };

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      {Object.entries(TABS).map(([name, tab]) => (
        <Tabs.Screen key={name} name={name} options={{ title: tab.title }} />
      ))}
    </Tabs>
  );
}
