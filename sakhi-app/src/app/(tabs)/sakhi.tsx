import { Redirect } from 'expo-router';

// iOS's round "Sakhi" button beside the tab bar (the native search-role tab, (tabs)/_layout.tsx). The button never
// opens this tab: it opens Talk. If a platform ever lands here anyway, it goes on to Talk.
export default function SakhiTab() {
  return <Redirect href="/talk" />;
}
