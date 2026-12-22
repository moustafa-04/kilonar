import { findNewVersion, isNewer, versionIn } from '../new-version';

const mockStore = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockStore.get(key) ?? null,
    setItem: async (key: string, value: string) => void mockStore.set(key, value),
  },
}));

const RELEASE = 'https://github.com/moustafa-04/kilonar/releases/tag/v';
const answer = (url: string) => jest.fn(async () => ({ url }) as Response);
const NOW = new Date('2027-01-10T08:00:00Z');
const later = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);

beforeEach(() => mockStore.clear());

describe('a new version to download', () => {
  test('the version is the last part of the release’s address', () => {
    expect(versionIn(`${RELEASE}1.2.0`)).toBe('1.2.0');
    // Before the first release the address leads to the empty list.
    expect(versionIn('https://github.com/moustafa-04/kilonar/releases')).toBeNull();
  });

  test('compares number by number', () => {
    expect(isNewer('1.10.0', '1.9.3')).toBe(true);
    expect(isNewer('1.1', '1.1.0')).toBe(false);
    expect(isNewer('1.0.0', '1.1.0')).toBe(false);
  });

  test('says so when it is newer than the installed one, asking once a day', async () => {
    global.fetch = answer(`${RELEASE}1.1.0`);
    expect(await findNewVersion('1.0.0', NOW)).toBe('1.1.0');
    expect(await findNewVersion('1.0.0', later(5))).toBe('1.1.0');
    expect(fetch).toHaveBeenCalledTimes(1);

    // Installed since: nothing to say, though the answer is still kept.
    expect(await findNewVersion('1.1.0', later(6))).toBeNull();

    await findNewVersion('1.1.0', later(25));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test('offline changes nothing and is asked again next time', async () => {
    global.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    expect(await findNewVersion('1.0.0', NOW)).toBeNull();

    global.fetch = answer(`${RELEASE}1.1.0`);
    expect(await findNewVersion('1.0.0', later(1))).toBe('1.1.0');
  });
});
