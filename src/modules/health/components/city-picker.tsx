import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/core/ui/button';
import { ListRow } from '@/core/ui/list-row';
import { AppText } from '@/core/ui/text';
import { TextField } from '@/core/ui/text-field';
import { spacing } from '@/core/ui/theme';

import { type City, type CityId, findCities } from '../logic/cities';
import { healthText } from '../strings';

const t = healthText.ramadan;

/** The city the times are for; changing it opens a search over every city, by its name or its country's in either language. */
export function CityPicker({ city, onPick }: { city: City | null; onPick: (id: CityId) => void }) {
  const [open, setOpen] = useState(city === null);
  const [query, setQuery] = useState('');

  if (!open && city) {
    return (
      <View style={{ gap: spacing.sm }}>
        <AppText variant="heading">{t.cityIn(city.name, city.country)}</AppText>
        <Button label={t.changeCity} icon="map-marker-outline" variant="secondary" onPress={() => setOpen(true)} />
      </View>
    );
  }
  const found = findCities(query);
  return (
    <View style={{ gap: spacing.xs }}>
      <TextField label={t.findCity} value={query} onChange={setQuery} />
      {found.map((c) => (
        <ListRow
          key={c.id}
          title={c.name}
          subtitle={c.country}
          onPress={() => {
            onPick(c.id);
            setQuery('');
            setOpen(false);
          }}
        />
      ))}
      {found.length === 0 && query.trim() !== '' ? (
        <AppText variant="caption" color="textMuted">
          {t.noCity}
        </AppText>
      ) : null}
    </View>
  );
}
