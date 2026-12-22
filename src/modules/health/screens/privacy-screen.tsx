import { Card } from '@/core/ui/card';
import { Page } from '@/core/ui/page';
import { AppText } from '@/core/ui/text';

import { healthText } from '../strings';

/** Also the screen Health Connect links to from its permission dialog. */
export function PrivacyScreen() {
  return (
    <Page>
      <Card icon="shield-lock-outline" title={healthText.privacy.title}>
        {healthText.privacy.paragraphs.map((paragraph) => (
          <AppText key={paragraph}>{paragraph}</AppText>
        ))}
      </Card>
    </Page>
  );
}
