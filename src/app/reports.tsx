import { Redirect } from 'expo-router';

import { sectionHref } from '@/core/today/sections';

/** Reports used to be a tab: notifications already scheduled still point here. */
export default function Reports() {
  return <Redirect href={sectionHref('home.week')} />;
}
