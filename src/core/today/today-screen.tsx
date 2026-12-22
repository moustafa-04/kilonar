import { today } from '@/core/dates';
import { coreText } from '@/core/i18n/strings';
import { formatDayBrief } from '@/core/i18n/format';
import type { AppModule } from '@/core/modules/types';
import { MonthlyReportsCard } from '@/core/reports/monthly-reports-card';
import { WeeklyReviewCard } from '@/core/reports/weekly-review-card';

import { BriefCard } from './brief-card';
import { DayBar } from './day-bar';
import { SectionCards } from './module-cards';
import { NoticesCard } from './notices-card';
import { TabScreen } from './tab-screen';

/** The first tab: the day being loaded onto the bar, what matters in it, then the same over a week, a month and the long run. */
export function TodayScreen({ modules }: { modules: readonly AppModule[] }) {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? coreText.today.morning : hour < 18 ? coreText.today.afternoon : coreText.today.evening;

  return (
    <TabScreen
      tab="home"
      title={greeting}
      subtitle={formatDayBrief(today())}
      content={{
        day: (
          <>
            <DayBar modules={modules} />
            <SectionCards section="home.day" />
            <BriefCard modules={modules} />
            <NoticesCard />
          </>
        ),
        week: (
          <>
            <WeeklyReviewCard />
            <SectionCards section="home.week" />
          </>
        ),
        reports: (
          <>
            <MonthlyReportsCard />
            <SectionCards section="home.reports" />
          </>
        ),
        discoveries: <SectionCards section="home.discoveries" />,
      }}
    />
  );
}
